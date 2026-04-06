/**
 * MACD Signal Crossover Strategy
 *
 *   - BUY when MACD line crosses above signal line (bullish momentum)
 *   - SELL when MACD line crosses below signal line (bearish momentum)
 *   - Optional: require histogram to confirm direction
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class MacdStrategy implements IStrategy {
  readonly name = 'MACD Signal';
  readonly description = 'Buy on MACD bullish crossover, sell on bearish crossover.';

  private fastPeriod = 12;
  private slowPeriod = 26;
  private signalPeriod = 9;
  private positionSize = 0.95;
  private prevMacdAboveSignal: boolean | null = null;

  init(params: StrategyParams): void {
    this.fastPeriod = Number(params.fastPeriod ?? 12);
    this.slowPeriod = Number(params.slowPeriod ?? 26);
    this.signalPeriod = Number(params.signalPeriod ?? 9);
    this.positionSize = Number(params.positionSize ?? 0.95);
    this.prevMacdAboveSignal = null;
  }

  warmup(): number {
    return this.slowPeriod + this.signalPeriod + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const result = feed.macd(this.fastPeriod, this.slowPeriod, this.signalPeriod);
    if (!result) return [];

    const macdAboveSignal = result.macd > result.signal;
    const signals: Signal[] = [];

    if (this.prevMacdAboveSignal != null) {
      const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);

      // Bullish crossover
      if (macdAboveSignal && !this.prevMacdAboveSignal && !hasPosition) {
        signals.push({
          action: 'buy',
          symbol: feed.symbol,
          size: this.positionSize,
          reason: `MACD bullish cross: MACD=${result.macd.toFixed(3)} > Signal=${result.signal.toFixed(3)}`,
        });
      }
      // Bearish crossover
      if (!macdAboveSignal && this.prevMacdAboveSignal && hasPosition) {
        signals.push({
          action: 'sell',
          symbol: feed.symbol,
          size: 1.0,
          reason: `MACD bearish cross: MACD=${result.macd.toFixed(3)} < Signal=${result.signal.toFixed(3)}`,
        });
      }
    }

    this.prevMacdAboveSignal = macdAboveSignal;
    return signals;
  }
}
