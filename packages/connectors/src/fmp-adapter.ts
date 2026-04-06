/** FMP (Financial Modeling Prep) adapter — quotes, indices, sectors, movers, news. */

import type {
  MarketDataAdapter,
  NewsDataAdapter,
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
  RawOHLCV,
} from './market-data-types.js';

export interface FmpConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE = 'https://financialmodelingprep.com/api/v3';
const DEFAULT_TIMEOUT = 8_000;

async function fmpFetch<T>(base: string, path: string, apiKey: string, timeout: number): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${base}${path}${sep}apikey=${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new AdapterError('fmp', `HTTP_${res.status}`, `FMP returned ${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError('fmp', 'FETCH_ERROR', String(err), err);
  } finally {
    clearTimeout(timer);
  }
}

export class FmpMarketDataAdapter implements MarketDataAdapter {
  readonly name = 'fmp';
  readonly priority = 1;
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: FmpConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchQuote(symbol: string): Promise<RawQuote> {
    const data = await fmpFetch<FmpQuoteResponse[]>(this.base, `/quote/${symbol}`, this.key, this.timeout);
    if (!data?.[0]) throw new AdapterError('fmp', 'NO_DATA', `No quote for ${symbol}`);
    return mapFmpQuote(data[0]);
  }

  async fetchQuotes(symbols: string[]): Promise<RawQuote[]> {
    const data = await fmpFetch<FmpQuoteResponse[]>(this.base, `/quote/${symbols.join(',')}`, this.key, this.timeout);
    return (data ?? []).map(mapFmpQuote);
  }

  async fetchSnapshot(_symbols: string[]): Promise<RawMarketData> {
    const data = await fmpFetch<FmpIndexResponse[]>(this.base, '/quotes/index', this.key, this.timeout);
    const indexMap: Record<string, string> = {
      '^GSPC': 'S&P 500', '^IXIC': 'NASDAQ', '^DJI': 'Dow Jones',
      '^RUT': 'Russell 2000', '^VIX': 'VIX',
    };
    const indices: RawMarketData['indices'] = {};
    for (const item of data ?? []) {
      const label = indexMap[item.symbol];
      if (label) {
        indices[label] = { value: item.price, change: item.change, changePct: item.changesPercentage };
      }
    }
    return { indices, timestamp: new Date().toISOString() };
  }

  async fetchSectorPerformance(): Promise<RawSectorPerformance[]> {
    const data = await fmpFetch<FmpSectorResponse[]>(this.base, '/sector-performance', this.key, this.timeout);
    return (data ?? []).map((s) => ({
      sector: s.sector,
      changePct: parseFloat(s.changesPercentage.replace('%', '')),
      timestamp: new Date().toISOString(),
    }));
  }

  async fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }> {
    const [gData, lData] = await Promise.all([
      fmpFetch<FmpMoverResponse[]>(this.base, '/stock_market/gainers', this.key, this.timeout),
      fmpFetch<FmpMoverResponse[]>(this.base, '/stock_market/losers', this.key, this.timeout),
    ]);
    return {
      gainers: (gData ?? []).slice(0, 10).map(mapFmpMover),
      losers: (lData ?? []).slice(0, 10).map(mapFmpMover),
    };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await fmpFetch<unknown>(this.base, '/quote/AAPL', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export class FmpNewsAdapter implements NewsDataAdapter {
  readonly name = 'fmp';
  readonly priority = 1;
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: FmpConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchNews(params: { symbols?: string[]; limit?: number }): Promise<RawNewsItem[]> {
    const limit = params.limit ?? 20;
    const path = params.symbols?.length
      ? `/stock_news?tickers=${params.symbols.join(',')}&limit=${limit}`
      : `/stock_news?limit=${limit}`;
    const data = await fmpFetch<FmpNewsResponse[]>(this.base, path, this.key, this.timeout);
    return (data ?? []).map(mapFmpNews);
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await fmpFetch<unknown>(this.base, '/stock_news?limit=1', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

export class FmpHistoricalDataAdapter implements HistoricalDataAdapter {
  readonly name = 'fmp';
  readonly priority = 1;
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: FmpConfig) {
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
    // FMP endpoint: /v3/historical-price-full/{symbol}?from=YYYY-MM-DD&to=YYYY-MM-DD
    const data = await fmpFetch<{ symbol: string; historical: FmpHistoricalBar[] }>(
      this.base,
      `/historical-price-full/${symbol}?from=${from}&to=${to}`,
      this.key,
      this.timeout,
    );
    if (!data?.historical?.length) return [];
    // FMP returns newest-first, reverse to chronological order
    return data.historical
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((bar) => ({
        symbol,
        date: bar.date,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume,
        adjClose: bar.adjClose,
      }));
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await fmpFetch<unknown>(this.base, '/quote/AAPL', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── FMP response types (internal) ──

interface FmpQuoteResponse {
  symbol: string;
  price: number;
  change: number;
  changesPercentage: number;
  volume: number;
  marketCap: number;
  pe: number;
  dayHigh: number;
  dayLow: number;
  open: number;
  previousClose: number;
  timestamp: number;
}

interface FmpIndexResponse {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changesPercentage: number;
}

interface FmpSectorResponse {
  sector: string;
  changesPercentage: string;
}

interface FmpMoverResponse {
  symbol: string;
  name: string;
  price: number;
  changesPercentage: number;
  change: number;
}

interface FmpHistoricalBar {
  date: string;       // "2026-04-03"
  open: number;
  high: number;
  low: number;
  close: number;
  adjClose: number;
  volume: number;
  unadjustedVolume?: number;
  change?: number;
  changePercent?: number;
  vwap?: number;
  label?: string;
  changeOverTime?: number;
}

interface FmpNewsResponse {
  title: string;
  text: string;
  site: string;
  url: string;
  publishedDate: string;
  symbol: string;
  image?: string;
}

function mapFmpQuote(q: FmpQuoteResponse): RawQuote {
  return {
    symbol: q.symbol,
    price: q.price,
    change: q.change,
    changePct: q.changesPercentage,
    volume: q.volume,
    marketCap: q.marketCap,
    peRatio: q.pe,
    dayHigh: q.dayHigh,
    dayLow: q.dayLow,
    open: q.open,
    previousClose: q.previousClose,
    timestamp: new Date(q.timestamp * 1000).toISOString(),
  };
}

function mapFmpMover(m: FmpMoverResponse): RawMover {
  return {
    symbol: m.symbol,
    name: m.name,
    price: m.price,
    changePct: m.changesPercentage,
    volume: 0, // FMP movers endpoint doesn't always include volume
  };
}

function mapFmpNews(n: FmpNewsResponse): RawNewsItem {
  return {
    title: n.title,
    summary: n.text?.slice(0, 300) ?? '',
    sourceName: n.site,
    sourceUrl: n.url,
    publishedAt: new Date(n.publishedDate).toISOString(),
    symbols: n.symbol ? n.symbol.split(',').map((s) => s.trim()) : [],
  };
}
