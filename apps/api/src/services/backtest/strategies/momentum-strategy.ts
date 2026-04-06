/**
 * Price Momentum Strategy
 *
 *   - BUY when N-day return exceeds entry threshold (positive momentum confirmed)
 *   - SELL when N-day return drops below exit threshold (momentum fades)
 *   - Uses a rate-of-change (ROC) approach for simplicity and robustness
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class MomentumStrategy implements IStrategy {
  readonly name = 'Price Momentum';
  readonly description = 'Trade in the direction of N-day price momentum.';

  private lookbackDays = 20;
  private entryThreshold = 0.05;
  private exitThreshold = -0.03;
  private positionSize = 0.95;

  init(params: StrategyParams): void {
    this.lookbackDays = Number(params.lookbackDays ?? 20);
    this.entryThreshold = Number(params.entryThreshold ?? 0.05);
    this.exitThreshold = Number(params.exitThreshold ?? -0.03);
    this.positionSize = Number(params.positionSize ?? 0.95);
  }

  warmup(): number {
    return this.lookbackDays + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const prices = feed.closes(this.lookbackDays + 1);
    if (prices.length < this.lookbackDays + 1) return [];

    const pastPrice = prices[0]!;
    const currentPrice = prices[prices.length - 1]!;
    if (pastPrice === 0) return [];

    const roc = (currentPrice - pastPrice) / pastPrice;
    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
    const signals: Signal[] = [];

    // Enter on strong positive momentum
    if (roc > this.entryThreshold && !hasPosition) {
      signals.push({
        action: 'buy',
        symbol: feed.symbol,
        size: this.positionSize,
        reason: `Momentum entry: ${this.lookbackDays}d ROC=${(roc * 100).toFixed(1)}% > ${(this.entryThreshold * 100).toFixed(1)}%`,
      });
    }

    // Exit on momentum reversal
    if (roc < this.exitThreshold && hasPosition) {
      signals.push({
        action: 'sell',
        symbol: feed.symbol,
        size: 1.0,
        reason: `Momentum exit: ${this.lookbackDays}d ROC=${(roc * 100).toFixed(1)}% < ${(this.exitThreshold * 100).toFixed(1)}%`,
      });
    }

    return signals;
  }
}
