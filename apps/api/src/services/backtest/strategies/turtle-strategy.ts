/**
 * Turtle Trading Strategy
 *
 * The legendary trend-following system used by Richard Dennis's Turtles:
 *
 *   - ENTRY: Buy when price makes a new N-day high (Donchian channel breakout)
 *   - EXIT: Sell when price makes a new M-day low (where M < N)
 *   - POSITION SIZING: Based on ATR — risk a fixed % of equity per trade
 *     Unit size = (equity * risk%) / (ATR * atrMultiplier)
 *   - STOP LOSS: ATR-based trailing stop (entry - atrMultiplier * ATR)
 *
 * This implementation uses the "System 1" entry (20-day breakout)
 * and 10-day exit rule.
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot, Fill } from '../types.js';

export class TurtleStrategy implements IStrategy {
  readonly name = 'Turtle Breakout';
  readonly description = 'Donchian channel breakout with ATR-based sizing and stops.';

  private entryPeriod = 20;
  private exitPeriod = 10;
  private atrPeriod = 20;
  private riskPerTrade = 0.01;       // 1% of equity
  private atrStopMultiplier = 2.0;

  private entryPrice = 0;
  private stopPrice = 0;

  init(params: StrategyParams): void {
    this.entryPeriod = Number(params.entryPeriod ?? 20);
    this.exitPeriod = Number(params.exitPeriod ?? 10);
    this.atrPeriod = Number(params.atrPeriod ?? 20);
    this.riskPerTrade = Number(params.riskPerTrade ?? 0.01);
    this.atrStopMultiplier = Number(params.atrStopMultiplier ?? 2.0);
    this.entryPrice = 0;
    this.stopPrice = 0;
  }

  warmup(): number {
    return Math.max(this.entryPeriod, this.atrPeriod) + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const atr = feed.atr(this.atrPeriod);
    if (atr == null || atr === 0) return [];

    const currentPrice = feed.current().close;
    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);
    const signals: Signal[] = [];

    if (!hasPosition) {
      // Donchian channel entry: new N-day high
      const entryBars = feed.lookback(this.entryPeriod + 1);
      if (entryBars.length > this.entryPeriod) {
        const pastHighs = entryBars.slice(0, entryBars.length - 1).map(b => b.high);
        const donchianHigh = Math.max(...pastHighs);

        if (currentPrice > donchianHigh) {
          // ATR-based position sizing: risk% of equity / (ATR * multiplier)
          const riskDollars = portfolio.equity * this.riskPerTrade;
          const dollarRiskPerShare = atr * this.atrStopMultiplier;
          const unitSize = Math.floor(riskDollars / dollarRiskPerShare);

          if (unitSize > 0) {
            // Express as fraction of equity
            const positionValue = unitSize * currentPrice;
            const sizeFraction = Math.min(positionValue / portfolio.equity, 0.95);

            this.entryPrice = currentPrice;
            this.stopPrice = currentPrice - this.atrStopMultiplier * atr;

            signals.push({
              action: 'buy',
              symbol: feed.symbol,
              size: sizeFraction,
              reason: `Turtle entry: ${this.entryPeriod}d high breakout at ${currentPrice.toFixed(2)} > ${donchianHigh.toFixed(2)}, ATR=${atr.toFixed(2)}, units=${unitSize}`,
            });
          }
        }
      }
    } else {
      // Update trailing stop with ATR
      const newStop = currentPrice - this.atrStopMultiplier * atr;
      if (newStop > this.stopPrice) {
        this.stopPrice = newStop;
      }

      // Donchian channel exit: new M-day low
      const exitBars = feed.lookback(this.exitPeriod + 1);
      if (exitBars.length > this.exitPeriod) {
        const pastLows = exitBars.slice(0, exitBars.length - 1).map(b => b.low);
        const donchianLow = Math.min(...pastLows);

        if (currentPrice < donchianLow || currentPrice < this.stopPrice) {
          const reason = currentPrice < this.stopPrice
            ? `Turtle ATR stop: price=${currentPrice.toFixed(2)} < stop=${this.stopPrice.toFixed(2)}`
            : `Turtle exit: ${this.exitPeriod}d low at ${currentPrice.toFixed(2)} < ${donchianLow.toFixed(2)}`;

          signals.push({
            action: 'sell',
            symbol: feed.symbol,
            size: 1.0,
            reason,
          });
          this.entryPrice = 0;
          this.stopPrice = 0;
        }
      }
    }

    return signals;
  }

  onFill(fill: Fill): void {
    if (fill.side === 'buy') {
      this.entryPrice = fill.price;
    }
  }
}
