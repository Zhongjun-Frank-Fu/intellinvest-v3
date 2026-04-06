/** Factory for creating MarketAdapterManager with configured providers. */

import { MarketAdapterManager } from './market-adapter-manager.js';
import type { MarketDataAdapter, TechnicalIndicatorAdapter, NewsDataAdapter, SocialSentimentAdapter, HistoricalDataAdapter } from './market-data-adapter.js';
import { MockMarketDataAdapter, MockTechnicalIndicatorAdapter, MockNewsDataAdapter, MockSocialSentimentAdapter } from './mock-market-data.js';
import { FmpMarketDataAdapter, FmpNewsAdapter, FmpHistoricalDataAdapter, type FmpConfig } from './fmp-adapter.js';
import { TwelveDataIndicatorAdapter, TwelveDataQuoteFallback, TwelveDataHistoricalAdapter, type TwelveDataConfig } from './twelve-data-adapter.js';
import { FinnhubMarketDataAdapter, FinnhubNewsAdapter, FinnhubSentimentAdapter, FinnhubHistoricalDataAdapter, type FinnhubConfig } from './finnhub-adapter.js';
import { StockTwitsSentimentAdapter } from './stocktwits-adapter.js';
import { AlphaVantageMarketDataAdapter, type AlphaVantageConfig } from './alpha-vantage-adapter.js';
import { MassiveMarketDataAdapter, type MassiveConfig } from './massive-adapter.js';
import { MarketAuxNewsAdapter, type MarketAuxConfig } from './marketaux-adapter.js';
import { NewsdataNewsAdapter, type NewsdataConfig } from './newsdata-adapter.js';

export interface MarketAdapterFactoryConfig {
  provider: 'mock' | 'live';
  fmp?: FmpConfig;
  twelveData?: TwelveDataConfig;
  finnhub?: FinnhubConfig;
  alphaVantage?: AlphaVantageConfig;
  massive?: MassiveConfig;
  marketaux?: MarketAuxConfig;
  newsdata?: NewsdataConfig;
}

export function createMarketAdapterManager(config: MarketAdapterFactoryConfig): MarketAdapterManager {
  if (config.provider === 'mock') {
    return new MarketAdapterManager({
      dataAdapters: [new MockMarketDataAdapter()],
      indicatorAdapters: [new MockTechnicalIndicatorAdapter()],
      newsAdapters: [new MockNewsDataAdapter()],
      sentimentAdapters: [new MockSocialSentimentAdapter()],
    });
  }

  // Live mode — build adapter lists from available API keys
  // Priority order determines failover sequence (lower number = tried first)
  const dataAdapters: MarketDataAdapter[] = [];
  const indicatorAdapters: TechnicalIndicatorAdapter[] = [];
  const newsAdapters: NewsDataAdapter[] = [];
  const sentimentAdapters: SocialSentimentAdapter[] = [];
  const historicalAdapters: HistoricalDataAdapter[] = [];

  // ── Data Adapters (quotes, indices, sectors, movers) ──

  // Finnhub: primary for quotes + indices + historical candles (60/min, generous)
  if (config.finnhub) {
    dataAdapters.push(new FinnhubMarketDataAdapter(config.finnhub));
    historicalAdapters.push(new FinnhubHistoricalDataAdapter(config.finnhub));
  }

  // FMP: secondary for quotes + sectors + movers + historical OHLCV
  if (config.fmp) {
    dataAdapters.push(new FmpMarketDataAdapter(config.fmp));
    historicalAdapters.push(new FmpHistoricalDataAdapter(config.fmp));
  }

  // Alpha Vantage: primary for sectors/movers (dedicated endpoints, 25/day)
  if (config.alphaVantage) {
    dataAdapters.push(new AlphaVantageMarketDataAdapter(config.alphaVantage));
  }

  // TwelveData: fallback for quotes only
  if (config.twelveData) {
    dataAdapters.push(new TwelveDataQuoteFallback(config.twelveData));
  }

  // Massive: last resort for quotes (5/min, delayed)
  if (config.massive) {
    dataAdapters.push(new MassiveMarketDataAdapter(config.massive));
  }

  // ── Indicator Adapters ──

  // TwelveData: primary for technical indicators (50+, 800/day) + historical OHLCV
  if (config.twelveData) {
    indicatorAdapters.push(new TwelveDataIndicatorAdapter(config.twelveData));
    historicalAdapters.push(new TwelveDataHistoricalAdapter(config.twelveData));
  }

  // ── News Adapters ──

  // Newsdata.io: primary for general news (200 credits/day)
  if (config.newsdata) {
    newsAdapters.push(new NewsdataNewsAdapter(config.newsdata));
  }

  // Finnhub: secondary, great for company-specific news
  if (config.finnhub) {
    newsAdapters.push(new FinnhubNewsAdapter(config.finnhub));
  }

  // MarketAux: tertiary, entity-rich news (100/day)
  if (config.marketaux) {
    newsAdapters.push(new MarketAuxNewsAdapter(config.marketaux));
  }

  // FMP: quaternary news fallback
  if (config.fmp) {
    newsAdapters.push(new FmpNewsAdapter(config.fmp));
  }

  // ── Sentiment Adapters ──

  // Finnhub: primary for social sentiment (Reddit + Twitter)
  if (config.finnhub) {
    sentimentAdapters.push(new FinnhubSentimentAdapter(config.finnhub));
  }

  // StockTwits: fallback (free, no API key needed)
  sentimentAdapters.push(new StockTwitsSentimentAdapter());

  // Always include mock as the last-resort fallback for every category
  // (ensures data is always returned even when all live adapters fail)
  dataAdapters.push(new MockMarketDataAdapter());
  indicatorAdapters.push(new MockTechnicalIndicatorAdapter());
  newsAdapters.push(new MockNewsDataAdapter());
  sentimentAdapters.push(new MockSocialSentimentAdapter());

  return new MarketAdapterManager({ dataAdapters, indicatorAdapters, newsAdapters, sentimentAdapters, historicalAdapters });
}
