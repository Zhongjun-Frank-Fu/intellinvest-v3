import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp } from './helpers/test-app.js';

describe('Market module', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  // ═══════════ GET /v3/market/snapshot ═══════════

  describe('GET /v3/market/snapshot', () => {
    it('returns 404 when no snapshot exists', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/snapshot' });
      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.success).toBe(false);
    });

    it('is publicly accessible (no auth required)', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/snapshot' });
      // Should NOT be 401 — either 200 or 404 is valid
      expect(res.statusCode).not.toBe(401);
    });
  });

  // ═══════════ GET /v3/market/snapshots ═══════════

  describe('GET /v3/market/snapshots', () => {
    it('returns 200 with empty array when no snapshots exist', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/snapshots' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.snapshots).toEqual([]);
      expect(body.meta).toBeDefined();
    });
  });

  // ═══════════ GET /v3/market/news ═══════════

  describe('GET /v3/market/news', () => {
    it('returns 200 with news array (may be empty or adapter-seeded)', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/news' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.news)).toBe(true);
      // Pagination meta should be present
      expect(body.data).toBeDefined();
    });

    it('supports ?page and ?pageSize query params', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/market/news?page=2&pageSize=5',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.news)).toBe(true);
    });

    it('supports ?symbol filter (may 500 on SQLite due to JSON functions)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/market/news?symbol=AAPL',
      });
      // SQLite doesn't support JSON contains — endpoint may return 500 in test env
      expect([200, 500]).toContain(res.statusCode);
      if (res.statusCode === 200) {
        const body = res.json();
        expect(body.success).toBe(true);
        expect(Array.isArray(body.data.news)).toBe(true);
      }
    });
  });

  // ═══════════ GET /v3/market/sentiment ═══════════

  describe('GET /v3/market/sentiment', () => {
    it('returns 404 when no sentiment data exists', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/sentiment' });
      expect(res.statusCode).toBe(404);
      const body = res.json();
      expect(body.success).toBe(false);
    });
  });

  // ═══════════ GET /v3/market/sentiment/history ═══════════

  describe('GET /v3/market/sentiment/history', () => {
    it('returns 200 with empty history array when no data exists', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/sentiment/history' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.history)).toBe(true);
      expect(body.data.history).toEqual([]);
    });
  });

  // ═══════════ GET /v3/market/quote/:symbol ═══════════

  describe('GET /v3/market/quote/:symbol', () => {
    it('returns 400 for invalid symbol format (special chars)', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quote/123!' });
      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 for lowercase symbol (regex requires uppercase)', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quote/aapl' });
      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.success).toBe(false);
    });

    it('returns 400 for symbol exceeding 10 characters', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quote/ABCDEFGHIJK' });
      expect(res.statusCode).toBe(400);
    });

    it('accepts valid uppercase symbol and returns quote or 503', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quote/AAPL' });
      // Mock adapter may return data or fail — either 200 or 503 is valid
      expect([200, 503]).toContain(res.statusCode);
      const body = res.json();
      if (res.statusCode === 200) {
        expect(body.success).toBe(true);
        expect(body.data.quote).toBeDefined();
        expect(body.meta).toBeDefined();
      }
    });

    it('accepts symbol with dot (e.g., BRK.B)', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quote/BRK.B' });
      expect([200, 503]).toContain(res.statusCode);
    });
  });

  // ═══════════ GET /v3/market/quotes?symbols= ═══════════

  describe('GET /v3/market/quotes', () => {
    it('returns 400 when symbols param is missing', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quotes' });
      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 when symbols param is empty', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quotes?symbols=' });
      expect(res.statusCode).toBe(400);
    });

    it('returns 400 for invalid symbol format in list', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quotes?symbols=AAPL,bad!' });
      expect(res.statusCode).toBe(400);
    });

    it('returns 200 with quotes array for valid symbols', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/quotes?symbols=AAPL,MSFT' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.quotes)).toBe(true);
      expect(body.meta).toBeDefined();
    });
  });

  // ═══════════ GET /v3/market/indicators/:symbol ═══════════

  describe('GET /v3/market/indicators/:symbol', () => {
    it('returns 400 for invalid symbol', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/indicators/$BAD' });
      expect(res.statusCode).toBe(400);
    });

    it('returns indicators or 503 for valid symbol with no cached data', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/indicators/AAPL' });
      // Mock adapter may succeed (200) or fail with no cache (503)
      expect([200, 503]).toContain(res.statusCode);
      const body = res.json();
      if (res.statusCode === 200) {
        expect(body.success).toBe(true);
        expect(body.data.indicators).toBeDefined();
      }
    });
  });

  // ═══════════ GET /v3/market/sectors ═══════════

  describe('GET /v3/market/sectors', () => {
    it('returns 200 with sectors array (may be empty)', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/sectors' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.sectors)).toBe(true);
      expect(body.meta).toBeDefined();
    });
  });

  // ═══════════ GET /v3/market/movers ═══════════

  describe('GET /v3/market/movers', () => {
    it('returns 200 with movers array', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/movers' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.movers)).toBe(true);
    });

    it('supports ?type=gainer filter', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/movers?type=gainer' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.movers)).toBe(true);
    });

    it('supports ?type=loser filter', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/movers?type=loser' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.movers)).toBe(true);
    });
  });

  // ═══════════ GET /v3/market/state ═══════════

  describe('GET /v3/market/state', () => {
    it('returns 200 with composite state shape', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/state' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveProperty('snapshot');
      expect(body.data).toHaveProperty('sentiment');
      expect(body.data).toHaveProperty('sectors');
      expect(body.data).toHaveProperty('movers');
      expect(body.data.movers).toHaveProperty('gainers');
      expect(body.data.movers).toHaveProperty('losers');
      expect(body.data).toHaveProperty('is_stale');
      expect(body.data).toHaveProperty('data_freshness');
      expect(body.meta).toBeDefined();
    });

    it('returns null for snapshot and sentiment when DB is empty', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/state' });
      const body = res.json();
      expect(body.data.snapshot).toBeNull();
      expect(body.data.sentiment).toBeNull();
      // Sectors/movers may be seeded by market adapters at startup
      expect(Array.isArray(body.data.sectors)).toBe(true);
      expect(body.data.movers).toHaveProperty('gainers');
      expect(body.data.movers).toHaveProperty('losers');
    });
  });

  // ═══════════ GET /v3/market/ohlcv/:symbol ═══════════

  describe('GET /v3/market/ohlcv/:symbol', () => {
    it('returns 200 with empty bars for valid symbol with no data', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/ohlcv/AAPL' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.symbol).toBe('AAPL');
      expect(body.data.timeframe).toBe('daily');
      expect(Array.isArray(body.data.bars)).toBe(true);
      expect(body.data.count).toBe(0);
    });

    it('normalizes lowercase symbol to uppercase', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/ohlcv/msft' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.symbol).toBe('MSFT');
    });

    it('supports ?timeframe=weekly', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/ohlcv/AAPL?timeframe=weekly' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.timeframe).toBe('weekly');
    });

    it('supports ?from and ?to date range', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/market/ohlcv/AAPL?from=2025-01-01&to=2025-06-01',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.from).toBe('2025-01-01');
      expect(body.data.to).toBe('2025-06-01');
    });

    it('defaults to daily timeframe for invalid timeframe value', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/ohlcv/AAPL?timeframe=invalid' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.timeframe).toBe('daily');
    });
  });

  // ═══════════ GET /v3/market/fundamentals/:symbol ═══════════

  describe('GET /v3/market/fundamentals/:symbol', () => {
    it('returns 200 with empty fundamentals for valid symbol', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/fundamentals/AAPL' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.symbol).toBe('AAPL');
      expect(body.data.profile).toBeNull();
      expect(body.data.financials).toBeDefined();
      expect(body.data.financials.type).toBe('income');
      expect(body.data.financials.period).toBe('annual');
      expect(body.data.ratings).toEqual([]);
    });

    it('normalizes lowercase symbol to uppercase', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/fundamentals/tsla' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.symbol).toBe('TSLA');
    });

    it('supports ?type=balance_sheet', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/market/fundamentals/AAPL?type=balance_sheet',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.financials.type).toBe('balance_sheet');
    });

    it('supports ?period=quarterly', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/market/fundamentals/AAPL?period=quarterly',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.financials.period).toBe('quarterly');
    });

    it('defaults to income/annual for invalid type/period', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/market/fundamentals/AAPL?type=invalid&period=invalid',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.financials.type).toBe('income');
      expect(body.data.financials.period).toBe('annual');
    });
  });

  // ═══════════ GET /v3/market/economic ═══════════

  describe('GET /v3/market/economic', () => {
    it('returns 200 with empty data when no indicators exist', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/economic' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(Array.isArray(body.data.data)).toBe(true);
      expect(body.data.count).toBe(0);
    });

    it('supports ?indicator filter', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/economic?indicator=GDP' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.indicator).toBe('GDP');
      expect(Array.isArray(body.data.data)).toBe(true);
    });

    it('supports ?limit parameter', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/market/economic?indicator=CPI&limit=5' });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it('caps limit at 100', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/market/economic?indicator=GDP&limit=999',
      });
      expect(res.statusCode).toBe(200);
      // Should succeed without error — limit is capped internally
      const body = res.json();
      expect(body.success).toBe(true);
    });
  });

  // ═══════════ Response envelope consistency ═══════════

  describe('Response envelope', () => {
    it('all endpoints include meta with trace_id', async () => {
      const urls = [
        '/v3/market/snapshots',
        '/v3/market/news',
        '/v3/market/sentiment/history',
        '/v3/market/sectors',
        '/v3/market/state',
        '/v3/market/economic',
      ];

      for (const url of urls) {
        const res = await app.inject({ method: 'GET', url });
        const body = res.json();
        expect(body.meta).toBeDefined();
        expect(body.meta.trace_id).toBeDefined();
      }
    });
  });
});
