import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';
import { strategies } from './strategies.js';

export const reports = sqliteTable('reports', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  reportType: text('report_type', {
    enum: ['daily', 'weekly', 'monthly', 'strategy_review'],
  }).notNull(),
  periodStart: text('period_start').notNull(),
  periodEnd: text('period_end').notNull(),
  currentVersion: integer('current_version').notNull().default(1),
  status: text('status', { enum: ['generating', 'ready', 'failed'] })
    .notNull()
    .default('generating'),
  /** AI-generated report content stored as JSON string */
  content: text('content'),
  /** Optional FK to a specific strategy for strategy_review reports */
  strategyId: text('strategy_id')
    .references(() => strategies.id),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
