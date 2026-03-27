import { eq, desc } from 'drizzle-orm';
import { economicIndicators } from '../schema/economic-indicators.js';
import type { DatabaseClient } from '../db.js';

export class EconomicIndicatorRepository {
  constructor(private db: DatabaseClient) {}

  /** Insert an economic indicator entry. */
  async insert(data: {
    indicatorName: string;
    value: string;
    period: string;
    releasedAt: string;
    source: string;
  }) {
    await this.db.insert(economicIndicators).values(data);
  }

  /** Get recent values for an indicator. */
  async findByName(name: string, limit = 20) {
    return this.db
      .select()
      .from(economicIndicators)
      .where(eq(economicIndicators.indicatorName, name))
      .orderBy(desc(economicIndicators.releasedAt))
      .limit(limit);
  }

  /** Get the latest value for an indicator. */
  async getLatest(name: string) {
    const result = await this.db
      .select()
      .from(economicIndicators)
      .where(eq(economicIndicators.indicatorName, name))
      .orderBy(desc(economicIndicators.releasedAt))
      .limit(1);
    return result[0] ?? null;
  }
}
