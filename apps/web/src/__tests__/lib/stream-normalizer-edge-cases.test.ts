/**
 * StreamNormalizer Edge-Case Regression Tests
 *
 * Pins the behavior fixed in P0-4, M14, M15, M17 so they don't silently regress.
 * - P0-4: 401 → reportAuthFailure(); 429 → reportRateLimit()
 * - M14:  multi-line `data:` fields concatenated with `\n`
 * - M15:  incomplete trailing block stays in buffer (not silently truncated)
 * - M17:  network error vs unexpected error distinguished by code
 *
 * NOT covered here (covered elsewhere):
 * - SSE event-type parsing — `stream-normalizer-compat.test.ts`
 * - Backend SSE event ordering — `apps/api/src/__tests__/chat-stream-smoke.test.ts`
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mock auth-recovery before importing stream-normalizer ──────────────────

const mockReportAuthFailure = vi.fn();
const mockReportRateLimit = vi.fn();
vi.mock('../../lib/auth-recovery', () => ({
  reportAuthFailure: () => mockReportAuthFailure(),
  reportRateLimit: (ms: number) => mockReportRateLimit(ms),
}));

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Build a ReadableStream that yields the given string chunks once. */
function makeReadableStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let i = 0;
  return new ReadableStream({
    pull(controller) {
      if (i >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[i]!));
      i++;
    },
  });
}

function makeFetchResponse(opts: {
  status?: number;
  body?: ReadableStream<Uint8Array> | null;
  headers?: Record<string, string>;
}): Response {
  return new Response(opts.body ?? null, {
    status: opts.status ?? 200,
    headers: opts.headers ?? {},
  }) as Response;
}

// Stub fetch globally
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// Stub document for apiBaseUrl meta lookup
vi.stubGlobal('document', { querySelector: () => null });

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('StreamNormalizer edge cases', () => {
  beforeEach(() => {
    mockReportAuthFailure.mockReset();
    mockReportRateLimit.mockReset();
    mockFetch.mockReset();
  });

  describe('P0-4: auth failure detection', () => {
    it('401 response triggers reportAuthFailure() and emits STREAM_AUTH_EXPIRED', async () => {
      mockFetch.mockResolvedValue(makeFetchResponse({ status: 401, body: null }));
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; code?: string; message?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      // Wait for the async fetch handler to complete
      await new Promise((r) => setTimeout(r, 20));
      expect(mockReportAuthFailure).toHaveBeenCalledOnce();
      const err = events.find((e) => e.type === 'stream.error');
      expect(err?.code).toBe('STREAM_AUTH_EXPIRED');
    });

    it('429 response triggers reportRateLimit() with retry-after header', async () => {
      mockFetch.mockResolvedValue(
        makeFetchResponse({ status: 429, body: null, headers: { 'retry-after': '30' } }),
      );
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; code?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 20));
      expect(mockReportRateLimit).toHaveBeenCalledOnce();
      // 30 seconds → 30_000 ms
      expect(mockReportRateLimit.mock.calls[0]![0]).toBe(30_000);
      const err = events.find((e) => e.type === 'stream.error');
      expect(err?.code).toBe('STREAM_RATE_LIMITED');
    });

    it('429 without retry-after header defaults to 60s', async () => {
      mockFetch.mockResolvedValue(makeFetchResponse({ status: 429, body: null }));
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const n = new StreamNormalizer(() => {});
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 20));
      expect(mockReportRateLimit).toHaveBeenCalledOnce();
      expect(mockReportRateLimit.mock.calls[0]![0]).toBe(60_000);
    });

    it('500 response does NOT trigger auth recovery', async () => {
      mockFetch.mockResolvedValue(makeFetchResponse({ status: 500, body: null }));
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; code?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 20));
      expect(mockReportAuthFailure).not.toHaveBeenCalled();
      expect(mockReportRateLimit).not.toHaveBeenCalled();
      const err = events.find((e) => e.type === 'stream.error');
      expect(err?.code).toBe('STREAM_CONNECT_ERROR');
    });
  });

  describe('M14: multi-line data field parsing', () => {
    it('concatenates multiple data: lines for one event with \\n (SSE spec)', async () => {
      // Per SSE spec: when a server emits multiple data: lines for one event,
      // the client must concatenate them with '\n'. We split a JSON object across
      // two data: lines so the result is only valid JSON if joined correctly.
      // Joined: {"text":\n"two-line-event"}  → valid JSON
      const sse =
        'event: chunk\n' +
        'data: {"text":\n' +
        'data: "two-line-event"}\n\n';
      mockFetch.mockResolvedValue(
        makeFetchResponse({ status: 200, body: makeReadableStream([sse]) }),
      );
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; text?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 20));
      const chunk = events.find((e) => e.type === 'stream.text');
      expect(chunk?.text).toBe('two-line-event');
    });

    it('still parses single-line data correctly', async () => {
      const sse = 'event: chunk\ndata: {"text":"hello"}\n\n';
      mockFetch.mockResolvedValue(
        makeFetchResponse({ status: 200, body: makeReadableStream([sse]) }),
      );
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; text?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 20));
      const chunk = events.find((e) => e.type === 'stream.text');
      expect(chunk?.text).toBe('hello');
    });
  });

  describe('M15: buffer boundary safety', () => {
    it('handles event split across multiple network chunks', async () => {
      // Same event split into 3 fetch chunks at arbitrary byte boundaries
      const piece1 = 'event: chu';
      const piece2 = 'nk\ndata: {"text":"split-';
      const piece3 = 'event"}\n\n';
      mockFetch.mockResolvedValue(
        makeFetchResponse({ status: 200, body: makeReadableStream([piece1, piece2, piece3]) }),
      );
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; text?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 30));
      const chunk = events.find((e) => e.type === 'stream.text');
      expect(chunk?.text).toBe('split-event');
    });
  });

  describe('M17: error code distinction', () => {
    it('TypeError network failure emits STREAM_NETWORK_ERROR', async () => {
      const networkErr = new TypeError('Failed to fetch');
      mockFetch.mockRejectedValue(networkErr);
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; code?: string; message?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 20));
      const err = events.find((e) => e.type === 'stream.error');
      expect(err?.code).toBe('STREAM_NETWORK_ERROR');
      expect(err?.message).toMatch(/network/i);
    });

    it('generic error emits plain STREAM_ERROR with original message', async () => {
      const genericErr = new Error('something exploded internally');
      mockFetch.mockRejectedValue(genericErr);
      const { StreamNormalizer } = await import('../../lib/stream-normalizer.js');
      const events: Array<{ type: string; code?: string; message?: string }> = [];
      const n = new StreamNormalizer((e) => events.push(e as never));
      n.connect('hello');
      await new Promise((r) => setTimeout(r, 20));
      const err = events.find((e) => e.type === 'stream.error');
      expect(err?.code).toBe('STREAM_ERROR');
      expect(err?.message).toBe('something exploded internally');
    });
  });
});
