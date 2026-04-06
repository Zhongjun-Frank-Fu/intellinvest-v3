/**
 * Bollinger Band Strategy
 *
 * Two modes:
 *   - Reversion: BUY at lower band, SELL at upper band (range-bound markets)
 *   - Breakout: BUY when price breaks above upper band, SELL when drops below middle
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class BollingerStrategy implements IStrategy {
  readonly name = 'Bollinger Bands';
  readonly description = 'Trade Bollinger Band extremes (reversion or breakout mode).';

  private period = 20;
  private stdDev = 2.0;
  private mode: 'reversion' | 'breakout' = 'reversion';
  private positionSize = 0.95;

  init(params: StrategyParams): void {
    this.period = Number(params.period ?? 20);
    this.stdDev = Number(params.stdDev ?? 2.0);
    this.mode = (params.mode === 'breakout') ? 'breakout' : 'reversion';
    this.positionSize = Number(params.positionSize ?? 0.95);
  }

  warmup(): number {
    return this.period + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const bb = feed.bollinger(this.period, this.stdDev);
    if (!bb) return [];

    const price = feed.current().close;
    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
    const signals: Signal[] = [];

    if (this.mode === 'reversion') {
      // Buy at lower band (oversold)
      if (price <= bb.lower && !hasPosition) {
        signals.push({
          action: 'buy',
          symbol: feed.symbol,
          size: this.positionSize,
          reason: `BB reversion buy: price=${price.toFixed(2)} ≤ lower=${bb.lower.toFixed(2)}`,
        });
      }
      // Sell at upper band (overbought) or middle band (target)
      if (price >= bb.upper && hasPosition) {
        signals.push({
          action: 'sell',
          symbol: feed.symbol,
          size: 1.0,
          reason: `BB reversion sell: price=${price.toFixed(2)} ≥ upper=${bb.upper.toFixed(2)}`,
        });
      }
    } else {
      // Breakout mode: buy when price breaks above upper band
      if (price > bb.upper && !hasPosition) {
        signals.push({
          action: 'buy',
          symbol: feed.symbol,
          size: this.positionSize,
          reason: `BB breakout buy: price=${price.toFixed(2)} > upper=${bb.upper.toFixed(2)}`,
        });
      }
      // Exit when price drops below middle band
      if (price < bb.middle && hasPosition) {
        signals.push({
          action: 'sell',
          symbol: feed.symbol,
          size: 1.0,
          reason: `BB breakout exit: price=${price.toFixed(2)} < middle=${bb.middle.toFixed(2)}`,
        });
      }
    }

    return signals;
  }
}
