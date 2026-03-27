import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

export const aiRuns = sqliteTable(
  'ai_runs',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    traceId: text('trace_id').notNull(),
    useCase: text('use_case').notNull(),
    promptId: text('prompt_id').notNull(),
    promptVersion: text('prompt_version').notNull(),
    providerId: text('provider_id').notNull(),
    modelId: text('model_id').notNull(),
    inputHash: text('input_hash').notNull(),
    outputValid: integer('output_valid', { mode: 'boolean' }).notNull(),
    fallbackUsed: integer('fallback_used', { mode: 'boolean' })
      .notNull()
      .default(false),
    latencyMs: integer('latency_ms').notNull(),
    tokenInput: integer('token_input').notNull(),
    tokenOutput: integer('token_output').notNull(),
    errorMessage: text('error_message'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index('ai_runs_created_at_idx').on(table.createdAt)],
);
