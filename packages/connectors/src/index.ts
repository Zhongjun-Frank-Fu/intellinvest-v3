// @intellinvest/connectors — External service adapters

export type {
  BrokerAdapter,
  SubmitOrderInput,
  BrokerResult,
  OrderStatusResult,
} from './broker-adapter.js';

export { MockBrokerAdapter } from './mock-broker.js';
export { AlpacaBrokerAdapter, type AlpacaConfig } from './alpaca-broker.js';
export { createBrokerAdapter, type BrokerFactoryConfig } from './broker-factory.js';

// ── Market Data Adapters ──

export type {
  RawQuote,
  RawMarketData,
  RawSectorPerformance,
  RawMover,
  RawTechnicalIndicators,
  RawNewsItem,
  RawSocialSentiment,
  RawOHLCV,
} from './market-data-types.js';

// Zod validation schemas for runtime payload validation (adapters → pipeline)
export {
  RawQuoteSchema,
  RawOHLCVSchema,
  RawMoverSchema,
  RawSectorPerformanceSchema,
  RawNewsItemSchema,
  RawSocialSentimentSchema,
} from './market-data-types.js';

export type {
  MarketDataAdapter,
  TechnicalIndicatorAdapter,
  NewsDataAdapter,
  SocialSentimentAdapter,
  HistoricalDataAdapter,
  HealthCheckResult,
} from './market-data-adapter.js';
export { AdapterError } from './market-data-adapter.js';

export { MockMarketDataAdapter, MockTechnicalIndicatorAdapter, MockNewsDataAdapter, MockSocialSentimentAdapter } from './mock-market-data.js';
export { FmpMarketDataAdapter, FmpNewsAdapter, FmpHistoricalDataAdapter, type FmpConfig } from './fmp-adapter.js';
export { TwelveDataIndicatorAdapter, TwelveDataQuoteFallback, TwelveDataHistoricalAdapter, type TwelveDataConfig } from './twelve-data-adapter.js';
export { FinnhubMarketDataAdapter, FinnhubNewsAdapter, FinnhubSentimentAdapter, FinnhubHistoricalDataAdapter, type FinnhubConfig } from './finnhub-adapter.js';
export { StockTwitsSentimentAdapter } from './stocktwits-adapter.js';
export { AlphaVantageMarketDataAdapter, type AlphaVantageConfig } from './alpha-vantage-adapter.js';
export { MassiveMarketDataAdapter, type MassiveConfig } from './massive-adapter.js';
export { MarketAuxNewsAdapter, type MarketAuxConfig } from './marketaux-adapter.js';
export { NewsdataNewsAdapter, type NewsdataConfig } from './newsdata-adapter.js';

export { MarketAdapterManager } from './market-adapter-manager.js';
export { createMarketAdapterManager, type MarketAdapterFactoryConfig } from './market-adapter-factory.js';

// ── Circuit Breaker ──
export { CircuitBreaker, CircuitBreakerRegistry } from './circuit-breaker.js';
export type { CircuitState, CircuitBreakerMetrics, CircuitBreakerOptions } from './circuit-breaker.js';
