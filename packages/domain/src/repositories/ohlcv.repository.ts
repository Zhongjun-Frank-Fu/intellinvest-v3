import { eq, and, gte, lte, desc } from 'drizzle-orm';
import { ohlcvBars } from '../schema/ohlcv.js';
import type { DatabaseClient } from '../db.js';

export class OhlcvRepository {
  constructor(private db: DatabaseClient) {}

  /** Upsert a batch of OHLCV bars (insert or update by symbol+date+timeframe). */
  async upsertBars(
    bars: Array<{
      symbol: string;
      barDate: string;
      timeframe: 'daily' | 'weekly' | 'monthly';
      open: string;
      high: string;
      low: string;
      close: string;
      volume?: number;
      adjClose?: string;
      source: string;
    }>,
  ) {
    for (const bar of bars) {
      await this.db
        .insert(ohlcvBars)
        .values(bar)
        .onConflictDoUpdate({
          target: [ohlcvBars.symbol, ohlcvBars.barDate, ohlcvBars.timeframe],
          set: {
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
            volume: bar.volume,
            adjClose: bar.adjClose,
            source: bar.source,
          },
        });
    }
  }

  /** Find OHLCV bars for a symbol within a date range. */
  async findBars(
    symbol: string,
    from: string,
    to: string,
    timeframe: 'daily' | 'weekly' | 'monthly' = 'daily',
  ) {
    return this.db
      .select()
      .from(ohlcvBars)
      .where(
        and(
          eq(ohlcvBars.symbol, symbol),
          eq(ohlcvBars.timeframe, timeframe),
          gte(ohlcvBars.barDate, from),
          lte(ohlcvBars.barDate, to),
        ),
      )
      .orderBy(ohlcvBars.barDate);
  }

  /** Get the latest bar for a symbol. */
  async getLatestBar(symbol: string, timeframe: 'daily' | 'weekly' | 'monthly' = 'daily') {
    const result = await this.db
      .select()
      .from(ohlcvBars)
      .where(and(eq(ohlcvBars.symbol, symbol), eq(ohlcvBars.timeframe, timeframe)))
      .orderBy(desc(ohlcvBars.barDate))
      .limit(1);
    return result[0] ?? null;
  }
}
