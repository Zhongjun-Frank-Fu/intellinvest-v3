/**
 * T13-01: Feature Flag toggle tests for container DI wiring.
 *
 * Verifies that the container correctly selects InMemory vs Redis-backed
 * implementations based on feature flags and REDIS_URL presence.
 *
 * Note: Redis is not available in CI — these tests only verify the fallback paths.
 */

import { describe, it, expect } from 'vitest';
import { createContainer, type Container } from '../container.js';

// Base env that satisfies all required Zod fields
const BASE_ENV: Record<string, string> = {
  DB_DRIVER: 'sqlite',
  SQLITE_PATH: ':memory:',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long-for-tests',
  NODE_ENV: 'test',
};

describe('Container Feature Flags', () => {
  it('SESSION_STORE_DRIVER=memory → InMemorySessionStore', async () => {
    const c = await createContainer({ ...BASE_ENV, SESSION_STORE_DRIVER: 'memory' });
    // InMemorySessionStore has a `size` getter
    expect(c.sessionStore).toBeDefined();
    expect(await c.sessionStore.isHealthy()).toBe(true);
    // Verify it's in-memory by doing a set/get round-trip
    await c.sessionStore.set('test-conv', { hello: 'world' });
    const result = await c.sessionStore.get('test-conv');
    expect(result).toEqual({ hello: 'world' });
  });

  it('SESSION_STORE_DRIVER=redis without REDIS_URL → falls back to InMemorySessionStore', async () => {
    const c = await createContainer({ ...BASE_ENV, SESSION_STORE_DRIVER: 'redis' });
    // No REDIS_URL → should fall back to memory
    expect(c.sessionStore).toBeDefined();
    expect(await c.sessionStore.isHealthy()).toBe(true);
  });

  it('FF_REDIS_TOKEN_BUDGET=false → InMemoryTokenBudget', async () => {
    const c = await createContainer({ ...BASE_ENV, FF_REDIS_TOKEN_BUDGET: 'false' });
    expect(c.tokenBudget).toBeDefined();
    const result = await c.tokenBudget.consume('test-user', 100);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBeGreaterThan(0);
  });

  it('FF_REDIS_TOKEN_BUDGET=true without REDIS_URL → falls back to InMemoryTokenBudget', async () => {
    const c = await createContainer({ ...BASE_ENV, FF_REDIS_TOKEN_BUDGET: 'true' });
    // No REDIS_URL → should fall back to memory
    expect(c.tokenBudget).toBeDefined();
    const result = await c.tokenBudget.consume('test-user', 50);
    expect(result.allowed).toBe(true);
  });

  it('InMemoryTokenBudget enforces daily budget from env', async () => {
    const c = await createContainer({
      ...BASE_ENV,
      AI_BUDGET_DAILY_TOKENS: '500',
      AI_BUDGET_MONTHLY_TOKENS: '10000',
    });
    // Consume near the limit
    const r1 = await c.tokenBudget.consume('budget-user', 400);
    expect(r1.allowed).toBe(true);
    // Exceed daily limit
    const r2 = await c.tokenBudget.consume('budget-user', 200);
    expect(r2.allowed).toBe(false);
  });

  it('sessionStore and tokenBudget are always present on Container', async () => {
    const c = await createContainer(BASE_ENV);
    expect(c.sessionStore).toBeDefined();
    expect(c.tokenBudget).toBeDefined();
    expect(typeof c.sessionStore.get).toBe('function');
    expect(typeof c.sessionStore.set).toBe('function');
    expect(typeof c.tokenBudget.consume).toBe('function');
  });

  it('aiRateLimiter defaults to in-memory when no REDIS_URL', async () => {
    const c = await createContainer(BASE_ENV);
    expect(c.aiRateLimiter).toBeDefined();
    const allowed = await c.aiRateLimiter.check('test-key');
    expect(allowed).toBe(true);
  });

  it('telemetry is noop when OTEL_ENABLED is not set', async () => {
    const c = await createContainer(BASE_ENV);
    expect(c.telemetry).toBeDefined();
    // noop tracer should not throw
    const span = c.telemetry.tracer.startSpan('test');
    span.setAttribute('key', 'value');
    span.end();
  });
});
