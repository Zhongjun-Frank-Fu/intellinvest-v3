/**
 * Error Resilience Tests
 *
 * Verifies graceful degradation and fault tolerance across the system.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from '../helpers/test-app.js';

describe('Error Resilience', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token } = await registerAndLogin(app, 'resilience@test.com'));
  });
  afterAll(async () => { await app.close(); });

  const auth = () => ({ authorization: `Bearer ${token}` });

  describe('AI endpoint graceful degradation', () => {
    it('chat returns 503 when AI orchestrator unavailable', async () => {
      const res = await app.inject({
        method: 'POST', url: '/v3/chat', headers: auth(),
        payload: { message: 'Hello AI' },
      });
      // Test app has no real AI provider, so 503 or rate-limit response expected
      expect([429, 503]).toContain(res.statusCode);
    });

    it('chat stream returns 503 when AI orchestrator unavailable', async () => {
      const res = await app.inject({
        method: 'POST', url: '/v3/chat/stream', headers: auth(),
        payload: { message: 'Hello AI' },
      });
      expect([429, 503]).toContain(res.statusCode);
    });
  });

  describe('event bus failure resilience', () => {
    it('safePublish does not throw on eventBus errors', async () => {
      const { safePublish } = await import('../../utils/events.js');
      const failingBus = { publish: vi.fn().mockRejectedValue(new Error('Bus down')), subscribe: vi.fn() } as any;
      const mockLog = { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() } as any;

      await expect(
        safePublish(failingBus, {
          event_id: 'test-1',
          event_type: 'test.event',
          trace_id: 'trace-1',
          actor_id: 'actor-1',
          actor_type: 'system',
          source_module: 'test',
          payload: {},
          schema_version: '1.0',
          created_at: new Date().toISOString(),
        }, mockLog)
      ).resolves.toBeUndefined();

      expect(mockLog.warn).toHaveBeenCalled();
    });
  });

  describe('input validation resilience', () => {
    it('handles missing required fields for goal creation', async () => {
      const res = await app.inject({
        method: 'POST', url: '/v3/strategies/goals', headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('handles malformed JSON body', async () => {
      const res = await app.inject({
        method: 'POST', url: '/v3/strategies/goals',
        headers: { ...auth(), 'content-type': 'application/json' },
        body: 'not-json',
      });
      expect([400, 415]).toContain(res.statusCode);
    });

    it('handles SQL injection in URL params', async () => {
      const res = await app.inject({
        method: 'GET',
        url: "/v3/market/quote/AAPL'; DROP TABLE users; --",
        headers: auth(),
      });
      // Should not crash the server; returns 400 or 404
      expect([400, 404]).toContain(res.statusCode);
    });
  });

  describe('concurrent request handling', () => {
    it('handles parallel requests to the same endpoint', async () => {
      const requests = Array.from({ length: 10 }, () =>
        app.inject({ method: 'GET', url: '/v3/market/state' })
      );
      const results = await Promise.all(requests);
      results.forEach((res) => expect(res.statusCode).toBe(200));
    });

    it('handles parallel authenticated requests', async () => {
      const requests = Array.from({ length: 5 }, () =>
        app.inject({ method: 'GET', url: '/v3/identity/me', headers: auth() })
      );
      const results = await Promise.all(requests);
      results.forEach((res) => expect(res.statusCode).toBe(200));
    });
  });

  describe('rate limiter behavior', () => {
    it('RateLimiter tracks requests correctly', async () => {
      const { RateLimiter } = await import('../../utils/rate-limiter.js');
      const limiter = new RateLimiter(3, 60000);

      expect(limiter.check('user-1')).toBe(true);
      expect(limiter.check('user-1')).toBe(true);
      expect(limiter.check('user-1')).toBe(true);
      expect(limiter.check('user-1')).toBe(false); // exceeded
    });
  });

  describe('token revocation', () => {
    it('InMemoryRevocationStore revokes and checks tokens', async () => {
      const { InMemoryRevocationStore } = await import('../../utils/token-revocation.js');
      const store = new InMemoryRevocationStore(0); // disable auto-cleanup timer

      expect(await store.isRevoked('jti-1')).toBe(false);
      await store.revoke('jti-1', 3600000);
      expect(await store.isRevoked('jti-1')).toBe(true);
    });
  });
});
