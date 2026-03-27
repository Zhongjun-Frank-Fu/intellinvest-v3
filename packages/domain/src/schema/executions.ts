import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';
import { portfolios } from './portfolios.js';

export const executionIntents = sqliteTable('execution_intents', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  portfolioId: text('portfolio_id')
    .notNull()
    .references(() => portfolios.id),
  dailyTaskId: text('daily_task_id'),
  intentType: text('intent_type', {
    enum: ['buy', 'sell', 'rebalance'],
  }).notNull(),
  symbol: text('symbol').notNull(),
  quantity: text('quantity').notNull(),
  rationale: text('rationale'),
  riskLevel: text('risk_level', { enum: ['low', 'medium', 'high'] }).notNull(),
  riskWarnings: text('risk_warnings', { mode: 'json' })
    .notNull()
    .$type<string[]>()
    .default([]),
  status: text('status', {
    enum: ['proposed', 'approved', 'rejected', 'expired'],
  })
    .notNull()
    .default('proposed'),
  proposedBy: text('proposed_by', {
    enum: ['ai', 'user', 'system'],
  }).notNull(),
  aiRunId: text('ai_run_id'),
  expiresAt: text('expires_at'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

export const orderRequests = sqliteTable(
  'order_requests',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    executionIntentId: text('execution_intent_id')
      .notNull()
      .references(() => executionIntents.id),
    portfolioId: text('portfolio_id')
      .notNull()
      .references(() => portfolios.id),
    orderType: text('order_type', {
      enum: ['market', 'limit', 'stop'],
    }).notNull(),
    side: text('side', { enum: ['buy', 'sell'] }).notNull(),
    symbol: text('symbol').notNull(),
    quantity: text('quantity').notNull(),
    limitPrice: text('limit_price'),
    timeInForce: text('time_in_force', {
      enum: ['day', 'gtc', 'ioc'],
    }).notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    approvedBy: text('approved_by').notNull(),
    approvedAt: text('approved_at').notNull(),
    status: text('status', {
      enum: [
        'pending',
        'submitted',
        'filled',
        'partial_filled',
        'cancelled',
        'failed',
      ],
    })
      .notNull()
      .default('pending'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('order_requests_idempotency_key_idx').on(table.idempotencyKey),
  ],
);

export const orderResults = sqliteTable('order_results', {
  id: text('id').primaryKey().$defaultFn(createId),
  orderRequestId: text('order_request_id')
    .notNull()
    .references(() => orderRequests.id),
  externalOrderId: text('external_order_id'),
  filledQuantity: text('filled_quantity').notNull(),
  filledPrice: text('filled_price').notNull(),
  commission: text('commission'),
  status: text('status', {
    enum: ['filled', 'partial', 'cancelled', 'rejected'],
  }).notNull(),
  rawResponse: text('raw_response', { mode: 'json' }).$type<Record<
    string,
    unknown
  > | null>(),
  completedAt: text('completed_at').notNull(),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
