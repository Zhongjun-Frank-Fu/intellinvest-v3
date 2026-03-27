import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

export const auditEvents = sqliteTable('audit_events', {
  id: text('id').primaryKey().$defaultFn(createId),
  traceId: text('trace_id').notNull(),
  actorId: text('actor_id').notNull(),
  actorType: text('actor_type', {
    enum: ['user', 'system', 'ai'],
  }).notNull(),
  module: text('module').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  beforeSnapshot: text('before_snapshot', { mode: 'json' }).$type<Record<
    string,
    unknown
  > | null>(),
  afterSnapshot: text('after_snapshot', { mode: 'json' }).$type<Record<
    string,
    unknown
  > | null>(),
  metadata: text('metadata', { mode: 'json' }).$type<Record<
    string,
    unknown
  > | null>(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
