import { sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';
import { strategies } from './strategies.js';
import { userGoals } from './strategies.js';

export const portfolios = sqliteTable(
  'portfolios',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    connectorAccountId: text('connector_account_id'),
    name: text('name').notNull(),
    portfolioType: text('portfolio_type', {
      enum: ['live', 'paper', 'mock'],
    }).notNull(),
    baseCurrency: text('base_currency').notNull().default('USD'),
    initialCash: text('initial_cash').default('100000'),
    linkedStrategyId: text('linked_strategy_id')
      .references(() => strategies.id),
    linkedGoalId: text('linked_goal_id')
      .references(() => userGoals.id),
    status: text('status', { enum: ['active', 'archived'] })
      .notNull()
      .default('active'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('portfolios_user_id_idx').on(table.userId),
    index('portfolios_user_status_idx').on(table.userId, table.status),
  ],
);

export const positions = sqliteTable(
  'positions',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    portfolioId: text('portfolio_id')
      .notNull()
      .references(() => portfolios.id),
    symbol: text('symbol').notNull(),
    assetType: text('asset_type', {
      enum: ['stock', 'etf', 'bond', 'crypto', 'cash'],
    }).notNull(),
    quantity: text('quantity').notNull(),
    costBasis: text('cost_basis').notNull(),
    currentPrice: text('current_price'),
    marketValue: text('market_value'),
    unrealizedPnl: text('unrealized_pnl'),
    lastSyncedAt: text('last_synced_at'),
    updatedAt: text('updated_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('positions_portfolio_id_idx').on(table.portfolioId),
    uniqueIndex('positions_portfolio_symbol_idx').on(table.portfolioId, table.symbol),
  ],
);
