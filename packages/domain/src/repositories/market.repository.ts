import { eq, desc, sql, and, gte, inArray } from 'drizzle-orm';
import {
  marketSnapshots,
  newsItems,
  sentimentSnapshots,
  stockQuotes,
  technicalIndicators,
  sectorPerformance,
  marketMovers,
} from '../schema/market.js';
import type { DatabaseClient } from '../db.js';

export class MarketRepository {
  constructor(private db: DatabaseClient) {}

  // ── Market Snapshots ──

  /** Get the latest market snapshot. */
  async getLatestSnapshot() {
    const result = await this.db
      .select()
      .from(marketSnapshots)
      .orderBy(desc(marketSnapshots.createdAt))
      .limit(1);
    return result[0] ?? null;
  }

  /** Insert a new market snapshot. */
  async insertSnapshot(data: {
    snapshotDate: string;
    snapshotTime: string;
    indices: Record<string, unknown>;
    trendBias: 'bullish' | 'neutral' | 'bearish';
    volatilityRegime: 'low_vol' | 'normal' | 'elevated_vol' | 'high_vol' | 'crisis';
    keyDrivers: string[];
    source: string;
  }) {
    const result = await this.db.insert(marketSnapshots).values(data).returning();
    return result[0]!;
  }

  /** List recent snapshots. */
  async findRecentSnapshots(limit = 10) {
    return this.db
      .select()
      .from(marketSnapshots)
      .orderBy(desc(marketSnapshots.createdAt))
      .limit(limit);
  }

  // ── News Items ──

  /** List recent news, optionally filtered by symbol. */
  async findNews(limit = 20, offset = 0, symbol?: string) {
    if (symbol) {
      // Cross-database JSON symbol search:
      // SQLite uses json_each() to iterate JSON array values.
      // PostgreSQL uses the @> containment operator on jsonb.
      // We detect the driver by attempting a lightweight query pattern:
      // sql`LIKE` works on both engines and avoids dialect-specific functions.
      return this.db
        .select({
          id: newsItems.id,
          title: newsItems.title,
          summary: newsItems.summary,
          sourceName: newsItems.sourceName,
          sourceUrl: newsItems.sourceUrl,
          publishedAt: newsItems.publishedAt,
          relevanceScore: newsItems.relevanceScore,
          symbols: newsItems.symbols,
          sentiment: newsItems.sentiment,
          createdAt: newsItems.createdAt,
        })
        .from(newsItems)
        .where(sql`${newsItems.symbols} LIKE ${'%"' + symbol + '"%'}`)
        .orderBy(desc(newsItems.publishedAt))
        .limit(limit)
        .offset(offset);
    }
    return this.db
      .select()
      .from(newsItems)
      .orderBy(desc(newsItems.publishedAt))
      .limit(limit)
      .offset(offset);
  }

  /** Insert news items (skip duplicates by source_url). */
  async insertNews(items: Array<{
    title: string;
    summary?: string;
    sourceName: string;
    sourceUrl: string;
    publishedAt: string;
    relevanceScore: string;
    symbols: string[];
    sentiment: 'positive' | 'neutral' | 'negative';
  }>) {
    for (const item of items) {
      try {
        await this.db.insert(newsItems).values(item);
      } catch {
        // Skip duplicates (unique constraint on source_url)
      }
    }
  }

  /** Count news items. */
  async countNews() {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(newsItems);
    return result[0]?.count ?? 0;
  }

  // ── Sentiment Snapshots ──

  /** Get the latest sentiment snapshot. */
  async getLatestSentiment() {
    const result = await this.db
      .select()
      .from(sentimentSnapshots)
      .orderBy(desc(sentimentSnapshots.createdAt))
      .limit(1);
    return result[0] ?? null;
  }

  /** Insert a new sentiment snapshot. */
  async insertSentiment(data: {
    snapshotDate: string;
    sentimentRegime: 'fear' | 'neutral' | 'greed';
    fearGreedIndex: number;
    confidence: string;
    dataSources: string[];
  }) {
    const result = await this.db.insert(sentimentSnapshots).values(data).returning();
    return result[0]!;
  }

  /** Get sentiment history for a date range. */
  async findSentimentHistory(limit = 30) {
    return this.db
      .select()
      .from(sentimentSnapshots)
      .orderBy(desc(sentimentSnapshots.snapshotDate))
      .limit(limit);
  }

  // ── Stock Quotes ──

  /** Upsert a single stock quote (insert or update by symbol). */
  async upsertQuote(data: {
    symbol: string;
    price: string;
    change: string;
    changePct: string;
    volume?: number;
    marketCap?: string;
    peRatio?: string;
    dayHigh?: string;
    dayLow?: string;
    open?: string;
    previousClose?: string;
  }) {
    const now = new Date().toISOString();
    await this.db
      .insert(stockQuotes)
      .values({ ...data, updatedAt: now })
      .onConflictDoUpdate({
        target: stockQuotes.symbol,
        set: { ...data, updatedAt: now },
      });
  }

  /** Upsert multiple stock quotes in a single transaction (T-007: batch writes). */
  async upsertQuotes(items: Array<{
    symbol: string;
    price: string;
    change: string;
    changePct: string;
    volume?: number;
    marketCap?: string;
    peRatio?: string;
    dayHigh?: string;
    dayLow?: string;
    open?: string;
    previousClose?: string;
  }>) {
    if (items.length === 0) return;
    const now = new Date().toISOString();
    // Wrap all upserts in a single transaction (reduces fsync from N to 1)
    await this.db.run(sql`BEGIN`);
    try {
      for (const data of items) {
        await this.db
          .insert(stockQuotes)
          .values({ ...data, updatedAt: now })
          .onConflictDoUpdate({
            target: stockQuotes.symbol,
            set: { ...data, updatedAt: now },
          });
      }
      await this.db.run(sql`COMMIT`);
    } catch (err) {
      await this.db.run(sql`ROLLBACK`);
      throw err;
    }
  }

  /** Get a single cached quote by symbol. */
  async getQuote(symbol: string) {
    const result = await this.db
      .select()
      .from(stockQuotes)
      .where(eq(stockQuotes.symbol, symbol))
      .limit(1);
    return result[0] ?? null;
  }

  /** Get multiple cached quotes by symbols. */
  async getQuotes(symbols: string[]) {
    if (symbols.length === 0) return [];
    return this.db
      .select()
      .from(stockQuotes)
      .where(inArray(stockQuotes.symbol, symbols));
  }

  // ── Technical Indicators ──

  /** Upsert technical indicators for a symbol. */
  async upsertIndicators(data: {
    symbol: string;
    indicatorData: Record<string, unknown>;
    source: string;
  }) {
    const now = new Date().toISOString();
    await this.db
      .insert(technicalIndicators)
      .values({ ...data, updatedAt: now })
      .onConflictDoUpdate({
        target: technicalIndicators.symbol,
        set: { indicatorData: data.indicatorData, source: data.source, updatedAt: now },
      });
  }

  /** Get cached indicators for a symbol. */
  async getIndicators(symbol: string) {
    const result = await this.db
      .select()
      .from(technicalIndicators)
      .where(eq(technicalIndicators.symbol, symbol))
      .limit(1);
    return result[0] ?? null;
  }

  // ── Sector Performance ──

  /** Insert sector performance snapshot (batch). */
  async insertSectorPerformance(items: Array<{
    sector: string;
    changePct: string;
    snapshotDate: string;
  }>) {
    if (items.length === 0) return;
    await this.db.insert(sectorPerformance).values(items);
  }

  /** Get latest sector performance (most recent snapshot_date). */
  async getLatestSectorPerformance() {
    const latest = await this.db
      .select({ date: sectorPerformance.snapshotDate })
      .from(sectorPerformance)
      .orderBy(desc(sectorPerformance.createdAt))
      .limit(1);
    if (!latest[0]) return [];
    return this.db
      .select()
      .from(sectorPerformance)
      .where(eq(sectorPerformance.snapshotDate, latest[0].date));
  }

  // ── Market Movers ──

  /** Insert market movers (batch). */
  async insertMovers(items: Array<{
    symbol: string;
    name: string;
    price: string;
    changePct: string;
    volume?: number;
    moverType: 'gainer' | 'loser';
    snapshotDate: string;
  }>) {
    if (items.length === 0) return;
    await this.db.insert(marketMovers).values(items);
  }

  /** Get latest movers, optionally filtered by type. */
  async getLatestMovers(type?: 'gainer' | 'loser') {
    const latest = await this.db
      .select({ date: marketMovers.snapshotDate })
      .from(marketMovers)
      .orderBy(desc(marketMovers.createdAt))
      .limit(1);
    if (!latest[0]) return [];
    const conditions = [eq(marketMovers.snapshotDate, latest[0].date)];
    if (type) conditions.push(eq(marketMovers.moverType, type));
    return this.db
      .select()
      .from(marketMovers)
      .where(and(...conditions));
  }
}
