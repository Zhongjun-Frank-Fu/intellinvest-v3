/** Alpha Vantage adapter — sector performance + market movers (25 calls/day free tier). */

import type { MarketDataAdapter, HealthCheckResult } from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type { RawQuote, RawMarketData, RawSectorPerformance, RawMover } from './market-data-types.js';

export interface AlphaVantageConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE = 'https://www.alphavantage.co/query';
const DEFAULT_TIMEOUT = 10_000;

async function avFetch<T>(base: string, params: Record<string, string>, apiKey: string, timeout: number): Promise<T> {
  const qs = new URLSearchParams({ ...params, apikey: apiKey }).toString();
  const url = `${base}?${qs}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new AdapterError('alpha_vantage', `HTTP_${res.status}`, `Alpha Vantage returned ${res.status}`);
    const json = (await res.json()) as Record<string, unknown>;
    if (json['Error Message']) throw new AdapterError('alpha_vantage', 'API_ERROR', String(json['Error Message']));
    if (json['Note']) throw new AdapterError('alpha_vantage', 'RATE_LIMITED', 'Alpha Vantage rate limit reached');
    return json as T;
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError('alpha_vantage', 'FETCH_ERROR', String(err), err);
  } finally {
    clearTimeout(timer);
  }
}

export class AlphaVantageMarketDataAdapter implements MarketDataAdapter {
  readonly name = 'alpha_vantage';
  readonly priority = 2; // fallback for quotes, primary for sectors/movers
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: AlphaVantageConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchQuote(_symbol: string): Promise<RawQuote> {
    // Too expensive at 25/day — use Finnhub instead
    throw new AdapterError('alpha_vantage', 'NOT_SUPPORTED', 'Quote fetching disabled to conserve daily quota');
  }

  async fetchQuotes(_symbols: string[]): Promise<RawQuote[]> {
    throw new AdapterError('alpha_vantage', 'NOT_SUPPORTED', 'Batch quotes disabled to conserve daily quota');
  }

  async fetchSnapshot(_symbols: string[]): Promise<RawMarketData> {
    throw new AdapterError('alpha_vantage', 'NOT_SUPPORTED', 'Use Finnhub for index snapshots');
  }

  async fetchSectorPerformance(): Promise<RawSectorPerformance[]> {
    const data = await avFetch<AvSectorResponse>(this.base, { function: 'SECTOR' }, this.key, this.timeout);
    const daily = data['Rank B: Day Performance'] ?? {};
    const now = new Date().toISOString();
    return Object.entries(daily).map(([sector, pctStr]) => ({
      sector,
      changePct: parseFloat(String(pctStr).replace('%', '')),
      timestamp: now,
    }));
  }

  async fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }> {
    const data = await avFetch<AvMoversResponse>(this.base, { function: 'TOP_GAINERS_LOSERS' }, this.key, this.timeout);
    return {
      gainers: (data.top_gainers ?? []).slice(0, 10).map(mapAvMover),
      losers: (data.top_losers ?? []).slice(0, 10).map(mapAvMover),
    };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      // Use a lightweight call that doesn't consume much quota
      await avFetch<unknown>(this.base, { function: 'SECTOR' }, this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── Alpha Vantage response types ──

interface AvSectorResponse {
  'Rank B: Day Performance'?: Record<string, string>;
}

interface AvMoversResponse {
  top_gainers?: AvMoverItem[];
  top_losers?: AvMoverItem[];
}

interface AvMoverItem {
  ticker: string;
  price: string;
  change_amount: string;
  change_percentage: string;
  volume: string;
}

function mapAvMover(m: AvMoverItem): RawMover {
  return {
    symbol: m.ticker,
    name: m.ticker, // AV doesn't return company name
    price: parseFloat(m.price),
    changePct: parseFloat(m.change_percentage.replace('%', '')),
    volume: parseInt(m.volume, 10) || 0,
  };
}
