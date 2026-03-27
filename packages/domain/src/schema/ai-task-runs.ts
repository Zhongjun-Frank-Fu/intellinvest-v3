import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

/**
 * AI Task Runs — Tracks async AI task execution (T-005).
 *
 * Enqueued tasks return 202 Accepted with task_id.
 * Status polling via GET .../status/:task_id.
 */
export const aiTaskRuns = sqliteTable(
  'ai_task_runs',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id').notNull(),
    useCase: text('use_case').notNull(),
    status: text('status', { enum: ['pending', 'running', 'completed', 'failed'] })
      .notNull()
      .default('pending'),
    input: text('input'), // JSON-serialized input
    output: text('output'), // JSON-serialized output
    errorMessage: text('error_message'),
    aiRunId: text('ai_run_id'), // link to aiRuns after completion
    traceId: text('trace_id').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    startedAt: text('started_at'),
    completedAt: text('completed_at'),
  },
  (table) => [
    index('ai_task_runs_user_id_idx').on(table.userId),
    index('ai_task_runs_status_idx').on(table.status),
    index('ai_task_runs_trace_id_idx').on(table.traceId),
  ],
);
