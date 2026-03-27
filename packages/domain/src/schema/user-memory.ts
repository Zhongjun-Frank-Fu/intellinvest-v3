import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const userMemories = sqliteTable(
  'user_memories',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    category: text('category', {
      enum: ['preference', 'behavior', 'emotion', 'constraint'],
    }).notNull(),
    key: text('key').notNull(),
    value: text('value').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('user_memories_user_category_key_idx').on(
      table.userId,
      table.category,
      table.key,
    ),
  ],
);
