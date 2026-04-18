/** Raw types returned by external market data APIs — adapter implementations map provider responses to these. */

import { z } from 'zod';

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

// ── Runtime Validation Schemas ─────────────────────────────────────────────
// Adapters call .safeParse() on each item before pushing to pipeline/DB.
// Rejected items are dropped and logged (see MarketDataGateway.safeParseOrWarn).

const SymbolSchema = z.string().min(1).max(12).regex(/^[A-Z0-9.^=-]+$/i);
const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const IsoDateTimeSchema = z.string().min(10); // ISO 8601 or YYYY-MM-DD

export const RawQuoteSchema = z.object({
  symbol: SymbolSchema,
  price: z.number().nonnegative(),
  change: z.number(),
  changePct: z.number(),           // Percentage value (e.g. 1.5 == 1.5%), NOT decimal (0.015)
  volume: z.number().nonnegative(),
  marketCap: z.number().nonnegative().optional(),
  peRatio: z.number().optional(),
  dayHigh: z.number().nonnegative(),
  dayLow: z.number().nonnegative(),
  open: z.number().nonnegative(),
  previousClose: z.number().nonnegative(),
  timestamp: IsoDateTimeSchema,
});

export const RawOHLCVSchema = z.object({
  symbol: SymbolSchema,
  date: IsoDateSchema,
  open: z.number().positive(),
  high: z.number().positive(),
  low: z.number().positive(),
  close: z.number().positive(),
  volume: z.number().nonnegative(),
  adjClose: z.number().positive().optional(),
}).refine(
  (b: { high: number; low: number; open: number; close: number }) =>
    b.high >= b.low && b.high >= b.open && b.high >= b.close && b.low <= b.open && b.low <= b.close,
  { message: 'OHLC invariant violated (high must be >= open/close and >= low; low must be <= open/close)' },
);

export const RawMoverSchema = z.object({
  symbol: SymbolSchema,
  name: z.string().min(1),
  price: z.number().nonnegative(),
  changePct: z.number(),
  volume: z.number().nonnegative(),
});

export const RawSectorPerformanceSchema = z.object({
  sector: z.string().min(1),
  changePct: z.number(),
  timestamp: IsoDateTimeSchema,
});

export const RawNewsItemSchema = z.object({
  title: z.string().min(1).max(500),
  summary: z.string(),
  sourceName: z.string().min(1),
  sourceUrl: z.string().url(),
  publishedAt: IsoDateTimeSchema,
  symbols: z.array(SymbolSchema),
  sentiment: z.enum(['positive', 'neutral', 'negative']).optional(),
  relevanceScore: z.number().min(0).max(1).optional(),
});

export const RawSocialSentimentSchema = z.object({
  symbol: SymbolSchema,
  score: z.number().min(-1).max(1),
  volume: z.number().nonnegative(),
  trending: z.boolean(),
  source: z.string().min(1),
  timestamp: IsoDateTimeSchema,
});
