/**
 * Live Data Feed — Real-time market data via Alpaca.
 *
 * Implements IDataFeed for live trading by fetching historical bars
 * from Alpaca's market data API and appending real-time updates.
 *
 * Reuses IndicatorCache from Phase 1 for streaming indicator computation.
 */

import type { Bar, IDataFeed } from '../types.js';
import { IndicatorCache } from '../indicators.js';

export interface LiveDataFeedConfig {
  apiKey: string;
  secretKey: string;
  /** Data source: 'iex' (free) or 'sip' (paid, all exchanges). */
  feed?: 'iex' | 'sip';
}

/**
 * Live data feed that fetches bars from Alpaca and computes indicators.
 *
 * Usage:
 *   const feed = new LiveDataFeed('AAPL', config);
 *   await feed.initialize(200); // Fetch 200 historical bars for warmup
 *   feed.appendBar(newBar);     // Append real-time bar
 */
export class LiveDataFeed implements IDataFeed {
  readonly symbol: string;
  private _bars: Bar[] = [];
  private _currentIndex = 0;
  private indicators!: IndicatorCache;
  private readonly config: LiveDataFeedConfig;
  private readonly dataUrl = 'https://data.alpaca.markets';

  constructor(symbol: string, config: LiveDataFeedConfig) {
    this.symbol = symbol;
    this.config = config;
  }

  /** Fetch historical bars for warmup, then initialize indicators. */
  async initialize(lookbackDays = 200): Promise<void> {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - Math.ceil(lookbackDays * 1.5)); // Extra for weekends/holidays

    const bars = await this.fetchBars(
      start.toISOString().slice(0, 10),
      end.toISOString().slice(0, 10),
    );

    this._bars = bars.slice(-lookbackDays);
    this._currentIndex = this._bars.length - 1;
    this.indicators = new IndicatorCache(this._bars);
  }

  /** Append a new bar (from real-time feed or polling). */
  appendBar(bar: Bar): void {
    this._bars.push(bar);
    this._currentIndex = this._bars.length - 1;
    // IndicatorCache will incrementally compute on next access
    this.indicators = new IndicatorCache(this._bars);
  }

  // ─── IDataFeed implementation ─────────────────────────────────────

  get bars(): readonly Bar[] { return this._bars; }
  get length(): number { return this._bars.length; }
  get currentIndex(): number { return this._currentIndex; }

  current(): Bar {
    return this._bars[this._currentIndex]!;
  }

  advance(): boolean {
    if (this._currentIndex >= this._bars.length - 1) return false;
    this._currentIndex++;
    return true;
  }

  lookback(n: number): Bar[] {
    const start = Math.max(0, this._currentIndex - n + 1);
    return this._bars.slice(start, this._currentIndex + 1);
  }

  closes(n: number): number[] {
    return this.lookback(n).map(b => b.close);
  }

  reset(): void {
    this._currentIndex = 0;
  }

  seekTo(index: number): void {
    this._currentIndex = Math.max(0, Math.min(index, this._bars.length - 1));
  }

  // ─── Indicators (delegated to IndicatorCache) ─────────────────────

  sma(period: number) { return this.indicators.sma(this._currentIndex, period); }
  ema(period: number) { return this.indicators.ema(this._currentIndex, period); }
  dema(period: number) { return this.indicators.dema(this._currentIndex, period); }
  rsi(period: number) { return this.indicators.rsi(this._currentIndex, period); }
  atr(period: number) { return this.indicators.atr(this._currentIndex, period); }
  macd(fast = 12, slow = 26, signal = 9) { return this.indicators.macd(this._currentIndex, fast, slow, signal); }
  bollinger(period = 20, mult = 2) { return this.indicators.bollinger(this._currentIndex, period, mult); }
  vwap() { return this.indicators.vwap(this._currentIndex); }
  stochastic(k = 14, kSmooth = 3, d = 3) { return this.indicators.stochastic(this._currentIndex, k, kSmooth, d); }
  adx(period = 14) { return this.indicators.adx(this._currentIndex, period); }
  williamsR(period = 14) { return this.indicators.williamsR(this._currentIndex, period); }
  cci(period = 20) { return this.indicators.cci(this._currentIndex, period); }
  obv() { return this.indicators.obv(this._currentIndex); }
  parabolicSAR(step = 0.02, max = 0.2) { return this.indicators.parabolicSAR(this._currentIndex, step, max); }
  ichimoku(tenkan = 9, kijun = 26, senkouB = 52) { return this.indicators.ichimoku(this._currentIndex, tenkan, kijun, senkouB); }
  keltnerChannels(ema = 20, atr = 10, mult = 1.5) { return this.indicators.keltnerChannels(this._currentIndex, ema, atr, mult); }
  donchianChannels(period = 20) { return this.indicators.donchianChannels(this._currentIndex, period); }
  trix(period = 15) { return this.indicators.trix(this._currentIndex, period); }

  // ─── Alpaca Data API ──────────────────────────────────────────────

  private async fetchBars(start: string, end: string): Promise<Bar[]> {
    const feed = this.config.feed ?? 'iex';
    const url = `${this.dataUrl}/v2/stocks/${this.symbol}/bars?start=${start}&end=${end}&timeframe=1Day&feed=${feed}&limit=10000`;

    const response = await fetch(url, {
      headers: {
        'APCA-API-KEY-ID': this.config.apiKey,
        'APCA-API-SECRET-KEY': this.config.secretKey,
      },
    });

    if (!response.ok) {
      throw new Error(`Alpaca data API error ${response.status}: ${await response.text()}`);
    }

    const data = await response.json() as { bars: AlpacaBar[] };
    return (data.bars ?? []).map(b => ({
      date: b.t.slice(0, 10),
      open: b.o,
      high: b.h,
      low: b.l,
      close: b.c,
      volume: b.v,
    }));
  }
}

interface AlpacaBar {
  t: string;  // timestamp
  o: number;  // open
  h: number;  // high
  l: number;  // low
  c: number;  // close
  v: number;  // volume
}
