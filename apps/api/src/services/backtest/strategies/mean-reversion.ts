/**
 * Mean Reversion (Z-Score) Strategy
 *
 *   - BUY when price Z-score drops below entry threshold (statistically cheap)
 *   - SELL when Z-score reverts to exit threshold (profit target or mean)
 *   - Z-score = (price - SMA) / StdDev over lookback window
 *
 * Works best in range-bound, mean-reverting markets.
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class MeanReversionStrategy implements IStrategy {
  readonly name = 'Mean Reversion (Z-Score)';
  readonly description = 'Buy when Z-score indicates oversold; sell on reversion.';

  private lookbackDays = 20;
  private entryZ = -2.0;
  private exitZ = 0.0;
  private positionSize = 0.95;

  init(params: StrategyParams): void {
    this.lookbackDays = Number(params.lookbackDays ?? 20);
    this.entryZ = Number(params.entryZ ?? -2.0);
    this.exitZ = Number(params.exitZ ?? 0.0);
    this.positionSize = Number(params.positionSize ?? 0.95);
  }

  warmup(): number {
    return this.lookbackDays + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const prices = feed.closes(this.lookbackDays);
    if (prices.length < this.lookbackDays) return [];

    const mean = prices.reduce((s, v) => s + v, 0) / prices.length;
    const variance = prices.reduce((s, v) => s + (v - mean) ** 2, 0) / prices.length;
    const std = Math.sqrt(variance);
    if (std === 0) return [];

    const currentPrice = feed.current().close;
    const zScore = (currentPrice - mean) / std;

    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
    const signals: Signal[] = [];

    // Enter when price is statistically cheap
    if (zScore < this.entryZ && !hasPosition) {
      signals.push({
        action: 'buy',
        symbol: feed.symbol,
        size: this.positionSize,
        reason: `Mean reversion entry: Z=${zScore.toFixed(2)} < ${this.entryZ} (price=${currentPrice.toFixed(2)}, SMA=${mean.toFixed(2)})`,
      });
    }

    // Exit when price reverts to mean (or above)
    if (zScore > this.exitZ && hasPosition) {
      signals.push({
        action: 'sell',
        symbol: feed.symbol,
        size: 1.0,
        reason: `Mean reversion exit: Z=${zScore.toFixed(2)} > ${this.exitZ}`,
      });
    }

    return signals;
  }
}
