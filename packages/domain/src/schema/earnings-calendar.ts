import { sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Earnings Calendar (Layer A — Authoritative Data) ──

export const earningsCalendar = sqliteTable(
  'earnings_calendar',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    symbol: text('symbol').notNull(),
    earningsDate: text('earnings_date').notNull(),
    fiscalQuarter: text('fiscal_quarter'),
    epsEstimate: text('eps_estimate'),
    epsActual: text('eps_actual'),
    revenueEstimate: text('revenue_estimate'),
    revenueActual: text('revenue_actual'),
    source: text('source').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('earnings_symbol_date_idx').on(table.symbol, table.earningsDate),
  ],
);
