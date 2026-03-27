import { sqliteTable, text, real, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { tactics } from './tactics.js';

export const tasks = sqliteTable(
  'tasks',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    tacticId: text('tactic_id')
      .notNull()
      .references(() => tactics.id),
    title: text('title').notNull(),
    description: text('description'),
    actionType: text('action_type', {
      enum: ['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research', 'alert'],
    }).notNull(),
    targetAsset: text('target_asset'),
    targetQuantity: text('target_quantity'),
    dueDate: text('due_date'),
    status: text('status', {
      enum: ['pending', 'active', 'completed', 'skipped', 'cancelled'],
    })
      .notNull()
      .default('pending'),

    /** Contract v0.1 — proposal-level type (complements execution-level actionType) */
    candidateTaskType: text('candidate_task_type', {
      enum: [
        'rebalance_review',
        'risk_alert',
        'watchlist_action',
        'research_task',
        'execution_check',
        'strategy_update_review',
      ],
    }),
    /** Links task to its generation run for audit */
    generationRunId: text('generation_run_id'),
    /** Task supersession: ID of the task this one replaced */
    supersededByTaskId: text('superseded_by_task_id'),
    /** GPT self-assessed confidence (0.0–1.0), used by scoring engine */
    confidenceScore: real('confidence_score'),

    aiRunId: text('ai_run_id'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('tasks_tactic_id_idx').on(table.tacticId),
    index('tasks_generation_run_id_idx').on(table.generationRunId),
  ],
);

export const dailyTasks = sqliteTable(
  'daily_tasks',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    taskId: text('task_id')
      .notNull()
      .references(() => tasks.id),
    scheduledDate: text('scheduled_date').notNull(),
    category: text('category', { enum: ['must', 'should', 'optional'] })
      .notNull()
      .default('should'),
    status: text('status', {
      enum: ['pending', 'in_progress', 'completed', 'skipped', 'deferred'],
    })
      .notNull()
      .default('pending'),
    completionNote: text('completion_note'),
    completedAt: text('completed_at'),
    /** Tracks why this task was refreshed/invalidated (Phase 5) */
    refreshReason: text('refresh_reason'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('daily_tasks_task_id_idx').on(table.taskId),
    index('daily_tasks_scheduled_date_idx').on(table.scheduledDate),
  ],
);
