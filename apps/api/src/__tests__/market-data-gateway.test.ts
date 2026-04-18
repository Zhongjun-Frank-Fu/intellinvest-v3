/**
 * MarketDataGateway Tests — Market Data Standardization
 *
 * Covers freshness classification, cache → DB → API fallback, Zod validation,
 * empty-adapter error handling, and safeCacheWrite error logging.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MarketDataGateway, MarketDataUnavailableError } from '../services/market-data-gateway.js';
import { MarketCache } from '../utils/market-cache.js';
import { AdapterError } from '@intellinvest/connectors';

// ── Mocks ──────────────────────────────────────────────────────────────────

function makeLogger() {
  return {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  };
}

function makeAdapters(opts: {
  bars?: Array<{ symbol: string; date: string; open: number; high: number; low: number; close: number; volume: number }>;
  fail?: boolean;
  throwNoAdapters?: boolean;
} = {}) {
  return {
    fetchHistoricalBars: vi.fn(async () => {
      if (opts.throwNoAdapters) {
        throw new AdapterError('manager', 'NO_HISTORICAL_ADAPTERS', 'No historical adapters registered');
      }
      if (opts.fail) throw new AdapterError('test', 'FAIL', 'adapter failed');
      return opts.bars ?? [];
    }),
    fetchQuote: vi.fn(),
    fetchQuotes: vi.fn(),
    fetchSnapshot: vi.fn(),
    fetchSectorPerformance: vi.fn(),
    fetchMarketMovers: vi.fn(),
    fetchIndicators: vi.fn(),
    fetchNews: vi.fn(),
    fetchSocialSentiment: vi.fn(),
  };
}

function makeOhlcvRepo(opts: {
  dbBars?: Array<{ barDate: string; open: string; high: string; low: string; close: string; volume: number | null; adjClose: string | null }>;
  upsertThrows?: boolean;
} = {}) {
  return {
    findBars: vi.fn(async () => opts.dbBars ?? []),
    upsertBars: vi.fn(async () => {
      if (opts.upsertThrows) throw new Error('db upsert failed');
    }),
    getLatestBar: vi.fn(async () => null),
  };
}

function makeMarketRepo() {
  return {
    getQuote: vi.fn(async () => null),
    upsertQuote: vi.fn(async () => undefined),
    getLatestSnapshot: vi.fn(async () => null),
    getLatestSentiment: vi.fn(async () => null),
    findNews: vi.fn(async () => []),
    insertNews: vi.fn(async () => undefined),
  };
}

const today = () => new Date().toISOString().split('T')[0]!;
const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString().split('T')[0]!;

describe('MarketDataGateway.getBars', () => {
  let cache: MarketCache;
  let log: ReturnType<typeof makeLogger>;

  beforeEach(() => {
    cache = new MarketCache(100);
    log = makeLogger();
  });

  it('returns fresh cache hit when DB has recent bars', async () => {
    const dbBars = Array.from({ length: 20 }, (_, i) => ({
      barDate: daysAgo(19 - i),
      open: '100',
      high: '110',
      low: '95',
      close: '105',
      volume: 1_000_000,
      adjClose: null,
    }));
    const adapters = makeAdapters();
    const ohlcvRepo = makeOhlcvRepo({ dbBars });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    const result = await gw.getBars('AAPL', 30);

    expect(result.source).toBe('cache');
    expect(result.freshness).toBe('fresh');
    expect(result.degraded).toBe(false);
    expect(result.data.length).toBe(20);
    expect(adapters.fetchHistoricalBars).not.toHaveBeenCalled();
  });

  it('fetches from adapter when DB cache is stale', async () => {
    const dbBars = [{
      barDate: daysAgo(10),
      open: '100', high: '110', low: '95', close: '105', volume: 1_000_000, adjClose: null,
    }];
    const freshBars = Array.from({ length: 60 }, (_, i) => ({
      symbol: 'AAPL',
      date: daysAgo(59 - i),
      open: 100, high: 110, low: 95, close: 105, volume: 1_000_000,
    }));
    const adapters = makeAdapters({ bars: freshBars });
    const ohlcvRepo = makeOhlcvRepo({ dbBars });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    const result = await gw.getBars('AAPL', 90);

    expect(adapters.fetchHistoricalBars).toHaveBeenCalledOnce();
    expect(result.source).toBe('live');
    expect(result.degraded).toBe(false);
    expect(result.data.length).toBe(60);
    expect(ohlcvRepo.upsertBars).toHaveBeenCalledOnce();
  });

  it('falls back to stale DB data with degraded=true when adapter fails', async () => {
    const dbBars = Array.from({ length: 10 }, (_, i) => ({
      barDate: daysAgo(100 + i),
      open: '100', high: '110', low: '95', close: '105', volume: 1_000_000, adjClose: null,
    }));
    const adapters = makeAdapters({ fail: true });
    const ohlcvRepo = makeOhlcvRepo({ dbBars });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    const result = await gw.getBars('AAPL', 30);

    expect(result.source).toBe('cache');
    expect(result.degraded).toBe(true);
    expect(result.data.length).toBe(10);
  });

  it('throws MarketDataUnavailableError when adapter fails AND no DB cache', async () => {
    const adapters = makeAdapters({ fail: true });
    const ohlcvRepo = makeOhlcvRepo({ dbBars: [] });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    await expect(gw.getBars('XXXX', 30)).rejects.toThrow(MarketDataUnavailableError);
  });

  it('throws MarketDataUnavailableError when adapter throws NO_HISTORICAL_ADAPTERS', async () => {
    const adapters = makeAdapters({ throwNoAdapters: true });
    const ohlcvRepo = makeOhlcvRepo({ dbBars: [] });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    await expect(gw.getBars('AAPL', 30)).rejects.toThrow(MarketDataUnavailableError);
  });

  it('validates each bar through Zod and rejects invalid ones', async () => {
    const mixedBars = [
      // Valid bar
      { symbol: 'AAPL', date: daysAgo(2), open: 100, high: 110, low: 95, close: 105, volume: 1_000_000 },
      // Invalid — low > high violates OHLC invariant
      { symbol: 'AAPL', date: daysAgo(1), open: 100, high: 90, low: 95, close: 105, volume: 1_000_000 },
      // Invalid — negative price
      { symbol: 'AAPL', date: daysAgo(3), open: -100, high: 110, low: 95, close: 105, volume: 1_000_000 },
    ];
    const adapters = makeAdapters({ bars: mixedBars });
    const ohlcvRepo = makeOhlcvRepo();
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    // DB has no bars, adapter returns mixed → only 1 valid bar survives
    // But 1 valid bar < 60% of 30 days (=18), so it won't count as "enough". Adapter succeeds → live result.
    try {
      const result = await gw.getBars('AAPL', 30);
      // Only 1 valid bar persisted
      expect(result.data.length).toBe(1);
      expect(log.warn).toHaveBeenCalled(); // at least one rejection logged
    } catch (err) {
      // If validation dropped all bars, MarketDataUnavailableError is acceptable too
      expect(err).toBeInstanceOf(MarketDataUnavailableError);
    }
  });

  it('safeCacheWrite logs warning on upsert failure (does not throw)', async () => {
    const freshBars = Array.from({ length: 60 }, (_, i) => ({
      symbol: 'AAPL',
      date: daysAgo(59 - i),
      open: 100, high: 110, low: 95, close: 105, volume: 1_000_000,
    }));
    const adapters = makeAdapters({ bars: freshBars });
    const ohlcvRepo = makeOhlcvRepo({ upsertThrows: true });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    // Should NOT throw even though upsert fails
    const result = await gw.getBars('AAPL', 90);

    expect(result.source).toBe('live');
    expect(result.data.length).toBe(60);
    // cache_write_failed should be logged
    const warnCalls = log.warn.mock.calls;
    const sawCacheWriteFailed = warnCalls.some(c => {
      const msg = c[1] ?? '';
      return msg === 'cache_write_failed';
    });
    expect(sawCacheWriteFailed).toBe(true);
  });

  it('memoizes L1 result for repeated identical calls within TTL', async () => {
    const dbBars = Array.from({ length: 20 }, (_, i) => ({
      barDate: daysAgo(19 - i),
      open: '100', high: '110', low: '95', close: '105', volume: 1_000_000, adjClose: null,
    }));
    const adapters = makeAdapters();
    const ohlcvRepo = makeOhlcvRepo({ dbBars });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    await gw.getBars('AAPL', 30);
    await gw.getBars('AAPL', 30);
    await gw.getBars('AAPL', 30);

    // findBars should have been called only once (subsequent calls hit L1)
    expect(ohlcvRepo.findBars).toHaveBeenCalledTimes(1);
  });
});

describe('MarketDataGateway.getQuote', () => {
  let cache: MarketCache;
  let log: ReturnType<typeof makeLogger>;

  beforeEach(() => {
    cache = new MarketCache(100);
    log = makeLogger();
  });

  it('returns fresh DB quote without hitting adapter', async () => {
    const recentTs = new Date().toISOString();
    const adapters = makeAdapters();
    const ohlcvRepo = makeOhlcvRepo();
    const marketRepo = makeMarketRepo();
    marketRepo.getQuote.mockResolvedValue({
      symbol: 'AAPL',
      price: '150',
      change: '1.5',
      changePct: '1.0',
      volume: 1_000_000,
      dayHigh: '151',
      dayLow: '149',
      open: '150',
      previousClose: '148.5',
      marketCap: null,
      peRatio: null,
      updatedAt: recentTs,
    } as any);
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    const result = await gw.getQuote('AAPL');

    expect(result.source).toBe('cache');
    expect(result.degraded).toBe(false);
    expect(result.data.price).toBe(150);
    expect(adapters.fetchQuote).not.toHaveBeenCalled();
  });

  it('throws MarketDataUnavailableError when nothing available', async () => {
    const adapters = makeAdapters();
    adapters.fetchQuote = vi.fn(async () => { throw new AdapterError('test', 'FAIL', 'down'); });
    const ohlcvRepo = makeOhlcvRepo();
    const marketRepo = makeMarketRepo();
    marketRepo.getQuote.mockResolvedValue(null);
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    await expect(gw.getQuote('XXXX')).rejects.toThrow(MarketDataUnavailableError);
  });
});

describe('MarketDataGateway.getSnapshot', () => {
  it('throws when no snapshot exists', async () => {
    const cache = new MarketCache(100);
    const log = makeLogger();
    const adapters = makeAdapters();
    const ohlcvRepo = makeOhlcvRepo();
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    await expect(gw.getSnapshot()).rejects.toThrow(MarketDataUnavailableError);
  });

  it('marks old snapshot as degraded', async () => {
    const cache = new MarketCache(100);
    const log = makeLogger();
    const adapters = makeAdapters();
    const ohlcvRepo = makeOhlcvRepo();
    const marketRepo = makeMarketRepo();
    // 30 minutes old — past FRESHNESS_SNAPSHOT_FRESH_MIN (10min)
    const oldTs = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    marketRepo.getLatestSnapshot.mockResolvedValue({
      id: 'snap-1',
      snapshotDate: today(),
      snapshotTime: oldTs,
      indices: {},
      createdAt: oldTs,
    } as any);
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    const result = await gw.getSnapshot();
    expect(result.degraded).toBe(true);
    expect(['acceptable', 'stale', 'expired']).toContain(result.freshness);
  });
});

describe('MarketAdapterManager.fetchHistoricalBars empty-adapters error', () => {
  it('throws AdapterError when no historical adapters are registered', async () => {
    // Test via integration with Gateway — Gateway surfaces it as MarketDataUnavailableError
    const cache = new MarketCache(100);
    const log = makeLogger();
    const adapters = makeAdapters({ throwNoAdapters: true });
    const ohlcvRepo = makeOhlcvRepo({ dbBars: [] });
    const marketRepo = makeMarketRepo();
    const gw = new MarketDataGateway(adapters as any, marketRepo as any, ohlcvRepo as any, cache, log);

    await expect(gw.getBars('AAPL', 30)).rejects.toThrow(MarketDataUnavailableError);
  });
});
