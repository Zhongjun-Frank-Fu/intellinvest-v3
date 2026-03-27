import { sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Financial Statements (Layer A — Authoritative Data) ──

export const financialStatements = sqliteTable(
  'financial_statements',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    symbol: text('symbol').notNull(),
    statementType: text('statement_type', {
      enum: ['income', 'balance_sheet', 'cash_flow'],
    }).notNull(),
    period: text('period', {
      enum: ['annual', 'quarterly'],
    }).notNull(),
    fiscalDate: text('fiscal_date').notNull(),
    filedDate: text('filed_date'),
    data: text('data', { mode: 'json' })
      .notNull()
      .$type<Record<string, unknown>>(),
    source: text('source').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('fin_stmt_unique_idx').on(
      table.symbol,
      table.statementType,
      table.period,
      table.fiscalDate,
    ),
  ],
);
