/**
 * Backtest Component Factory
 *
 * Creates broker, data feed, and clock instances from configuration.
 * Centralizes component creation for both single-asset and multi-asset engines.
 */

import type { BacktestConfig, Bar, IBroker, IDataFeed, IClock } from './types.js';
import { DataFeed } from './data-feed.js';
import { SimulatedBroker } from './broker.js';

/** Create a broker from backtest configuration. */
export function createBroker(config: BacktestConfig): IBroker {
  return new SimulatedBroker({
    initialCapital: config.initialCapital,
    slippage: config.slippage,
    commission: config.commission,
    maxPositionSize: config.maxPositionSize,
    maxOpenPositions: config.maxOpenPositions,
  });
}

/** Create a single-symbol data feed. */
export function createDataFeed(symbol: string, bars: Bar[]): IDataFeed {
  return new DataFeed(symbol, bars);
}

/** Backtest clock — returns dates from the bar sequence. */
export class BacktestClock implements IClock {
  private currentDate: Date;

  constructor(startDate: string) {
    this.currentDate = new Date(startDate);
  }

  setDate(date: string): void {
    this.currentDate = new Date(date);
  }

  now(): Date {
    return new Date(this.currentDate);
  }

  isMarketOpen(): boolean {
    // In backtest, market is always "open" during bar processing
    return true;
  }
}
