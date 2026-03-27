/** MarketAux adapter — entity-rich news (100 calls/day free tier). */

import type { NewsDataAdapter, HealthCheckResult } from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type { RawNewsItem } from './market-data-types.js';

export interface MarketAuxConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE = 'https://api.marketaux.com/v1';
const DEFAULT_TIMEOUT = 8_000;

async function maFetch<T>(base: string, path: string, apiKey: string, timeout: number): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${base}${path}${sep}api_token=${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new AdapterError('marketaux', `HTTP_${res.status}`, `MarketAux returned ${res.status}`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError('marketaux', 'FETCH_ERROR', String(err), err);
  } finally {
    clearTimeout(timer);
  }
}

export class MarketAuxNewsAdapter implements NewsDataAdapter {
  readonly name = 'marketaux';
  readonly priority = 3; // fallback after Newsdata.io and Finnhub
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: MarketAuxConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchNews(params: { symbols?: string[]; limit?: number }): Promise<RawNewsItem[]> {
    const limit = Math.min(params.limit ?? 10, 10); // Free tier returns max 3, but request more
    let path = `/news/all?language=en&limit=${limit}&filter_entities=true`;
    if (params.symbols?.length) {
      path += `&symbols=${params.symbols.join(',')}`;
    }

    const data = await maFetch<MaNewsResponse>(this.base, path, this.key, this.timeout);
    return (data.data ?? []).map(mapMaNews);
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await maFetch<unknown>(this.base, '/news/all?language=en&limit=1', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── MarketAux response types ──

interface MaNewsItem {
  title: string;
  description: string;
  snippet?: string;
  source: string;
  url: string;
  published_at: string;
  entities?: Array<{ symbol?: string; type?: string; sentiment_score?: number }>;
}

interface MaNewsResponse {
  data?: MaNewsItem[];
}

function mapMaNews(n: MaNewsItem): RawNewsItem {
  const symbols = (n.entities ?? [])
    .filter((e) => e.symbol && e.type === 'equity')
    .map((e) => e.symbol!)
    .slice(0, 5);

  const avgSentiment = (n.entities ?? [])
    .filter((e) => e.sentiment_score != null)
    .reduce((sum, e, _i, arr) => sum + (e.sentiment_score ?? 0) / arr.length, 0);

  const sentiment: RawNewsItem['sentiment'] =
    avgSentiment > 0.2 ? 'positive' : avgSentiment < -0.2 ? 'negative' : undefined;

  return {
    title: n.title,
    summary: n.description?.slice(0, 300) ?? n.snippet ?? '',
    sourceName: n.source,
    sourceUrl: n.url,
    publishedAt: new Date(n.published_at).toISOString(),
    symbols,
    sentiment,
    relevanceScore: symbols.length > 0 ? 0.8 : 0.5,
  };
}
