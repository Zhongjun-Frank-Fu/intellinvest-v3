/**
 * Memory Stability Tests
 *
 * Verifies that key components don't leak memory under repeated operations.
 * Uses V8 heap snapshots and bounded iteration.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from '../helpers/test-app.js';

describe('Memory Stability', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token } = await registerAndLogin(app, 'memory@test.com'));
  });
  afterAll(async () => { await app.close(); });

  const auth = () => ({ authorization: `Bearer ${token}` });

  function getHeapUsedMB(): number {
    if (global.gc) global.gc();
    return process.memoryUsage().heapUsed / 1024 / 1024;
  }

  it('200 sequential requests do not cause unbounded heap growth', async () => {
    // Warm up
    for (let i = 0; i < 10; i++) {
      await app.inject({ method: 'GET', url: '/v3/health' });
    }

    const heapBefore = getHeapUsedMB();

    for (let i = 0; i < 200; i++) {
      await app.inject({ method: 'GET', url: '/v3/health' });
    }

    const heapAfter = getHeapUsedMB();
    const growth = heapAfter - heapBefore;

    // Heap growth should be bounded (< 50 MB for 200 simple requests)
    expect(growth).toBeLessThan(50);
  });

  it('EventBus handles 500 events without leak', async () => {
    const { InProcessEventBus } = await import('@intellinvest/domain/events');
    const bus = new InProcessEventBus();

    const heapBefore = getHeapUsedMB();

    for (let i = 0; i < 500; i++) {
      await bus.publish({
        event_id: `evt-${i}`,
        event_type: 'test.event',
        trace_id: `trace-${i}`,
        actor_id: `user-${i}`,
        actor_type: 'system',
        source_module: 'test',
        payload: { index: i, data: 'x'.repeat(100) },
        schema_version: '1.0',
        created_at: new Date().toISOString(),
      });
    }

    const heapAfter = getHeapUsedMB();
    const growth = heapAfter - heapBefore;
    expect(growth).toBeLessThan(30);
  });

  it('SessionStore handles 100 sessions without leak', async () => {
    const { InMemorySessionStore } = await import('@intellinvest/domain/session');
    const store = new InMemorySessionStore();

    const heapBefore = getHeapUsedMB();

    for (let i = 0; i < 100; i++) {
      await store.set(`session-${i}`, {
        userId: `user-${i}`,
        counter: i,
        data: 'x'.repeat(200),
      });
    }

    const heapAfter = getHeapUsedMB();
    const growth = heapAfter - heapBefore;
    expect(growth).toBeLessThan(20);

    // Verify data is accessible
    const session = await store.get('session-50');
    expect(session).toBeDefined();
  });

  it('RateLimiter tracks 100 users without leak', async () => {
    const { RateLimiter } = await import('../../utils/rate-limiter.js');
    const limiter = new RateLimiter(100, 60_000);

    const heapBefore = getHeapUsedMB();

    for (let i = 0; i < 100; i++) {
      limiter.check(`user-${i}`);
    }

    const heapAfter = getHeapUsedMB();
    const growth = heapAfter - heapBefore;
    expect(growth).toBeLessThan(10);
  });

  it('TokenBudget tracks usage without leak', async () => {
    const { InMemoryTokenBudget } = await import('@intellinvest/domain/budget');
    const budget = new InMemoryTokenBudget(100_000, 2_000_000);

    const heapBefore = getHeapUsedMB();

    for (let i = 0; i < 100; i++) {
      await budget.consume(`user-${i}`, 100);
    }

    const heapAfter = getHeapUsedMB();
    const growth = heapAfter - heapBefore;
    expect(growth).toBeLessThan(10);
  });
});
