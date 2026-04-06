/**
 * ChartAnalysisEngine — Pure computation layer for technical indicators.
 *
 * No external API calls — operates on OHLCV arrays from ohlcvRepo.
 * Used by ChartResolver for streaming chart analysis.
 *
 * Indicators: RSI, MACD, SMA, EMA, Bollinger Bands, ATR
 *
 * FEAT-15 · CP-11
 */

import type { IndicatorConfig } from './chart.resolver.js';

// ─── Data Types ─────────────────────────────────────────────────────────────

export interface OHLCVBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface ChartSeries {
  name: string;
  type: 'candlestick' | 'ohlc' | 'line';
  data: OHLCVBar[];
}

export interface ChartOverlay {
  name: string;
  type: 'line';
  data: Array<{ timestamp: string; value: number }>;
  color?: string;
}

export interface ChartPanel {
  name: string;
  type: 'line' | 'bar' | 'histogram';
  data: Array<{ timestamp: string; value: number }>;
  reference_lines?: Array<{ value: number; label: string }>;
  height_ratio?: number;
}

export interface AnalysisEngineResult {
  series: ChartSeries[];
  overlays: ChartOverlay[];
  panels: ChartPanel[];
}

// ─── Analysis Engine ────────────────────────────────────────────────────────

export class ChartAnalysisEngine {
  /**
   * Compute all requested indicators for the given OHLCV data.
   */
  compute(bars: OHLCVBar[], indicators: IndicatorConfig[]): AnalysisEngineResult {
    const series: ChartSeries[] = [{ name: 'Price', type: 'candlestick', data: bars }];
    const overlays: ChartOverlay[] = [];
    const panels: ChartPanel[] = [];

    for (const ind of indicators) {
      const closes = bars.map(b => b.close);
      const dates = bars.map(b => b.date);

      switch (ind.name) {
        case 'SMA': {
          const period = ind.period ?? 20;
          const values = this.sma(closes, period);
          overlays.push({
            name: `SMA(${period})`,
            type: 'line',
            data: this.alignWithDates(values, dates, period - 1),
          });
          break;
        }
        case 'EMA': {
          const period = ind.period ?? 20;
          const values = this.ema(closes, period);
          overlays.push({
            name: `EMA(${period})`,
            type: 'line',
            data: this.alignWithDates(values, dates, period - 1),
          });
          break;
        }
        case 'BOLLINGER': {
          const period = ind.period ?? 20;
          const stddev = ind.params?.stddev ?? 2;
          const { upper, middle, lower } = this.bollinger(closes, period, stddev);
          overlays.push(
            { name: `BB Upper(${period})`, type: 'line', data: this.alignWithDates(upper, dates, period - 1), color: '#ef4444' },
            { name: `BB Middle(${period})`, type: 'line', data: this.alignWithDates(middle, dates, period - 1), color: '#6b7280' },
            { name: `BB Lower(${period})`, type: 'line', data: this.alignWithDates(lower, dates, period - 1), color: '#22c55e' },
          );
          break;
        }
        case 'RSI': {
          const period = ind.period ?? 14;
          const values = this.rsi(closes, period);
          panels.push({
            name: `RSI(${period})`,
            type: 'line',
            data: this.alignWithDates(values, dates, period),
            reference_lines: [
              { value: 70, label: 'Overbought' },
              { value: 30, label: 'Oversold' },
            ],
            height_ratio: 0.25,
          });
          break;
        }
        case 'MACD': {
          const fast = ind.params?.fast ?? 12;
          const slow = ind.params?.slow ?? 26;
          const signal = ind.params?.signal ?? 9;
          const { macdLine, signalLine, histogram } = this.macd(closes, fast, slow, signal);
          const offset = slow - 1;
          panels.push(
            { name: 'MACD', type: 'line', data: this.alignWithDates(macdLine, dates, offset), height_ratio: 0.25 },
            { name: 'Signal', type: 'line', data: this.alignWithDates(signalLine, dates, offset + signal - 1) },
            { name: 'Histogram', type: 'histogram', data: this.alignWithDates(histogram, dates, offset + signal - 1) },
          );
          break;
        }
        case 'ATR': {
          const period = ind.period ?? 14;
          const values = this.atr(bars, period);
          panels.push({
            name: `ATR(${period})`,
            type: 'line',
            data: this.alignWithDates(values, dates, period),
            height_ratio: 0.2,
          });
          break;
        }
      }
    }

    return { series, overlays, panels };
  }

  // ─── Indicator Implementations ──────────────────────────────────────

  sma(data: number[], period: number): number[] {
    const result: number[] = [];
    for (let i = period - 1; i < data.length; i++) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += data[j]!;
      result.push(sum / period);
    }
    return result;
  }

  ema(data: number[], period: number): number[] {
    const k = 2 / (period + 1);
    const result: number[] = [];
    // Seed with SMA
    let sum = 0;
    for (let i = 0; i < period; i++) sum += data[i]!;
    let prev = sum / period;
    result.push(prev);
    for (let i = period; i < data.length; i++) {
      prev = data[i]! * k + prev * (1 - k);
      result.push(prev);
    }
    return result;
  }

  rsi(data: number[], period: number): number[] {
    const gains: number[] = [];
    const losses: number[] = [];
    for (let i = 1; i < data.length; i++) {
      const diff = data[i]! - data[i - 1]!;
      gains.push(diff > 0 ? diff : 0);
      losses.push(diff < 0 ? -diff : 0);
    }

    const result: number[] = [];
    let avgGain = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
    let avgLoss = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;
    result.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));

    for (let i = period; i < gains.length; i++) {
      avgGain = (avgGain * (period - 1) + gains[i]!) / period;
      avgLoss = (avgLoss * (period - 1) + losses[i]!) / period;
      result.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
    }
    return result;
  }

  macd(data: number[], fast: number, slow: number, signal: number) {
    const emaFast = this.ema(data, fast);
    const emaSlow = this.ema(data, slow);

    // Align: emaFast starts at index fast-1, emaSlow at slow-1
    const offset = slow - fast;
    const macdLine: number[] = [];
    for (let i = 0; i < emaSlow.length; i++) {
      macdLine.push(emaFast[i + offset]! - emaSlow[i]!);
    }

    const signalLine = this.ema(macdLine, signal);
    const histogram: number[] = [];
    const sigOffset = signal - 1;
    for (let i = 0; i < signalLine.length; i++) {
      histogram.push(macdLine[i + sigOffset]! - signalLine[i]!);
    }

    return { macdLine, signalLine, histogram };
  }

  bollinger(data: number[], period: number, stddevMult: number) {
    const middle = this.sma(data, period);
    const upper: number[] = [];
    const lower: number[] = [];

    for (let i = 0; i < middle.length; i++) {
      const windowStart = i; // middle[i] corresponds to data[i + period - 1]
      const window = data.slice(windowStart, windowStart + period);
      const mean = middle[i]!;
      const variance = window.reduce((sum, v) => sum + (v - mean) ** 2, 0) / period;
      const sd = Math.sqrt(variance) * stddevMult;
      upper.push(mean + sd);
      lower.push(mean - sd);
    }

    return { upper, middle, lower };
  }

  atr(bars: OHLCVBar[], period: number): number[] {
    const trueRanges: number[] = [];
    for (let i = 1; i < bars.length; i++) {
      const curr = bars[i]!;
      const prev = bars[i - 1]!;
      const tr = Math.max(
        curr.high - curr.low,
        Math.abs(curr.high - prev.close),
        Math.abs(curr.low - prev.close),
      );
      trueRanges.push(tr);
    }

    const result: number[] = [];
    let sum = 0;
    for (let i = 0; i < period; i++) sum += trueRanges[i]!;
    let prev = sum / period;
    result.push(prev);
    for (let i = period; i < trueRanges.length; i++) {
      prev = (prev * (period - 1) + trueRanges[i]!) / period;
      result.push(prev);
    }
    return result;
  }

  // ─── Utility ────────────────────────────────────────────────────────

  private alignWithDates(
    values: number[],
    dates: string[],
    startOffset: number,
  ): Array<{ timestamp: string; value: number }> {
    return values.map((v, i) => ({
      timestamp: dates[i + startOffset] ?? '',
      value: Math.round(v * 100) / 100,
    }));
  }
}
