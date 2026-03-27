/**
 * Tests for Market Data Sync Scheduler and Sync Jobs.
 *
 * - Pure unit tests for isMarketOpen and scheduler lifecycle
 * - Integration tests for sync jobs with in-memory SQLite
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { isMarketOpen, MarketSyncScheduler } from '../services/market-sync-scheduler.js';
import {
  syncQuotes,
  syncMarketSnapshot,
  syncSentiment,
  syncNews,
  syncSectors,
  syncMovers,
  runAdapterHealthCheck,
  collectHeldSymbols,
} from '../services/market-sync-jobs.js';

// ── Pure: isMarketOpen ──────────────────────────────────────

describe('isMarketOpen', () => {
  it('returns true during US trading hours (Wed 14:00 UTC = 10:00 ET in summer)', () => {
    // 2026-03-25 is a Wednesday in March (DST active → ET = UTC-4)
    const wed10am = new Date('2026-03-25T14:00:00Z');
    expect(isMarketOpen(wed10am)).toBe(true);
  });

  it('returns false before market open (Wed 13:00 UTC = 9:00 ET)', () => {
    const wed9am = new Date('2026-03-25T13:00:00Z');
    expect(isMarketOpen(wed9am)).toBe(false);
  });

  it('returns false after market close (Wed 21:00 UTC = 17:00 ET)', () => {
    const wed5pm = new Date('2026-03-25T21:00:00Z');
    expect(isMarketOpen(wed5pm)).toBe(false);
  });

  it('returns false on Saturday', () => {
    const sat = new Date('2026-03-28T15:00:00Z');
    expect(isMarketOpen(sat)).toBe(false);
  });

  it('returns false on Sunday', () => {
    const sun = new Date('2026-03-29T15:00:00Z');
    expect(isMarketOpen(sun)).toBe(false);
  });

  it('returns true at exactly 9:30 ET (13:30 UTC in DST)', () => {
    const open = new Date('2026-03-25T13:30:00Z');
    expect(isMarketOpen(open)).toBe(true);
  });

  it('returns false at exactly 16:00 ET (20:00 UTC in DST)', () => {
    const close = new Date('2026-03-25T20:00:00Z');
    expect(isMarketOpen(close)).toBe(false);
  });

  it('handles winter time (EST = UTC-5)', () => {
    // January — EST active, so 14:30 UTC = 9:30 ET
    const janOpen = new Date('2026-01-14T14:30:00Z');
    expect(isMarketOpen(janOpen)).toBe(true);

    // January 14:00 UTC = 9:00 ET (before open)
    const janBefore = new Date('2026-01-14T14:00:00Z');
    expect(isMarketOpen(janBefore)).toBe(false);
  });
});

// ── Scheduler Lifecycle ─────────────────────────────────────

describe('MarketSyncScheduler', () => {
  const mockLog = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  const mockContainer = {
    env: { MARKET_SYNC_ENABLED: true, MARKET_DATA_PROVIDER: 'live' },
    marketAdapters: {
      fetchQuotes: vi.fn().mockResolvedValue([]),
      fetchSnapshot: vi.fn().mockResolvedValue({ indices: {}, timestamp: '' }),
      fetchSocialSentiment: vi.fn().mockResolvedValue({ score: 0, volume: 0, trending: false, source: 'mock', timestamp: '' }),
      fetchNews: vi.fn().mockResolvedValue([]),
      fetchSectorPerformance: vi.fn().mockResolvedValue([]),
      fetchMarketMovers: vi.fn().mockResolvedValue({ gainers: [], losers: [] }),
      runHealthChecks: vi.fn().mockResolvedValue(new Map()),
    },
    marketRepo: {
      upsertQuote: vi.fn(),
      upsertQuotes: vi.fn(),
      getLatestSnapshot: vi.fn().mockResolvedValue(null),
      insertSnapshot: vi.fn(),
      insertSentiment: vi.fn(),
      insertNews: vi.fn(),
      insertSectorPerformance: vi.fn(),
      insertMovers: vi.fn(),
    },
    db: {
      all: vi.fn().mockResolvedValue([]),
    },
    eventBus: {
      publish: vi.fn(),
    },
  } as any;

  it('starts and reports running', () => {
    const scheduler = new MarketSyncScheduler(mockContainer, null, mockLog);
    expect(scheduler.isRunning()).toBe(false);

    scheduler.start();
    expect(scheduler.isRunning()).toBe(true);

    scheduler.stop();
    expect(scheduler.isRunning()).toBe(false);
  });

  it('does not double-start', () => {
    const scheduler = new MarketSyncScheduler(mockContainer, null, mockLog);
    scheduler.start();
    scheduler.start(); // no-op

    expect(mockLog.info).toHaveBeenCalledWith(
      expect.stringContaining('Market sync scheduler started'),
    );

    scheduler.stop();
  });

  it('stops cleanly', () => {
    const scheduler = new MarketSyncScheduler(mockContainer, null, mockLog);
    scheduler.start();
    scheduler.stop();

    expect(scheduler.isRunning()).toBe(false);
    expect(mockLog.info).toHaveBeenCalledWith(
      expect.stringContaining('scheduler stopped'),
    );
  });
});

// ── Sync Jobs (with mock adapters) ──────────────────────────

describe('Sync Jobs', () => {
  const mockLog = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  it('syncQuotes — returns ok with 0 items when no symbols', async () => {
    const result = await syncQuotes([], {} as any, null, mockLog);
    expect(result.success).toBe(true);
    expect(result.items).toBe(0);
  });

  it('syncQuotes — fetches and persists quotes', async () => {
    const mockContainer = {
      marketAdapters: {
        fetchQuotes: vi.fn().mockResolvedValue([
          { symbol: 'AAPL', price: 180, change: 2, changePct: 1.1, volume: 1000000, dayHigh: 182, dayLow: 178, open: 179, previousClose: 178 },
        ]),
      },
      marketRepo: { upsertQuotes: vi.fn() },
    } as any;

    const result = await syncQuotes(['AAPL'], mockContainer, null, mockLog);
    expect(result.success).toBe(true);
    expect(result.items).toBe(1);
    expect(mockContainer.marketRepo.upsertQuotes).toHaveBeenCalledWith(
      [expect.objectContaining({ symbol: 'AAPL', price: '180' })],
    );
  });

  it('syncQuotes — handles adapter failure gracefully', async () => {
    const mockContainer = {
      marketAdapters: {
        fetchQuotes: vi.fn().mockRejectedValue(new Error('API down')),
      },
    } as any;

    const result = await syncQuotes(['AAPL'], mockContainer, null, mockLog);
    expect(result.success).toBe(false);
    expect(result.error).toContain('API down');
  });

  it('syncMarketSnapshot — creates snapshot and detects regime change', async () => {
    const mockContainer = {
      marketAdapters: {
        fetchSnapshot: vi.fn().mockResolvedValue({
          indices: { SP500: { value: 5000, change: -200, changePct: -4.5 } },
          timestamp: '2026-03-25T10:00:00Z',
        }),
      },
      marketRepo: {
        getLatestSnapshot: vi.fn().mockResolvedValue({ volatilityRegime: 'normal' }),
        insertSnapshot: vi.fn(),
      },
      eventBus: { publish: vi.fn() },
    } as any;

    const result = await syncMarketSnapshot([], mockContainer, null, mockLog);
    expect(result.success).toBe(true);
    // -4.5% avg change → crisis regime
    expect(mockContainer.marketRepo.insertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ volatilityRegime: 'crisis' }),
    );
    // Regime changed from normal → crisis → event published
    expect(mockContainer.eventBus.publish).toHaveBeenCalled();
  });

  it('syncSentiment — aggregates sentiment from multiple symbols', async () => {
    const mockContainer = {
      marketAdapters: {
        fetchSocialSentiment: vi.fn()
          .mockResolvedValueOnce({ score: 0.5, volume: 100, trending: true, source: 'stocktwits', timestamp: '' })
          .mockResolvedValueOnce({ score: 0.3, volume: 50, trending: false, source: 'stocktwits', timestamp: '' }),
      },
      marketRepo: { insertSentiment: vi.fn() },
    } as any;

    const result = await syncSentiment(['AAPL', 'GOOGL'], mockContainer, null, mockLog);
    expect(result.success).toBe(true);
    expect(mockContainer.marketRepo.insertSentiment).toHaveBeenCalledWith(
      expect.objectContaining({ sentimentRegime: 'greed' }), // avg 0.4 → fgi=70 → greed
    );
  });

  it('syncNews — fetches and inserts news', async () => {
    const mockContainer = {
      marketAdapters: {
        fetchNews: vi.fn().mockResolvedValue([
          { title: 'Test', summary: 'Test summary', sourceName: 'CNN', sourceUrl: 'https://cnn.com/1', publishedAt: '2026-03-25T10:00:00Z', symbols: ['AAPL'], sentiment: 'positive', relevanceScore: 0.8 },
        ]),
      },
      marketRepo: { insertNews: vi.fn() },
    } as any;

    const result = await syncNews(['AAPL'], mockContainer, null, mockLog);
    expect(result.success).toBe(true);
    expect(result.items).toBe(1);
  });

  it('syncSectors — fetches and inserts sector data', async () => {
    const mockContainer = {
      marketAdapters: {
        fetchSectorPerformance: vi.fn().mockResolvedValue([
          { sector: 'Technology', changePct: 1.5, timestamp: '' },
          { sector: 'Healthcare', changePct: -0.8, timestamp: '' },
        ]),
      },
      marketRepo: { insertSectorPerformance: vi.fn() },
    } as any;

    const result = await syncSectors(mockContainer, null, mockLog);
    expect(result.success).toBe(true);
    expect(result.items).toBe(2);
  });

  it('syncMovers — fetches gainers and losers', async () => {
    const mockContainer = {
      marketAdapters: {
        fetchMarketMovers: vi.fn().mockResolvedValue({
          gainers: [{ symbol: 'TSLA', name: 'Tesla', price: 200, changePct: 8.5, volume: 5000000 }],
          losers: [{ symbol: 'META', name: 'Meta', price: 300, changePct: -3.2, volume: 3000000 }],
        }),
      },
      marketRepo: { insertMovers: vi.fn() },
    } as any;

    const result = await syncMovers(mockContainer, null, mockLog);
    expect(result.success).toBe(true);
    expect(result.items).toBe(2);
  });

  it('runAdapterHealthCheck — reports health status', async () => {
    const mockContainer = {
      marketAdapters: {
        runHealthChecks: vi.fn().mockResolvedValue(
          new Map([
            ['finnhub', { healthy: true, consecutiveFailures: 0, lastCheck: new Date() }],
            ['fmp', { healthy: false, consecutiveFailures: 3, lastCheck: new Date() }],
          ]),
        ),
      },
    } as any;

    const result = await runAdapterHealthCheck(mockContainer, mockLog);
    expect(result.success).toBe(true);
    expect(mockLog.warn).toHaveBeenCalledWith(expect.stringContaining('fmp'));
  });

  it('collectHeldSymbols — returns empty array on DB error', async () => {
    const mockContainer = {
      db: { all: vi.fn().mockRejectedValue(new Error('DB error')) },
    } as any;

    const symbols = await collectHeldSymbols(mockContainer);
    expect(symbols).toEqual([]);
  });
});
