import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Feature Flags (Layer E — Operational / Config) ──

export const featureFlags = sqliteTable('feature_flags', {
  id: text('id').primaryKey().$defaultFn(createId),
  flagKey: text('flag_key').notNull().unique(),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  description: text('description'),
  scope: text('scope', { enum: ['global', 'user'] })
    .notNull()
    .default('global'),
  metadata: text('metadata', { mode: 'json' }).$type<Record<string, unknown>>(),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
