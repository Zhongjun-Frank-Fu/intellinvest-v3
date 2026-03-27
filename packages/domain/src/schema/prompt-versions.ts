import { sqliteTable, text, integer, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Prompt Versions (Layer E — Operational / Config) ──

export const promptVersions = sqliteTable(
  'prompt_versions',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    promptId: text('prompt_id').notNull(),
    version: text('version').notNull(),
    useCase: text('use_case').notNull(),
    systemPrompt: text('system_prompt').notNull(),
    userTemplate: text('user_template').notNull(),
    model: text('model').notNull(),
    maxTokens: integer('max_tokens').notNull(),
    temperature: text('temperature').notNull(),
    outputSchemaRef: text('output_schema_ref'),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdBy: text('created_by'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('pv_prompt_version_idx').on(table.promptId, table.version),
    index('pv_use_case_idx').on(table.useCase),
  ],
);
