/**
 * form_cages — Drizzle ORM table for FormCage persistence.
 *
 * FEAT-15 · CP-05
 */

import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const formCages = sqliteTable(
  'form_cages',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    formType: text('form_type').notNull(),
    cardId: text('card_id').notNull(),
    sessionId: text('session_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    status: text('status', {
      enum: ['caged', 'active', 'paused', 'published', 'expired'],
    })
      .notNull()
      .default('caged'),
    ttlMs: integer('ttl_ms').notNull().default(1_800_000), // 30 min
    schemaJson: text('schema_json', { mode: 'json' })
      .notNull()
      .$type<Record<string, unknown>>(),
    draftJson: text('draft_json', { mode: 'json' })
      .notNull()
      .default(sql`'{}'`)
      .$type<Record<string, unknown>>(),
    historyJson: text('history_json', { mode: 'json' })
      .notNull()
      .default(sql`'[]'`)
      .$type<Array<Record<string, unknown>>>(),
    prefilledJson: text('prefilled_json', { mode: 'json' })
      .notNull()
      .default(sql`'{}'`)
      .$type<Record<string, unknown>>(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('form_cages_user_status_idx').on(table.userId, table.status),
    index('form_cages_session_idx').on(table.sessionId),
    index('form_cages_card_idx').on(table.cardId),
  ],
);
