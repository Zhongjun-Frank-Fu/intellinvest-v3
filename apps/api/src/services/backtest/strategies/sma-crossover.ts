/**
 * SMA Crossover Strategy
 *
 * Classic dual moving average crossover:
 *   - BUY when fast SMA crosses above slow SMA (golden cross)
 *   - SELL when fast SMA crosses below slow SMA (death cross)
 *
 * Parameters: fastPeriod (default 10), slowPeriod (default 30)
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class SmaCrossoverStrategy implements IStrategy {
  readonly name = 'SMA Crossover';
  readonly description = 'Buy on golden cross, sell on death cross.';

  private fastPeriod = 10;
  private slowPeriod = 30;
  private positionSize = 0.95;
  private prevFastAboveSlow: boolean | null = null;

  init(params: StrategyParams): void {
    this.fastPeriod = Number(params.fastPeriod ?? 10);
    this.slowPeriod = Number(params.slowPeriod ?? 30);
    this.positionSize = Number(params.positionSize ?? 0.95);
    this.prevFastAboveSlow = null;
  }

  warmup(): number {
    return this.slowPeriod + 1;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const fast = feed.sma(this.fastPeriod);
    const slow = feed.sma(this.slowPeriod);
    if (fast == null || slow == null) return [];

    const fastAboveSlow = fast > slow;
    const signals: Signal[] = [];

    if (this.prevFastAboveSlow != null) {
      // Golden cross: fast crosses above slow
      if (fastAboveSlow && !this.prevFastAboveSlow) {
        const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
        if (!hasPosition) {
          signals.push({
            action: 'buy',
            symbol: feed.symbol,
            size: this.positionSize,
            reason: `Golden cross: SMA(${this.fastPeriod})=${fast.toFixed(2)} > SMA(${this.slowPeriod})=${slow.toFixed(2)}`,
          });
        }
      }
      // Death cross: fast crosses below slow
      if (!fastAboveSlow && this.prevFastAboveSlow) {
        const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
        if (hasPosition) {
          signals.push({
            action: 'sell',
            symbol: feed.symbol,
            size: 1.0, // sell all
            reason: `Death cross: SMA(${this.fastPeriod})=${fast.toFixed(2)} < SMA(${this.slowPeriod})=${slow.toFixed(2)}`,
          });
        }
      }
    }

    this.prevFastAboveSlow = fastAboveSlow;
    return signals;
  }
}
