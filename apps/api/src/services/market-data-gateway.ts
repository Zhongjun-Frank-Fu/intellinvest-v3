/**
 * MarketDataGateway — single entrypoint for all market data reads/writes.
 *
 * Consolidates adapter (L3 API) + repo (L2 DB) + MarketCache (L1) with a unified
 * freshness contract. Every result carries explicit `source`, `age_ms`, `freshness`,
 * and `degraded` flags — no silent stale-data returns, no silent cache-write failures.
 *
 * Why this exists (standardization fix, 2026-04):
 *  - Previously routes, builders, and chat all directly hit adapters/repos with
 *    inconsistent TTL handling and no freshness checks on DB reads.
 *  - `fetchHistoricalBars()` silently returned [] when no adapters → AI filled
 *    with fabricated 8-bar candlesticks instead of real 60-90 bar data.
 *  - Cache writes used `.catch(() => {})` swallowing all errors.
 *
 * Design:
 *  - ONE `MarketDataResult<T>` envelope for every getter
 *  - Freshness thresholds sourced from `@intellinvest/config` constants
 *  - Zod schemas validate every external payload before caching
 *  - `safeCacheWrite` logs failures instead of silencing them
 */

import type {
  MarketAdapterManager,
  RawQuote,
  RawOHLCV,
  RawMarketData,
  RawNewsItem,
  RawSocialSentiment,
  RawMover,
  RawSectorPerformance,
} from '@intellinvest/connectors';
import {
  RawQuoteSchema,
  RawOHLCVSchema,
  RawNewsItemSchema,
  AdapterError,
} from '@intellinvest/connectors';
import type { MarketRepository, OhlcvRepository } from '@intellinvest/domain/repositories';
import {
  FRESHNESS_OHLCV_FRESH_MIN,
  FRESHNESS_OHLCV_ACCEPTABLE_MIN,
  FRESHNESS_OHLCV_STALE_MIN,
  FRESHNESS_QUOTE_FRESH_SEC,
  FRESHNESS_QUOTE_ACCEPTABLE_SEC,
  FRESHNESS_QUOTE_STALE_SEC,
  FRESHNESS_SNAPSHOT_FRESH_MIN,
  FRESHNESS_SNAPSHOT_ACCEPTABLE_MIN,
  FRESHNESS_SNAPSHOT_STALE_MIN,
  FRESHNESS_SENTIMENT_FRESH_MIN,
  FRESHNESS_SENTIMENT_ACCEPTABLE_MIN,
  FRESHNESS_SENTIMENT_STALE_MIN,
  FRESHNESS_NEWS_FRESH_MIN,
  FRESHNESS_NEWS_STALE_MIN,
  NEWS_STALE_THRESHOLD_HOURS,
  NEWS_MIN_FRESH_COUNT,
  MS_PER_DAY,
} from '@intellinvest/config';
import { MarketCache, CACHE_TTL } from '../utils/market-cache.js';
import type { ZodSchema } from 'zod';

// ── Types ───────────────────────────────────────────────────────────────────

export type FreshnessLabel = 'fresh' | 'acceptable' | 'stale' | 'expired';
export type DataSource = 'live' | 'cache' | 'none';

export interface MarketDataResult<T> {
  data: T;
  source: DataSource;
  age_ms: number;
  freshness: FreshnessLabel;
  timestamp: string;
  degraded: boolean;
  provenance: {
    adapter?: string;
    cache_hit: boolean;
    fetched_at: string;
  };
}

export interface OhlcvBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  adjClose?: number;
}

export class MarketDataUnavailableError extends Error {
  constructor(message: string, public readonly symbol?: string) {
    super(message);
    this.name = 'MarketDataUnavailableError';
  }
}

/** Minimal logger shape — matches the `MinimalLogger` used elsewhere in the container. */
export interface MdgLogger {
  warn: (obj: Record<string, unknown>, msg?: string) => void;
  info: (obj: Record<string, unknown>, msg?: string) => void;
  error: (obj: Record<string, unknown>, msg?: string) => void;
}

// ── Freshness Classification ────────────────────────────────────────────────

function classifyFreshness(ageMs: number, freshMs: number, acceptableMs: number, staleMs: number): FreshnessLabel {
  if (ageMs <= freshMs) return 'fresh';
  if (ageMs <= acceptableMs) return 'acceptable';
  if (ageMs <= staleMs) return 'stale';
  return 'expired';
}

const MIN_TO_MS = 60_000;
const SEC_TO_MS = 1000;
const HOUR_TO_MS = 60 * 60 * 1000;

// ── MarketDataGateway ───────────────────────────────────────────────────────

export class MarketDataGateway {
  constructor(
    private readonly adapters: MarketAdapterManager,
    private readonly marketRepo: MarketRepository,
    private readonly ohlcvRepo: OhlcvRepository,
    private readonly cache: MarketCache,
    private readonly log: MdgLogger,
  ) {}

  // ── OHLCV / Historical Bars ───────────────────────────────────────────────

  /**
   * Get OHLCV bars. Flow:
   *   1. Check L1 cache (fresh only)
   *   2. Read DB; if sufficient bars AND latest bar age <= freshMs → return cache
   *   3. Call adapter; on success, validate + persist + cache; return live
   *   4. On adapter failure: return stale DB data if any (degraded=true)
   *   5. If no data anywhere: throw MarketDataUnavailableError
   *
   * @param symbol  ticker (upper-cased internally)
   * @param days    lookback window in days
   * @param opts.timeframe  'daily' | 'weekly' | 'monthly' (default daily)
   * @param opts.maxAgeMs   override freshness threshold
   */
  async getBars(
    symbol: string,
    days: number,
    opts: { timeframe?: 'daily' | 'weekly' | 'monthly'; maxAgeMs?: number } = {},
  ): Promise<MarketDataResult<OhlcvBar[]>> {
    const sym = symbol.toUpperCase();
    const timeframe = opts.timeframe ?? 'daily';
    const freshMs = opts.maxAgeMs ?? FRESHNESS_OHLCV_FRESH_MIN * MIN_TO_MS;
    const acceptableMs = FRESHNESS_OHLCV_ACCEPTABLE_MIN * MIN_TO_MS;
    const staleMs = FRESHNESS_OHLCV_STALE_MIN * MIN_TO_MS;

    const to = new Date().toISOString().split('T')[0]!;
    const from = new Date(Date.now() - days * MS_PER_DAY).toISOString().split('T')[0]!;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const cacheKey = `ohlcv:${sym}:${timeframe}:${days}`;

    // L1 cache hit (memoized result within TTL)
    const l1 = this.cache.get<MarketDataResult<OhlcvBar[]>>(cacheKey);
    if (l1) return l1;

    // L2 DB read
    let dbBars: OhlcvBar[] = [];
    let dbLatestBarDate: string | undefined;
    try {
      const cached = await this.ohlcvRepo.findBars(sym, from, to, timeframe);
      dbBars = cached.map(b => ({
        date: b.barDate,
        open: Number(b.open),
        high: Number(b.high),
        low: Number(b.low),
        close: Number(b.close),
        volume: b.volume ?? 0,
        ...(b.adjClose != null ? { adjClose: Number(b.adjClose) } : {}),
      }));
      if (cached.length > 0) dbLatestBarDate = cached[cached.length - 1]!.barDate;
    } catch (err) {
      this.log.warn({ err, sym, op: 'findBars' }, 'ohlcv_db_read_failed');
    }

    const dbAgeMs = dbLatestBarDate
      ? now - new Date(dbLatestBarDate + 'T23:59:59Z').getTime()
      : Number.POSITIVE_INFINITY;

    // Consider DB cache satisfactory only if we have enough bars AND recent enough
    const expectedMinBars = Math.max(Math.floor(days * 0.6), 5); // ~60% coverage allowing weekends
    const cacheFresh = dbBars.length >= expectedMinBars && dbAgeMs <= freshMs;
    if (cacheFresh) {
      const result: MarketDataResult<OhlcvBar[]> = {
        data: dbBars,
        source: 'cache',
        age_ms: dbAgeMs,
        freshness: classifyFreshness(dbAgeMs, freshMs, acceptableMs, staleMs),
        timestamp: dbLatestBarDate ?? nowIso,
        degraded: false,
        provenance: { cache_hit: true, fetched_at: nowIso },
      };
      this.cache.set(cacheKey, result, CACHE_TTL.QUOTE); // 60s memoize
      return result;
    }

    // L3 API
    try {
      const rawBars = await this.adapters.fetchHistoricalBars(sym, from, to, timeframe);
      const validated = this.validateAndFilter(rawBars, RawOHLCVSchema, 'ohlcv_bar', sym);
      if (validated.length > 0) {
        await this.safeCacheWrite('ohlcv.upsertBars', async () => {
          await this.ohlcvRepo.upsertBars(
            validated.map(b => ({
              symbol: sym,
              barDate: b.date,
              timeframe,
              open: String(b.open),
              high: String(b.high),
              low: String(b.low),
              close: String(b.close),
              volume: b.volume,
              adjClose: b.adjClose != null ? String(b.adjClose) : undefined,
              source: 'api',
            })),
          );
        });
        const bars: OhlcvBar[] = validated.map(b => ({
          date: b.date,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
          volume: b.volume,
          ...(b.adjClose != null ? { adjClose: b.adjClose } : {}),
        }));
        const result: MarketDataResult<OhlcvBar[]> = {
          data: bars,
          source: 'live',
          age_ms: 0,
          freshness: 'fresh',
          timestamp: nowIso,
          degraded: false,
          provenance: { cache_hit: false, fetched_at: nowIso },
        };
        this.cache.set(cacheKey, result, CACHE_TTL.QUOTE);
        return result;
      }
      // Adapter returned nothing usable → fall through to stale-DB fallback
      this.log.warn({ sym, rawCount: rawBars.length, validatedCount: validated.length }, 'ohlcv_adapter_empty_or_invalid');
    } catch (err) {
      const code = err instanceof AdapterError ? err.code : 'UNKNOWN';
      this.log.warn({ err, sym, code }, 'ohlcv_adapter_failed');
    }

    // Stale fallback: return DB data with degraded=true
    if (dbBars.length > 0) {
      return {
        data: dbBars,
        source: 'cache',
        age_ms: dbAgeMs,
        freshness: classifyFreshness(dbAgeMs, freshMs, acceptableMs, staleMs),
        timestamp: dbLatestBarDate ?? nowIso,
        degraded: true,
        provenance: { cache_hit: true, fetched_at: nowIso },
      };
    }

    // Nothing available → explicit error so caller doesn't substitute AI-fabricated data
    throw new MarketDataUnavailableError(
      `No OHLCV data available for ${sym} (adapter failed or returned empty, no DB cache)`,
      sym,
    );
  }

  // ── Quote ─────────────────────────────────────────────────────────────────

  async getQuote(symbol: string): Promise<MarketDataResult<RawQuote>> {
    const sym = symbol.toUpperCase();
    const freshMs = FRESHNESS_QUOTE_FRESH_SEC * SEC_TO_MS;
    const acceptableMs = FRESHNESS_QUOTE_ACCEPTABLE_SEC * SEC_TO_MS;
    const staleMs = FRESHNESS_QUOTE_STALE_SEC * SEC_TO_MS;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const cacheKey = `quote:${sym}`;

    const l1 = this.cache.get<MarketDataResult<RawQuote>>(cacheKey);
    if (l1) return l1;

    // L2 DB
    let dbQuote: Awaited<ReturnType<MarketRepository['getQuote']>> = null;
    try {
      dbQuote = await this.marketRepo.getQuote(sym);
    } catch (err) {
      this.log.warn({ err, sym, op: 'getQuote' }, 'quote_db_read_failed');
    }

    const dbAgeMs = dbQuote?.updatedAt
      ? now - new Date(dbQuote.updatedAt).getTime()
      : Number.POSITIVE_INFINITY;

    if (dbQuote && dbAgeMs <= freshMs) {
      const quote = this.dbQuoteToRaw(dbQuote);
      if (quote) {
        const result: MarketDataResult<RawQuote> = {
          data: quote,
          source: 'cache',
          age_ms: dbAgeMs,
          freshness: classifyFreshness(dbAgeMs, freshMs, acceptableMs, staleMs),
          timestamp: dbQuote.updatedAt ?? nowIso,
          degraded: false,
          provenance: { cache_hit: true, fetched_at: nowIso },
        };
        this.cache.set(cacheKey, result, CACHE_TTL.QUOTE);
        return result;
      }
    }

    // L3 API
    try {
      const raw = await this.adapters.fetchQuote(sym);
      const parsed = RawQuoteSchema.safeParse(raw);
      if (parsed.success) {
        await this.safeCacheWrite('marketRepo.upsertQuote', async () => {
          await this.marketRepo.upsertQuote({
            symbol: parsed.data.symbol,
            price: String(parsed.data.price),
            change: String(parsed.data.change),
            changePct: String(parsed.data.changePct),
            volume: parsed.data.volume,
            marketCap: parsed.data.marketCap != null ? String(parsed.data.marketCap) : undefined,
            peRatio: parsed.data.peRatio != null ? String(parsed.data.peRatio) : undefined,
            dayHigh: String(parsed.data.dayHigh),
            dayLow: String(parsed.data.dayLow),
            open: String(parsed.data.open),
            previousClose: String(parsed.data.previousClose),
          });
        });
        const result: MarketDataResult<RawQuote> = {
          data: parsed.data,
          source: 'live',
          age_ms: 0,
          freshness: 'fresh',
          timestamp: parsed.data.timestamp,
          degraded: false,
          provenance: { cache_hit: false, fetched_at: nowIso },
        };
        this.cache.set(cacheKey, result, CACHE_TTL.QUOTE);
        return result;
      }
      this.log.warn({ sym, issues: parsed.error.issues }, 'quote_validation_failed');
    } catch (err) {
      this.log.warn({ err, sym }, 'quote_adapter_failed');
    }

    // Stale DB fallback
    if (dbQuote) {
      const quote = this.dbQuoteToRaw(dbQuote);
      if (quote) {
        return {
          data: quote,
          source: 'cache',
          age_ms: dbAgeMs,
          freshness: classifyFreshness(dbAgeMs, freshMs, acceptableMs, staleMs),
          timestamp: dbQuote.updatedAt ?? nowIso,
          degraded: true,
          provenance: { cache_hit: true, fetched_at: nowIso },
        };
      }
    }

    throw new MarketDataUnavailableError(`No quote available for ${sym}`, sym);
  }

  // ── Snapshot ──────────────────────────────────────────────────────────────

  async getSnapshot(): Promise<MarketDataResult<unknown>> {
    const freshMs = FRESHNESS_SNAPSHOT_FRESH_MIN * MIN_TO_MS;
    const acceptableMs = FRESHNESS_SNAPSHOT_ACCEPTABLE_MIN * MIN_TO_MS;
    const staleMs = FRESHNESS_SNAPSHOT_STALE_MIN * MIN_TO_MS;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const snapshot = await this.marketRepo.getLatestSnapshot();
    const ageMs = snapshot?.createdAt ? now - new Date(snapshot.createdAt).getTime() : Number.POSITIVE_INFINITY;

    if (snapshot && ageMs <= freshMs) {
      return {
        data: snapshot,
        source: 'cache',
        age_ms: ageMs,
        freshness: classifyFreshness(ageMs, freshMs, acceptableMs, staleMs),
        timestamp: snapshot.createdAt ?? nowIso,
        degraded: false,
        provenance: { cache_hit: true, fetched_at: nowIso },
      };
    }

    // Stale or missing: return whatever we have with degraded=true (sync scheduler refreshes on its own cadence)
    if (snapshot) {
      return {
        data: snapshot,
        source: 'cache',
        age_ms: ageMs,
        freshness: classifyFreshness(ageMs, freshMs, acceptableMs, staleMs),
        timestamp: snapshot.createdAt ?? nowIso,
        degraded: true,
        provenance: { cache_hit: true, fetched_at: nowIso },
      };
    }
    throw new MarketDataUnavailableError('No market snapshot available');
  }

  // ── News ──────────────────────────────────────────────────────────────────

  async getNews(params: { symbols?: string[]; limit?: number } = {}): Promise<MarketDataResult<unknown[]>> {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const staleThresholdMs = NEWS_STALE_THRESHOLD_HOURS * HOUR_TO_MS;
    const freshMs = FRESHNESS_NEWS_FRESH_MIN * MIN_TO_MS;
    const staleMs = FRESHNESS_NEWS_STALE_MIN * MIN_TO_MS;

    // Read DB — count only *fresh* articles
    let dbArticles: Awaited<ReturnType<MarketRepository['findNews']>> = [];
    try {
      // Note: findNews current signature filters by a single symbol — if multiple symbols,
      // fall back to unfiltered latest news (caller can filter). This matches existing route behavior.
      const firstSym = params.symbols?.[0];
      dbArticles = await this.marketRepo.findNews(params.limit ?? 20, 0, firstSym);
    } catch (err) {
      this.log.warn({ err, op: 'findNews' }, 'news_db_read_failed');
    }

    const freshArticles = dbArticles.filter(a => {
      if (!a.publishedAt) return false;
      const age = now - new Date(a.publishedAt).getTime();
      return age <= staleThresholdMs;
    });

    // If we have enough fresh articles, skip API call
    if (freshArticles.length >= NEWS_MIN_FRESH_COUNT) {
      const latestTs = freshArticles[0]?.publishedAt ?? nowIso;
      const ageMs = now - new Date(latestTs).getTime();
      return {
        data: freshArticles,
        source: 'cache',
        age_ms: ageMs,
        freshness: classifyFreshness(ageMs, freshMs, freshMs * 2, staleMs),
        timestamp: latestTs,
        degraded: false,
        provenance: { cache_hit: true, fetched_at: nowIso },
      };
    }

    // Refresh from API
    try {
      const rawNews = await this.adapters.fetchNews({ symbols: params.symbols, limit: params.limit });
      const validated = this.validateAndFilter(rawNews, RawNewsItemSchema, 'news_item');
      if (validated.length > 0) {
        await this.safeCacheWrite('marketRepo.insertNews', async () => {
          await this.marketRepo.insertNews(
            validated.map(n => ({
              title: n.title,
              summary: n.summary,
              sourceName: n.sourceName,
              sourceUrl: n.sourceUrl,
              publishedAt: n.publishedAt,
              symbols: n.symbols,
              sentiment: n.sentiment ?? 'neutral',
              relevanceScore: String(n.relevanceScore ?? 0),
            })),
          );
        });
        return {
          data: validated,
          source: 'live',
          age_ms: 0,
          freshness: 'fresh',
          timestamp: nowIso,
          degraded: false,
          provenance: { cache_hit: false, fetched_at: nowIso },
        };
      }
    } catch (err) {
      this.log.warn({ err }, 'news_adapter_failed');
    }

    // Fallback: return whatever DB has, marked degraded
    const latestTs = dbArticles[0]?.publishedAt ?? nowIso;
    const ageMs = dbArticles[0]?.publishedAt ? now - new Date(dbArticles[0].publishedAt).getTime() : Number.POSITIVE_INFINITY;
    return {
      data: dbArticles,
      source: 'cache',
      age_ms: ageMs,
      freshness: classifyFreshness(ageMs, freshMs, freshMs * 2, staleMs),
      timestamp: latestTs,
      degraded: true,
      provenance: { cache_hit: true, fetched_at: nowIso },
    };
  }

  // ── Sentiment ─────────────────────────────────────────────────────────────

  async getSentiment(): Promise<MarketDataResult<unknown>> {
    const freshMs = FRESHNESS_SENTIMENT_FRESH_MIN * MIN_TO_MS;
    const acceptableMs = FRESHNESS_SENTIMENT_ACCEPTABLE_MIN * MIN_TO_MS;
    const staleMs = FRESHNESS_SENTIMENT_STALE_MIN * MIN_TO_MS;
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const sentiment = await this.marketRepo.getLatestSentiment();
    const ageMs = sentiment?.createdAt ? now - new Date(sentiment.createdAt).getTime() : Number.POSITIVE_INFINITY;

    if (!sentiment) {
      throw new MarketDataUnavailableError('No sentiment data available');
    }

    return {
      data: sentiment,
      source: 'cache',
      age_ms: ageMs,
      freshness: classifyFreshness(ageMs, freshMs, acceptableMs, staleMs),
      timestamp: sentiment.createdAt ?? nowIso,
      degraded: ageMs > freshMs,
      provenance: { cache_hit: true, fetched_at: nowIso },
    };
  }

  // ── Cache Invalidation (used by sync scheduler after writes) ──────────────

  invalidateQuote(symbol: string): void {
    this.cache.invalidate(`quote:${symbol.toUpperCase()}`);
  }

  invalidateBars(symbol: string): void {
    this.cache.invalidatePrefix(`ohlcv:${symbol.toUpperCase()}:`);
  }

  invalidateAll(): void {
    this.cache.clear();
  }

  getCacheStats() {
    return this.cache.stats;
  }

  // ── Internal helpers ──────────────────────────────────────────────────────

  /**
   * Validate each item through Zod, dropping invalid ones with warn logs.
   * Centralized to avoid modifying every adapter separately.
   */
  private validateAndFilter<T>(items: unknown[], schema: ZodSchema<T>, label: string, context?: string): T[] {
    const results: T[] = [];
    let rejected = 0;
    for (const item of items) {
      const parsed = schema.safeParse(item);
      if (parsed.success) {
        results.push(parsed.data);
      } else {
        rejected++;
        this.log.warn(
          { label, context, issues: parsed.error.issues.slice(0, 3) },
          'market_data_validation_rejected',
        );
      }
    }
    if (rejected > 0) {
      this.log.warn({ label, context, rejected, accepted: results.length }, 'market_data_partial_validation');
    }
    return results;
  }

  /**
   * Execute a cache write with unified error logging.
   * Replaces the `.catch(() => {})` antipattern — failures get warn logs, callers continue.
   */
  private async safeCacheWrite(op: string, fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.log.warn({ err, op }, 'cache_write_failed');
    }
  }

  /** Convert DB quote row → RawQuote (best-effort; returns null if required fields missing). */
  private dbQuoteToRaw(q: NonNullable<Awaited<ReturnType<MarketRepository['getQuote']>>>): RawQuote | null {
    if (q.price == null) return null;
    return {
      symbol: q.symbol,
      price: Number(q.price),
      change: Number(q.change ?? 0),
      changePct: Number(q.changePct ?? 0),
      volume: q.volume ?? 0,
      ...(q.marketCap != null ? { marketCap: Number(q.marketCap) } : {}),
      ...(q.peRatio != null ? { peRatio: Number(q.peRatio) } : {}),
      dayHigh: Number(q.dayHigh ?? q.price),
      dayLow: Number(q.dayLow ?? q.price),
      open: Number(q.open ?? q.price),
      previousClose: Number(q.previousClose ?? q.price),
      timestamp: q.updatedAt ?? new Date().toISOString(),
    };
  }
}

/** Factory — assembles gateway from container pieces. */
export function createMarketDataGateway(opts: {
  adapters: MarketAdapterManager;
  marketRepo: MarketRepository;
  ohlcvRepo: OhlcvRepository;
  cache: MarketCache;
  log: MdgLogger;
}): MarketDataGateway {
  return new MarketDataGateway(opts.adapters, opts.marketRepo, opts.ohlcvRepo, opts.cache, opts.log);
}

// Re-export sub-types for convenience
export type { RawQuote, RawOHLCV, RawMarketData, RawNewsItem, RawSocialSentiment, RawMover, RawSectorPerformance };
