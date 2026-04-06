/**
 * Multi-Asset Backtest Engine
 *
 * Extends the single-asset engine to handle multiple symbols simultaneously.
 * Runs the strategy for each symbol at each time step, aggregates portfolio
 * across all positions, and supports periodic rebalancing.
 *
 * Key differences from single-asset:
 *   - Multiple DataFeeds synchronized by date
 *   - Per-symbol strategy signals aggregated per bar
 *   - Portfolio-level rebalancing based on target weights
 *   - Cross-asset analytics (correlation, contribution)
 */

import type {
  BacktestConfig,
  BacktestResult,
  Bar,
  Signal,
  PortfolioSnapshot,
  PerformanceMetrics,
  IBroker,
} from './types.js';
import { MultiDataFeed } from './multi-data-feed.js';
import { resetBrokerIds } from './broker.js';
import { createBroker } from './factory.js';
import { getStrategyDefinition, STRATEGY_REGISTRY } from './strategies/index.js';
import {
  computePerformanceMetrics,
  computeMonthlyReturns,
  runMonteCarlo,
} from './analytics/index.js';

// ─── Multi-Asset Config Extension ────────────────────────────────────

export interface MultiAssetConfig extends BacktestConfig {
  /** Target portfolio weights per symbol (should sum to ~1.0). */
  weights?: Record<string, number>;
  /** How often to rebalance to target weights. */
  rebalanceFreq?: 'daily' | 'weekly' | 'monthly' | 'quarterly';
}

export interface MultiAssetResult extends BacktestResult {
  /** Per-symbol return contribution. */
  symbolContributions: Record<string, number>;
}

// ─── Multi-Asset Engine ──────────────────────────────────────────────

export class MultiAssetEngine {
  /**
   * Run a multi-asset backtest.
   *
   * @param config - Multi-asset configuration with symbols and optional weights
   * @param barsMap - Map of symbol → OHLCV bars
   * @returns Multi-asset backtest result
   */
  async run(
    config: MultiAssetConfig,
    barsMap: Map<string, Bar[]>,
  ): Promise<MultiAssetResult> {
    const startTime = performance.now();
    resetBrokerIds();
    const warnings: string[] = [];

    // ─── 1. Validate ────────────────────────────────────────────────
    const symbols = config.symbols;
    if (symbols.length === 0) throw new Error('No symbols provided');

    for (const sym of symbols) {
      if (!barsMap.has(sym)) throw new Error(`No bars provided for symbol: ${sym}`);
    }

    const stratDef = getStrategyDefinition(config.strategy);
    if (!stratDef) {
      throw new Error(`Unknown strategy: ${config.strategy}. Available: ${[...STRATEGY_REGISTRY.keys()].join(', ')}`);
    }

    // ─── 2. Initialize ─────────────────────────────────────────────
    // Filter bars to date range
    const filteredBarsMap = new Map<string, Bar[]>();
    for (const [sym, bars] of barsMap) {
      filteredBarsMap.set(sym, bars.filter(b => b.date >= config.startDate && b.date <= config.endDate));
    }

    const multiFeed = new MultiDataFeed(filteredBarsMap);
    const broker = createBroker(config);

    // Create one strategy instance per symbol
    const strategies = new Map<string, ReturnType<typeof stratDef.create>>();
    const params = { ...Object.fromEntries(
      Object.entries(stratDef.defaultParams).map(([k, v]) => [k, v.value]),
    ), ...config.strategyParams };

    let maxWarmup = 0;
    for (const sym of symbols) {
      const strat = stratDef.create();
      strat.init(params);
      maxWarmup = Math.max(maxWarmup, strat.warmup());
      strategies.set(sym, strat);
    }

    const totalBars = multiFeed.length;
    if (totalBars <= maxWarmup) {
      throw new Error(`Insufficient data for warmup: ${totalBars} bars, need > ${maxWarmup}`);
    }

    // Rebalance tracking
    const weights = config.weights ?? this.equalWeights(symbols);
    let lastRebalanceMonth = -1;
    let lastRebalanceWeek = -1;

    const equityCurve: PortfolioSnapshot[] = [];
    let prevEquity = config.initialCapital;

    // ─── 3. Main Loop ──────────────────────────────────────────────
    for (let i = 0; i < totalBars; i++) {
      multiFeed.seekTo(i);
      const date = multiFeed.currentDate();

      // Build price map
      const priceMap = new Map<string, number>();
      for (const sym of symbols) {
        priceMap.set(sym, multiFeed.getFeed(sym).current().close);
      }

      // Process pending orders
      if (broker.getPendingOrders().length > 0) {
        for (const sym of symbols) {
          const bar = multiFeed.getFeed(sym).current();
          broker.processOrders(bar);
        }
      }

      // Update excursions
      broker.updateTradeExcursions(priceMap);

      // Take snapshot
      const snapshot = broker.getSnapshot(date, priceMap, prevEquity);
      equityCurve.push(snapshot);
      prevEquity = snapshot.equity;

      // Risk check
      if (config.maxDrawdownStop && snapshot.drawdown >= config.maxDrawdownStop) {
        warnings.push(`Max drawdown stop at ${snapshot.drawdown.toFixed(1)}% on ${date}`);
        break;
      }

      // Skip warmup
      if (i < maxWarmup) continue;

      // Generate signals per symbol
      const allSignals: Signal[] = [];
      for (const sym of symbols) {
        const feed = multiFeed.getFeed(sym);
        const strat = strategies.get(sym)!;
        const signals = strat.next(feed, snapshot);
        allSignals.push(...signals);
      }

      // Submit orders
      for (const signal of allSignals) {
        this.signalToOrder(signal, broker, snapshot, date);
      }

      // Rebalance check
      if (config.rebalanceFreq && i > maxWarmup) {
        const d = new Date(date);
        const shouldRebalance = this.shouldRebalance(
          config.rebalanceFreq, d, lastRebalanceMonth, lastRebalanceWeek,
        );
        if (shouldRebalance) {
          this.rebalance(broker, symbols, weights, priceMap, date);
          lastRebalanceMonth = d.getMonth();
          lastRebalanceWeek = this.weekOfYear(d);
        }
      }
    }

    // ─── 4. Force close ────────────────────────────────────────────
    const lastDate = multiFeed.currentDate();
    const lastPriceMap = new Map<string, number>();
    for (const sym of symbols) {
      const price = multiFeed.getFeed(sym).current().close;
      lastPriceMap.set(sym, price);
      const qty = broker.getPositionQuantity(sym);
      if (qty > 0) {
        broker.submitOrder(sym, 'sell', qty, 'market', { currentDate: lastDate });
        broker.processOrders(multiFeed.getFeed(sym).current());
      } else if (qty < 0) {
        broker.submitOrder(sym, 'buy', Math.abs(qty), 'market', { currentDate: lastDate });
        broker.processOrders(multiFeed.getFeed(sym).current());
      }
    }
    // Update final snapshot
    const finalSnap = broker.getSnapshot(lastDate, lastPriceMap, prevEquity);
    equityCurve[equityCurve.length - 1] = finalSnap;

    // ─── 5. Analytics ──────────────────────────────────────────────
    const trades = broker.getCompletedTrades();
    const fills = broker.getFills();
    const metrics = computePerformanceMetrics(equityCurve, trades);
    const monthlyReturns = computeMonthlyReturns(equityCurve);
    const drawdownSeries = equityCurve.map(s => ({ date: s.date, drawdown: s.drawdown }));
    const monteCarlo = trades.length >= 10
      ? runMonteCarlo(trades, config.initialCapital, 1000)
      : undefined;

    // Per-symbol contribution
    const symbolContributions: Record<string, number> = {};
    for (const sym of symbols) {
      const symTrades = trades.filter(t => t.symbol === sym);
      const totalPnl = symTrades.reduce((sum, t) => sum + t.pnl, 0);
      symbolContributions[sym] = config.initialCapital > 0
        ? (totalPnl / config.initialCapital) * 100
        : 0;
    }

    return {
      config,
      metrics,
      benchmarkMetrics: null,
      equityCurve,
      trades,
      fills,
      monthlyReturns,
      drawdownSeries,
      monteCarlo,
      executionTimeMs: Math.round(performance.now() - startTime),
      totalBarsProcessed: totalBars * symbols.length,
      warnings,
      symbolContributions,
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────

  private equalWeights(symbols: string[]): Record<string, number> {
    const w = 1 / symbols.length;
    return Object.fromEntries(symbols.map(s => [s, w]));
  }

  private shouldRebalance(
    freq: 'daily' | 'weekly' | 'monthly' | 'quarterly',
    date: Date,
    lastMonth: number,
    lastWeek: number,
  ): boolean {
    switch (freq) {
      case 'daily': return true;
      case 'weekly': return this.weekOfYear(date) !== lastWeek;
      case 'monthly': return date.getMonth() !== lastMonth;
      case 'quarterly': return Math.floor(date.getMonth() / 3) !== Math.floor(lastMonth / 3);
    }
  }

  private weekOfYear(d: Date): number {
    const start = new Date(d.getFullYear(), 0, 1);
    const diff = d.getTime() - start.getTime();
    return Math.floor(diff / (7 * 24 * 60 * 60 * 1000));
  }

  private rebalance(
    broker: IBroker,
    symbols: string[],
    weights: Record<string, number>,
    prices: Map<string, number>,
    date: string,
  ): void {
    const equity = broker.getEquity(prices);

    for (const sym of symbols) {
      const targetWeight = weights[sym] ?? 0;
      const targetValue = equity * targetWeight;
      const price = prices.get(sym) ?? 0;
      if (price <= 0) continue;

      const targetQty = Math.floor(targetValue / price);
      const currentQty = broker.getPositionQuantity(sym);
      const delta = targetQty - currentQty;

      if (Math.abs(delta) < 1) continue;

      if (delta > 0) {
        broker.submitOrder(sym, 'buy', delta, 'market', { currentDate: date });
      } else {
        broker.submitOrder(sym, 'sell', Math.abs(delta), 'market', { currentDate: date });
      }
    }
  }

  private signalToOrder(
    signal: Signal,
    broker: IBroker,
    portfolio: PortfolioSnapshot,
    currentDate: string,
  ): void {
    const { action, symbol, size, orderType, limitPrice, stopPrice } = signal;

    switch (action) {
      case 'buy': {
        if (size <= 1) {
          const price = portfolio.positions.find(p => p.symbol === symbol)?.avgCostBasis ?? portfolio.equity / 100;
          broker.submitTargetPctOrder(symbol, size, price, currentDate);
        } else {
          broker.submitOrder(symbol, 'buy', Math.floor(size), orderType ?? 'market', {
            limitPrice, stopPrice, currentDate,
          });
        }
        break;
      }
      case 'sell': {
        const qty = broker.getPositionQuantity(symbol);
        if (qty <= 0) break;
        const sellQty = size <= 1 ? Math.floor(qty * size) : Math.min(Math.floor(size), qty);
        if (sellQty > 0) {
          broker.submitOrder(symbol, 'sell', sellQty, orderType ?? 'market', {
            limitPrice, stopPrice, currentDate,
          });
        }
        break;
      }
      case 'short': {
        if (size <= 1) {
          const price = portfolio.positions.find(p => p.symbol === symbol)?.avgCostBasis ?? portfolio.equity / 100;
          const notional = portfolio.equity * size;
          const qty = Math.floor(notional / price);
          if (qty > 0) broker.submitOrder(symbol, 'sell', qty, orderType ?? 'market', { limitPrice, stopPrice, currentDate });
        } else {
          broker.submitOrder(symbol, 'sell', Math.floor(size), orderType ?? 'market', { limitPrice, stopPrice, currentDate });
        }
        break;
      }
      case 'cover': {
        const qty = broker.getPositionQuantity(symbol);
        if (qty >= 0) break;
        const coverQty = size <= 1 ? Math.floor(Math.abs(qty) * size) : Math.min(Math.floor(size), Math.abs(qty));
        if (coverQty > 0) broker.submitOrder(symbol, 'buy', coverQty, orderType ?? 'market', { limitPrice, stopPrice, currentDate });
        break;
      }
      case 'hold':
        break;
    }
  }
}
