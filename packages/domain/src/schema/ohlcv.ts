import { sqliteTable, text, integer, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Historical OHLCV Bars (Layer A — Authoritative Data) ──

export const ohlcvBars = sqliteTable(
  'ohlcv_bars',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    symbol: text('symbol').notNull(),
    barDate: text('bar_date').notNull(),
    timeframe: text('timeframe', {
      enum: ['daily', 'weekly', 'monthly'],
    }).notNull(),
    open: text('open').notNull(),
    high: text('high').notNull(),
    low: text('low').notNull(),
    close: text('close').notNull(),
    volume: integer('volume'),
    adjClose: text('adj_close'),
    source: text('source').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('ohlcv_symbol_date_tf_idx').on(
      table.symbol,
      table.barDate,
      table.timeframe,
    ),
    index('ohlcv_symbol_date_idx').on(table.symbol, table.barDate),
  ],
);
