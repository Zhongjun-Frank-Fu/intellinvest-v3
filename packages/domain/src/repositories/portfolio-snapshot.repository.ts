import { eq, and, gte, lte, desc } from 'drizzle-orm';
import { portfolioSnapshots } from '../schema/portfolio-snapshots.js';
import type { DatabaseClient } from '../db.js';

export class PortfolioSnapshotRepository {
  constructor(private db: DatabaseClient) {}

  /** Insert a portfolio snapshot. */
  async insertSnapshot(data: {
    portfolioId: string;
    snapshotDate: string;
    totalValue: string;
    cashBalance: string;
    investedValue: string;
    dayPnl?: string;
    dayPnlPct?: string;
    totalPnl?: string;
    totalPnlPct?: string;
    positionsData: Record<string, unknown>[];
  }) {
    await this.db.insert(portfolioSnapshots).values(data);
  }

  /** Find snapshots for a portfolio within a date range. */
  async findSnapshots(portfolioId: string, from?: string, to?: string) {
    const conditions = [eq(portfolioSnapshots.portfolioId, portfolioId)];
    if (from) conditions.push(gte(portfolioSnapshots.snapshotDate, from));
    if (to) conditions.push(lte(portfolioSnapshots.snapshotDate, to));
    return this.db
      .select()
      .from(portfolioSnapshots)
      .where(and(...conditions))
      .orderBy(portfolioSnapshots.snapshotDate);
  }

  /** Get the latest snapshot for a portfolio. */
  async getLatestSnapshot(portfolioId: string) {
    const result = await this.db
      .select()
      .from(portfolioSnapshots)
      .where(eq(portfolioSnapshots.portfolioId, portfolioId))
      .orderBy(desc(portfolioSnapshots.snapshotDate))
      .limit(1);
    return result[0] ?? null;
  }
}
