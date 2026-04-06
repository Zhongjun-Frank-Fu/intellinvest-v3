/**
 * Point-in-Time Data Feed
 *
 * Prevents look-ahead bias by design: at any point, only bars[0..currentIndex]
 * are accessible. Technical indicators are computed via the IndicatorCache
 * (streaming, cached, BigNumber-precision via `trading-signals`).
 *
 * Inspired by Zipline's BarData and Backtrader's Lines system.
 */

import type { Bar, IDataFeed } from './types.js';
import { IndicatorCache } from './indicators.js';

export class DataFeed implements IDataFeed {
  readonly symbol: string;
  readonly bars: readonly Bar[];
  readonly length: number;

  private _index: number = 0;
  private readonly indicators: IndicatorCache;

  constructor(symbol: string, bars: Bar[]) {
    this.symbol = symbol;
    this.bars = Object.freeze([...bars]);
    this.length = bars.length;
    this.indicators = new IndicatorCache(bars);
  }

  get currentIndex(): number {
    return this._index;
  }

  current(): Bar {
    return this.bars[this._index]!;
  }

  advance(): boolean {
    if (this._index >= this.length - 1) return false;
    this._index++;
    return true;
  }

  reset(): void {
    this._index = 0;
    this.indicators.clear();
  }

  /** Seek to a specific index. Used internally by the engine. */
  seekTo(index: number): void {
    this._index = Math.max(0, Math.min(index, this.length - 1));
  }

  lookback(n: number): Bar[] {
    const start = Math.max(0, this._index - n + 1);
    return this.bars.slice(start, this._index + 1) as Bar[];
  }

  closes(n: number): number[] {
    return this.lookback(n).map(b => b.close);
  }

  // ─── Core Indicators (delegated to IndicatorCache) ─────────────────

  sma(period: number): number | null {
    return this.indicators.sma(period, this._index);
  }

  ema(period: number): number | null {
    return this.indicators.ema(period, this._index);
  }

  rsi(period: number): number | null {
    return this.indicators.rsi(period, this._index);
  }

  macd(fast = 12, slow = 26, signalPeriod = 9): { macd: number; signal: number; histogram: number } | null {
    return this.indicators.macd(fast, slow, signalPeriod, this._index);
  }

  bollinger(period = 20, mult = 2): { upper: number; middle: number; lower: number } | null {
    return this.indicators.bollinger(period, mult, this._index);
  }

  atr(period: number): number | null {
    return this.indicators.atr(period, this._index);
  }

  // ─── Extended Indicators (Phase 1) ─────────────────────────────────

  dema(period: number): number | null {
    return this.indicators.dema(period, this._index);
  }

  vwap(): number | null {
    return this.indicators.vwap(this._index);
  }

  stochastic(kPeriod = 14, kSmooth = 3, dPeriod = 3): { k: number; d: number } | null {
    return this.indicators.stochastic(kPeriod, kSmooth, dPeriod, this._index);
  }

  adx(period = 14): number | null {
    return this.indicators.adx(period, this._index);
  }

  williamsR(period = 14): number | null {
    return this.indicators.williamsR(period, this._index);
  }

  cci(period = 20): number | null {
    return this.indicators.cci(period, this._index);
  }

  obv(): number | null {
    return this.indicators.obv(this._index);
  }

  parabolicSAR(step = 0.02, max = 0.2): { sar: number; trend: 'up' | 'down' } | null {
    return this.indicators.parabolicSAR(step, max, this._index);
  }

  ichimoku(tenkanPeriod = 9, kijunPeriod = 26, senkouBPeriod = 52): {
    tenkan: number; kijun: number; senkouA: number; senkouB: number; chikou: number;
  } | null {
    return this.indicators.ichimoku(tenkanPeriod, kijunPeriod, senkouBPeriod, this._index);
  }

  keltnerChannels(emaPeriod = 20, atrPeriod = 10, mult = 1.5): { upper: number; middle: number; lower: number } | null {
    return this.indicators.keltnerChannels(emaPeriod, atrPeriod, mult, this._index);
  }

  donchianChannels(period = 20): { upper: number; middle: number; lower: number } | null {
    return this.indicators.donchianChannels(period, this._index);
  }

  trix(period = 15): number | null {
    return this.indicators.trix(period, this._index);
  }
}
