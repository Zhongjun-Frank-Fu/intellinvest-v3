/** Mock adapters for development/testing — deterministic data, simulated latency. */

import type {
  MarketDataAdapter,
  TechnicalIndicatorAdapter,
  NewsDataAdapter,
  SocialSentimentAdapter,
  HealthCheckResult,
} from './market-data-adapter.js';
import type {
  RawQuote,
  RawMarketData,
  RawSectorPerformance,
  RawMover,
  RawTechnicalIndicators,
  RawNewsItem,
  RawSocialSentiment,
} from './market-data-types.js';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MOCK_QUOTES: Record<string, RawQuote> = {
  AAPL: { symbol: 'AAPL', price: 195.40, change: 2.17, changePct: 1.12, volume: 52_340_000, marketCap: 3_020_000_000_000, peRatio: 31.2, dayHigh: 196.10, dayLow: 193.20, open: 193.50, previousClose: 193.23, timestamp: new Date().toISOString() },
  NVDA: { symbol: 'NVDA', price: 924.32, change: 40.52, changePct: 4.58, volume: 45_670_000, marketCap: 2_280_000_000_000, peRatio: 65.8, dayHigh: 928.00, dayLow: 882.15, open: 885.00, previousClose: 883.80, timestamp: new Date().toISOString() },
  MSFT: { symbol: 'MSFT', price: 412.60, change: 3.48, changePct: 0.85, volume: 22_150_000, marketCap: 3_070_000_000_000, peRatio: 36.1, dayHigh: 414.20, dayLow: 409.80, open: 410.00, previousClose: 409.12, timestamp: new Date().toISOString() },
  GOOGL: { symbol: 'GOOGL', price: 172.35, change: 1.25, changePct: 0.73, volume: 18_200_000, marketCap: 2_150_000_000_000, peRatio: 25.4, dayHigh: 173.10, dayLow: 170.90, open: 171.20, previousClose: 171.10, timestamp: new Date().toISOString() },
  AMZN: { symbol: 'AMZN', price: 186.50, change: -1.30, changePct: -0.69, volume: 31_500_000, marketCap: 1_940_000_000_000, peRatio: 42.3, dayHigh: 188.20, dayLow: 185.60, open: 187.80, previousClose: 187.80, timestamp: new Date().toISOString() },
  TSLA: { symbol: 'TSLA', price: 178.20, change: -3.45, changePct: -1.90, volume: 67_800_000, marketCap: 568_000_000_000, peRatio: 48.5, dayHigh: 182.50, dayLow: 176.80, open: 181.60, previousClose: 181.65, timestamp: new Date().toISOString() },
  META: { symbol: 'META', price: 502.80, change: 8.15, changePct: 1.65, volume: 14_600_000, marketCap: 1_290_000_000_000, peRatio: 28.9, dayHigh: 505.00, dayLow: 494.20, open: 495.00, previousClose: 494.65, timestamp: new Date().toISOString() },
};

const MOCK_SECTORS: RawSectorPerformance[] = [
  { sector: 'Technology', changePct: 2.34, timestamp: new Date().toISOString() },
  { sector: 'Healthcare', changePct: 0.89, timestamp: new Date().toISOString() },
  { sector: 'Financials', changePct: 1.12, timestamp: new Date().toISOString() },
  { sector: 'Consumer Discretionary', changePct: -0.45, timestamp: new Date().toISOString() },
  { sector: 'Energy', changePct: -1.23, timestamp: new Date().toISOString() },
  { sector: 'Industrials', changePct: 0.67, timestamp: new Date().toISOString() },
  { sector: 'Real Estate', changePct: -0.89, timestamp: new Date().toISOString() },
  { sector: 'Utilities', changePct: 0.23, timestamp: new Date().toISOString() },
  { sector: 'Materials', changePct: 0.45, timestamp: new Date().toISOString() },
  { sector: 'Communication Services', changePct: 1.56, timestamp: new Date().toISOString() },
  { sector: 'Consumer Staples', changePct: 0.12, timestamp: new Date().toISOString() },
];

const MOCK_GAINERS: RawMover[] = [
  { symbol: 'SMCI', name: 'Super Micro Computer', price: 842.50, changePct: 12.3, volume: 18_500_000 },
  { symbol: 'PLTR', name: 'Palantir Technologies', price: 24.80, changePct: 8.7, volume: 45_200_000 },
  { symbol: 'MSTR', name: 'MicroStrategy', price: 1520.00, changePct: 7.2, volume: 8_300_000 },
  { symbol: 'SQ', name: 'Block Inc.', price: 78.40, changePct: 5.8, volume: 12_100_000 },
  { symbol: 'CRWD', name: 'CrowdStrike', price: 345.60, changePct: 4.9, volume: 6_700_000 },
];

const MOCK_LOSERS: RawMover[] = [
  { symbol: 'MRNA', name: 'Moderna Inc.', price: 98.20, changePct: -6.5, volume: 12_300_000 },
  { symbol: 'ENPH', name: 'Enphase Energy', price: 112.40, changePct: -5.2, volume: 7_800_000 },
  { symbol: 'RIVN', name: 'Rivian Automotive', price: 12.30, changePct: -4.8, volume: 22_400_000 },
  { symbol: 'COIN', name: 'Coinbase Global', price: 215.60, changePct: -3.9, volume: 9_500_000 },
  { symbol: 'SNAP', name: 'Snap Inc.', price: 11.20, changePct: -3.4, volume: 15_600_000 },
];

const MOCK_NEWS: RawNewsItem[] = [
  { title: 'Apple Reports Record Q1 Revenue, Services Growth Accelerates', summary: 'Apple Inc. posted quarterly revenue of $124.3B, beating estimates by $3.1B. Services segment grew 18% YoY.', sourceName: 'Bloomberg', sourceUrl: 'https://example.com/news/1', publishedAt: new Date(Date.now() - 3_600_000).toISOString(), symbols: ['AAPL'], sentiment: 'positive', relevanceScore: 0.95 },
  { title: 'Fed Holds Rates at 4.25%, Signals Potential Cut in June', summary: 'The Federal Reserve maintained its benchmark rate, but Chair Powell hinted at easing if inflation cools.', sourceName: 'Reuters', sourceUrl: 'https://example.com/news/2', publishedAt: new Date(Date.now() - 7_200_000).toISOString(), symbols: ['BND', 'TLT'], sentiment: 'positive', relevanceScore: 0.92 },
  { title: 'NVIDIA Announces Next-Gen AI Chip Architecture', summary: 'NVIDIA unveiled Blackwell Ultra, claiming 4x performance improvement for AI training workloads.', sourceName: 'TechCrunch', sourceUrl: 'https://example.com/news/3', publishedAt: new Date(Date.now() - 14_400_000).toISOString(), symbols: ['NVDA', 'AMD'], sentiment: 'positive', relevanceScore: 0.88 },
  { title: 'Bond Market Signals Caution as Yield Curve Steepens', summary: 'The 10Y-2Y spread widened to 45bps. Analysts note potential rotation from growth to value.', sourceName: 'Financial Times', sourceUrl: 'https://example.com/news/4', publishedAt: new Date(Date.now() - 28_800_000).toISOString(), symbols: ['BND', 'VTI'], sentiment: 'neutral', relevanceScore: 0.75 },
  { title: 'Small-Cap Stocks Underperform as Risk Appetite Narrows', summary: 'Russell 2000 fell as investors rotated into mega-cap safety. Breadth indicators weaken.', sourceName: 'MarketWatch', sourceUrl: 'https://example.com/news/5', publishedAt: new Date(Date.now() - 36_000_000).toISOString(), symbols: [], sentiment: 'negative', relevanceScore: 0.60 },
];

export class MockMarketDataAdapter implements MarketDataAdapter {
  readonly name = 'mock';
  readonly priority = 99;

  async fetchQuote(symbol: string): Promise<RawQuote> {
    await delay(50);
    const q = MOCK_QUOTES[symbol];
    if (q) return { ...q, timestamp: new Date().toISOString() };
    return { symbol, price: 100, change: 0.5, changePct: 0.5, volume: 1_000_000, dayHigh: 101, dayLow: 99, open: 99.5, previousClose: 99.5, timestamp: new Date().toISOString() };
  }

  async fetchQuotes(symbols: string[]): Promise<RawQuote[]> {
    return Promise.all(symbols.map((s) => this.fetchQuote(s)));
  }

  async fetchSnapshot(_symbols: string[]): Promise<RawMarketData> {
    await delay(50);
    return {
      indices: {
        'S&P 500': { value: 5842.31, change: 45.23, changePct: 0.78 },
        'NASDAQ': { value: 18924.56, change: 210.34, changePct: 1.12 },
        'Dow Jones': { value: 42156.78, change: 188.92, changePct: 0.45 },
        'Russell 2000': { value: 2156.34, change: -4.96, changePct: -0.23 },
        'VIX': { value: 16.8, change: -0.74, changePct: -4.2 },
      },
      timestamp: new Date().toISOString(),
    };
  }

  async fetchSectorPerformance(): Promise<RawSectorPerformance[]> {
    await delay(30);
    return MOCK_SECTORS.map((s) => ({ ...s, timestamp: new Date().toISOString() }));
  }

  async fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }> {
    await delay(30);
    return { gainers: [...MOCK_GAINERS], losers: [...MOCK_LOSERS] };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return { healthy: true, latencyMs: 1 };
  }
}

export class MockTechnicalIndicatorAdapter implements TechnicalIndicatorAdapter {
  readonly name = 'mock';
  readonly priority = 99;

  async fetchIndicators(symbol: string, _indicators: string[]): Promise<RawTechnicalIndicators> {
    await delay(40);
    return {
      symbol,
      sma20: 191.5,
      sma50: 188.2,
      sma200: 182.4,
      rsi14: 62.3,
      macd: { value: 2.1, signal: 1.8, histogram: 0.3 },
      bollinger: { upper: 198.5, middle: 191.5, lower: 184.5 },
      timestamp: new Date().toISOString(),
    };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return { healthy: true, latencyMs: 1 };
  }
}

export class MockNewsDataAdapter implements NewsDataAdapter {
  readonly name = 'mock';
  readonly priority = 99;

  async fetchNews(_params: { symbols?: string[]; limit?: number }): Promise<RawNewsItem[]> {
    await delay(40);
    return [...MOCK_NEWS];
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return { healthy: true, latencyMs: 1 };
  }
}

export class MockSocialSentimentAdapter implements SocialSentimentAdapter {
  readonly name = 'mock';
  readonly priority = 99;

  async fetchSentiment(symbol: string): Promise<RawSocialSentiment> {
    await delay(30);
    return {
      symbol,
      score: 0.65,
      volume: 1250,
      trending: true,
      source: 'mock',
      timestamp: new Date().toISOString(),
    };
  }

  async healthCheck(): Promise<HealthCheckResult> {
    return { healthy: true, latencyMs: 1 };
  }
}
