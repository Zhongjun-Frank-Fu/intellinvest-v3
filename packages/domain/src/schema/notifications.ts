import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const notifications = sqliteTable('notifications', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  type: text('type', {
    enum: ['info', 'warning', 'success', 'error', 'action'],
  }).notNull(),
  title: text('title').notNull(),
  description: text('description'),
  icon: text('icon').notNull().default('info'),
  href: text('href'),
  read: integer('read', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
