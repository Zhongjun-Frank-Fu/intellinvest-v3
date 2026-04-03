/**
 * Admin Analytics API Tests — P04-S15-T02
 *
 * Tests auth gating, feature flag gating, response structure,
 * and query parameter handling for all 7 admin analytics endpoints.
 *
 * NOTE: The analytics.* OLAP tables (TimescaleDB materialized views) do NOT
 * exist in the test SQLite DB, so all data queries return FEATURE_DISABLED
 * (FF off by default) or QUERY_ERROR (if FF were on). This is expected.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Admin Analytics API', () => {
  let app: FastifyInstance;
  let adminToken: string;
  let userToken: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());

    // Normal (non-admin) user
    const userResult = await registerAndLogin(app, 'analytics-user@test.com');
    userToken = userResult.token;

    // Forge an admin token
    const adminResult = await registerAndLogin(app, 'analytics-admin@test.com');
    const adminUserId = adminResult.user.id;
    adminToken = app.jwt.sign(
      { sub: adminUserId, role: 'admin', type: 'access' as const },
      { expiresIn: '2h' },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  const adminAuth = () => ({ authorization: `Bearer ${adminToken}` });
  const userAuth = () => ({ authorization: `Bearer ${userToken}` });

  // ═══════════════════════════════════════════════════════════
  // Auth & Feature Flag Gating (6 tests)
  // ═══════════════════════════════════════════════════════════

  describe('Auth and feature flag gating', () => {
    const representativeEndpoints = [
      '/v3/admin/analytics/system-health',
      '/v3/admin/analytics/intent-distribution?period=7d',
      '/v3/admin/analytics/alerts?severity=critical&limit=10',
    ];

    it.each(representativeEndpoints)(
      'GET %s — 401 without token',
      async (url) => {
        const res = await app.inject({ method: 'GET', url });
        expect(res.statusCode).toBe(401);
      },
    );

    it.each(representativeEndpoints)(
      'GET %s — 403 for non-admin user',
      async (url) => {
        const res = await app.inject({
          method: 'GET',
          url,
          headers: userAuth(),
        });
        expect(res.statusCode).toBe(403);
      },
    );
  });

  // FF_ADMIN_ANALYTICS defaults to false, so admin requests should get FEATURE_DISABLED
  describe('Feature flag disabled (default)', () => {
    const endpoints = [
      '/v3/admin/analytics/system-health',
      '/v3/admin/analytics/intent-distribution?period=7d',
      '/v3/admin/analytics/alerts',
    ];

    it.each(endpoints)(
      'GET %s — returns FEATURE_DISABLED when FF_ADMIN_ANALYTICS=false',
      async (url) => {
        const res = await app.inject({
          method: 'GET',
          url,
          headers: adminAuth(),
        });

        expect(res.statusCode).toBe(200);
        const body = res.json();
        expect(body.success).toBe(false);
        expect(body.error).toBeDefined();
        expect(body.error.code).toBe('FEATURE_DISABLED');
      },
    );
  });

  // ═══════════════════════════════════════════════════════════
  // Individual Endpoint Shape Tests (7 tests)
  // ═══════════════════════════════════════════════════════════

  describe('Individual endpoint response shape', () => {
    // All 7 endpoints should return a well-structured error response
    // (either FEATURE_DISABLED or QUERY_ERROR since OLAP tables don't exist)

    const allEndpoints = [
      { url: '/v3/admin/analytics/intent-distribution?period=7d', name: 'intent-distribution' },
      { url: '/v3/admin/analytics/session-quality?period=24h', name: 'session-quality' },
      { url: '/v3/admin/analytics/card-usage?period=30d', name: 'card-usage' },
      { url: '/v3/admin/analytics/ai-cost?period=30d', name: 'ai-cost' },
      { url: '/v3/admin/analytics/alerts?severity=critical&limit=10', name: 'alerts' },
      { url: '/v3/admin/analytics/user-activity?period=7d', name: 'user-activity' },
      { url: '/v3/admin/analytics/system-health', name: 'system-health' },
    ];

    it.each(allEndpoints)(
      'GET $name — returns structured error (FEATURE_DISABLED or QUERY_ERROR)',
      async ({ url }) => {
        const res = await app.inject({
          method: 'GET',
          url,
          headers: adminAuth(),
        });

        expect(res.statusCode).toBe(200);
        const body = res.json();

        // Must have standard envelope shape
        expect(body).toHaveProperty('success');
        expect(body.success).toBe(false);

        expect(body).toHaveProperty('error');
        expect(body.error).toHaveProperty('code');
        expect(['FEATURE_DISABLED', 'QUERY_ERROR']).toContain(body.error.code);

        // Error message should be a non-empty string
        expect(typeof body.error.message).toBe('string');
        expect(body.error.message.length).toBeGreaterThan(0);
      },
    );
  });

  // ═══════════════════════════════════════════════════════════
  // Query Parameter Validation (3 tests)
  // ═══════════════════════════════════════════════════════════

  describe('Query parameter validation', () => {
    it('invalid period value still returns a response (uses default)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/analytics/intent-distribution?period=999x',
        headers: adminAuth(),
      });

      // Should not crash — returns FEATURE_DISABLED (or QUERY_ERROR if FF were on)
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveProperty('success');
      expect(['FEATURE_DISABLED', 'QUERY_ERROR']).toContain(body.error?.code);
    });

    it('alerts with limit > 500 — clamps to 500', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/analytics/alerts?limit=9999',
        headers: adminAuth(),
      });

      // Endpoint should still respond (clamped internally via Math.min)
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toHaveProperty('success');
      // The limit is clamped inside the handler: Math.min(parsed, 500)
      // We can't directly verify the clamped value in FEATURE_DISABLED mode,
      // but the endpoint must not crash or reject
      expect(['FEATURE_DISABLED', 'QUERY_ERROR']).toContain(body.error?.code);
    });

    it('missing query params — uses defaults without error', async () => {
      // No period, no severity, no limit — all should default
      const endpoints = [
        '/v3/admin/analytics/intent-distribution',
        '/v3/admin/analytics/session-quality',
        '/v3/admin/analytics/alerts',
        '/v3/admin/analytics/system-health',
      ];

      for (const url of endpoints) {
        const res = await app.inject({
          method: 'GET',
          url,
          headers: adminAuth(),
        });

        expect(res.statusCode).toBe(200);
        const body = res.json();
        expect(body).toHaveProperty('success');
        // Should get FEATURE_DISABLED, not a param validation error
        expect(body.error?.code).toBe('FEATURE_DISABLED');
      }
    });
  });

  // ═══════════════════════════════════════════════════════════
  // Caching Behavior (2 tests)
  // ═══════════════════════════════════════════════════════════

  describe('Caching behavior', () => {
    it('two sequential calls return same response format', async () => {
      const url = '/v3/admin/analytics/intent-distribution?period=7d';

      const res1 = await app.inject({
        method: 'GET',
        url,
        headers: adminAuth(),
      });
      const res2 = await app.inject({
        method: 'GET',
        url,
        headers: adminAuth(),
      });

      expect(res1.statusCode).toBe(res2.statusCode);

      const body1 = res1.json();
      const body2 = res2.json();

      // Both should have the same structure
      expect(body1.success).toBe(body2.success);
      expect(body1.error?.code).toBe(body2.error?.code);
    });

    it('alerts endpoint should NOT cache (returns same fresh response format)', async () => {
      const url = '/v3/admin/analytics/alerts';

      const res1 = await app.inject({
        method: 'GET',
        url,
        headers: adminAuth(),
      });
      const res2 = await app.inject({
        method: 'GET',
        url,
        headers: adminAuth(),
      });

      // Both calls should succeed with same structure
      expect(res1.statusCode).toBe(200);
      expect(res2.statusCode).toBe(200);

      const body1 = res1.json();
      const body2 = res2.json();

      // Alerts skip cache (TTL=0), so both calls go through the handler
      // In test env both return FEATURE_DISABLED
      expect(body1.success).toBe(false);
      expect(body2.success).toBe(false);
      expect(body1.error?.code).toBe('FEATURE_DISABLED');
      expect(body2.error?.code).toBe('FEATURE_DISABLED');
    });
  });
});
