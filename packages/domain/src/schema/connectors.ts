import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const connectorAccounts = sqliteTable('connector_accounts', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  connectorType: text('connector_type', {
    enum: ['broker', 'email', 'messaging'],
  }).notNull(),
  providerName: text('provider_name').notNull(),
  status: text('status', {
    enum: ['connected', 'disconnected', 'error'],
  })
    .notNull()
    .default('disconnected'),
  credentialsRef: text('credentials_ref').notNull(),
  metadata: text('metadata', { mode: 'json' }).$type<Record<
    string,
    unknown
  > | null>(),
  lastSyncedAt: text('last_synced_at'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const connectorActions = sqliteTable(
  'connector_actions',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    connectorAccountId: text('connector_account_id')
      .notNull()
      .references(() => connectorAccounts.id),
    actionType: text('action_type', {
      enum: ['send_order', 'send_email', 'send_message', 'sync_data'],
    }).notNull(),
    payload: text('payload', { mode: 'json' })
      .notNull()
      .$type<Record<string, unknown>>(),
    status: text('status', {
      enum: ['pending', 'submitted', 'success', 'failed'],
    })
      .notNull()
      .default('pending'),
    result: text('result', { mode: 'json' }).$type<Record<
      string,
      unknown
    > | null>(),
    errorMessage: text('error_message'),
    idempotencyKey: text('idempotency_key').notNull(),
    traceId: text('trace_id').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('connector_actions_idempotency_key_idx').on(
      table.idempotencyKey,
    ),
  ],
);
