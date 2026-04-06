/** Finnhub adapter — quotes, news, sentiment (60 calls/min free tier). */

import type {
  MarketDataAdapter,
  NewsDataAdapter,
  SocialSentimentAdapter,
  HistoricalDataAdapter,
  HealthCheckResult,
} from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type {
  RawQuote,
  RawMarketData,
  RawSectorPerformance,
  RawMover,
  RawNewsItem,
  RawSocialSentiment,
  RawOHLCV,
} from './market-data-types.js';

export interface FinnhubConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE = 'https://finnhub.io/api/v1';
const DEFAULT_TIMEOUT = 8_000;

async function fhFetch<T>(base: string, path: string, apiKey: string, timeout: number): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${base}${path}${sep}token=${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new AdapterError('finnhub', `HTTP_${res.status}`, `Finnhub returned ${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError('finnhub', 'FETCH_ERROR', String(err), err);
  } finally {
    clearTimeout(timer);
  }
}

/** Primary adapter for real-time stock quotes and index snapshots. */
export class FinnhubMarketDataAdapter implements MarketDataAdapter {
  readonly name = 'finnhub';
  readonly priority = 1; // primary for quotes
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: FinnhubConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchQuote(symbol: string): Promise<RawQuote> {
    const data = await fhFetch<FhQuoteResponse>(this.base, `/quote?symbol=${symbol}`, this.key, this.timeout);
    if (!data || data.c === 0) throw new AdapterError('finnhub', 'NO_DATA', `No quote for ${symbol}`);
    return {
      symbol,
      price: data.c,
      change: data.d ?? 0,
      changePct: data.dp ?? 0,
      volume: 0, // Quote endpoint doesn't return volume
      dayHigh: data.h,
      dayLow: data.l,
      open: data.o,
      previousClose: data.pc,
      timestamp: new Date(data.t * 1000).toISOString(),
    };
  }

  async fetchQuotes(symbols: string[]): Promise<RawQuote[]> {
    // Finnhub doesn't have batch quotes — fetch in parallel (within rate limits)
    const results = await Promise.allSettled(symbols.map((s) => this.fetchQuote(s)));
    return results
      .filter((r): r is PromiseFulfilledResult<RawQuote> => r.status === 'fulfilled')
      .map((r) => r.value);
  }

  async fetchSnapshot(_symbols: string[]): Promise<RawMarketData> {
    // Fetch major index quotes
    const indexSymbols: Record<string, string> = {
      '^GSPC': 'S&P 500',
      '^IXIC': 'NASDAQ',
      '^DJI': 'Dow Jones',
      '^RUT': 'Russell 2000',
      '^VIX': 'VIX',
    };
    const results = await Promise.allSettled(
      Object.keys(indexSymbols).map((sym) =>
        fhFetch<FhQuoteResponse>(this.base, `/quote?symbol=${sym}`, this.key, this.timeout)
          .then((data) => ({ sym, data })),
      ),
    );

    const indices: RawMarketData['indices'] = {};
    for (const r of results) {
      if (r.status === 'fulfilled') {
        const label = indexSymbols[r.value.sym];
        if (label) {
          indices[label] = {
            value: r.value.data.c,
            change: r.value.data.d ?? 0,
            changePct: r.value.data.dp ?? 0,
          };
        }
      }
    }
    return { indices, timestamp: new Date().toISOString() };
  }

  async fetchSectorPerformance(): Promise<RawSectorPerformance[]> {
    throw new AdapterError('finnhub', 'NOT_SUPPORTED', 'Use Alpha Vantage for sector performance');
  }

  async fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }> {
    throw new AdapterError('finnhub', 'NOT_SUPPORTED', 'Use Alpha Vantage for market movers');
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await fhFetch<unknown>(this.base, '/quote?symbol=AAPL', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export class FinnhubNewsAdapter implements NewsDataAdapter {
  readonly name = 'finnhub';
  readonly priority = 2; // fallback after FMP
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: FinnhubConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchNews(params: { symbols?: string[]; limit?: number }): Promise<RawNewsItem[]> {
    if (params.symbols?.length) {
      const symbol = params.symbols[0];
      const to = new Date().toISOString().split('T')[0];
      const from = new Date(Date.now() - 7 * 86_400_000).toISOString().split('T')[0];
      const data = await fhFetch<FhNewsItem[]>(this.base, `/company-news?symbol=${symbol}&from=${from}&to=${to}`, this.key, this.timeout);
      return (data ?? []).slice(0, params.limit ?? 20).map(mapFhNews);
    }
    const data = await fhFetch<FhNewsItem[]>(this.base, '/news?category=general', this.key, this.timeout);
    return (data ?? []).slice(0, params.limit ?? 20).map(mapFhNews);
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await fhFetch<unknown>(this.base, '/news?category=general', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export class FinnhubSentimentAdapter implements SocialSentimentAdapter {
  readonly name = 'finnhub';
  readonly priority = 1;
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: FinnhubConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchSentiment(symbol: string): Promise<RawSocialSentiment> {
    const data = await fhFetch<FhSentimentResponse>(this.base, `/stock/social-sentiment?symbol=${symbol}`, this.key, this.timeout);
    const reddit = data.reddit ?? [];
    const twitter = data.twitter ?? [];
    const all = [...reddit, ...twitter];

    if (all.length === 0) {
      return { symbol, score: 0, volume: 0, trending: false, source: 'finnhub', timestamp: new Date().toISOString() };
    }

    const totalMentions = all.reduce((sum, e) => sum + e.mention, 0);
    const avgScore = all.reduce((sum, e) => sum + e.score, 0) / all.length;

    return {
      symbol,
      score: Math.round(avgScore * 100) / 100,
      volume: totalMentions,
      trending: totalMentions > 100,
      source: 'finnhub',
      timestamp: new Date().toISOString(),
    };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await fhFetch<unknown>(this.base, '/news?category=general', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

/** Finnhub historical candle data — /stock/candle endpoint. */
export class FinnhubHistoricalDataAdapter implements HistoricalDataAdapter {
  readonly name = 'finnhub';
  readonly priority = 2; // fallback after FMP
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: FinnhubConfig) {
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
    // Finnhub /stock/candle uses unix timestamps and resolution: D=daily, W=weekly, M=monthly
    const fromTs = Math.floor(new Date(from).getTime() / 1000);
    const toTs = Math.floor(new Date(to + 'T23:59:59Z').getTime() / 1000);
    const data = await fhFetch<FhCandleResponse>(
      this.base,
      `/stock/candle?symbol=${symbol}&resolution=D&from=${fromTs}&to=${toTs}`,
      this.key,
      this.timeout,
    );
    if (!data || data.s !== 'ok' || !data.t?.length) return [];
    const bars: RawOHLCV[] = [];
    for (let i = 0; i < data.t.length; i++) {
      bars.push({
        symbol,
        date: new Date(data.t[i]! * 1000).toISOString().split('T')[0]!,
        open: data.o[i]!,
        high: data.h[i]!,
        low: data.l[i]!,
        close: data.c[i]!,
        volume: data.v[i]!,
      });
    }
    return bars;
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await fhFetch<unknown>(this.base, '/quote?symbol=AAPL', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── Finnhub response types (internal) ──

interface FhQuoteResponse {
  c: number;  // current price
  d: number;  // change
  dp: number; // percent change
  h: number;  // high
  l: number;  // low
  o: number;  // open
  pc: number; // previous close
  t: number;  // timestamp (unix)
}

interface FhNewsItem {
  headline: string;
  summary: string;
  source: string;
  url: string;
  datetime: number;
  related: string;
  category: string;
}

interface FhCandleResponse {
  s: string;     // status: 'ok' | 'no_data'
  t: number[];   // timestamps (unix)
  o: number[];   // opens
  h: number[];   // highs
  l: number[];   // lows
  c: number[];   // closes
  v: number[];   // volumes
}

interface FhSentimentEntry {
  mention: number;
  score: number;
}

interface FhSentimentResponse {
  reddit?: FhSentimentEntry[];
  twitter?: FhSentimentEntry[];
}

function mapFhNews(n: FhNewsItem): RawNewsItem {
  return {
    title: n.headline,
    summary: n.summary?.slice(0, 300) ?? '',
    sourceName: n.source,
    sourceUrl: n.url,
    publishedAt: new Date(n.datetime * 1000).toISOString(),
    symbols: n.related ? n.related.split(',').map((s) => s.trim()).filter(Boolean) : [],
  };
}
