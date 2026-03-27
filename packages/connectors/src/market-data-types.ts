/** Raw types returned by external market data APIs — adapter implementations map provider responses to these. */

export interface RawQuote {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  volume: number;
  marketCap?: number;
  peRatio?: number;
  dayHigh: number;
  dayLow: number;
  open: number;
  previousClose: number;
  timestamp: string;
}

export interface RawMarketData {
  indices: Record<string, { value: number; change: number; changePct: number }>;
  timestamp: string;
}

export interface RawSectorPerformance {
  sector: string;
  changePct: number;
  timestamp: string;
}

export interface RawMover {
  symbol: string;
  name: string;
  price: number;
  changePct: number;
  volume: number;
}

export interface RawTechnicalIndicators {
  symbol: string;
  sma20?: number;
  sma50?: number;
  sma200?: number;
  rsi14?: number;
  macd?: { value: number; signal: number; histogram: number };
  bollinger?: { upper: number; middle: number; lower: number };
  timestamp: string;
}

export interface RawNewsItem {
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  symbols: string[];
  sentiment?: 'positive' | 'neutral' | 'negative';
  relevanceScore?: number;
}

export interface RawSocialSentiment {
  symbol: string;
  score: number; // -1 to 1
  volume: number; // mention count
  trending: boolean;
  source: string;
  timestamp: string;
}

// ── Data Architecture Upgrade v0.2 — New Raw Types ──

export interface RawOHLCV {
  symbol: string;
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  adjClose?: number;
}

export interface RawFinancialStatement {
  symbol: string;
  statementType: 'income' | 'balance_sheet' | 'cash_flow';
  period: 'annual' | 'quarterly';
  fiscalDate: string; // YYYY-MM-DD
  filedDate?: string;
  data: Record<string, unknown>; // provider-specific fields stored as-is
}

export interface RawCompanyProfile {
  symbol: string;
  name: string;
  sector?: string;
  industry?: string;
  marketCap?: number;
  description?: string;
  ceo?: string;
  website?: string;
  employees?: number;
  ipoDate?: string;
  exchange?: string;
  country?: string;
  logoUrl?: string;
}

export interface RawAnalystRating {
  symbol: string;
  analystName?: string;
  firm: string;
  rating: 'strong_buy' | 'buy' | 'hold' | 'sell' | 'strong_sell';
  targetPrice?: number;
  publishedAt: string;
}

export interface RawEarningsEvent {
  symbol: string;
  earningsDate: string;
  fiscalQuarter?: string;
  epsEstimate?: number;
  epsActual?: number;
  revenueEstimate?: number;
  revenueActual?: number;
}

export interface RawEconomicIndicator {
  indicatorName: string;
  value: number;
  period: string; // e.g. '2026-Q1', '2026-02'
  releasedAt: string;
}
