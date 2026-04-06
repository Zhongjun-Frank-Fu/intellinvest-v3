/** Market data adapter interfaces — implement for each data provider. */

import type {
  RawQuote,
  RawMarketData,
  RawSectorPerformance,
  RawMover,
  RawTechnicalIndicators,
  RawNewsItem,
  RawSocialSentiment,
} from './market-data-types.js';

export interface HealthCheckResult {
  healthy: boolean;
  latencyMs: number;
}

/** Adapter for market quotes, indices, sectors, movers. */
export interface MarketDataAdapter {
  readonly name: string;
  readonly priority: number;

  fetchQuote(symbol: string): Promise<RawQuote>;
  fetchQuotes(symbols: string[]): Promise<RawQuote[]>;
  fetchSnapshot(symbols: string[]): Promise<RawMarketData>;
  fetchSectorPerformance(): Promise<RawSectorPerformance[]>;
  fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }>;
  healthCheck(): Promise<HealthCheckResult>;
}

/** Adapter for technical indicators (SMA, RSI, MACD, etc). */
export interface TechnicalIndicatorAdapter {
  readonly name: string;
  readonly priority: number;

  fetchIndicators(symbol: string, indicators: string[]): Promise<RawTechnicalIndicators>;
  healthCheck(): Promise<HealthCheckResult>;
}

/** Adapter for financial news. */
export interface NewsDataAdapter {
  readonly name: string;
  readonly priority: number;

  fetchNews(params: { symbols?: string[]; limit?: number }): Promise<RawNewsItem[]>;
  healthCheck(): Promise<HealthCheckResult>;
}

/** Adapter for social sentiment data. */
export interface SocialSentimentAdapter {
  readonly name: string;
  readonly priority: number;

  fetchSentiment(symbol: string): Promise<RawSocialSentiment>;
  healthCheck(): Promise<HealthCheckResult>;
}

/** Adapter for historical OHLCV (candle) data. */
export interface HistoricalDataAdapter {
  readonly name: string;
  readonly priority: number;

  fetchHistoricalBars(
    symbol: string,
    from: string,   // YYYY-MM-DD
    to: string,     // YYYY-MM-DD
    timeframe?: 'daily' | 'weekly' | 'monthly',
  ): Promise<import('./market-data-types.js').RawOHLCV[]>;
  healthCheck(): Promise<HealthCheckResult>;
}

/** Generic adapter error thrown by all implementations. */
export class AdapterError extends Error {
  constructor(
    public readonly adapterName: string,
    public readonly code: string,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(`[${adapterName}] ${message}`);
    this.name = 'AdapterError';
  }
}
