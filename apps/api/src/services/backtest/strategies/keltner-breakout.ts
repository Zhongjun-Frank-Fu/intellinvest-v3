/**
 * Keltner Channel Breakout Strategy
 *
 * Uses Keltner Channels (EMA ± ATR * multiplier) for breakout signals:
 *   - BUY when price closes above upper channel (upside breakout)
 *   - SELL when price closes below middle channel (mean reversion exit)
 *
 * Parameters: emaPeriod (20), atrPeriod (10), atrMult (1.5)
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class KeltnerBreakoutStrategy implements IStrategy {
  readonly name = 'Keltner Channel Breakout';
  readonly description = 'Buy on upper Keltner channel breakout, exit at middle band.';

  private emaPeriod = 20;
  private atrPeriod = 10;
  private atrMult = 1.5;
  private positionSize = 0.95;

  init(params: StrategyParams): void {
    this.emaPeriod = Number(params.emaPeriod ?? 20);
    this.atrPeriod = Number(params.atrPeriod ?? 10);
    this.atrMult = Number(params.atrMult ?? 1.5);
    this.positionSize = Number(params.positionSize ?? 0.95);
  }

  warmup(): number {
    return Math.max(this.emaPeriod, this.atrPeriod) + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const kc = feed.keltnerChannels(this.emaPeriod, this.atrPeriod, this.atrMult);
    if (kc == null) return [];

    const price = feed.current().close;
    const signals: Signal[] = [];
    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);

    // Buy: price breaks above upper channel
    if (price > kc.upper && !hasPosition) {
      signals.push({
        action: 'buy',
        symbol: feed.symbol,
        size: this.positionSize,
        reason: `Keltner breakout: close ${price.toFixed(2)} > upper ${kc.upper.toFixed(2)}`,
      });
    }

    // Sell: price falls below middle channel (mean reversion)
    if (price < kc.middle && hasPosition) {
      signals.push({
        action: 'sell',
        symbol: feed.symbol,
        size: 1.0,
        reason: `Keltner exit: close ${price.toFixed(2)} < middle ${kc.middle.toFixed(2)}`,
      });
    }

    return signals;
  }
}
