/** StockTwits adapter — social sentiment (free, no API key). */

import type { SocialSentimentAdapter, HealthCheckResult } from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type { RawSocialSentiment } from './market-data-types.js';

const DEFAULT_BASE = 'https://api.stocktwits.com/api/2';
const DEFAULT_TIMEOUT = 8_000;

export class StockTwitsSentimentAdapter implements SocialSentimentAdapter {
  readonly name = 'stocktwits';
  readonly priority = 2; // fallback after Finnhub
  private base: string;
  private timeout: number;

  constructor(config?: { baseUrl?: string; timeoutMs?: number }) {
    this.base = config?.baseUrl ?? DEFAULT_BASE;
    this.timeout = config?.timeoutMs ?? DEFAULT_TIMEOUT;
  }

  async fetchSentiment(symbol: string): Promise<RawSocialSentiment> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);
    try {
      const res = await fetch(`${this.base}/streams/symbol/${symbol}.json`, { signal: controller.signal });
      if (!res.ok) throw new AdapterError('stocktwits', `HTTP_${res.status}`, `StockTwits returned ${res.status}`);
      const data = (await res.json()) as StResponse;

      const messages = data.messages ?? [];
      let bullish = 0;
      let bearish = 0;
      for (const msg of messages) {
        if (msg.entities?.sentiment?.basic === 'Bullish') bullish++;
        if (msg.entities?.sentiment?.basic === 'Bearish') bearish++;
      }
      const total = bullish + bearish;
      const score = total > 0 ? (bullish - bearish) / total : 0;

      return {
        symbol,
        score: Math.round(score * 100) / 100,
        volume: messages.length,
        trending: data.symbol?.is_following ?? false,
        source: 'stocktwits',
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof AdapterError) throw err;
      throw new AdapterError('stocktwits', 'FETCH_ERROR', String(err), err);
    } finally {
      clearTimeout(timer);
    }
  }

  async healthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    try {
      const res = await fetch(`${this.base}/streams/symbol/AAPL.json`);
      return { healthy: res.ok, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

// ── StockTwits response types (internal) ──

interface StMessage {
  entities?: {
    sentiment?: { basic?: 'Bullish' | 'Bearish' };
  };
}

interface StResponse {
  messages?: StMessage[];
  symbol?: { is_following?: boolean };
}
