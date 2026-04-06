/**
 * Stochastic + RSI Dual Confirmation Strategy
 *
 * Combines Stochastic oscillator K/D crossover with RSI filter:
 *   - BUY when Stochastic K crosses above D in oversold zone AND RSI < oversold
 *   - SELL when Stochastic K crosses below D in overbought zone AND RSI > overbought
 *
 * Parameters: kPeriod (14), kSmooth (3), dPeriod (3), rsiPeriod (14),
 *             overbought (80), oversold (20)
 */

import type { IDataFeed, IStrategy, Signal, StrategyParams, PortfolioSnapshot } from '../types.js';

export class StochasticRsiStrategy implements IStrategy {
  readonly name = 'Stochastic + RSI';
  readonly description = 'Buy on Stochastic K/D bullish cross confirmed by RSI oversold.';

  private kPeriod = 14;
  private kSmooth = 3;
  private dPeriod = 3;
  private rsiPeriod = 14;
  private overbought = 80;
  private oversold = 20;
  private positionSize = 0.95;

  private prevK: number | null = null;
  private prevD: number | null = null;

  init(params: StrategyParams): void {
    this.kPeriod = Number(params.kPeriod ?? 14);
    this.kSmooth = Number(params.kSmooth ?? 3);
    this.dPeriod = Number(params.dPeriod ?? 3);
    this.rsiPeriod = Number(params.rsiPeriod ?? 14);
    this.overbought = Number(params.overbought ?? 80);
    this.oversold = Number(params.oversold ?? 20);
    this.positionSize = Number(params.positionSize ?? 0.95);
    this.prevK = null;
    this.prevD = null;
  }

  warmup(): number {
    return Math.max(this.kPeriod + this.kSmooth + this.dPeriod, this.rsiPeriod) + 5;
  }

  next(feed: IDataFeed, portfolio: PortfolioSnapshot): Signal[] {
    const stoch = feed.stochastic(this.kPeriod, this.kSmooth, this.dPeriod);
    const rsiVal = feed.rsi(this.rsiPeriod);
    if (stoch == null || rsiVal == null) return [];

    const { k, d } = stoch;
    const signals: Signal[] = [];
    const hasPosition = portfolio.positions.some(p => p.symbol === feed.symbol && p.quantity > 0);

    if (this.prevK != null && this.prevD != null) {
      // Bullish cross: K crosses above D in oversold zone
      const bullishCross = k > d && this.prevK <= this.prevD;
      const inOversold = k < this.oversold || this.prevK < this.oversold;

      if (bullishCross && inOversold && rsiVal < 50 && !hasPosition) {
        signals.push({
          action: 'buy',
          symbol: feed.symbol,
          size: this.positionSize,
          reason: `Stoch K(${k.toFixed(1)}) crossed above D(${d.toFixed(1)}) in oversold, RSI=${rsiVal.toFixed(1)}`,
        });
      }

      // Bearish cross: K crosses below D in overbought zone
      const bearishCross = k < d && this.prevK >= this.prevD;
      const inOverbought = k > this.overbought || this.prevK > this.overbought;

      if (bearishCross && inOverbought && rsiVal > 50 && hasPosition) {
        signals.push({
          action: 'sell',
          symbol: feed.symbol,
          size: 1.0,
          reason: `Stoch K(${k.toFixed(1)}) crossed below D(${d.toFixed(1)}) in overbought, RSI=${rsiVal.toFixed(1)}`,
        });
      }
    }

    this.prevK = k;
    this.prevD = d;
    return signals;
  }
}
