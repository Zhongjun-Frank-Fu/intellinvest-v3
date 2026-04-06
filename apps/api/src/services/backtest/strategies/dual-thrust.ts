/**
 * Dual Thrust Breakout Strategy
 *
 * Originally developed by Michael Chalek. Uses the N-day high-low range
 * to calculate dynamic upper/lower breakout thresholds.
 *
 *   - Range = max(HH - LC, HC - LL) over N days
 *   - Upper = Open + K_up * Range
 *   - Lower = Open - K_down * Range
 *   - BUY when price breaks above Upper
 *   - SELL when price breaks below Lower (or trailing stop)
 *
 * Asymmetric K values allow different sensitivity for entries and exits.
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class DualThrustStrategy implements IStrategy {
  readonly name = 'Dual Thrust Breakout';
  readonly description = 'Range-based breakout with asymmetric K factors.';

  private lookbackDays = 4;
  private kUp = 0.7;
  private kDown = 0.7;
  private trailingStopPct = 0.03;
  private positionSize = 0.95;

  private highWaterMark = 0;

  init(params: StrategyParams): void {
    this.lookbackDays = Number(params.lookbackDays ?? 4);
    this.kUp = Number(params.kUp ?? 0.7);
    this.kDown = Number(params.kDown ?? 0.7);
    this.trailingStopPct = Number(params.trailingStopPct ?? 0.03);
    this.positionSize = Number(params.positionSize ?? 0.95);
    this.highWaterMark = 0;
  }

  warmup(): number {
    return this.lookbackDays + 2;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const bars = feed.lookback(this.lookbackDays + 1);
    if (bars.length < this.lookbackDays + 1) return [];

    // Calculate range from past N bars (excluding current)
    const pastBars = bars.slice(0, bars.length - 1);
    const hh = Math.max(...pastBars.map(b => b.high));
    const ll = Math.min(...pastBars.map(b => b.low));
    const hc = Math.max(...pastBars.map(b => b.close));
    const lc = Math.min(...pastBars.map(b => b.close));

    const range = Math.max(hh - lc, hc - ll);

    const currentBar = feed.current();
    const todayOpen = currentBar.open;
    const upperThreshold = todayOpen + this.kUp * range;
    const lowerThreshold = todayOpen - this.kDown * range;

    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
    const signals: Signal[] = [];

    if (!hasPosition) {
      // Breakout entry: price closes above upper threshold
      if (currentBar.close > upperThreshold) {
        this.highWaterMark = currentBar.close;
        signals.push({
          action: 'buy',
          symbol: feed.symbol,
          size: this.positionSize,
          reason: `Dual Thrust breakout: close=${currentBar.close.toFixed(2)} > upper=${upperThreshold.toFixed(2)} (range=${range.toFixed(2)})`,
        });
      }
    } else {
      // Update trailing stop
      if (currentBar.close > this.highWaterMark) {
        this.highWaterMark = currentBar.close;
      }
      const stopLevel = this.highWaterMark * (1 - this.trailingStopPct);

      // Exit on trailing stop or lower threshold breach
      if (currentBar.close < stopLevel || currentBar.close < lowerThreshold) {
        const reason = currentBar.close < stopLevel
          ? `Trailing stop: close=${currentBar.close.toFixed(2)} < stop=${stopLevel.toFixed(2)}`
          : `Lower breach: close=${currentBar.close.toFixed(2)} < lower=${lowerThreshold.toFixed(2)}`;
        signals.push({
          action: 'sell',
          symbol: feed.symbol,
          size: 1.0,
          reason,
        });
        this.highWaterMark = 0;
      }
    }

    return signals;
  }
}
