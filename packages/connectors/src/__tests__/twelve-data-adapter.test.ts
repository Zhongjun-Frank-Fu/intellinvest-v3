/**
 * TwelveData Adapter — Indicator Parsing Regression Tests
 *
 * Pins the RSI/MACD-A and RSI/MACD-B fixes:
 * - Empty / missing values must NOT poison cache with 0 or NaN
 * - MACD must not publish a partial object when any of the three fields is missing
 *
 * These bugs caused stock_analysis cards to show RSI=0 (extreme oversold signal),
 * SMA=0 (looks like a crash), and literal "NaN" in the MACD section once
 * TwelveData's free-tier rate limit kicked in.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TwelveDataIndicatorAdapter } from '../twelve-data-adapter.js';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

/** Build a TwelveData /sma or /rsi response with the given series of values (newest first). */
function tdSeriesResponse(field: 'sma' | 'rsi', values: Array<string | undefined | null>): Response {
  return jsonResponse({
    meta: { symbol: 'AAPL', interval: '1day' },
    values: values.map(v => (v == null ? {} : { datetime: '2026-04-18', [field]: v })),
    status: 'ok',
  });
}

/** Build a TwelveData /macd response. */
function tdMacdResponse(rows: Array<{ macd?: string; macd_signal?: string; macd_hist?: string }>): Response {
  return jsonResponse({
    meta: { symbol: 'AAPL', interval: '1day' },
    values: rows.map(r => ({ datetime: '2026-04-18', ...r })),
    status: 'ok',
  });
}

beforeEach(() => {
  mockFetch.mockReset();
});

describe('TwelveDataIndicatorAdapter.fetchIndicators', () => {
  it('returns parsed values when all 5 endpoints succeed with valid data', async () => {
    mockFetch
      .mockResolvedValueOnce(tdSeriesResponse('sma', ['150.5']))     // sma20
      .mockResolvedValueOnce(tdSeriesResponse('sma', ['148.0']))     // sma50
      .mockResolvedValueOnce(tdSeriesResponse('sma', ['140.0']))     // sma200
      .mockResolvedValueOnce(tdSeriesResponse('rsi', ['62.4']))      // rsi
      .mockResolvedValueOnce(tdMacdResponse([{ macd: '1.5', macd_signal: '1.2', macd_hist: '0.3' }]));

    const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
    const result = await adapter.fetchIndicators('AAPL', ['sma', 'rsi', 'macd']);

    expect(result.symbol).toBe('AAPL');
    expect(result.sma20).toBe(150.5);
    expect(result.sma50).toBe(148.0);
    expect(result.sma200).toBe(140.0);
    expect(result.rsi14).toBe(62.4);
    expect(result.macd).toEqual({ value: 1.5, signal: 1.2, histogram: 0.3 });
  });

  describe('Bug fix RSI/MACD-A: must not poison cache with 0 when values are missing', () => {
    it('omits sma20 (undefined) when values array is empty', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', []))           // sma20 — empty values
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['100']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['100']))
        .mockResolvedValueOnce(tdSeriesResponse('rsi', ['55']))
        .mockResolvedValueOnce(tdMacdResponse([{ macd: '1', macd_signal: '0.5', macd_hist: '0.5' }]));

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      // Critical: must be undefined, NOT 0 (previous bug returned 0 via `?? '0'`)
      expect(result.sma20).toBeUndefined();
      // Other fields still populated
      expect(result.sma50).toBe(100);
      expect(result.rsi14).toBe(55);
    });

    it('omits rsi14 (undefined) when value field is missing inside the row', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['150']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['148']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['140']))
        .mockResolvedValueOnce(tdSeriesResponse('rsi', [undefined])) // rsi row exists but no rsi field
        .mockResolvedValueOnce(tdMacdResponse([{ macd: '1', macd_signal: '0.5', macd_hist: '0.5' }]));

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      expect(result.rsi14).toBeUndefined();
      expect(result.sma20).toBe(150);
    });

    it('omits sma200 when entire endpoint fails (rate limit, 429, etc.)', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['150']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['148']))
        .mockRejectedValueOnce(new Error('429 rate limit'))             // sma200 fails
        .mockResolvedValueOnce(tdSeriesResponse('rsi', ['55']))
        .mockResolvedValueOnce(tdMacdResponse([{ macd: '1', macd_signal: '0.5', macd_hist: '0.5' }]));

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      expect(result.sma200).toBeUndefined();
      expect(result.sma20).toBe(150);
      expect(result.rsi14).toBe(55);
    });

    it('omits field when value parses to NaN (malformed string)', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['not-a-number']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['148']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['140']))
        .mockResolvedValueOnce(tdSeriesResponse('rsi', ['55']))
        .mockResolvedValueOnce(tdMacdResponse([{ macd: '1', macd_signal: '0.5', macd_hist: '0.5' }]));

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      expect(result.sma20).toBeUndefined();
    });
  });

  describe('Bug fix RSI/MACD-B: must not publish partial MACD object', () => {
    it('omits macd entirely when macd_signal is missing', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['150']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['148']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['140']))
        .mockResolvedValueOnce(tdSeriesResponse('rsi', ['55']))
        .mockResolvedValueOnce(tdMacdResponse([{ macd: '1.5', macd_hist: '0.3' }])); // no macd_signal

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      // Previous bug: returned { value: 1.5, signal: NaN, histogram: 0.3 }
      expect(result.macd).toBeUndefined();
    });

    it('omits macd entirely when macd_hist is missing', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['150']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['148']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['140']))
        .mockResolvedValueOnce(tdSeriesResponse('rsi', ['55']))
        .mockResolvedValueOnce(tdMacdResponse([{ macd: '1.5', macd_signal: '1.2' }])); // no macd_hist

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      expect(result.macd).toBeUndefined();
    });

    it('omits macd when macd request fails entirely', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['150']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['148']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['140']))
        .mockResolvedValueOnce(tdSeriesResponse('rsi', ['55']))
        .mockRejectedValueOnce(new Error('upstream timeout'));

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      expect(result.macd).toBeUndefined();
      // Other fields unaffected
      expect(result.sma20).toBe(150);
    });

    it('publishes complete MACD only when all three fields parse to finite numbers', async () => {
      mockFetch
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['150']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['148']))
        .mockResolvedValueOnce(tdSeriesResponse('sma', ['140']))
        .mockResolvedValueOnce(tdSeriesResponse('rsi', ['55']))
        .mockResolvedValueOnce(tdMacdResponse([{ macd: '-0.8', macd_signal: '-0.5', macd_hist: '-0.3' }]));

      const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
      const result = await adapter.fetchIndicators('AAPL', []);

      expect(result.macd).toEqual({ value: -0.8, signal: -0.5, histogram: -0.3 });
    });
  });

  it('returns object with symbol+timestamp even when ALL endpoints fail', async () => {
    // Every request fails — adapter must still return a valid (empty) RawTechnicalIndicators
    mockFetch.mockRejectedValue(new Error('network down'));

    const adapter = new TwelveDataIndicatorAdapter({ apiKey: 'test' });
    const result = await adapter.fetchIndicators('AAPL', []);

    expect(result.symbol).toBe('AAPL');
    expect(typeof result.timestamp).toBe('string');
    expect(result.sma20).toBeUndefined();
    expect(result.sma50).toBeUndefined();
    expect(result.sma200).toBeUndefined();
    expect(result.rsi14).toBeUndefined();
    expect(result.macd).toBeUndefined();
  });
});
