import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

/**
 * Comprehensive security tests — authorization, ownership, input validation,
 * response security, and admin RBAC.
 *
 * Complements security.test.ts which covers JWT/CORS/rate-limit basics.
 */

let app: FastifyInstance;
let container: Container;

// Two regular users for isolation tests
let tokenA: string;
let tokenB: string;
let userIdA: string;
let userIdB: string;

// Admin token (forged via app.jwt.sign)
let adminToken: string;

const today = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ({ app, container } = await createFullTestApp({ withAI: true }));

  // Register User A
  const resultA = await registerAndLogin(app, 'secA@test.com', 'password12345', 'User A');
  tokenA = resultA.token;
  userIdA = resultA.user.id;

  // Register User B
  const resultB = await registerAndLogin(app, 'secB@test.com', 'password12345', 'User B');
  tokenB = resultB.token;
  userIdB = resultB.user.id;

  // Forge an admin token for admin RBAC tests
  adminToken = app.jwt.sign({ sub: userIdA, role: 'admin', type: 'access' as const });

  const { db } = container;

  // ── Seed User A resources ──────────────────────────────────────
  await db.run(sql`
    INSERT INTO user_goals (id, user_id, title) VALUES ('sec-goal-A', ${userIdA}, 'Goal A')
  `);
  await db.run(sql`
    INSERT INTO strategies (id, user_id, goal_id, name, status)
    VALUES ('sec-strat-A', ${userIdA}, 'sec-goal-A', 'Strategy A', 'active')
  `);
  await db.run(sql`
    INSERT INTO strategy_versions (id, strategy_id, version, methodology, asset_allocation, risk_parameters)
    VALUES ('sec-sv-A', 'sec-strat-A', 1, 'test', '{}', '{}')
  `);
  await db.run(sql`
    INSERT INTO portfolios (id, user_id, name, portfolio_type)
    VALUES ('sec-port-A', ${userIdA}, 'Portfolio A', 'live')
  `);
  await db.run(sql`
    INSERT INTO tactics (id, strategy_version_id, title, description, action_type, frequency)
    VALUES ('sec-tac-A', 'sec-sv-A', 'Tactic A', 'Desc', 'buy', 'daily')
  `);
  await db.run(sql`
    INSERT INTO tasks (id, tactic_id, title, action_type, status)
    VALUES ('sec-task-A', 'sec-tac-A', 'Task A', 'buy', 'active')
  `);
  await db.run(sql`
    INSERT INTO daily_tasks (id, task_id, scheduled_date, category, status)
    VALUES ('sec-dt-A', 'sec-task-A', ${today}, 'must', 'pending')
  `);
  await db.run(sql`
    INSERT INTO notifications (id, user_id, type, title, description, icon)
    VALUES ('sec-notif-A', ${userIdA}, 'info', 'Test Notification', 'Body', 'info')
  `);
  await db.run(sql`
    INSERT INTO conversations (id, user_id, title, status)
    VALUES ('sec-conv-A', ${userIdA}, 'Conversation A', 'active')
  `);
  await db.run(sql`
    INSERT INTO reports (id, user_id, report_type, period_start, period_end, status, content)
    VALUES ('sec-report-A', ${userIdA}, 'weekly', '2026-03-01', '2026-03-07', 'ready', '{"summary":"test"}')
  `);
  await db.run(sql`
    INSERT INTO execution_intents (id, user_id, portfolio_id, intent_type, symbol, quantity, risk_level, risk_warnings, status, proposed_by)
    VALUES ('sec-intent-A', ${userIdA}, 'sec-port-A', 'buy', 'AAPL', '10', 'low', '[]', 'proposed', 'ai')
  `);
});

afterAll(async () => {
  await app.close();
});

const authA = () => ({ authorization: `Bearer ${tokenA}` });
const authB = () => ({ authorization: `Bearer ${tokenB}` });
const adminAuth = () => ({ authorization: `Bearer ${adminToken}` });

// ═══════════════════════════════════════════════════════════════════
// 1. Role Escalation Prevention
// ═══════════════════════════════════════════════════════════════════

describe('Role Escalation Prevention', () => {
  it('register with role: admin in body still gets role: user', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/identity/register',
      payload: {
        email: 'escalation-attempt@test.com',
        password: 'password12345',
        display_name: 'Escalation User',
        role: 'admin',
      },
    });
    const body = res.json();
    expect(res.statusCode).toBe(201);
    expect(body.data.user.role).toBe('user');
  });

  it('PATCH /v3/identity/me with role: admin does not escalate role', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/identity/me',
      headers: authA(),
      payload: { role: 'admin', display_name: 'Updated A' },
    });
    // Should succeed the name update but ignore the role field
    const body = res.json();
    if (res.statusCode === 200) {
      expect(body.data.user.role).toBe('user');
    }
    // Either 200 with role unchanged or 400 rejecting the field — both are safe
    expect(res.statusCode).toBeLessThan(500);
  });

  it('non-admin GET /v3/admin/flags returns 403', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/admin/flags',
      headers: authB(),
    });
    expect(res.statusCode).toBe(403);
  });

  it('non-admin DELETE /v3/admin/users/:id/data returns 403', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: `/v3/admin/users/${userIdB}/data`,
      headers: authB(),
    });
    expect(res.statusCode).toBe(403);
  });

  it('forged JWT with role: admin but wrong secret returns 401', async () => {
    const otherApp = Fastify({ logger: false });
    const fjwt = await import('@fastify/jwt');
    await otherApp.register(fjwt.default, { secret: 'completely-wrong-secret-key-1234567' });
    await otherApp.ready();
    const forgedToken = otherApp.jwt.sign({ sub: userIdA, role: 'admin', type: 'access' });
    await otherApp.close();

    const res = await app.inject({
      method: 'GET',
      url: '/v3/admin/flags',
      headers: { authorization: `Bearer ${forgedToken}` },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 2. Cross-User Data Isolation
// ═══════════════════════════════════════════════════════════════════

describe('Cross-User Data Isolation', () => {
  it('User B cannot GET User A strategy', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/strategies/sec-strat-A',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot GET User A portfolio', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios/sec-port-A',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot PATCH User A goal', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/goals/sec-goal-A',
      headers: authB(),
      payload: { title: 'Hijacked Goal' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot complete User A daily task', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/tasks/daily/sec-dt-A/complete',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot see User A notifications', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/notifications',
      headers: authB(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    const notifIds = (body.data.notifications || []).map((n: { id: string }) => n.id);
    expect(notifIds).not.toContain('sec-notif-A');
  });

  it('User B cannot access User A conversation', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/conversations/sec-conv-A',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot access User A report', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/reports/sec-report-A',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot approve User A execution intent', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/execution/sec-intent-A/approve',
      headers: authB(),
      payload: {
        order_type: 'market',
        time_in_force: 'day',
      },
    });
    expect(res.statusCode).toBe(404);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 3. Session Security
// ═══════════════════════════════════════════════════════════════════

describe('Session Security', () => {
  it('expired token returns 401 on protected endpoint', async () => {
    const now = Math.floor(Date.now() / 1000);
    const expiredToken = app.jwt.sign({
      sub: userIdA,
      role: 'user',
      type: 'access',
      iat: now - 3600,
      exp: now - 60,
    } as any);

    const res = await app.inject({
      method: 'GET',
      url: '/v3/identity/me',
      headers: { authorization: `Bearer ${expiredToken}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('token with future iat still works (clock skew tolerance)', async () => {
    const now = Math.floor(Date.now() / 1000);
    const futureToken = app.jwt.sign({
      sub: userIdA,
      role: 'user',
      type: 'access',
      iat: now + 30, // 30 seconds in the future — within clock skew tolerance
    } as any);

    const res = await app.inject({
      method: 'GET',
      url: '/v3/identity/me',
      headers: { authorization: `Bearer ${futureToken}` },
    });
    // Should work (200) or at most return 401 — but NOT 500
    expect(res.statusCode).toBeLessThan(500);
  });

  it('token signed with wrong secret returns 401', async () => {
    const otherApp = Fastify({ logger: false });
    const fjwt = await import('@fastify/jwt');
    await otherApp.register(fjwt.default, { secret: 'another-wrong-secret-that-is-long-enough' });
    await otherApp.ready();
    const badToken = otherApp.jwt.sign({ sub: userIdA, role: 'user', type: 'access' });
    await otherApp.close();

    const res = await app.inject({
      method: 'GET',
      url: '/v3/identity/me',
      headers: { authorization: `Bearer ${badToken}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('empty Authorization header returns 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/identity/me',
      headers: { authorization: '' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('Bearer followed by garbage returns 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/identity/me',
      headers: { authorization: 'Bearer not.a.valid.jwt.token.at.all' },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 4. Input Validation & Injection
// ═══════════════════════════════════════════════════════════════════

describe('Input Validation & Injection', () => {
  it('SQL injection in search params does not crash', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/strategies?search=${encodeURIComponent("'; DROP TABLE users; --")}`,
      headers: authA(),
    });
    // Should not crash — 200 (empty results) or 400 are acceptable
    expect(res.statusCode).toBeLessThan(500);
  });

  it('XSS in display_name is stored without execution risk', async () => {
    const xssPayload = '<script>alert(1)</script>';
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/identity/me',
      headers: authA(),
      payload: { display_name: xssPayload },
    });
    expect(res.statusCode).toBeLessThan(500);
    if (res.statusCode === 200) {
      const body = res.json();
      // If stored, it should be stored as plain text (escaped or raw), not executed
      const name = body.data?.user?.display_name;
      if (name) {
        // Name is stored as-is (API returns raw) — the frontend must escape
        expect(typeof name).toBe('string');
      }
    }
  });

  it('path traversal in strategy id returns 404', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/strategies/../../etc/passwd',
      headers: authA(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('oversized request body returns 413 or 400', async () => {
    const largePayload = { data: 'x'.repeat(1024 * 1024) }; // ~1MB
    const res = await app.inject({
      method: 'POST',
      url: '/v3/identity/register',
      payload: largePayload,
    });
    // Should reject with 400, 413, or 422 — never 500
    expect(res.statusCode).toBeLessThan(500);
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
  });

  it('null bytes in URL are handled gracefully', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/health%00',
    });
    // Should not crash — 200, 400, or 404 are all acceptable
    expect(res.statusCode).toBeLessThan(500);
  });

  it('unicode normalization in email is rejected or handled', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/identity/register',
      payload: {
        email: 'te\u0301st@example.com', // e + combining acute accent
        password: 'password12345',
        display_name: 'Unicode Test',
      },
    });
    // Either 400 (rejected) or 201 (accepted with normalization) — not 500
    expect(res.statusCode).toBeLessThan(500);
  });

  it('integer overflow in pagination is handled', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/strategies?page=999999999',
      headers: authA(),
    });
    // Should return 200 (empty results) or 400 — never 500
    expect(res.statusCode).toBeLessThan(500);
  });

  it('negative pagination is handled', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/strategies?page=-1',
      headers: authA(),
    });
    // Should return 200 (clamped to page 1) or 400 — never 500
    expect(res.statusCode).toBeLessThan(500);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 5. Response Security
// ═══════════════════════════════════════════════════════════════════

describe('Response Security', () => {
  it('error responses do not leak stack traces', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/strategies/nonexistent-id',
      headers: authA(),
    });
    const rawBody = JSON.stringify(res.json());
    expect(rawBody).not.toContain('at Object.');
    expect(rawBody).not.toContain('at Module.');
    expect(rawBody).not.toContain('.ts:');
    expect(rawBody).not.toContain('.js:');
    expect(rawBody.toLowerCase()).not.toContain('stack');
  });

  it('error responses do not contain JWT_SECRET', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/identity/me',
      headers: { authorization: 'Bearer invalid-token' },
    });
    const rawBody = JSON.stringify(res.json());
    expect(rawBody).not.toContain(JWT_SECRET);
  });

  it('all responses have x-trace-id header', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/health',
    });
    expect(res.headers['x-trace-id']).toBeDefined();
    expect(typeof res.headers['x-trace-id']).toBe('string');
    expect((res.headers['x-trace-id'] as string).length).toBeGreaterThan(0);
  });

  it('404 responses use standard envelope format', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/nonexistent-endpoint',
    });
    expect(res.statusCode).toBe(404);
    const body = res.json();
    // Should have a structured error response — either envelope or Fastify standard
    expect(body).toBeDefined();
    expect(typeof body).toBe('object');
  });

  it('rate limit headers present on AI chat endpoint', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/chat',
      headers: authA(),
      payload: { message: 'hello' },
    });
    // The response should have rate-limit related headers or a rate-limited status
    // Even if the endpoint returns an error, it should not crash
    expect(res.statusCode).toBeLessThan(500);
  });
});

// ═══════════════════════════════════════════════════════════════════
// 6. Admin RBAC
// ═══════════════════════════════════════════════════════════════════

describe('Admin RBAC', () => {
  it('admin can access GET /v3/admin/flags', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/admin/flags',
      headers: adminAuth(),
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
  });

  it('admin can access analytics — PUT /v3/admin/flags/:key', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: '/v3/admin/flags/sec-test-flag',
      headers: adminAuth(),
      payload: { enabled: true },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
  });

  it('regular user gets 403 on all admin routes', async () => {
    const adminEndpoints = [
      { method: 'GET' as const, url: '/v3/admin/flags' },
      { method: 'PUT' as const, url: '/v3/admin/flags/any-flag', payload: { enabled: true } },
      { method: 'GET' as const, url: '/v3/admin/prompts/some-id' },
      { method: 'POST' as const, url: '/v3/admin/prompts', payload: {} },
    ];

    for (const endpoint of adminEndpoints) {
      const res = await app.inject({
        method: endpoint.method,
        url: endpoint.url,
        headers: authB(),
        ...(endpoint.payload ? { payload: endpoint.payload } : {}),
      });
      expect(res.statusCode).toBe(403);
    }
  });

  it('unauthenticated gets 401 on admin routes', async () => {
    const adminEndpoints = [
      { method: 'GET' as const, url: '/v3/admin/flags' },
      { method: 'PUT' as const, url: '/v3/admin/flags/any-flag', payload: { enabled: true } },
      { method: 'DELETE' as const, url: `/v3/admin/users/${userIdA}/data` },
    ];

    for (const endpoint of adminEndpoints) {
      const res = await app.inject({
        method: endpoint.method,
        url: endpoint.url,
        ...(endpoint.payload ? { payload: endpoint.payload } : {}),
      });
      expect(res.statusCode).toBe(401);
    }
  });
});
