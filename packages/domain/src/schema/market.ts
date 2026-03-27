import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

export const marketSnapshots = sqliteTable('market_snapshots', {
  id: text('id').primaryKey().$defaultFn(createId),
  snapshotDate: text('snapshot_date').notNull(),
  snapshotTime: text('snapshot_time').notNull(),
  indices: text('indices', { mode: 'json' })
    .notNull()
    .$type<Record<string, unknown>>(),
  trendBias: text('trend_bias', {
    enum: ['bullish', 'neutral', 'bearish'],
  }).notNull(),
  volatilityRegime: text('volatility_regime', {
    enum: ['low_vol', 'normal', 'elevated_vol', 'high_vol', 'crisis'],
  }).notNull(),
  keyDrivers: text('key_drivers', { mode: 'json' })
    .notNull()
    .$type<string[]>()
    .default([]),
  source: text('source').notNull(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const newsItems = sqliteTable('news_items', {
  id: text('id').primaryKey().$defaultFn(createId),
  title: text('title').notNull(),
  summary: text('summary'),
  sourceName: text('source_name').notNull(),
  sourceUrl: text('source_url').notNull(),
  publishedAt: text('published_at').notNull(),
  relevanceScore: text('relevance_score').notNull(),
  symbols: text('symbols', { mode: 'json' })
    .notNull()
    .$type<string[]>()
    .default([]),
  sentiment: text('sentiment', {
    enum: ['positive', 'neutral', 'negative'],
  }).notNull(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const sentimentSnapshots = sqliteTable('sentiment_snapshots', {
  id: text('id').primaryKey().$defaultFn(createId),
  snapshotDate: text('snapshot_date').notNull(),
  sentimentRegime: text('sentiment_regime', {
    enum: ['fear', 'neutral', 'greed'],
  }).notNull(),
  fearGreedIndex: integer('fear_greed_index').notNull(),
  confidence: text('confidence').notNull(),
  dataSources: text('data_sources', { mode: 'json' })
    .notNull()
    .$type<string[]>(),
  aiRunId: text('ai_run_id'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

// ── Stock Quotes (cached per-symbol, upserted on refresh) ──

export const stockQuotes = sqliteTable('stock_quotes', {
  id: text('id').primaryKey().$defaultFn(createId),
  symbol: text('symbol').notNull().unique(),
  price: text('price').notNull(),
  change: text('change').notNull(),
  changePct: text('change_pct').notNull(),
  volume: integer('volume'),
  marketCap: text('market_cap'),
  peRatio: text('pe_ratio'),
  dayHigh: text('day_high'),
  dayLow: text('day_low'),
  open: text('open'),
  previousClose: text('previous_close'),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

// ── Technical Indicators (cached per-symbol, upserted on refresh) ──

export const technicalIndicators = sqliteTable('technical_indicators', {
  id: text('id').primaryKey().$defaultFn(createId),
  symbol: text('symbol').notNull().unique(),
  indicatorData: text('indicator_data', { mode: 'json' })
    .notNull()
    .$type<Record<string, unknown>>(),
  source: text('source').notNull(),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

// ── Sector Performance (daily snapshot) ──

export const sectorPerformance = sqliteTable('sector_performance', {
  id: text('id').primaryKey().$defaultFn(createId),
  sector: text('sector').notNull(),
  changePct: text('change_pct').notNull(),
  snapshotDate: text('snapshot_date').notNull(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

// ── Market Movers (daily top gainers/losers) ──

export const marketMovers = sqliteTable('market_movers', {
  id: text('id').primaryKey().$defaultFn(createId),
  symbol: text('symbol').notNull(),
  name: text('name').notNull(),
  price: text('price').notNull(),
  changePct: text('change_pct').notNull(),
  volume: integer('volume'),
  moverType: text('mover_type', { enum: ['gainer', 'loser'] }).notNull(),
  snapshotDate: text('snapshot_date').notNull(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
