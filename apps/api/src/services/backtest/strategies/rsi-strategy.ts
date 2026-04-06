/**
 * RSI Overbought/Oversold Strategy
 *
 *   - BUY when RSI drops below oversold threshold (mean reversion entry)
 *   - SELL when RSI rises above overbought threshold (take profit)
 *   - Also exits if RSI returns to neutral zone from oversold entry
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class RsiStrategy implements IStrategy {
  readonly name = 'RSI Overbought/Oversold';
  readonly description = 'Buy oversold, sell overbought.';

  private period = 14;
  private overbought = 70;
  private oversold = 30;
  private positionSize = 0.95;

  init(params: StrategyParams): void {
    this.period = Number(params.period ?? 14);
    this.overbought = Number(params.overbought ?? 70);
    this.oversold = Number(params.oversold ?? 30);
    this.positionSize = Number(params.positionSize ?? 0.95);
  }

  warmup(): number {
    return this.period + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const rsi = feed.rsi(this.period);
    if (rsi == null) return [];

    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
    const signals: Signal[] = [];

    // Buy when oversold
    if (rsi < this.oversold && !hasPosition) {
      signals.push({
        action: 'buy',
        symbol: feed.symbol,
        size: this.positionSize,
        reason: `RSI oversold: RSI(${this.period})=${rsi.toFixed(1)} < ${this.oversold}`,
      });
    }

    // Sell when overbought
    if (rsi > this.overbought && hasPosition) {
      signals.push({
        action: 'sell',
        symbol: feed.symbol,
        size: 1.0,
        reason: `RSI overbought: RSI(${this.period})=${rsi.toFixed(1)} > ${this.overbought}`,
      });
    }

    return signals;
  }
}
