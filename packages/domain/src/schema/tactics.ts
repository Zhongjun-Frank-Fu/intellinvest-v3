import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { strategyVersions } from './strategies.js';

export const tactics = sqliteTable(
  'tactics',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    strategyVersionId: text('strategy_version_id')
      .notNull()
      .references(() => strategyVersions.id),
    title: text('title').notNull(),
    description: text('description').notNull(),
    actionType: text('action_type', {
      enum: ['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research'],
    }).notNull(),
    targetAsset: text('target_asset'),
    frequency: text('frequency', {
      enum: ['once', 'daily', 'weekly', 'monthly', 'quarterly'],
    }).notNull(),
    parameters: text('parameters', { mode: 'json' }).$type<Record<
      string,
      unknown
    > | null>(),
    priority: integer('priority').notNull().default(3),
    status: text('status', {
      enum: ['active', 'paused', 'completed', 'cancelled'],
    })
      .notNull()
      .default('active'),
    aiRunId: text('ai_run_id'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index('tactics_strategy_version_id_idx').on(table.strategyVersionId)],
);
