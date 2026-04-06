/**
 * Indicator Cache — Streaming technical indicator computation with caching.
 *
 * Uses `trading-signals` v7 for streaming calculations.
 * All update() calls use `replace=false` for sequential bar processing.
 * Each indicator instance is created once and incrementally updated.
 *
 * Supports 18 indicators:
 *   Migrated: SMA, EMA, RSI, MACD, Bollinger, ATR, closes
 *   New: DEMA, VWAP, Stochastic, ADX, WilliamsR, CCI, OBV,
 *        ParabolicSAR, Ichimoku, KeltnerChannels, DonchianChannels, TRIX
 */

import {
  SMA, EMA, DEMA, RSI, MACD, BollingerBands, ATR,
  StochasticOscillator, ADX, WilliamsR, CCI, OBV, PSAR, VWAP,
} from 'trading-signals';
import type { Bar } from './types.js';

// ─── Cache entry types ───────────────────────────────────────────────

interface ScalarCacheEntry {
  feed: (bar: Bar) => void;
  value: () => number | null;
  values: (number | null)[];
  lastIndex: number;
}

interface MultiCacheEntry<T = Record<string, number>> {
  compute: (bar: Bar, index: number) => T | null;
  values: (T | null)[];
  lastIndex: number;
}

// ─── IndicatorCache ──────────────────────────────────────────────────

export class IndicatorCache {
  private readonly bars: readonly Bar[];
  private scalarCache = new Map<string, ScalarCacheEntry>();
  private multiCache = new Map<string, MultiCacheEntry>();

  constructor(bars: Bar[]) {
    this.bars = bars;
  }

  // ─── Scalar Indicators ───────────────────────────────────────────

  sma(period: number, index: number): number | null {
    return this.getScalar(`sma:${period}`, index, () => {
      const inst = new SMA(period);
      return {
        feed: (b: Bar) => { inst.update(b.close, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  ema(period: number, index: number): number | null {
    return this.getScalar(`ema:${period}`, index, () => {
      const inst = new EMA(period);
      return {
        feed: (b: Bar) => { inst.update(b.close, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  dema(period: number, index: number): number | null {
    return this.getScalar(`dema:${period}`, index, () => {
      const inst = new DEMA(period);
      return {
        feed: (b: Bar) => { inst.update(b.close, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  rsi(period: number, index: number): number | null {
    return this.getScalar(`rsi:${period}`, index, () => {
      const inst = new RSI(period);
      return {
        feed: (b: Bar) => { inst.update(b.close, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  atr(period: number, index: number): number | null {
    return this.getScalar(`atr:${period}`, index, () => {
      const inst = new ATR(period);
      return {
        feed: (b: Bar) => { inst.update({ high: b.high, low: b.low, close: b.close }, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  adx(period: number, index: number): number | null {
    return this.getScalar(`adx:${period}`, index, () => {
      const inst = new ADX(period);
      return {
        feed: (b: Bar) => { inst.update({ high: b.high, low: b.low, close: b.close }, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  williamsR(period: number, index: number): number | null {
    return this.getScalar(`williamsR:${period}`, index, () => {
      const inst = new WilliamsR(period);
      return {
        feed: (b: Bar) => { inst.update({ high: b.high, low: b.low, close: b.close }, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  cci(period: number, index: number): number | null {
    return this.getScalar(`cci:${period}`, index, () => {
      const inst = new CCI(period);
      return {
        feed: (b: Bar) => { inst.update({ high: b.high, low: b.low, close: b.close }, false); },
        value: () => inst.isStable ? inst.getResult() as number : null,
      };
    });
  }

  obv(index: number): number | null {
    return this.getScalar('obv', index, () => {
      const inst = new OBV(1); // interval=1 for per-bar updates
      let fed = false;
      return {
        feed: (b: Bar) => { inst.update({ open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }, false); fed = true; },
        value: () => fed ? inst.getResult() as number : null,
      };
    });
  }

  vwap(index: number): number | null {
    return this.getScalar('vwap', index, () => {
      const inst = new VWAP();
      let fed = false;
      return {
        feed: (b: Bar) => { inst.update({ high: b.high, low: b.low, close: b.close, volume: b.volume }, false); fed = true; },
        value: () => fed ? inst.getResult() as number : null,
      };
    });
  }

  // ─── Multi-Value Indicators ──────────────────────────────────────

  macd(fast: number, slow: number, signal: number, index: number): { macd: number; signal: number; histogram: number } | null {
    const key = `macd:${fast}:${slow}:${signal}`;
    const v = this.getMulti(key, index, () => {
      const inst = new MACD(new EMA(fast), new EMA(slow), new EMA(signal));
      return (bar: Bar) => {
        inst.update(bar.close, false);
        if (!inst.isStable) return null;
        const r = inst.getResult()!;
        return { macd: r.macd, signal: r.signal, histogram: r.histogram };
      };
    });
    return v as { macd: number; signal: number; histogram: number } | null;
  }

  bollinger(period: number, mult: number, index: number): { upper: number; middle: number; lower: number } | null {
    const key = `bollinger:${period}:${mult}`;
    const v = this.getMulti(key, index, () => {
      const inst = new BollingerBands(period, mult);
      return (bar: Bar) => {
        inst.update(bar.close, false);
        if (!inst.isStable) return null;
        const r = inst.getResult()!;
        return { upper: r.upper, middle: r.middle, lower: r.lower };
      };
    });
    return v as { upper: number; middle: number; lower: number } | null;
  }

  stochastic(kPeriod: number, kSmooth: number, dPeriod: number, index: number): { k: number; d: number } | null {
    const key = `stochastic:${kPeriod}:${kSmooth}:${dPeriod}`;
    const v = this.getMulti(key, index, () => {
      const inst = new StochasticOscillator(kPeriod, kSmooth, dPeriod);
      return (bar: Bar) => {
        inst.update({ high: bar.high, low: bar.low, close: bar.close }, false);
        if (!inst.isStable) return null;
        const r = inst.getResult()!;
        return { k: r.stochK, d: r.stochD };
      };
    });
    return v as { k: number; d: number } | null;
  }

  parabolicSAR(step: number, max: number, index: number): { sar: number; trend: 'up' | 'down' } | null {
    const key = `psar:${step}:${max}`;
    const v = this.getMulti(key, index, () => {
      // PSAR accepts (step, max) at runtime but TS types only declare 1 arg
      const inst = new (PSAR as unknown as new (s: number, m: number) => InstanceType<typeof PSAR>)(step, max);
      return (bar: Bar) => {
        inst.update({ high: bar.high, low: bar.low }, false);
        if (!inst.isStable) return null;
        const sar = inst.getResult() as number;
        if (isNaN(sar)) return null;
        return { sar, trend: bar.close > sar ? 1 : -1 };
      };
    });
    if (!v) return null;
    return { sar: v.sar!, trend: v.trend === 1 ? 'up' : 'down' };
  }

  trix(period: number, index: number): number | null {
    const key = `trix:${period}`;
    const v = this.getMulti(key, index, () => {
      const ema1 = new EMA(period);
      const ema2 = new EMA(period);
      const ema3 = new EMA(period);
      let prevTriple: number | null = null;

      return (bar: Bar) => {
        ema1.update(bar.close, false);
        if (!ema1.isStable) return null;
        ema2.update(ema1.getResult() as number, false);
        if (!ema2.isStable) return null;
        ema3.update(ema2.getResult() as number, false);
        if (!ema3.isStable) return null;
        const triple = ema3.getResult() as number;
        const val = prevTriple != null ? ((triple - prevTriple) / prevTriple) * 100 : null;
        prevTriple = triple;
        return val != null ? { trix: val } : null;
      };
    });
    return v ? (v.trix ?? null) : null;
  }

  // ─── Manual Indicators (no trading-signals equivalent) ───────────

  ichimoku(
    tenkanPeriod: number, kijunPeriod: number, senkouBPeriod: number,
    index: number,
  ): { tenkan: number; kijun: number; senkouA: number; senkouB: number; chikou: number } | null {
    const key = `ichimoku:${tenkanPeriod}:${kijunPeriod}:${senkouBPeriod}`;
    const v = this.getMulti(key, index, () => {
      return (_bar: Bar, idx: number) => {
        if (idx < senkouBPeriod - 1) return null;
        const midpoint = (period: number, endIdx: number): number => {
          let high = -Infinity, low = Infinity;
          const start = Math.max(0, endIdx - period + 1);
          for (let i = start; i <= endIdx; i++) {
            if (this.bars[i]!.high > high) high = this.bars[i]!.high;
            if (this.bars[i]!.low < low) low = this.bars[i]!.low;
          }
          return (high + low) / 2;
        };
        const tenkan = midpoint(tenkanPeriod, idx);
        const kijun = midpoint(kijunPeriod, idx);
        const senkouA = (tenkan + kijun) / 2;
        const senkouB = midpoint(senkouBPeriod, idx);
        const chikouIdx = idx - kijunPeriod;
        const chikou = chikouIdx >= 0 ? this.bars[chikouIdx]!.close : this.bars[0]!.close;
        return { tenkan, kijun, senkouA, senkouB, chikou };
      };
    });
    return v as { tenkan: number; kijun: number; senkouA: number; senkouB: number; chikou: number } | null;
  }

  keltnerChannels(emaPeriod: number, atrPeriod: number, mult: number, index: number): { upper: number; middle: number; lower: number } | null {
    const emaVal = this.ema(emaPeriod, index);
    const atrVal = this.atr(atrPeriod, index);
    if (emaVal == null || atrVal == null) return null;
    return { upper: emaVal + mult * atrVal, middle: emaVal, lower: emaVal - mult * atrVal };
  }

  donchianChannels(period: number, index: number): { upper: number; middle: number; lower: number } | null {
    if (index < period - 1) return null;
    let high = -Infinity, low = Infinity;
    const start = index - period + 1;
    for (let i = start; i <= index; i++) {
      if (this.bars[i]!.high > high) high = this.bars[i]!.high;
      if (this.bars[i]!.low < low) low = this.bars[i]!.low;
    }
    return { upper: high, middle: (high + low) / 2, lower: low };
  }

  // ─── Internal Helpers ────────────────────────────────────────────

  private getScalar(
    key: string,
    index: number,
    factory: () => Pick<ScalarCacheEntry, 'feed' | 'value'>,
  ): number | null {
    let entry = this.scalarCache.get(key);
    if (!entry) {
      const w = factory();
      entry = { feed: w.feed, value: w.value, values: [], lastIndex: -1 };
      this.scalarCache.set(key, entry);
    }
    for (let i = entry.lastIndex + 1; i <= index && i < this.bars.length; i++) {
      entry.feed(this.bars[i]!);
      entry.values[i] = entry.value();
    }
    entry.lastIndex = Math.min(index, this.bars.length - 1);
    return entry.values[index] ?? null;
  }

  private getMulti(
    key: string,
    index: number,
    factory: () => (bar: Bar, index: number) => Record<string, number> | null,
  ): Record<string, number> | null {
    let entry = this.multiCache.get(key);
    if (!entry) {
      entry = { compute: factory(), values: [], lastIndex: -1 };
      this.multiCache.set(key, entry);
    }
    for (let i = entry.lastIndex + 1; i <= index && i < this.bars.length; i++) {
      entry.values[i] = entry.compute(this.bars[i]!, i);
    }
    entry.lastIndex = Math.min(index, this.bars.length - 1);
    return entry.values[index] ?? null;
  }

  clear(): void {
    this.scalarCache.clear();
    this.multiCache.clear();
  }
}
