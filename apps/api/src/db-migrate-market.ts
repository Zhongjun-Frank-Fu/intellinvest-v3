/**
 * Migration: Align market data tables with Drizzle schema.
 * Run: npx tsx apps/api/src/db-migrate-market.ts
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const dbPath = process.env.SQLITE_PATH ?? './dev.db';
console.log(`[migrate] Migrating market tables in: ${dbPath}`);

const client = createClient({ url: `file:${dbPath}` });
const db = drizzle(client);

const statements = [
  // Drop old market tables with mismatched columns
  `DROP TABLE IF EXISTS stock_quotes`,
  `DROP TABLE IF EXISTS technical_indicators`,
  `DROP TABLE IF EXISTS sector_performance`,
  `DROP TABLE IF EXISTS market_movers`,
  // Drop v0.2 tables if they exist (clean slate)
  `DROP TABLE IF EXISTS ohlcv_bars`,
  `DROP TABLE IF EXISTS financial_statements`,
  `DROP TABLE IF EXISTS company_profiles`,
  `DROP TABLE IF EXISTS analyst_ratings`,
  `DROP TABLE IF EXISTS earnings_calendar`,
  `DROP TABLE IF EXISTS economic_indicators`,

  // Recreate market tables aligned with Drizzle schema
  `CREATE TABLE stock_quotes (id TEXT PRIMARY KEY, symbol TEXT NOT NULL UNIQUE, price TEXT NOT NULL, change TEXT NOT NULL, change_pct TEXT NOT NULL, volume INTEGER, market_cap TEXT, pe_ratio TEXT, day_high TEXT, day_low TEXT, open TEXT, previous_close TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE technical_indicators (id TEXT PRIMARY KEY, symbol TEXT NOT NULL UNIQUE, indicator_data TEXT NOT NULL, source TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE sector_performance (id TEXT PRIMARY KEY, sector TEXT NOT NULL, change_pct TEXT NOT NULL, snapshot_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE market_movers (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, name TEXT NOT NULL, price TEXT NOT NULL, change_pct TEXT NOT NULL, volume INTEGER, mover_type TEXT NOT NULL, snapshot_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,

  // v0.2 new tables
  `CREATE TABLE ohlcv_bars (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, bar_date TEXT NOT NULL, timeframe TEXT NOT NULL, open TEXT NOT NULL, high TEXT NOT NULL, low TEXT NOT NULL, close TEXT NOT NULL, volume INTEGER, adj_close TEXT, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX ohlcv_symbol_date_tf_idx ON ohlcv_bars(symbol, bar_date, timeframe)`,
  `CREATE INDEX ohlcv_symbol_date_idx ON ohlcv_bars(symbol, bar_date)`,
  `CREATE TABLE financial_statements (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, statement_type TEXT NOT NULL, period TEXT NOT NULL, fiscal_date TEXT NOT NULL, filed_date TEXT, data TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX fin_stmt_unique_idx ON financial_statements(symbol, statement_type, period, fiscal_date)`,
  `CREATE TABLE company_profiles (id TEXT PRIMARY KEY, symbol TEXT NOT NULL UNIQUE, name TEXT NOT NULL, sector TEXT, industry TEXT, market_cap TEXT, description TEXT, ceo TEXT, website TEXT, employees INTEGER, ipo_date TEXT, exchange TEXT, country TEXT, logo_url TEXT, source TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE TABLE analyst_ratings (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, analyst_name TEXT, firm TEXT NOT NULL, rating TEXT NOT NULL, target_price TEXT, published_at TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX analyst_ratings_symbol_idx ON analyst_ratings(symbol)`,
  `CREATE TABLE earnings_calendar (id TEXT PRIMARY KEY, symbol TEXT NOT NULL, earnings_date TEXT NOT NULL, fiscal_quarter TEXT, eps_estimate TEXT, eps_actual TEXT, revenue_estimate TEXT, revenue_actual TEXT, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX earnings_symbol_date_idx ON earnings_calendar(symbol, earnings_date)`,
  `CREATE TABLE economic_indicators (id TEXT PRIMARY KEY, indicator_name TEXT NOT NULL, value TEXT NOT NULL, period TEXT NOT NULL, released_at TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX econ_ind_name_period_idx ON economic_indicators(indicator_name, period)`,
];

for (const stmt of statements) {
  await db.run(sql.raw(stmt));
}

console.log(`[migrate] Executed ${statements.length} statements — market tables aligned with Drizzle schema`);
client.close();
