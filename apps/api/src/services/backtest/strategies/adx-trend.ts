/**
 * ADX Trend Filter Strategy
 *
 * Uses ADX to confirm trend strength, EMA direction to determine side:
 *   - BUY when ADX > threshold AND EMA(fast) > EMA(slow) (strong uptrend)
 *   - SELL when ADX > threshold AND EMA(fast) < EMA(slow) (strong downtrend)
 *   - EXIT when ADX drops below threshold (no trend)
 *
 * Parameters: adxPeriod (14), adxThreshold (25), fastEma (12), slowEma (26)
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class AdxTrendStrategy implements IStrategy {
  readonly name = 'ADX Trend Filter';
  readonly description = 'Trade with the trend when ADX confirms strength.';

  private adxPeriod = 14;
  private adxThreshold = 25;
  private fastEma = 12;
  private slowEma = 26;
  private positionSize = 0.95;

  init(params: StrategyParams): void {
    this.adxPeriod = Number(params.adxPeriod ?? 14);
    this.adxThreshold = Number(params.adxThreshold ?? 25);
    this.fastEma = Number(params.fastEma ?? 12);
    this.slowEma = Number(params.slowEma ?? 26);
    this.positionSize = Number(params.positionSize ?? 0.95);
  }

  warmup(): number {
    return Math.max(this.adxPeriod * 2, this.slowEma) + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const adxVal = feed.adx(this.adxPeriod);
    const fastVal = feed.ema(this.fastEma);
    const slowVal = feed.ema(this.slowEma);
    if (adxVal == null || fastVal == null || slowVal == null) return [];

    const signals: Signal[] = [];
    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
    const strongTrend = adxVal > this.adxThreshold;
    const bullish = fastVal > slowVal;

    if (strongTrend && bullish && !hasPosition) {
      signals.push({
        action: 'buy',
        symbol: feed.symbol,
        size: this.positionSize,
        reason: `ADX=${adxVal.toFixed(1)} > ${this.adxThreshold}, EMA(${this.fastEma})=${fastVal.toFixed(2)} > EMA(${this.slowEma})=${slowVal.toFixed(2)}`,
      });
    }

    if (hasPosition && (!strongTrend || !bullish)) {
      signals.push({
        action: 'sell',
        symbol: feed.symbol,
        size: 1.0,
        reason: strongTrend
          ? `Trend reversal: EMA(${this.fastEma}) < EMA(${this.slowEma})`
          : `Weak trend: ADX=${adxVal.toFixed(1)} < ${this.adxThreshold}`,
      });
    }

    return signals;
  }
}
