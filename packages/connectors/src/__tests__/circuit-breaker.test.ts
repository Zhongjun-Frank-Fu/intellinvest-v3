/**
 * Tests for CircuitBreaker and CircuitBreakerRegistry (P3).
 */

import { describe, it, expect } from 'vitest';
import { CircuitBreaker, CircuitBreakerRegistry } from '../circuit-breaker.js';

describe('CircuitBreaker', () => {
  function createBreaker(opts?: { failureThreshold?: number; resetTimeoutMs?: number; halfOpenSuccessThreshold?: number; now?: () => number }) {
    return new CircuitBreaker({
      failureThreshold: opts?.failureThreshold ?? 3,
      resetTimeoutMs: opts?.resetTimeoutMs ?? 1000,
      halfOpenSuccessThreshold: opts?.halfOpenSuccessThreshold ?? 2,
      now: opts?.now,
    });
  }

  // ── CLOSED state ──

  it('starts in closed state', () => {
    const cb = createBreaker();
    expect(cb.getState()).toBe('closed');
    expect(cb.canAttempt()).toBe(true);
  });

  it('stays closed when failures are below threshold', () => {
    const cb = createBreaker({ failureThreshold: 3 });
    cb.onFailure();
    cb.onFailure();
    expect(cb.getState()).toBe('closed');
    expect(cb.canAttempt()).toBe(true);
  });

  it('resets failure count on success in closed state', () => {
    const cb = createBreaker({ failureThreshold: 3 });
    cb.onFailure();
    cb.onFailure();
    cb.onSuccess();
    // After success, failure count resets — two more failures should not open
    cb.onFailure();
    cb.onFailure();
    expect(cb.getState()).toBe('closed');
  });

  // ── CLOSED → OPEN transition ──

  it('opens after reaching failure threshold', () => {
    const cb = createBreaker({ failureThreshold: 3 });
    cb.onFailure();
    cb.onFailure();
    cb.onFailure();
    expect(cb.getState()).toBe('open');
    expect(cb.canAttempt()).toBe(false);
  });

  it('fail-fast when circuit is open (canAttempt returns false)', () => {
    let clock = 1000;
    const cb = createBreaker({ failureThreshold: 2, resetTimeoutMs: 5000, now: () => clock });
    cb.onFailure();
    cb.onFailure();
    expect(cb.canAttempt()).toBe(false);
    // Advance time less than reset timeout
    clock += 3000;
    expect(cb.canAttempt()).toBe(false);
  });

  // ── OPEN → HALF_OPEN transition ──

  it('transitions to half-open after reset timeout expires', () => {
    let clock = 1000;
    const cb = createBreaker({ failureThreshold: 2, resetTimeoutMs: 5000, now: () => clock });
    cb.onFailure();
    cb.onFailure();
    expect(cb.getState()).toBe('open');

    clock += 5000; // exactly at timeout
    expect(cb.canAttempt()).toBe(true);
    expect(cb.getState()).toBe('half_open');
  });

  it('getState() lazily transitions open → half_open', () => {
    let clock = 0;
    const cb = createBreaker({ failureThreshold: 1, resetTimeoutMs: 100, now: () => clock });
    cb.onFailure();
    expect(cb.getState()).toBe('open');
    clock += 100;
    expect(cb.getState()).toBe('half_open');
  });

  // ── HALF_OPEN → CLOSED transition ──

  it('closes after enough successes in half-open', () => {
    let clock = 0;
    const cb = createBreaker({
      failureThreshold: 1,
      resetTimeoutMs: 100,
      halfOpenSuccessThreshold: 2,
      now: () => clock,
    });
    cb.onFailure();
    clock += 100;
    cb.canAttempt(); // transition to half_open

    cb.onSuccess();
    expect(cb.getState()).toBe('half_open'); // need 2 successes
    cb.onSuccess();
    expect(cb.getState()).toBe('closed');
  });

  // ── HALF_OPEN → OPEN transition ──

  it('re-opens on failure in half-open state', () => {
    let clock = 0;
    const cb = createBreaker({ failureThreshold: 1, resetTimeoutMs: 100, now: () => clock });
    cb.onFailure();
    clock += 100;
    cb.canAttempt(); // half_open
    expect(cb.getState()).toBe('half_open');

    cb.onFailure(); // should immediately re-open
    expect(cb.getState()).toBe('open');
    expect(cb.canAttempt()).toBe(false);
  });

  // ── reset() ──

  it('force-resets to closed state', () => {
    const cb = createBreaker({ failureThreshold: 1 });
    cb.onFailure();
    expect(cb.getState()).toBe('open');
    cb.reset();
    expect(cb.getState()).toBe('closed');
    expect(cb.canAttempt()).toBe(true);
  });

  // ── getMetrics() ──

  it('returns correct metrics', () => {
    let clock = 1000;
    const cb = createBreaker({ failureThreshold: 3, now: () => clock });
    cb.onFailure();
    clock += 100;
    cb.onFailure();

    const m = cb.getMetrics();
    expect(m.state).toBe('closed');
    expect(m.failureCount).toBe(2);
    expect(m.lastFailureTime).toBe(1100);
  });

  it('tracks lastSuccessTime', () => {
    const clock = 500;
    const cb = createBreaker({ now: () => clock });
    cb.onSuccess();
    expect(cb.getMetrics().lastSuccessTime).toBe(500);
  });
});

describe('CircuitBreakerRegistry', () => {
  it('creates breakers on demand', () => {
    const registry = new CircuitBreakerRegistry();
    const b1 = registry.get('finnhub');
    const b2 = registry.get('finnhub');
    expect(b1).toBe(b2); // same instance
  });

  it('passes options to created breakers', () => {
    const registry = new CircuitBreakerRegistry({ failureThreshold: 1 });
    const b = registry.get('test-adapter');
    b.onFailure();
    expect(b.getState()).toBe('open'); // threshold=1, so one failure opens
  });

  it('resets a specific breaker', () => {
    const registry = new CircuitBreakerRegistry({ failureThreshold: 1 });
    const b = registry.get('adapter-a');
    b.onFailure();
    expect(b.getState()).toBe('open');

    registry.reset('adapter-a');
    expect(b.getState()).toBe('closed');
  });

  it('getAllMetrics returns all registered breakers', () => {
    const registry = new CircuitBreakerRegistry();
    registry.get('a');
    registry.get('b');
    registry.get('c');
    const metrics = registry.getAllMetrics();
    expect(metrics.size).toBe(3);
    expect(metrics.has('a')).toBe(true);
    expect(metrics.has('b')).toBe(true);
    expect(metrics.has('c')).toBe(true);
  });
});

describe('CircuitBreaker integration with tryAdapters pattern', () => {
  it('skips adapter with open circuit and falls through to next', async () => {
    const clock = 0;
    const registry = new CircuitBreakerRegistry({
      failureThreshold: 1,
      resetTimeoutMs: 10_000,
      now: () => clock,
    });

    // Open circuit for adapter A
    const breakerA = registry.get('adapter-a');
    breakerA.onFailure();
    expect(breakerA.getState()).toBe('open');

    // Simulate tryAdapters logic
    const adapters = [
      { name: 'adapter-a', priority: 1, call: () => Promise.resolve('from-a') },
      { name: 'adapter-b', priority: 2, call: () => Promise.resolve('from-b') },
    ];

    let result: string | undefined;
    for (const adapter of adapters) {
      const breaker = registry.get(adapter.name);
      if (!breaker.canAttempt()) continue;
      result = await adapter.call();
      breaker.onSuccess();
      break;
    }

    expect(result).toBe('from-b');
    expect(registry.get('adapter-b').getState()).toBe('closed');
  });

  it('allows probe after timeout and closes on success', async () => {
    let clock = 0;
    const registry = new CircuitBreakerRegistry({
      failureThreshold: 1,
      resetTimeoutMs: 1000,
      halfOpenSuccessThreshold: 1,
      now: () => clock,
    });

    // Open circuit
    registry.get('adapter-a').onFailure();
    expect(registry.get('adapter-a').canAttempt()).toBe(false);

    // Advance past timeout
    clock += 1000;
    expect(registry.get('adapter-a').canAttempt()).toBe(true);
    expect(registry.get('adapter-a').getState()).toBe('half_open');

    // Probe succeeds
    registry.get('adapter-a').onSuccess();
    expect(registry.get('adapter-a').getState()).toBe('closed');
  });
});
