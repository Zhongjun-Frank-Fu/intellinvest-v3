import { sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Analyst Ratings (Layer A — Authoritative Data) ──

export const analystRatings = sqliteTable(
  'analyst_ratings',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    symbol: text('symbol').notNull(),
    analystName: text('analyst_name'),
    firm: text('firm').notNull(),
    rating: text('rating', {
      enum: ['strong_buy', 'buy', 'hold', 'sell', 'strong_sell'],
    }).notNull(),
    targetPrice: text('target_price'),
    publishedAt: text('published_at').notNull(),
    source: text('source').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('analyst_ratings_symbol_idx').on(table.symbol),
  ],
);
