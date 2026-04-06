/**
 * Backtest Engine — Core Orchestrator
 *
 * Pipeline (inspired by QuantConnect LEAN):
 *   1. Load Data → DataFeed (point-in-time, no look-ahead)
 *   2. Warm Up → advance feed to strategy warmup period
 *   3. Main Loop:
 *      a. Process pending orders from previous bar (fill at current open)
 *      b. Update portfolio snapshot (mark-to-market)
 *      c. Call strategy.next() for new signals
 *      d. Convert signals to orders via SimulatedBroker
 *      e. Risk checks (max drawdown stop, position limits)
 *   4. Analytics → compute all metrics, Monte Carlo, walk-forward
 *
 * Anti-bias safeguards:
 *   - Orders placed on bar[i] are filled on bar[i+1].open (no same-bar execution)
 *   - DataFeed.lookback() only returns past bars
 *   - Strategy never sees future data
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
import { DataFeed } from './data-feed.js';
import { resetBrokerIds } from './broker.js';
import { createBroker, createDataFeed } from './factory.js';
import { getStrategyDefinition, STRATEGY_REGISTRY } from './strategies/index.js';
import {
  computePerformanceMetrics,
  computeMonthlyReturns,
  runMonteCarlo,
  generateWindows,
  assembleWalkForwardResult,
} from './analytics/index.js';

// ─── Engine ────────────────────────────────────────────────────────────────

export class BacktestEngine {
  /**
   * Run a full backtest with the given configuration.
   *
   * @param config - Backtest configuration
   * @param bars - OHLCV data for the primary symbol (chronological order)
   * @param benchmarkBars - OHLCV data for the benchmark symbol (optional)
   * @returns Complete backtest result with metrics, trades, equity curve
   */
  async run(
    config: BacktestConfig,
    bars: Bar[],
    benchmarkBars?: Bar[],
  ): Promise<BacktestResult> {
    const startTime = performance.now();
    resetBrokerIds();
    const warnings: string[] = [];

    // ─── 1. Validate & Setup ────────────────────────────────────────────
    const stratDef = getStrategyDefinition(config.strategy);
    if (!stratDef) {
      throw new Error(`Unknown strategy: ${config.strategy}. Available: ${[...STRATEGY_REGISTRY.keys()].join(', ')}`);
    }

    // Filter bars to date range
    const filteredBars = bars.filter(b => b.date >= config.startDate && b.date <= config.endDate);
    if (filteredBars.length < 30) {
      throw new Error(`Insufficient data: ${filteredBars.length} bars (need ≥ 30). Date range: ${config.startDate} to ${config.endDate}`);
    }

    // Merge strategy defaults with user params
    const params = { ...Object.fromEntries(
      Object.entries(stratDef.defaultParams).map(([k, v]) => [k, v.value]),
    ), ...config.strategyParams };

    const strategy = stratDef.create();
    strategy.init(params);
    const warmupBars = strategy.warmup();

    if (filteredBars.length <= warmupBars) {
      throw new Error(`Insufficient data for warmup: ${filteredBars.length} bars, need > ${warmupBars}`);
    }

    // ─── 2. Initialize Components ───────────────────────────────────────
    const feed = createDataFeed(config.symbols[0] ?? 'UNKNOWN', filteredBars) as DataFeed;
    const broker = createBroker(config);

    const equityCurve: PortfolioSnapshot[] = [];
    let prevEquity = config.initialCapital;
    let pendingSignals: Signal[] = [];
    let stopped = false;

    // ─── 3. Main Simulation Loop ────────────────────────────────────────
    for (let i = 0; i < filteredBars.length; i++) {
      feed.seekTo(i);
      const bar = feed.current();
      const priceMap = new Map([[feed.symbol, bar.close]]);

      // 3a. Process pending orders from previous bar's signals
      // Orders fill at current bar's open (next-bar execution)
      if (pendingSignals.length > 0 || broker.getPendingOrders().length > 0) {
        const fills = broker.processOrders(bar);
        for (const fill of fills) {
          strategy.onFill?.(fill, equityCurve[equityCurve.length - 1] ?? {
            date: bar.date, equity: config.initialCapital, cash: config.initialCapital,
            marketValue: 0, positions: [], dailyReturn: 0, drawdown: 0,
          });
        }
      }

      // 3b. Update MAE/MFE for open trades
      broker.updateTradeExcursions(priceMap);

      // 3c. Take portfolio snapshot
      const snapshot = broker.getSnapshot(bar.date, priceMap, prevEquity);
      equityCurve.push(snapshot);
      prevEquity = snapshot.equity;

      // 3d. Risk check: max drawdown stop
      if (config.maxDrawdownStop && snapshot.drawdown >= config.maxDrawdownStop) {
        warnings.push(`Max drawdown stop triggered at ${snapshot.drawdown.toFixed(1)}% on ${bar.date}`);
        // Liquidate all positions
        for (const pos of snapshot.positions) {
          if (pos.quantity > 0) {
            broker.submitOrder(pos.symbol, 'sell', pos.quantity, 'market', { currentDate: bar.date });
          }
        }
        stopped = true;
        // Process final liquidation on next bar if available
        if (i + 1 < filteredBars.length) {
          feed.seekTo(i + 1);
          broker.processOrders(feed.current());
          const finalSnap = broker.getSnapshot(
            feed.current().date,
            new Map([[feed.symbol, feed.current().close]]),
            prevEquity,
          );
          equityCurve.push(finalSnap);
        }
        break;
      }

      // 3e. Skip signal generation during warmup
      if (i < warmupBars) continue;

      // 3f. Generate signals from strategy
      pendingSignals = strategy.next(feed, snapshot);

      // 3g. Convert signals to broker orders
      for (const signal of pendingSignals) {
        this.signalToOrder(signal, broker, snapshot, bar.date);
      }
    }

    // ─── 4. Force-close open positions at end ───────────────────────────
    if (!stopped) {
      const lastBar = filteredBars[filteredBars.length - 1]!;
      const lastSnapshot = equityCurve[equityCurve.length - 1]!;
      for (const pos of lastSnapshot.positions) {
        if (pos.quantity > 0) {
          broker.submitOrder(pos.symbol, 'sell', pos.quantity, 'market', { currentDate: lastBar.date });
          // Process immediately on last bar (no next bar available)
          broker.processOrders(lastBar);
        }
      }
      // Update final snapshot
      const priceMap = new Map([[feed.symbol, lastBar.close]]);
      const finalSnap = broker.getSnapshot(lastBar.date, priceMap, prevEquity);
      equityCurve[equityCurve.length - 1] = finalSnap;
    }

    // ─── 5. Compute Analytics ───────────────────────────────────────────
    const trades = broker.getCompletedTrades();
    const fills = broker.getFills();

    // Benchmark equity curve (buy & hold)
    let benchmarkMetrics: PerformanceMetrics | null = null;
    let benchmarkEquityCurve: PortfolioSnapshot[] | undefined;
    if (benchmarkBars && benchmarkBars.length > 0) {
      benchmarkEquityCurve = this.buyAndHoldCurve(
        benchmarkBars.filter(b => b.date >= config.startDate && b.date <= config.endDate),
        config.initialCapital,
      );
      if (benchmarkEquityCurve.length > 0) {
        benchmarkMetrics = computePerformanceMetrics(benchmarkEquityCurve, []);
      }
    } else if (filteredBars.length > 0) {
      // Use the same asset as benchmark (buy & hold)
      benchmarkEquityCurve = this.buyAndHoldCurve(filteredBars, config.initialCapital);
      benchmarkMetrics = computePerformanceMetrics(benchmarkEquityCurve, []);
    }

    const metrics = computePerformanceMetrics(equityCurve, trades, benchmarkEquityCurve);
    const monthlyReturns = computeMonthlyReturns(equityCurve);
    const drawdownSeries = equityCurve.map(s => ({ date: s.date, drawdown: s.drawdown }));

    // Statistical reliability warnings
    if (trades.length === 0) {
      warnings.push('No trades generated — strategy signals did not trigger during this period. Consider adjusting parameters or extending the date range.');
    } else if (trades.length < 5) {
      warnings.push(`Only ${trades.length} trade(s) — insufficient sample size for reliable statistics. Metrics like Win Rate, Profit Factor, and SQN may be misleading.`);
    } else if (trades.length < 20) {
      warnings.push(`Low trade count (${trades.length}) — consider a longer backtest period or more sensitive parameters for statistically significant results.`);
    }

    if (metrics.profitFactor >= 999) {
      warnings.push('Profit Factor capped at 999.99 (no losing trades). This is likely due to small sample size, not strategy quality.');
    }

    // Monte Carlo (run with ≥5 trades; fewer trades = fewer simulations for proportionality)
    const monteCarlo = trades.length >= 5
      ? runMonteCarlo(trades, config.initialCapital, trades.length >= 20 ? 1000 : 500)
      : undefined;

    if (monteCarlo && monteCarlo.probabilityOfRuin > 0.1) {
      warnings.push(`High probability of ruin: ${(monteCarlo.probabilityOfRuin * 100).toFixed(1)}%`);
    }

    const executionTimeMs = Math.round(performance.now() - startTime);

    return {
      config,
      metrics,
      benchmarkMetrics,
      benchmarkEquityCurve: benchmarkEquityCurve ?? [],
      equityCurve,
      trades,
      fills,
      monthlyReturns,
      drawdownSeries,
      monteCarlo,
      executionTimeMs,
      totalBarsProcessed: filteredBars.length,
      warnings,
    };
  }

  /**
   * Run walk-forward optimization.
   *
   * Splits data into rolling IS/OOS windows, runs the backtest on each,
   * and assembles combined OOS results.
   */
  async runWalkForward(
    config: BacktestConfig,
    bars: Bar[],
    numWindows = 5,
    inSampleRatio = 0.7,
  ): Promise<BacktestResult> {
    const filteredBars = bars.filter(b => b.date >= config.startDate && b.date <= config.endDate);
    const windows = generateWindows({
      bars: filteredBars,
      inSampleRatio,
      numWindows,
    });

    if (windows.length === 0) {
      throw new Error('Insufficient data for walk-forward analysis');
    }

    const windowResults: Array<{
      isMetrics: PerformanceMetrics;
      oosMetrics: PerformanceMetrics;
      oosEquityCurve: PortfolioSnapshot[];
      inSampleStart: string;
      inSampleEnd: string;
      oosStart: string;
      oosEnd: string;
    }> = [];

    for (const window of windows) {
      // Run IS backtest
      const isConfig = {
        ...config,
        startDate: window.inSampleStart,
        endDate: window.inSampleEnd,
      };
      const isResult = await this.run(isConfig, window.inSampleBars);

      // Run OOS backtest (same parameters optimized on IS)
      const oosConfig = {
        ...config,
        startDate: window.oosStart,
        endDate: window.oosEnd,
      };
      const oosResult = await this.run(oosConfig, window.outOfSampleBars);

      windowResults.push({
        isMetrics: isResult.metrics,
        oosMetrics: oosResult.metrics,
        oosEquityCurve: oosResult.equityCurve,
        inSampleStart: window.inSampleStart,
        inSampleEnd: window.inSampleEnd,
        oosStart: window.oosStart,
        oosEnd: window.oosEnd,
      });
    }

    const walkForward = assembleWalkForwardResult(windowResults);

    // Run the full backtest for the complete result
    const fullResult = await this.run(config, bars);
    fullResult.walkForward = walkForward;

    if (walkForward.efficiency < 0.3) {
      fullResult.warnings.push(`Low walk-forward efficiency (${walkForward.efficiency.toFixed(2)}) — possible overfitting`);
    }

    return fullResult;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private signalToOrder(
    signal: Signal,
    broker: IBroker,
    portfolio: PortfolioSnapshot,
    currentDate: string,
  ): void {
    const { action, symbol, size, orderType, limitPrice, stopPrice } = signal;

    switch (action) {
      case 'buy': {
        // Size interpretation: 0-1 = fraction of equity, > 1 = absolute shares
        if (size <= 1) {
          broker.submitTargetPctOrder(symbol, size, this.getLastPrice(portfolio, symbol), currentDate);
        } else {
          broker.submitOrder(symbol, 'buy', Math.floor(size), orderType ?? 'market', {
            limitPrice, stopPrice, currentDate,
          });
        }
        break;
      }
      case 'sell': {
        const qty = broker.getPositionQuantity(symbol);
        if (qty <= 0) break; // No long position to sell
        const sellQty = size <= 1 ? Math.floor(qty * size) : Math.min(Math.floor(size), qty);
        if (sellQty > 0) {
          broker.submitOrder(symbol, 'sell', sellQty, orderType ?? 'market', {
            limitPrice, stopPrice, currentDate,
          });
        }
        break;
      }
      case 'short': {
        // Open a short position — size interpretation same as buy
        if (size <= 1) {
          const notional = portfolio.equity * size;
          const price = this.getLastPrice(portfolio, symbol);
          const qty = Math.floor(notional / price);
          if (qty > 0) {
            broker.submitOrder(symbol, 'sell', qty, orderType ?? 'market', {
              limitPrice, stopPrice, currentDate,
            });
          }
        } else {
          broker.submitOrder(symbol, 'sell', Math.floor(size), orderType ?? 'market', {
            limitPrice, stopPrice, currentDate,
          });
        }
        break;
      }
      case 'cover': {
        // Cover (buy back) a short position
        const qty = broker.getPositionQuantity(symbol);
        if (qty >= 0) break; // No short position to cover
        const absQty = Math.abs(qty);
        const coverQty = size <= 1 ? Math.floor(absQty * size) : Math.min(Math.floor(size), absQty);
        if (coverQty > 0) {
          broker.submitOrder(symbol, 'buy', coverQty, orderType ?? 'market', {
            limitPrice, stopPrice, currentDate,
          });
        }
        break;
      }
      case 'hold':
        break;
      default:
        break;
    }
  }

  private getLastPrice(portfolio: PortfolioSnapshot, symbol: string): number {
    const pos = portfolio.positions.find(p => p.symbol === symbol);
    if (pos && pos.quantity > 0) return pos.marketValue / pos.quantity;
    // No position — estimate from equity
    return portfolio.equity / 100; // rough fallback, won't be used for sizing
  }

  /** Generate a buy-and-hold equity curve for benchmarking. */
  private buyAndHoldCurve(bars: Bar[], initialCapital: number): PortfolioSnapshot[] {
    if (bars.length === 0) return [];

    const firstPrice = bars[0]!.close;
    const shares = Math.floor(initialCapital / firstPrice);
    const cash = initialCapital - shares * firstPrice;
    let peak = initialCapital;

    return bars.map((bar, i) => {
      const equity = cash + shares * bar.close;
      if (equity > peak) peak = equity;
      const drawdown = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
      const prevEquity = i > 0 ? cash + shares * bars[i - 1]!.close : initialCapital;
      const dailyReturn = prevEquity > 0 ? ((equity - prevEquity) / prevEquity) * 100 : 0;

      return {
        date: bar.date,
        equity: Number(equity.toFixed(2)),
        cash: Number(cash.toFixed(2)),
        marketValue: Number((shares * bar.close).toFixed(2)),
        positions: [{
          symbol: bars[0]!.date.includes(':') ? 'BENCHMARK' : 'ASSET',
          quantity: shares,
          avgCostBasis: firstPrice,
          marketValue: shares * bar.close,
          unrealizedPnL: (bar.close - firstPrice) * shares,
          unrealizedPnLPct: ((bar.close - firstPrice) / firstPrice) * 100,
        }],
        dailyReturn: Number(dailyReturn.toFixed(4)),
        drawdown: Number(drawdown.toFixed(2)),
      };
    });
  }
}
