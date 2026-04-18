/** Twelve Data adapter — technical indicators + fallback quotes. */

import type {
  TechnicalIndicatorAdapter,
  MarketDataAdapter,
  HistoricalDataAdapter,
  HealthCheckResult,
} from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type {
  RawQuote,
  RawMarketData,
  RawSectorPerformance,
  RawMover,
  RawTechnicalIndicators,
  RawOHLCV,
} from './market-data-types.js';

export interface TwelveDataConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE = 'https://api.twelvedata.com';
const DEFAULT_TIMEOUT = 8_000;

async function tdFetch<T>(base: string, path: string, apiKey: string, timeout: number): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${base}${path}${sep}apikey=${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new AdapterError('twelve_data', `HTTP_${res.status}`, `TwelveData returned ${res.status}`);
    const json = (await res.json()) as Record<string, unknown>;
    if (json.status === 'error') throw new AdapterError('twelve_data', 'API_ERROR', String(json.message));
    return json as T;
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError('twelve_data', 'FETCH_ERROR', String(err), err);
  } finally {
    clearTimeout(timer);
  }
}

export class TwelveDataIndicatorAdapter implements TechnicalIndicatorAdapter {
  readonly name = 'twelve_data';
  readonly priority = 1;
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: TwelveDataConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchIndicators(symbol: string, _indicators: string[]): Promise<RawTechnicalIndicators> {
    // Fetch SMA, RSI, MACD in parallel
    const [sma20, sma50, sma200, rsi, macd] = await Promise.allSettled([
      tdFetch<TdIndicatorResponse>(this.base, `/sma?symbol=${symbol}&interval=1day&time_period=20`, this.key, this.timeout),
      tdFetch<TdIndicatorResponse>(this.base, `/sma?symbol=${symbol}&interval=1day&time_period=50`, this.key, this.timeout),
      tdFetch<TdIndicatorResponse>(this.base, `/sma?symbol=${symbol}&interval=1day&time_period=200`, this.key, this.timeout),
      tdFetch<TdIndicatorResponse>(this.base, `/rsi?symbol=${symbol}&interval=1day&time_period=14`, this.key, this.timeout),
      tdFetch<TdMacdResponse>(this.base, `/macd?symbol=${symbol}&interval=1day`, this.key, this.timeout),
    ]);

    const result: RawTechnicalIndicators = {
      symbol,
      timestamp: new Date().toISOString(),
    };

    // Bug fix (RSI/MACD-A): previous code used `parseFloat(... ?? '0')` which silently
    // poisoned the cache with 0 when TwelveData returned errors / rate-limited / empty
    // values. RSI=0 looks like extreme oversold, SMA=0 looks like the stock crashed —
    // both are wrong signals downstream (stock_analysis card, momentum-scan, comparisons).
    // Now: only assign when the field is genuinely present and parses to a finite number.
    const safeNum = (raw: string | undefined | null): number | undefined => {
      if (raw == null || raw === '') return undefined;
      const n = parseFloat(raw);
      return Number.isFinite(n) ? n : undefined;
    };

    if (sma20.status === 'fulfilled') {
      const v = safeNum(sma20.value.values?.[0]?.sma);
      if (v != null) result.sma20 = v;
    }
    if (sma50.status === 'fulfilled') {
      const v = safeNum(sma50.value.values?.[0]?.sma);
      if (v != null) result.sma50 = v;
    }
    if (sma200.status === 'fulfilled') {
      const v = safeNum(sma200.value.values?.[0]?.sma);
      if (v != null) result.sma200 = v;
    }
    if (rsi.status === 'fulfilled') {
      const v = safeNum(rsi.value.values?.[0]?.rsi);
      if (v != null) result.rsi14 = v;
    }

    // Bug fix (RSI/MACD-B): previous code passed undefined into parseFloat (-> NaN) and
    // wrote a `{ value: NaN, signal: NaN, histogram: NaN }` object into the cache when
    // any of the three TwelveData MACD fields was missing. NaN propagated to the
    // stock_analysis card and rendered as literal "NaN" in the UI. Require ALL THREE
    // fields to be valid finite numbers before publishing a MACD object.
    if (macd.status === 'fulfilled') {
      const m = macd.value.values?.[0];
      if (m) {
        const value = safeNum(m.macd);
        const signal = safeNum(m.macd_signal);
        const histogram = safeNum(m.macd_hist);
        if (value != null && signal != null && histogram != null) {
          result.macd = { value, signal, histogram };
        }
      }
    }

    return result;
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await tdFetch<unknown>(this.base, '/sma?symbol=AAPL&interval=1day&time_period=20', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

/** TwelveData as a fallback MarketDataAdapter — quote only, sectors/movers not supported. */
export class TwelveDataQuoteFallback implements MarketDataAdapter {
  readonly name = 'twelve_data';
  readonly priority = 2; // fallback
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: TwelveDataConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchQuote(symbol: string): Promise<RawQuote> {
    const data = await tdFetch<TdQuoteResponse>(this.base, `/quote?symbol=${symbol}`, this.key, this.timeout);
    return {
      symbol: data.symbol,
      price: parseFloat(data.close),
      change: parseFloat(data.change),
      changePct: parseFloat(data.percent_change),
      volume: parseInt(data.volume, 10),
      dayHigh: parseFloat(data.high),
      dayLow: parseFloat(data.low),
      open: parseFloat(data.open),
      previousClose: parseFloat(data.previous_close),
      timestamp: data.datetime,
    };
  }

  async fetchQuotes(symbols: string[]): Promise<RawQuote[]> {
    return Promise.all(symbols.map((s) => this.fetchQuote(s)));
  }

  async fetchSnapshot(): Promise<RawMarketData> {
    throw new AdapterError('twelve_data', 'NOT_SUPPORTED', 'TwelveData does not support index snapshot');
  }

  async fetchSectorPerformance(): Promise<RawSectorPerformance[]> {
    throw new AdapterError('twelve_data', 'NOT_SUPPORTED', 'TwelveData does not support sector performance');
  }

  async fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }> {
    throw new AdapterError('twelve_data', 'NOT_SUPPORTED', 'TwelveData does not support market movers');
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await tdFetch<unknown>(this.base, '/quote?symbol=AAPL', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

/** TwelveData historical candle data — /time_series endpoint. */
export class TwelveDataHistoricalAdapter implements HistoricalDataAdapter {
  readonly name = 'twelve_data';
  readonly priority = 1; // primary for OHLCV (reliable, 800 calls/day)
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: TwelveDataConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchHistoricalBars(
    symbol: string,
    from: string,
    to: string,
    _timeframe: 'daily' | 'weekly' | 'monthly' = 'daily',
  ): Promise<RawOHLCV[]> {
    // Calculate approximate number of trading days
    const diffMs = new Date(to).getTime() - new Date(from).getTime();
    const approxDays = Math.min(Math.ceil(diffMs / 86_400_000 * 5 / 7), 5000); // trading days, max 5000
    const outputsize = Math.max(approxDays, 30);
    const data = await tdFetch<TdTimeSeriesResponse>(
      this.base,
      `/time_series?symbol=${symbol}&interval=1day&start_date=${from}&end_date=${to}&outputsize=${outputsize}`,
      this.key,
      this.timeout,
    );
    if (!data?.values?.length) return [];
    // TwelveData returns newest-first, reverse to chronological
    return data.values
      .reverse()
      .map((v) => ({
        symbol,
        date: v.datetime,
        open: parseFloat(v.open),
        high: parseFloat(v.high),
        low: parseFloat(v.low),
        close: parseFloat(v.close),
        volume: parseInt(v.volume, 10) || 0,
      }));
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await tdFetch<unknown>(this.base, '/quote?symbol=AAPL', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── TwelveData response types (internal) ──

interface TdIndicatorResponse {
  values?: Array<{ sma?: string; rsi?: string }>;
}

interface TdMacdResponse {
  values?: Array<{ macd: string; macd_signal: string; macd_hist: string }>;
}

interface TdTimeSeriesResponse {
  values?: Array<{ datetime: string; open: string; high: string; low: string; close: string; volume: string }>;
  meta?: Record<string, unknown>;
}

interface TdQuoteResponse {
  symbol: string;
  close: string;
  change: string;
  percent_change: string;
  volume: string;
  high: string;
  low: string;
  open: string;
  previous_close: string;
  datetime: string;
}
