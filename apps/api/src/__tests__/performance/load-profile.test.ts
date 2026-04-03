/**
 * Performance Baseline Tests
 *
 * Establishes response time baselines for critical endpoints.
 * These are smoke tests — not load tests — to catch regressions.
 * Thresholds are generous (5-10x production targets) for CI stability.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from '../helpers/test-app.js';

describe('Performance Baselines', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token } = await registerAndLogin(app, 'perf@test.com'));
  });
  afterAll(async () => { await app.close(); });

  const auth = () => ({ authorization: `Bearer ${token}` });

  async function measure(fn: () => Promise<any>): Promise<number> {
    const start = performance.now();
    await fn();
    return performance.now() - start;
  }

  it('GET /v3/health responds under 50ms', async () => {
    // Warm up
    await app.inject({ method: 'GET', url: '/v3/health' });

    const ms = await measure(() =>
      app.inject({ method: 'GET', url: '/v3/health' })
    );
    expect(ms).toBeLessThan(50);
  });

  it('GET /v3/market/state responds under 100ms', async () => {
    await app.inject({ method: 'GET', url: '/v3/market/state' });

    const ms = await measure(() =>
      app.inject({ method: 'GET', url: '/v3/market/state' })
    );
    expect(ms).toBeLessThan(100);
  });

  it('GET /v3/strategies (empty) responds under 100ms', async () => {
    const ms = await measure(() =>
      app.inject({ method: 'GET', url: '/v3/strategies', headers: auth() })
    );
    expect(ms).toBeLessThan(100);
  });

  it('GET /v3/identity/me responds under 100ms', async () => {
    const ms = await measure(() =>
      app.inject({ method: 'GET', url: '/v3/identity/me', headers: auth() })
    );
    expect(ms).toBeLessThan(100);
  });

  it('POST /v3/identity/login responds under 500ms', async () => {
    const ms = await measure(() =>
      app.inject({
        method: 'POST', url: '/v3/identity/login',
        payload: { email: 'perf@test.com', password: 'password12345' },
      })
    );
    expect(ms).toBeLessThan(500);
  });

  it('GET /v3/notifications responds under 100ms', async () => {
    const ms = await measure(() =>
      app.inject({ method: 'GET', url: '/v3/notifications', headers: auth() })
    );
    expect(ms).toBeLessThan(100);
  });

  it('GET /v3/market/snapshot responds under 100ms', async () => {
    const ms = await measure(() =>
      app.inject({ method: 'GET', url: '/v3/market/snapshot' })
    );
    expect(ms).toBeLessThan(100);
  });

  it('GET /v3/market/sectors responds under 100ms', async () => {
    const ms = await measure(() =>
      app.inject({ method: 'GET', url: '/v3/market/sectors' })
    );
    expect(ms).toBeLessThan(100);
  });

  it('concurrent 20 requests to /health all complete under 200ms', async () => {
    const start = performance.now();
    const requests = Array.from({ length: 20 }, () =>
      app.inject({ method: 'GET', url: '/v3/health' })
    );
    const results = await Promise.all(requests);
    const totalMs = performance.now() - start;

    results.forEach(r => expect(r.statusCode).toBe(200));
    expect(totalMs).toBeLessThan(200);
  });

  it('concurrent 10 authenticated requests complete under 500ms', async () => {
    const start = performance.now();
    const requests = Array.from({ length: 10 }, () =>
      app.inject({ method: 'GET', url: '/v3/identity/me', headers: auth() })
    );
    const results = await Promise.all(requests);
    const totalMs = performance.now() - start;

    results.forEach(r => expect(r.statusCode).toBe(200));
    expect(totalMs).toBeLessThan(500);
  });
});
