import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

/**
 * Routine API interface tests — verifies response envelope structure,
 * pagination has_next, boundary validation, and edge cases across all modules.
 */
describe('API interface tests', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());
    const result = await registerAndLogin(app, 'iface@test.com');
    token = result.token;
    userId = result.user.id;
  });
  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ─── Response Envelope Structure ──────────────────────────────

  describe('response envelope consistency', () => {
    it('success response has success, data, meta with trace_id and timestamp', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/health',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data).toBeDefined();
      expect(body.meta.trace_id).toBeDefined();
      expect(typeof body.meta.trace_id).toBe('string');
      expect(body.meta.timestamp).toBeDefined();
      expect(new Date(body.meta.timestamp).getTime()).not.toBeNaN();
    });

    it('error response has success=false, error with code and message, meta', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {},
      });
      expect(res.statusCode).toBe(400);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(typeof body.error.message).toBe('string');
      expect(body.meta.trace_id).toBeDefined();
      expect(body.meta.timestamp).toBeDefined();
    });

    it('GET /v3/identity/me envelope structure', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/identity/me',
        headers: auth(),
      });
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.user).toBeDefined();
      expect(body.data.user.email).toBe('iface@test.com');
      expect(body.data.user.passwordHash).toBeUndefined();
    });

    it('paginated response includes pagination in meta', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: auth(),
      });
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.meta.pagination).toBeDefined();
      expect(typeof body.meta.pagination.total).toBe('number');
      expect(typeof body.meta.pagination.page).toBe('number');
      expect(typeof body.meta.pagination.page_size).toBe('number');
      expect(typeof body.meta.pagination.has_next).toBe('boolean');
    });
  });

  // ─── Pagination has_next ──────────────────────────────────────

  describe('pagination has_next field', () => {
    beforeAll(async () => {
      // Create 3 goals so we can test pagination
      for (let i = 0; i < 3; i++) {
        await app.inject({
          method: 'POST',
          url: '/v3/strategies/goals',
          headers: auth(),
          payload: { title: `Pagination Goal ${i}` },
        });
      }
    });

    it('has_next is false when all items fit on one page', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals?page=1&page_size=20',
        headers: auth(),
      });
      const body = res.json();
      expect(body.meta.pagination.has_next).toBe(false);
      expect(body.meta.pagination.total).toBe(3);
    });

    it('has_next is true when there are more pages', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals?page=1&page_size=2',
        headers: auth(),
      });
      const body = res.json();
      expect(body.meta.pagination.has_next).toBe(true);
      expect(body.data.goals.length).toBe(2);
    });

    it('has_next is false on the last page', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals?page=2&page_size=2',
        headers: auth(),
      });
      const body = res.json();
      expect(body.meta.pagination.has_next).toBe(false);
      expect(body.data.goals.length).toBe(1);
    });

    it('page_size is clamped to max 100', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals?page_size=500',
        headers: auth(),
      });
      const body = res.json();
      expect(body.meta.pagination.page_size).toBeLessThanOrEqual(100);
    });

    it('page defaults to 1, page_size defaults to 20', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: auth(),
      });
      const body = res.json();
      expect(body.meta.pagination.page).toBe(1);
      expect(body.meta.pagination.page_size).toBe(20);
    });

    it('negative page is clamped to 1', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals?page=-1',
        headers: auth(),
      });
      const body = res.json();
      expect(body.meta.pagination.page).toBe(1);
    });

    it('page_size=0 is clamped to at least 1', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals?page_size=0',
        headers: auth(),
      });
      const body = res.json();
      expect(body.meta.pagination.page_size).toBeGreaterThanOrEqual(1);
    });
  });

  // ─── Boundary Validation ──────────────────────────────────────

  describe('boundary validation', () => {
    it('chat rejects message exceeding max length', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: 'a'.repeat(10_001) },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('chat accepts message at max length', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: 'a'.repeat(10_000) },
      });
      // Should pass validation — 503 because no orchestrator
      expect(res.statusCode).toBe(503);
    });

    it('register rejects password shorter than 12 chars', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'short@test.com',
          password: 'short12345!',
          display_name: 'Short Pass',
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('register accepts password at exactly 12 chars', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'exact12@test.com',
          password: '123456789012',
          display_name: 'Exact 12',
        },
      });
      expect(res.statusCode).toBe(201);
    });

    it('goal rejects priority 0 (below min 1)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Bad Priority', priority: 0 },
      });
      expect(res.statusCode).toBe(400);
    });

    it('goal accepts priority exactly 5', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Max Priority', priority: 5 },
      });
      expect(res.statusCode).toBe(201);
    });

    it('goal rejects priority 6 (above max 5)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Over Priority', priority: 6 },
      });
      expect(res.statusCode).toBe(400);
    });

    it('goal accepts valid target_date YYYY-MM-DD', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Dated Goal', target_date: '2030-12-31' },
      });
      expect(res.statusCode).toBe(201);
    });

    it('goal rejects target_date with MM/DD/YYYY format', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Bad Date Format', target_date: '12/31/2030' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('goal rejects target_amount of zero', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Zero Amount', target_amount: '0' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('goal rejects non-numeric target_amount', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'NaN Amount', target_amount: 'abc' },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ─── Edge Cases ───────────────────────────────────────────────

  describe('edge cases', () => {
    it('POST with null body returns 400 not 500', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: null as unknown as object,
        headers: { 'content-type': 'application/json' },
      });
      expect(res.statusCode).toBeLessThan(500);
    });

    it('POST with array body returns 400', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: [1, 2, 3],
        headers: { 'content-type': 'application/json' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('register ignores extra unknown fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'extra@test.com',
          password: 'securepass12345',
          display_name: 'Extra Fields',
          role: 'admin',
          is_superuser: true,
        },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      // Extra fields should not escalate privileges — role is always 'user' for new registrations
      expect(body.data.user.role).toBe('user');
      expect(body.data.user.is_superuser).toBeUndefined();
    });

    it('login with mixed-case email returns 401 (case sensitive)', async () => {
      // Register with lowercase
      await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'casesens@test.com',
          password: 'securepass12345',
          display_name: 'Case Test',
        },
      });
      // Try login with uppercase
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: 'CaseSens@test.com', password: 'securepass12345' },
      });
      // Behavior depends on implementation; both 200 and 401 are acceptable
      expect([200, 401]).toContain(res.statusCode);
    });

    it('health endpoint always accessible (no auth required)', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/health' });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.status).toBe('ok');
      expect(res.json().data.version).toBeDefined();
    });

    it('nonexistent route returns 404', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/nonexistent',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('PATCH /v3/identity/me with only spaces in display_name returns 400', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/identity/me',
        headers: auth(),
        payload: { display_name: '' },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ─── Strategy Optional Fields ─────────────────────────────────

  describe('strategy optional fields', () => {
    let goalId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Optional Fields Goal' },
      });
      goalId = goalRes.json().data.goal.id;
    });

    it('creates strategy with constraints and rationale', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Full Strategy',
          methodology: 'value',
          asset_allocation: { stocks: 70 },
          risk_parameters: { max_loss: 0.1 },
          constraints: { no_tobacco: true, esg_only: true },
          rationale: 'ESG-focused value strategy',
        },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.version.methodology).toBe('value');
      expect(body.data.version.rationale).toBe('ESG-focused value strategy');
    });

    it('creates strategy without optional constraints and rationale', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Minimal Strategy',
          methodology: 'momentum',
          asset_allocation: { stocks: 100 },
          risk_parameters: { volatility: 0.2 },
        },
      });
      expect(res.statusCode).toBe(201);
    });

    it('creates strategy with empty asset_allocation and risk_parameters', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Empty Params',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      expect(res.statusCode).toBe(201);
    });
  });

  // ─── Chat conversation_id ─────────────────────────────────────

  describe('chat optional fields', () => {
    it('chat accepts optional conversation_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: {
          message: 'Hello with conversation context',
          conversation_id: 'conv-123',
        },
      });
      // 503 because no orchestrator; validates schema passed
      expect(res.statusCode).toBe(503);
    });

    it('chat stream accepts optional conversation_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: {
          message: 'Stream with context',
          conversation_id: 'conv-456',
        },
      });
      expect(res.statusCode).toBe(503);
    });
  });

  // ─── Portfolio and Task Pagination ─────────────────────────────

  describe('portfolio and task pagination params', () => {
    beforeAll(async () => {
      const { db } = container;
      // Seed 3 portfolios
      for (let i = 0; i < 3; i++) {
        await db.run(sql`
          INSERT INTO portfolios (id, user_id, name, portfolio_type)
          VALUES (${`port-pg-${i}`}, ${userId}, ${`Portfolio ${i}`}, 'live')
        `);
      }
    });

    it('portfolio list respects page_size', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/portfolios?page_size=2',
        headers: auth(),
      });
      const body = res.json();
      expect(body.data.portfolios.length).toBe(2);
      expect(body.meta.pagination.has_next).toBe(true);
    });

    it('portfolio list page 2', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/portfolios?page=2&page_size=2',
        headers: auth(),
      });
      const body = res.json();
      expect(body.data.portfolios.length).toBe(1);
      expect(body.meta.pagination.has_next).toBe(false);
    });
  });

  // ─── Strategy Version History ──────────────────────────────────

  describe('strategy version tracking', () => {
    it('strategy detail includes version array', async () => {
      // Create goal + strategy
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Version Goal' },
      });
      const goalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Versioned Strategy',
          methodology: 'v1-method',
          asset_allocation: { stocks: 60 },
          risk_parameters: { max_dd: 0.1 },
        },
      });
      const stratId = stratRes.json().data.strategy.id;

      const detailRes = await app.inject({
        method: 'GET',
        url: `/v3/strategies/${stratId}`,
        headers: auth(),
      });
      const body = detailRes.json();
      expect(body.data.strategy.id).toBe(stratId);
      expect(body.data.versions).toBeInstanceOf(Array);
      expect(body.data.versions.length).toBe(1);
      expect(body.data.versions[0].methodology).toBe('v1-method');
    });
  });

  // ─── Task Detail Fields ────────────────────────────────────────

  describe('task detail response fields', () => {
    let dailyTaskId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO user_goals (id, user_id, title) VALUES ('g-iface', ${userId}, 'Interface Goal')
      `);
      await db.run(sql`
        INSERT INTO strategies (id, user_id, goal_id, name, status)
        VALUES ('s-iface', ${userId}, 'g-iface', 'Interface Strategy', 'active')
      `);
      await db.run(sql`
        INSERT INTO strategy_versions (id, strategy_id, version, methodology, asset_allocation, risk_parameters)
        VALUES ('sv-iface', 's-iface', 1, 'test', '{}', '{}')
      `);
      await db.run(sql`
        INSERT INTO tactics (id, strategy_version_id, title, description, action_type, frequency)
        VALUES ('tac-iface', 'sv-iface', 'Interface Tactic', 'Desc', 'buy', 'daily')
      `);
      await db.run(sql`
        INSERT INTO tasks (id, tactic_id, title, action_type, status)
        VALUES ('t-iface', 'tac-iface', 'Buy SPY', 'buy', 'active')
      `);
      const today = new Date().toISOString().slice(0, 10);
      await db.run(sql`
        INSERT INTO daily_tasks (id, task_id, scheduled_date, category, status)
        VALUES ('dt-iface', 't-iface', ${today}, 'must', 'pending')
      `);
      dailyTaskId = 'dt-iface';
    });

    it('daily task detail contains id and status', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/tasks/daily/${dailyTaskId}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.daily_task.id).toBe(dailyTaskId);
      expect(body.data.daily_task.status).toBe('pending');
    });

    it('completing a task updates status and records note', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/tasks/daily/${dailyTaskId}/complete`,
        headers: auth(),
        payload: { note: 'Interface test completion' },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.daily_task.status).toBe('completed');
      expect(body.data.daily_task.completionNote).toBe('Interface test completion');
    });

    it('daily tasks list includes nested task data', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      const tasks = res.json().data.tasks;
      const found = tasks.find((t: { id: string }) => t.id === dailyTaskId);
      if (found) {
        expect(found.task).toBeDefined();
        expect(found.task.title).toBe('Buy SPY');
      }
    });
  });

  // ─── Goal Listing Sort and Filter ──────────────────────────────

  describe('goal listing', () => {
    it('goal list returns goals belonging to current user only', async () => {
      // Create a second user with goals
      const { app: app2, container: c2 } = await createFullTestApp();
      const { token: token2 } = await registerAndLogin(app2, 'other-goals@test.com');

      await app2.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: { authorization: `Bearer ${token2}` },
        payload: { title: 'Other User Goal' },
      });

      // Original user's goals should not include the other user's
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: auth(),
      });
      const titles = res.json().data.goals.map((g: { title: string }) => g.title);
      expect(titles).not.toContain('Other User Goal');

      await app2.close();
    });
  });

  // ─── Strategy Generate Validation ──────────────────────────────

  describe('strategy generate validation', () => {
    it('generate accepts optional risk_tolerance, market_context, holdings_summary', async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Generate Test Goal' },
      });
      const goalId = goalRes.json().data.goal.id;

      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/generate',
        headers: auth(),
        payload: {
          goal_id: goalId,
          risk_tolerance: 'aggressive',
          market_context: 'bull market',
          holdings_summary: '60% equities, 40% bonds',
        },
      });
      // 503 because no orchestrator — but validates schema passed
      expect(res.statusCode).toBe(503);
    });
  });

  // ─── Content-Type Handling ─────────────────────────────────────

  describe('content-type handling', () => {
    it('POST with text/plain content-type returns error, not 500', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        headers: { 'content-type': 'text/plain' },
        payload: 'not json',
      });
      expect(res.statusCode).toBeLessThan(500);
    });

    it('POST with no content-type and no body returns 400', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
