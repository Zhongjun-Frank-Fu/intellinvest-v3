/**
 * Live Trading Engine
 *
 * Runs a strategy in real-time against live market data.
 * Uses the same IStrategy interface as backtesting, ensuring
 * strategy logic is identical between backtest and live modes.
 *
 * Architecture:
 *   - LiveClock determines when to run (market hours only)
 *   - LiveDataFeed provides real-time bars + indicators
 *   - AlpacaBroker executes orders against the real market
 *   - Strategy.next() generates signals exactly as in backtest
 */

import type {
  IStrategy,
  IBroker,
  IClock,
  Signal,
  PortfolioSnapshot,
} from '../types.js';
import type { LiveDataFeed } from './live-data-feed.js';

export type LiveInterval = '1min' | '5min' | '15min' | '1hour' | '1day';

export interface LiveEngineConfig {
  /** Trading interval — how often to check for signals. */
  interval: LiveInterval;
  /** Maximum positions allowed. */
  maxPositions?: number;
  /** Stop engine if daily loss exceeds this % (e.g. 5 = 5%). */
  maxDailyLoss?: number;
  /** Dry run mode — generate signals but don't submit orders. */
  dryRun?: boolean;
}

export interface LiveEngineStatus {
  running: boolean;
  startedAt: string | null;
  tickCount: number;
  lastTickAt: string | null;
  signalsGenerated: number;
  ordersSubmitted: number;
  errors: string[];
}

/**
 * Live trading engine that bridges strategy logic to real market execution.
 *
 * Usage:
 *   const engine = new LiveEngine(strategy, broker, dataFeed, clock, config);
 *   engine.start();      // Begin trading loop
 *   engine.stop();       // Stop gracefully
 *   engine.getStatus();  // Check engine state
 */
export class LiveEngine {
  private readonly strategy: IStrategy;
  private readonly broker: IBroker;
  private readonly dataFeed: LiveDataFeed;
  private readonly clock: IClock;
  private readonly config: LiveEngineConfig;

  private running = false;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private startedAt: string | null = null;
  private tickCount = 0;
  private signalsGenerated = 0;
  private ordersSubmitted = 0;
  private errors: string[] = [];

  constructor(
    strategy: IStrategy,
    broker: IBroker,
    dataFeed: LiveDataFeed,
    clock: IClock,
    config: LiveEngineConfig,
  ) {
    this.strategy = strategy;
    this.broker = broker;
    this.dataFeed = dataFeed;
    this.clock = clock;
    this.config = config;
  }

  /** Start the live trading loop. */
  start(): void {
    if (this.running) return;

    this.running = true;
    this.startedAt = new Date().toISOString();
    this.errors = [];

    const intervalMs = this.intervalToMs(this.config.interval);
    this.intervalId = setInterval(() => {
      void this.tick();
    }, intervalMs);

    // Run first tick immediately
    void this.tick();
  }

  /** Stop the live trading loop gracefully. */
  stop(): void {
    this.running = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /** Get current engine status. */
  getStatus(): LiveEngineStatus {
    return {
      running: this.running,
      startedAt: this.startedAt,
      tickCount: this.tickCount,
      lastTickAt: this.tickCount > 0 ? new Date().toISOString() : null,
      signalsGenerated: this.signalsGenerated,
      ordersSubmitted: this.ordersSubmitted,
      errors: [...this.errors],
    };
  }

  /**
   * Execute one tick: check market, generate signals, submit orders.
   * Can be called manually for testing or from the interval loop.
   */
  async tick(): Promise<Signal[]> {
    try {
      this.tickCount++;

      // Only trade during market hours
      if (!this.clock.isMarketOpen()) {
        return [];
      }

      // Get current portfolio state
      const priceMap = new Map<string, number>();
      priceMap.set(this.dataFeed.symbol, this.dataFeed.current().close);

      const snapshot: PortfolioSnapshot = this.broker.getSnapshot(
        new Date().toISOString().slice(0, 10),
        priceMap,
        this.broker.getEquity(priceMap),
      );

      // Daily loss check
      if (this.config.maxDailyLoss && snapshot.dailyReturn < -this.config.maxDailyLoss) {
        this.errors.push(`Daily loss limit reached: ${snapshot.dailyReturn.toFixed(2)}%`);
        this.stop();
        return [];
      }

      // Generate signals from strategy
      const signals = this.strategy.next(this.dataFeed, snapshot);
      this.signalsGenerated += signals.length;

      if (this.config.dryRun) {
        return signals;
      }

      // Submit orders for actionable signals
      for (const signal of signals) {
        if (signal.action === 'hold') continue;

        const order = this.signalToOrder(signal, snapshot);
        if (order) {
          this.ordersSubmitted++;
        }
      }

      return signals;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.errors.push(`Tick ${this.tickCount} error: ${msg}`);
      return [];
    }
  }

  private signalToOrder(signal: Signal, portfolio: PortfolioSnapshot) {
    const { action, symbol, size, orderType, limitPrice, stopPrice } = signal;
    const currentDate = new Date().toISOString().slice(0, 10);

    switch (action) {
      case 'buy': {
        if (size <= 1) {
          const price = portfolio.positions.find(p => p.symbol === symbol)?.avgCostBasis ?? portfolio.equity / 100;
          return this.broker.submitTargetPctOrder(symbol, size, price, currentDate);
        }
        return this.broker.submitOrder(symbol, 'buy', Math.floor(size), orderType ?? 'market', {
          limitPrice, stopPrice, currentDate,
        });
      }
      case 'sell': {
        const qty = this.broker.getPositionQuantity(symbol);
        if (qty <= 0) return null;
        const sellQty = size <= 1 ? Math.floor(qty * size) : Math.min(Math.floor(size), qty);
        if (sellQty <= 0) return null;
        return this.broker.submitOrder(symbol, 'sell', sellQty, orderType ?? 'market', {
          limitPrice, stopPrice, currentDate,
        });
      }
      case 'short': {
        const price = portfolio.equity / 100;
        const notional = portfolio.equity * (size <= 1 ? size : size * price / portfolio.equity);
        const qty = Math.floor(notional / price);
        if (qty <= 0) return null;
        return this.broker.submitOrder(symbol, 'sell', qty, orderType ?? 'market', {
          limitPrice, stopPrice, currentDate,
        });
      }
      case 'cover': {
        const qty = this.broker.getPositionQuantity(symbol);
        if (qty >= 0) return null;
        const coverQty = size <= 1 ? Math.floor(Math.abs(qty) * size) : Math.min(Math.floor(size), Math.abs(qty));
        if (coverQty <= 0) return null;
        return this.broker.submitOrder(symbol, 'buy', coverQty, orderType ?? 'market', {
          limitPrice, stopPrice, currentDate,
        });
      }
      case 'hold':
        return null;
    }
  }

  private intervalToMs(interval: LiveInterval): number {
    switch (interval) {
      case '1min': return 60_000;
      case '5min': return 300_000;
      case '15min': return 900_000;
      case '1hour': return 3_600_000;
      case '1day': return 86_400_000;
    }
  }
}
