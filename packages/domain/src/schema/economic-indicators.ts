import { sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Economic Indicators (Layer A — Authoritative Data) ──

export const economicIndicators = sqliteTable(
  'economic_indicators',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    indicatorName: text('indicator_name').notNull(),
    value: text('value').notNull(),
    period: text('period').notNull(),
    releasedAt: text('released_at').notNull(),
    source: text('source').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('econ_ind_name_period_idx').on(table.indicatorName, table.period),
  ],
);
