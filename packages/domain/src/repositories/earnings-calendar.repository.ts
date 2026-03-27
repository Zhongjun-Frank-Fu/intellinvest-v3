import { eq, and, gte, lte, desc } from 'drizzle-orm';
import { earningsCalendar } from '../schema/earnings-calendar.js';
import type { DatabaseClient } from '../db.js';

export class EarningsCalendarRepository {
  constructor(private db: DatabaseClient) {}

  /** Insert earnings entries (batch, skip duplicates). */
  async insertEntries(
    items: Array<{
      symbol: string;
      earningsDate: string;
      fiscalQuarter?: string;
      epsEstimate?: string;
      epsActual?: string;
      revenueEstimate?: string;
      revenueActual?: string;
      source: string;
    }>,
  ) {
    for (const item of items) {
      try {
        await this.db.insert(earningsCalendar).values(item);
      } catch {
        // Skip duplicates
      }
    }
  }

  /** Find upcoming earnings within a date range. */
  async findByDateRange(from: string, to: string, symbol?: string) {
    const conditions = [
      gte(earningsCalendar.earningsDate, from),
      lte(earningsCalendar.earningsDate, to),
    ];
    if (symbol) conditions.push(eq(earningsCalendar.symbol, symbol));
    return this.db
      .select()
      .from(earningsCalendar)
      .where(and(...conditions))
      .orderBy(earningsCalendar.earningsDate);
  }

  /** Get latest earnings for a symbol. */
  async getLatest(symbol: string) {
    const result = await this.db
      .select()
      .from(earningsCalendar)
      .where(eq(earningsCalendar.symbol, symbol))
      .orderBy(desc(earningsCalendar.earningsDate))
      .limit(1);
    return result[0] ?? null;
  }
}
