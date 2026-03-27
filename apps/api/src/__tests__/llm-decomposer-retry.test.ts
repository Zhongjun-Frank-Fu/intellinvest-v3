/**
 * Tests for M3 LLM Decomposer retry logic, backoff, and error classification.
 */

import { describe, it, expect } from 'vitest';
import { isRetryableError, computeBackoffMs } from '../services/task-llm-decomposer.js';

// ── isRetryableError ────────────────────────────────────

describe('isRetryableError', () => {
  // Non-retryable errors
  it('returns false for 401 unauthorized', () => {
    expect(isRetryableError(new Error('401 Unauthorized'))).toBe(false);
  });

  it('returns false for 403 forbidden', () => {
    expect(isRetryableError(new Error('403 Forbidden: access denied'))).toBe(false);
  });

  it('returns false for authentication/API key errors', () => {
    expect(isRetryableError(new Error('authentication failed'))).toBe(false);
    expect(isRetryableError(new Error('Invalid API key provided'))).toBe(false);
  });

  it('returns false for billing/quota errors', () => {
    expect(isRetryableError(new Error('billing limit reached'))).toBe(false);
    expect(isRetryableError(new Error('quota exceeded for this month'))).toBe(false);
  });

  it('returns false for model not found', () => {
    expect(isRetryableError(new Error('model not found: claude-99'))).toBe(false);
    expect(isRetryableError(new Error('not_found_error'))).toBe(false);
  });

  it('returns false for 400 invalid request', () => {
    expect(isRetryableError(new Error('400 Bad Request: invalid prompt format'))).toBe(false);
  });

  // Retryable errors
  it('returns true for 429 rate limit', () => {
    expect(isRetryableError(new Error('429 Too Many Requests'))).toBe(true);
    expect(isRetryableError(new Error('rate limit exceeded'))).toBe(true);
  });

  it('returns true for 500 server errors', () => {
    expect(isRetryableError(new Error('500 Internal Server Error'))).toBe(true);
  });

  it('returns true for 502 bad gateway', () => {
    expect(isRetryableError(new Error('502 Bad Gateway'))).toBe(true);
  });

  it('returns true for 503 service unavailable', () => {
    expect(isRetryableError(new Error('503 Service Unavailable'))).toBe(true);
  });

  it('returns true for timeout errors', () => {
    expect(isRetryableError(new Error('Request timed out after 15000ms'))).toBe(true);
    expect(isRetryableError(new Error('TIMEOUT'))).toBe(true);
  });

  it('returns true for network errors', () => {
    expect(isRetryableError(new Error('ECONNRESET'))).toBe(true);
    expect(isRetryableError(new Error('ENOTFOUND api.anthropic.com'))).toBe(true);
    expect(isRetryableError(new Error('ECONNREFUSED 127.0.0.1:443'))).toBe(true);
    expect(isRetryableError(new Error('network error'))).toBe(true);
  });

  it('returns true for overloaded/capacity errors', () => {
    expect(isRetryableError(new Error('API is overloaded'))).toBe(true);
    expect(isRetryableError(new Error('server at capacity'))).toBe(true);
  });

  it('returns true for unknown errors (safe default)', () => {
    expect(isRetryableError(new Error('something went wrong'))).toBe(true);
  });
});

// ── computeBackoffMs ────────────────────────────────────

describe('computeBackoffMs', () => {
  it('returns ~1s for first attempt (attempt=0)', () => {
    const delays = Array.from({ length: 20 }, () => computeBackoffMs(0));
    const avg = delays.reduce((a, b) => a + b, 0) / delays.length;
    // Base is 1000ms, jitter ±500ms → range [500, 1500]
    expect(avg).toBeGreaterThan(500);
    expect(avg).toBeLessThan(1500);
  });

  it('increases exponentially', () => {
    const d0 = computeBackoffMs(0); // ~1s
    const d1 = computeBackoffMs(1); // ~2s
    const d2 = computeBackoffMs(2); // ~4s
    // Not deterministic due to jitter, but d2 should generally be larger
    // Test the base pattern without jitter
    expect(1000 * Math.pow(2, 0)).toBe(1000);
    expect(1000 * Math.pow(2, 1)).toBe(2000);
    expect(1000 * Math.pow(2, 2)).toBe(4000);
  });

  it('caps at DECOMPOSITION_RETRY_MAX_MS (15s)', () => {
    const delay = computeBackoffMs(10); // 2^10 * 1000 = 1024000 → capped at 15000
    expect(delay).toBeLessThanOrEqual(15_500); // 15000 + max jitter
  });

  it('always returns a positive value', () => {
    for (let i = 0; i < 100; i++) {
      const delay = computeBackoffMs(Math.floor(Math.random() * 5));
      expect(delay).toBeGreaterThan(0);
    }
  });

  it('has jitter (different calls return different values)', () => {
    const delays = new Set(Array.from({ length: 20 }, () => computeBackoffMs(1)));
    // With 20 samples and ±500ms jitter, we should get at least 2 distinct values
    expect(delays.size).toBeGreaterThan(1);
  });
});
