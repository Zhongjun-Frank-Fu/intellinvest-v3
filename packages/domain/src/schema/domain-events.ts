import { sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Domain Events (Layer B — Event Log, append-only) ──

export const domainEvents = sqliteTable(
  'domain_events',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    eventType: text('event_type').notNull(),
    traceId: text('trace_id').notNull(),
    actorId: text('actor_id').notNull(),
    actorType: text('actor_type', {
      enum: ['user', 'system', 'ai'],
    }).notNull(),
    sourceModule: text('source_module').notNull(),
    payload: text('payload', { mode: 'json' })
      .notNull()
      .$type<Record<string, unknown>>(),
    schemaVersion: text('schema_version').notNull(),
    occurredAt: text('occurred_at').notNull(),
    recordedAt: text('recorded_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    processedAt: text('processed_at'),
  },
  (table) => [
    index('de_event_type_occurred_idx').on(table.eventType, table.occurredAt),
    index('de_trace_id_idx').on(table.traceId),
    index('de_actor_id_idx').on(table.actorId),
  ],
);
