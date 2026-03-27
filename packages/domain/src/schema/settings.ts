import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const userSettings = sqliteTable('user_settings', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => users.id),
  theme: text('theme', { enum: ['light', 'dark', 'auto'] })
    .notNull()
    .default('auto'),
  language: text('language').notNull().default('en'),
  currency: text('currency').notNull().default('USD'),
  timezone: text('timezone').notNull().default('America/New_York'),
  notificationsEnabled: text('notifications_enabled', { mode: 'json' })
    .notNull()
    .$type<Record<string, boolean>>()
    .default({ execution: true, task: true, market: true, portfolio: true, system: true }),
  tradingDefaults: text('trading_defaults', { mode: 'json' })
    .notNull()
    .$type<Record<string, unknown>>()
    .default({ order_type: 'market', time_in_force: 'day', confirm_before_execute: true }),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
