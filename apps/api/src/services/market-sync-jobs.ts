/**
 * Market Data Sync Jobs — Individual sync functions for each data type.
 *
 * Each job: fetch from L3 (adapter) → persist to L2 (SQLite) → invalidate L1 cache.
 * Jobs are orchestrated by MarketSyncScheduler.
 *
 * All jobs are fault-tolerant: adapter failures are caught and logged,
 * never propagated to crash the scheduler.
 */

import { sql } from 'drizzle-orm';
import type { Container } from '../container.js';
import type { MarketCache } from '../utils/market-cache.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../utils/events.js';
import { pLimit } from '../utils/concurrency.js';
import {
  SYNC_SENTIMENT_SYMBOL_LIMIT,
  SYNC_NEWS_SYMBOL_LIMIT,
  SYNC_NEWS_ARTICLE_LIMIT,
} from '@intellinvest/config';

export interface SyncJobResult {
  job: string;
  success: boolean;
  items: number;
  durationMs: number;
  error?: string;
}

export type Logger = {
  info: (msg: string) => void;
  warn: (msg: string) => void;
  error: (msg: string) => void;
};

function ok(job: string, items: number, start: number): SyncJobResult {
  return { job, success: true, items, durationMs: Date.now() - start };
}

function fail(job: string, start: number, err: unknown): SyncJobResult {
  return { job, success: false, items: 0, durationMs: Date.now() - start, error: err instanceof Error ? err.message : String(err) };
}

// ── Collect Held Symbols ──────────────────────────────────

/**
 * Gather all distinct symbols across all active portfolios.
 * This determines which quotes/indicators to sync.
 */
export async function collectHeldSymbols(container: Container): Promise<string[]> {
  const { db } = container;

  try {
    const rows = await db.all<{ symbol: string }>(
      sql`SELECT DISTINCT symbol FROM positions WHERE portfolio_id IN (SELECT id FROM portfolios WHERE status = 'active')`,
    );
    return rows.map(r => r.symbol).filter(Boolean);
  } catch {
    return [];
  }
}

// ── Sync: Stock Quotes ────────────────────────────────────

export async function syncQuotes(
  symbols: string[],
  container: Container,
  cache: MarketCache | null,
  log: Logger,
): Promise<SyncJobResult> {
  const start = Date.now();
  if (symbols.length === 0) return ok('quotes', 0, start);

  try {
    const quotes = await container.marketAdapters.fetchQuotes(symbols);

    // T-007: Batch upsert instead of per-row writes
    await container.marketRepo.upsertQuotes(
      quotes.map(q => ({
        symbol: q.symbol,
        price: String(q.price),
        change: String(q.change),
        changePct: String(q.changePct),
        volume: q.volume,
        marketCap: q.marketCap ? String(q.marketCap) : undefined,
        peRatio: q.peRatio ? String(q.peRatio) : undefined,
        dayHigh: q.dayHigh ? String(q.dayHigh) : undefined,
        dayLow: q.dayLow ? String(q.dayLow) : undefined,
        open: q.open ? String(q.open) : undefined,
        previousClose: q.previousClose ? String(q.previousClose) : undefined,
      })),
    );

    cache?.invalidatePrefix('quote:');
    log.info(`[sync] Quotes: ${quotes.length} symbols updated`);
    return ok('quotes', quotes.length, start);
  } catch (err) {
    log.warn(`[sync] Quotes failed: ${err instanceof Error ? err.message : err}`);
    return fail('quotes', start, err);
  }
}

// ── Sync: Market Snapshot (Indices) ───────────────────────

export async function syncMarketSnapshot(
  symbols: string[],
  container: Container,
  cache: MarketCache | null,
  log: Logger,
): Promise<SyncJobResult> {
  const start = Date.now();

  try {
    const snapshot = await container.marketAdapters.fetchSnapshot(symbols);
    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    const time = now.toISOString().slice(11, 19);

    // Determine trend bias from index changes
    const indexValues = Object.values(snapshot.indices);
    const avgChange = indexValues.length > 0
      ? indexValues.reduce((sum, idx) => sum + idx.changePct, 0) / indexValues.length
      : 0;
    const trendBias: 'bullish' | 'neutral' | 'bearish' =
      avgChange > 0.3 ? 'bullish' : avgChange < -0.3 ? 'bearish' : 'neutral';

    // Simple volatility regime from magnitude of changes
    const absAvg = Math.abs(avgChange);
    const volatilityRegime =
      absAvg > 4 ? 'crisis' as const :
      absAvg > 2.5 ? 'high_vol' as const :
      absAvg > 1.5 ? 'elevated_vol' as const :
      absAvg < 0.3 ? 'low_vol' as const :
      'normal' as const;

    // Check for regime change before inserting
    const previousSnapshot = await container.marketRepo.getLatestSnapshot();
    const previousRegime = previousSnapshot?.volatilityRegime;

    await container.marketRepo.insertSnapshot({
      snapshotDate: date,
      snapshotTime: time,
      indices: snapshot.indices,
      trendBias,
      volatilityRegime,
      keyDrivers: [],
      source: 'sync',
    });

    cache?.invalidatePrefix('snapshot:');

    // Publish regime change event if detected
    if (previousRegime && previousRegime !== volatilityRegime) {
      log.info(`[sync] Regime change detected: ${previousRegime} → ${volatilityRegime}`);
      await safePublish(
        container.eventBus,
        createDomainEvent({
          event_type: 'market.regime.changed',
          trace_id: `sync_regime_${Date.now()}`,
          actor_id: 'system',
          actor_type: 'system',
          source_module: 'market-sync',
          payload: {
            previous_regime: previousRegime,
            new_regime: volatilityRegime,
            trend_bias: trendBias,
          },
        }),
      );
    }

    log.info(`[sync] Market snapshot: regime=${volatilityRegime}, bias=${trendBias}`);
    return ok('snapshot', 1, start);
  } catch (err) {
    log.warn(`[sync] Market snapshot failed: ${err instanceof Error ? err.message : err}`);
    return fail('snapshot', start, err);
  }
}

// ── Sync: Sentiment ───────────────────────────────────────

export async function syncSentiment(
  symbols: string[],
  container: Container,
  cache: MarketCache | null,
  log: Logger,
): Promise<SyncJobResult> {
  const start = Date.now();

  try {
    let totalScore = 0;
    let count = 0;
    const sources: string[] = [];

    // T-007: Concurrent adapter calls with p-limit(3)
    const limit = pLimit(3);
    const results = await Promise.allSettled(
      symbols.slice(0, SYNC_SENTIMENT_SYMBOL_LIMIT).map(symbol =>
        limit(() => container.marketAdapters.fetchSocialSentiment(symbol)),
      ),
    );

    for (const result of results) {
      if (result.status === 'fulfilled') {
        totalScore += result.value.score;
        count++;
        if (!sources.includes(result.value.source)) sources.push(result.value.source);
      }
      // Skip individual symbol failures
    }

    if (count === 0) return ok('sentiment', 0, start);

    const avgScore = totalScore / count;
    const fearGreedIndex = Math.round((avgScore + 1) * 50);
    const regime: 'fear' | 'neutral' | 'greed' =
      fearGreedIndex < 35 ? 'fear' : fearGreedIndex > 65 ? 'greed' : 'neutral';

    await container.marketRepo.insertSentiment({
      snapshotDate: new Date().toISOString().slice(0, 10),
      sentimentRegime: regime,
      fearGreedIndex,
      confidence: String((count / Math.max(symbols.length, 1)).toFixed(2)),
      dataSources: sources,
    });

    cache?.invalidatePrefix('sentiment:');
    log.info(`[sync] Sentiment: regime=${regime}, fgi=${fearGreedIndex}, sources=${count}`);
    return ok('sentiment', 1, start);
  } catch (err) {
    log.warn(`[sync] Sentiment failed: ${err instanceof Error ? err.message : err}`);
    return fail('sentiment', start, err);
  }
}

// ── Sync: News ────────────────────────────────────────────

export async function syncNews(
  symbols: string[],
  container: Container,
  cache: MarketCache | null,
  log: Logger,
): Promise<SyncJobResult> {
  const start = Date.now();

  try {
    const items = await container.marketAdapters.fetchNews({
      symbols: symbols.slice(0, SYNC_NEWS_SYMBOL_LIMIT),
      limit: SYNC_NEWS_ARTICLE_LIMIT,
    });

    await container.marketRepo.insertNews(
      items.map(n => ({
        title: n.title,
        summary: n.summary,
        sourceName: n.sourceName,
        sourceUrl: n.sourceUrl,
        publishedAt: n.publishedAt,
        relevanceScore: String(n.relevanceScore ?? 0.5),
        symbols: n.symbols,
        sentiment: n.sentiment ?? 'neutral',
      })),
    );

    cache?.invalidatePrefix('news:');
    log.info(`[sync] News: ${items.length} articles fetched`);
    return ok('news', items.length, start);
  } catch (err) {
    log.warn(`[sync] News failed: ${err instanceof Error ? err.message : err}`);
    return fail('news', start, err);
  }
}

// ── Sync: Sectors ─────────────────────────────────────────

export async function syncSectors(
  container: Container,
  cache: MarketCache | null,
  log: Logger,
): Promise<SyncJobResult> {
  const start = Date.now();

  try {
    const sectors = await container.marketAdapters.fetchSectorPerformance();
    const date = new Date().toISOString().slice(0, 10);

    await container.marketRepo.insertSectorPerformance(
      sectors.map(s => ({
        sector: s.sector,
        changePct: String(s.changePct),
        snapshotDate: date,
      })),
    );

    cache?.invalidatePrefix('sector:');
    log.info(`[sync] Sectors: ${sectors.length} sectors updated`);
    return ok('sectors', sectors.length, start);
  } catch (err) {
    log.warn(`[sync] Sectors failed: ${err instanceof Error ? err.message : err}`);
    return fail('sectors', start, err);
  }
}

// ── Sync: Movers ──────────────────────────────────────────

export async function syncMovers(
  container: Container,
  cache: MarketCache | null,
  log: Logger,
): Promise<SyncJobResult> {
  const start = Date.now();

  try {
    const { gainers, losers } = await container.marketAdapters.fetchMarketMovers();
    const date = new Date().toISOString().slice(0, 10);

    const allMovers = [
      ...gainers.map(m => ({ ...m, moverType: 'gainer' as const, price: String(m.price), changePct: String(m.changePct), snapshotDate: date })),
      ...losers.map(m => ({ ...m, moverType: 'loser' as const, price: String(m.price), changePct: String(m.changePct), snapshotDate: date })),
    ];

    await container.marketRepo.insertMovers(allMovers);

    cache?.invalidatePrefix('mover:');
    log.info(`[sync] Movers: ${gainers.length} gainers, ${losers.length} losers`);
    return ok('movers', allMovers.length, start);
  } catch (err) {
    log.warn(`[sync] Movers failed: ${err instanceof Error ? err.message : err}`);
    return fail('movers', start, err);
  }
}

// ── Health Check ──────────────────────────────────────────

export async function runAdapterHealthCheck(
  container: Container,
  log: Logger,
): Promise<SyncJobResult> {
  const start = Date.now();

  try {
    const health = await container.marketAdapters.runHealthChecks();
    const unhealthy = [...health.entries()].filter(([, h]) => !h.healthy);

    if (unhealthy.length > 0) {
      log.warn(`[sync] Unhealthy adapters: ${unhealthy.map(([n]) => n).join(', ')}`);
    } else {
      log.info(`[sync] All ${health.size} adapters healthy`);
    }

    return ok('health', health.size, start);
  } catch (err) {
    log.warn(`[sync] Health check failed: ${err instanceof Error ? err.message : err}`);
    return fail('health', start, err);
  }
}
