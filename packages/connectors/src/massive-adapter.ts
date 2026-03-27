/** Massive.com adapter — stock quote fallback (5 calls/min free tier, delayed data). */

import type { MarketDataAdapter, HealthCheckResult } from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type { RawQuote, RawMarketData, RawSectorPerformance, RawMover } from './market-data-types.js';

export interface MassiveConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE = 'https://api.massive.com';
const DEFAULT_TIMEOUT = 8_000;

async function massiveFetch<T>(base: string, path: string, apiKey: string, timeout: number): Promise<T> {
  const url = `${base}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'Authorization': `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new AdapterError('massive', `HTTP_${res.status}`, `Massive returned ${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError('massive', 'FETCH_ERROR', String(err), err);
  } finally {
    clearTimeout(timer);
  }
}

export class MassiveMarketDataAdapter implements MarketDataAdapter {
  readonly name = 'massive';
  readonly priority = 3; // last resort fallback for quotes
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: MassiveConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchQuote(symbol: string): Promise<RawQuote> {
    const data = await massiveFetch<MassivePrevResponse>(
      this.base,
      `/v2/aggs/ticker/${symbol}/prev`,
      this.key,
      this.timeout,
    );
    const result = data.results?.[0];
    if (!result) throw new AdapterError('massive', 'NO_DATA', `No quote data for ${symbol}`);

    return {
      symbol: data.ticker ?? symbol,
      price: result.c,
      change: result.c - result.o,
      changePct: result.o > 0 ? ((result.c - result.o) / result.o) * 100 : 0,
      volume: result.v,
      dayHigh: result.h,
      dayLow: result.l,
      open: result.o,
      previousClose: result.o, // prev day's close is today's open in prev endpoint
      timestamp: result.t ? new Date(result.t).toISOString() : new Date().toISOString(),
    };
  }

  async fetchQuotes(symbols: string[]): Promise<RawQuote[]> {
    // Massive doesn't have a batch endpoint, fetch sequentially
    const results: RawQuote[] = [];
    for (const symbol of symbols) {
      try {
        results.push(await this.fetchQuote(symbol));
      } catch {
        // Skip failed symbols
      }
    }
    return results;
  }

  async fetchSnapshot(_symbols: string[]): Promise<RawMarketData> {
    throw new AdapterError('massive', 'NOT_SUPPORTED', 'Use Finnhub for index snapshots');
  }

  async fetchSectorPerformance(): Promise<RawSectorPerformance[]> {
    throw new AdapterError('massive', 'NOT_SUPPORTED', 'Use Alpha Vantage for sector performance');
  }

  async fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }> {
    throw new AdapterError('massive', 'NOT_SUPPORTED', 'Use Alpha Vantage for market movers');
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await massiveFetch<unknown>(this.base, '/v2/aggs/ticker/AAPL/prev', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── Massive response types ──

interface MassivePrevResponse {
  ticker?: string;
  results?: Array<{
    o: number; // open
    h: number; // high
    l: number; // low
    c: number; // close
    v: number; // volume
    t?: number; // timestamp ms
  }>;
}
