/** Newsdata.io adapter — high-volume financial news (200 credits/day free tier). */

import type { NewsDataAdapter, HealthCheckResult } from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type { RawNewsItem } from './market-data-types.js';

export interface NewsdataConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

const DEFAULT_BASE = 'https://newsdata.io/api/1';
const DEFAULT_TIMEOUT = 10_000;

async function ndFetch<T>(base: string, path: string, apiKey: string, timeout: number): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const url = `${base}${path}${sep}apikey=${apiKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new AdapterError('newsdata', `HTTP_${res.status}`, `Newsdata.io returned ${res.status}`);
    const json = (await res.json()) as Record<string, unknown>;
    if (json.status === 'error') throw new AdapterError('newsdata', 'API_ERROR', String((json.results as any)?.message ?? (json as any).message ?? 'Unknown error'));
    return json as T;
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError('newsdata', 'FETCH_ERROR', String(err), err);
  } finally {
    clearTimeout(timer);
  }
}

export class NewsdataNewsAdapter implements NewsDataAdapter {
  readonly name = 'newsdata';
  readonly priority = 1; // primary for general news
  private base: string;
  private key: string;
  private timeout: number;

  constructor(config: NewsdataConfig) {
    this.key = config.apiKey;
    this.base = config.baseUrl ?? DEFAULT_BASE;
    this.timeout = config.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchNews(params: { symbols?: string[]; limit?: number }): Promise<RawNewsItem[]> {
    const size = Math.min(params.limit ?? 10, 10); // max 10 per request on free tier
    let path = `/latest?language=en&category=business&size=${size}`;

    // Use symbols as keyword search
    const searchSymbols = params.symbols?.length ? params.symbols : [];
    if (searchSymbols.length) {
      const q = searchSymbols.join(' OR ');
      path += `&q=${encodeURIComponent(q)}`;
    }

    const data = await ndFetch<NdNewsResponse>(this.base, path, this.key, this.timeout);
    return (data.results ?? []).map(n => {
      const item = mapNdNews(n);
      // Newsdata free tier doesn't tag symbols, so if we searched by symbols,
      // tag results with the searched symbols that appear in title/content
      if (searchSymbols.length && item.symbols.length === 0) {
        const textToSearch = `${n.title ?? ''} ${n.description ?? ''} ${n.content ?? ''}`.toUpperCase();
        item.symbols = searchSymbols.filter(s => textToSearch.includes(s.toUpperCase()));
      }
      return item;
    });
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      await ndFetch<unknown>(this.base, '/latest?language=en&category=business&size=1', this.key, 5_000);
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── Newsdata.io response types ──

interface NdNewsItem {
  title: string;
  description?: string;
  content?: string;
  source_id: string;
  source_name?: string;
  link: string;
  pubDate: string;
  category?: string[];
  sentiment?: string; // positive, neutral, negative
  sentiment_stats?: { positive: number; neutral: number; negative: number };
}

interface NdNewsResponse {
  results?: NdNewsItem[];
  totalResults?: number;
}

function mapNdNews(n: NdNewsItem): RawNewsItem {
  let sentiment: RawNewsItem['sentiment'];
  if (n.sentiment === 'positive') sentiment = 'positive';
  else if (n.sentiment === 'negative') sentiment = 'negative';
  else if (n.sentiment_stats) {
    const s = n.sentiment_stats;
    if (s.positive > s.negative && s.positive > s.neutral) sentiment = 'positive';
    else if (s.negative > s.positive && s.negative > s.neutral) sentiment = 'negative';
  }

  return {
    title: n.title,
    summary: (n.description ?? n.content ?? '').slice(0, 300),
    sourceName: n.source_name ?? n.source_id,
    sourceUrl: n.link,
    publishedAt: new Date(n.pubDate).toISOString(),
    symbols: [], // Newsdata.io doesn't tag symbols in free tier
    sentiment,
  };
}
