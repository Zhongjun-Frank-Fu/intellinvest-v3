import { eq, desc } from 'drizzle-orm';
import { analystRatings } from '../schema/analyst-ratings.js';
import type { DatabaseClient } from '../db.js';

export class AnalystRatingRepository {
  constructor(private db: DatabaseClient) {}

  /** Insert analyst ratings (batch, skip duplicates). */
  async insertRatings(
    items: Array<{
      symbol: string;
      analystName?: string;
      firm: string;
      rating: 'strong_buy' | 'buy' | 'hold' | 'sell' | 'strong_sell';
      targetPrice?: string;
      publishedAt: string;
      source: string;
    }>,
  ) {
    for (const item of items) {
      try {
        await this.db.insert(analystRatings).values(item);
      } catch {
        // Skip duplicates
      }
    }
  }

  /** Get ratings for a symbol (most recent first). */
  async findBySymbol(symbol: string, limit = 20) {
    return this.db
      .select()
      .from(analystRatings)
      .where(eq(analystRatings.symbol, symbol))
      .orderBy(desc(analystRatings.publishedAt))
      .limit(limit);
  }
}
