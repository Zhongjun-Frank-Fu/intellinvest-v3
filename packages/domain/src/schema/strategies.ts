import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const userGoals = sqliteTable(
  'user_goals',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    description: text('description'),
    targetAmount: text('target_amount'),
    targetDate: text('target_date'),
    priority: integer('priority').notNull().default(3),
    status: text('status', { enum: ['active', 'achieved', 'abandoned'] })
      .notNull()
      .default('active'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index('user_goals_user_id_idx').on(table.userId)],
);

export const strategies = sqliteTable(
  'strategies',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    goalId: text('goal_id')
      .notNull()
      .references(() => userGoals.id),
    name: text('name').notNull(),
    currentVersion: integer('current_version').notNull().default(1),
    status: text('status', { enum: ['draft', 'active', 'paused', 'archived'] })
      .notNull()
      .default('draft'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('strategies_user_id_idx').on(table.userId),
    index('strategies_goal_id_idx').on(table.goalId),
  ],
);

export const strategyVersions = sqliteTable(
  'strategy_versions',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    strategyId: text('strategy_id')
      .notNull()
      .references(() => strategies.id),
    version: integer('version').notNull(),
    methodology: text('methodology').notNull(),
    assetAllocation: text('asset_allocation', { mode: 'json' })
      .notNull()
      .$type<Record<string, unknown>>(),
    riskParameters: text('risk_parameters', { mode: 'json' })
      .notNull()
      .$type<Record<string, unknown>>(),
    constraints: text('constraints', { mode: 'json' }).$type<Record<
      string,
      unknown
    > | null>(),
    rationale: text('rationale'),
    aiRunId: text('ai_run_id'),
    changeReason: text('change_reason'),
    fitnessScore: integer('fitness_score'),
    fitnessEvaluatedAt: text('fitness_evaluated_at'),
    expectedReturn: real('expected_return'),
    riskScore: real('risk_score'),
    diversificationScore: real('diversification_score'),
    maxDrawdownEstimate: real('max_drawdown_estimate'),
    sharpeEstimate: real('sharpe_estimate'),
    backtestConfig: text('backtest_config', { mode: 'json' }).$type<Record<
      string,
      unknown
    > | null>(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index('strategy_versions_strategy_id_idx').on(table.strategyId)],
);
