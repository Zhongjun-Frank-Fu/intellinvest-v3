import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Portfolio Snapshots (Layer C — Derived / Materialized) ──

export const portfolioSnapshots = sqliteTable(
  'portfolio_snapshots',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    portfolioId: text('portfolio_id').notNull(),
    snapshotDate: text('snapshot_date').notNull(),
    totalValue: text('total_value').notNull(),
    cashBalance: text('cash_balance').notNull(),
    investedValue: text('invested_value').notNull(),
    dayPnl: text('day_pnl'),
    dayPnlPct: text('day_pnl_pct'),
    totalPnl: text('total_pnl'),
    totalPnlPct: text('total_pnl_pct'),
    positionsData: text('positions_data', { mode: 'json' })
      .notNull()
      .$type<Record<string, unknown>[]>(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('ps_portfolio_date_idx').on(
      table.portfolioId,
      table.snapshotDate,
    ),
  ],
);
