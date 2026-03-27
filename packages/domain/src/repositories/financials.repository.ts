import { eq, and, desc } from 'drizzle-orm';
import { financialStatements } from '../schema/financials.js';
import type { DatabaseClient } from '../db.js';

export class FinancialsRepository {
  constructor(private db: DatabaseClient) {}

  /** Upsert a financial statement (insert or update by symbol+type+period+date). */
  async upsert(data: {
    symbol: string;
    statementType: 'income' | 'balance_sheet' | 'cash_flow';
    period: 'annual' | 'quarterly';
    fiscalDate: string;
    filedDate?: string;
    data: Record<string, unknown>;
    source: string;
  }) {
    await this.db
      .insert(financialStatements)
      .values(data)
      .onConflictDoUpdate({
        target: [
          financialStatements.symbol,
          financialStatements.statementType,
          financialStatements.period,
          financialStatements.fiscalDate,
        ],
        set: {
          filedDate: data.filedDate,
          data: data.data,
          source: data.source,
        },
      });
  }

  /** Find statements for a symbol by type and period. */
  async findBySymbol(
    symbol: string,
    type: 'income' | 'balance_sheet' | 'cash_flow',
    period: 'annual' | 'quarterly' = 'annual',
    limit = 10,
  ) {
    return this.db
      .select()
      .from(financialStatements)
      .where(
        and(
          eq(financialStatements.symbol, symbol),
          eq(financialStatements.statementType, type),
          eq(financialStatements.period, period),
        ),
      )
      .orderBy(desc(financialStatements.fiscalDate))
      .limit(limit);
  }

  /** Get the latest statement for a symbol and type. */
  async getLatest(symbol: string, type: 'income' | 'balance_sheet' | 'cash_flow') {
    const result = await this.db
      .select()
      .from(financialStatements)
      .where(
        and(
          eq(financialStatements.symbol, symbol),
          eq(financialStatements.statementType, type),
        ),
      )
      .orderBy(desc(financialStatements.fiscalDate))
      .limit(1);
    return result[0] ?? null;
  }
}
