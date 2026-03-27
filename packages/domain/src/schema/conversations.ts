import { sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const conversations = sqliteTable(
  'conversations',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull().default('New Conversation'),
    context: text('context'),
    status: text('status', { enum: ['active', 'archived'] })
      .notNull()
      .default('active'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    sessionState: text('session_state'),
  },
  (table) => [
    index('conversations_user_id_idx').on(table.userId),
    index('conversations_user_status_idx').on(table.userId, table.status),
  ],
);

export const conversationMessages = sqliteTable(
  'conversation_messages',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    content: text('content').notNull(),
    cardData: text('card_data'),
    emotion: text('emotion'),
    setupState: text('setup_state'),
    sessionState: text('session_state'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('conv_messages_conversation_id_idx').on(table.conversationId),
  ],
);
