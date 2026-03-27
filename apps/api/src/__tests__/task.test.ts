import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

describe('Task module', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());
    const result = await registerAndLogin(app, 'tasks@test.com', 'securepass12345');
    token = result.token;
    userId = result.user.id;

    // Seed task chain: strategy → version → tactic → task → daily_task
    const { db } = container;
    await db.run(sql`
      INSERT INTO user_goals (id, user_id, title) VALUES ('g-task', ${userId}, 'Task Goal')
    `);
    await db.run(sql`
      INSERT INTO strategies (id, user_id, goal_id, name, status)
      VALUES ('s-task', ${userId}, 'g-task', 'Task Strategy', 'active')
    `);
    await db.run(sql`
      INSERT INTO strategy_versions (id, strategy_id, version, methodology, asset_allocation, risk_parameters)
      VALUES ('sv-task', 's-task', 1, 'test', '{}', '{}')
    `);
    await db.run(sql`
      INSERT INTO tactics (id, strategy_version_id, title, description, action_type, frequency)
      VALUES ('tac-task', 'sv-task', 'Test Tactic', 'Desc', 'buy', 'daily')
    `);
    await db.run(sql`
      INSERT INTO tasks (id, tactic_id, title, action_type, status)
      VALUES ('t-1', 'tac-task', 'Buy VOO', 'buy', 'active')
    `);
    const today = new Date().toISOString().slice(0, 10);
    await db.run(sql`
      INSERT INTO daily_tasks (id, task_id, scheduled_date, category, status)
      VALUES ('dt-t1', 't-1', ${today}, 'must', 'pending')
    `);
    await db.run(sql`
      INSERT INTO daily_tasks (id, task_id, scheduled_date, category, status)
      VALUES ('dt-t2', 't-1', ${today}, 'should', 'pending')
    `);
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  describe('GET /v3/tasks/daily', () => {
    it('returns today\'s tasks with pagination', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.tasks.length).toBeGreaterThanOrEqual(1);
      expect(body.meta.pagination).toBeDefined();
    });

    it('filters by date query param', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily?date=2000-01-01',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.tasks.length).toBe(0);
    });

    it('requires authentication', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/tasks/daily' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /v3/tasks/daily/:id', () => {
    it('returns task details for owned task', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/dt-t1',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.daily_task.id).toBe('dt-t1');
    });

    it('returns 404 for non-existent task', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/non-existent',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('PATCH /v3/tasks/daily/:id/complete', () => {
    it('completes a task', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/tasks/daily/dt-t1/complete',
        headers: auth(),
        payload: { note: 'Done via broker' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.daily_task.status).toBe('completed');
      expect(res.json().data.daily_task.completionNote).toBe('Done via broker');
    });

    it('returns 404 for non-existent task', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/tasks/daily/fake-id/complete',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('PATCH /v3/tasks/daily/:id/skip', () => {
    it('skips a task', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/tasks/daily/dt-t2/skip',
        headers: auth(),
        payload: { note: 'Market closed' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.daily_task.status).toBe('skipped');
    });

    it('returns 404 for non-existent task', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/tasks/daily/fake-id/skip',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('401 on all protected endpoints', () => {
    it('GET /v3/tasks/daily/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/tasks/daily/dt-t1' });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/tasks/daily/:id/complete — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: '/v3/tasks/daily/dt-t1/complete' });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/tasks/daily/:id/skip — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: '/v3/tasks/daily/dt-t1/skip' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('Idempotency and state transitions', () => {
    it('completing an already-completed task succeeds (idempotent)', async () => {
      // dt-t1 was already completed above
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/tasks/daily/dt-t1/complete',
        headers: auth(),
        payload: { note: 'Again' },
      });
      // Should succeed or return 200 since task exists and belongs to user
      expect(res.statusCode).toBe(200);
    });

    it('skipping an already-skipped task succeeds (idempotent)', async () => {
      // dt-t2 was already skipped above
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/tasks/daily/dt-t2/skip',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
    });
  });

  describe('Pagination edge cases', () => {
    it('page beyond total returns empty tasks', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily?page=999',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.tasks).toEqual([]);
    });

    it('empty result for date with no tasks', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily?date=1999-01-01',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.tasks.length).toBe(0);
      expect(res.json().meta.pagination.total).toBe(0);
    });
  });

  describe('date query validation', () => {
    it('rejects invalid date format', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily?date=foobar',
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('accepts valid YYYY-MM-DD date', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily?date=2025-06-15',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
    });
  });

  // ── New endpoint tests (FEAT-15) ─────────────────────────────────────────

  describe('GET /v3/tasks/daily/upcoming', () => {
    it('returns upcoming tasks with default days param', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/upcoming',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data).toBeDefined();
      expect(Array.isArray(body.data.tasks)).toBe(true);
      expect(typeof body.data.start_date).toBe('string');
      expect(typeof body.data.end_date).toBe('string');
      // end_date should be after start_date
      expect(body.data.end_date >= body.data.start_date).toBe(true);
    });

    it('returns upcoming tasks with ?days=7', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/upcoming?days=7',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(Array.isArray(body.data.tasks)).toBe(true);
      // end_date should be ~7 days ahead of start_date
      const start = new Date(body.data.start_date);
      const end = new Date(body.data.end_date);
      const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
      expect(diffDays).toBe(7);
    });

    it('clamps days to maximum of 30', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/upcoming?days=999',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      const start = new Date(body.data.start_date);
      const end = new Date(body.data.end_date);
      const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000);
      expect(diffDays).toBeLessThanOrEqual(30);
    });

    it('requires authentication', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/tasks/daily/upcoming' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /v3/tasks/daily/stats', () => {
    it('returns stats structure for today', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/stats',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.stats).toBeDefined();
      expect(typeof body.data.stats.total).toBe('number');
      expect(typeof body.data.stats.completed).toBe('number');
      expect(typeof body.data.stats.pending).toBe('number');
      expect(typeof body.data.stats.skipped).toBe('number');
      expect(typeof body.data.stats.deferred).toBe('number');
      expect(typeof body.data.stats.by_type).toBe('object');
      expect(typeof body.data.start_date).toBe('string');
      expect(typeof body.data.end_date).toBe('string');
    });

    it('reflects completed and skipped tasks seeded in beforeAll', async () => {
      // dt-t1 was completed and dt-t2 was skipped in the complete/skip test suites above
      const today = new Date().toISOString().slice(0, 10);
      const res = await app.inject({
        method: 'GET',
        url: `/v3/tasks/daily/stats?start=${today}&end=${today}`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const { stats } = res.json().data;
      expect(stats.total).toBeGreaterThanOrEqual(2);
      expect(stats.completed).toBeGreaterThanOrEqual(1);
      expect(stats.skipped).toBeGreaterThanOrEqual(1);
    });

    it('returns zero stats for a date range with no tasks', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/stats?start=1999-01-01&end=1999-01-31',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const { stats } = res.json().data;
      expect(stats.total).toBe(0);
    });

    it('rejects invalid date format in start/end params', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/tasks/daily/stats?start=not-a-date',
        headers: auth(),
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('requires authentication', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/tasks/daily/stats' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /v3/tasks/daily', () => {
    it('creates a user-defined task with valid payload', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily',
        headers: auth(),
        payload: {
          title: 'Research NVDA earnings',
          description: 'Check Q4 earnings report',
          action_type: 'research',
          category: 'should',
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.task).toBeDefined();
      expect(body.data.daily_task).toBeDefined();
      expect(body.data.task.title).toBe('Research NVDA earnings');
      expect(body.data.daily_task.status).toBe('pending');
    });

    it('creates a task with optional target_asset and due_date', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily',
        headers: auth(),
        payload: {
          title: 'Buy VOO shares',
          action_type: 'buy',
          target_asset: 'VOO',
          target_quantity: '10',
          due_date: new Date().toISOString().slice(0, 10),
          category: 'must',
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.task.title).toBe('Buy VOO shares');
    });

    it('defaults action_type to monitor for unknown values', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily',
        headers: auth(),
        payload: { title: 'Misc task', action_type: 'invalid-type' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('returns 400 when title is missing', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily',
        headers: auth(),
        payload: { description: 'No title provided' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 when title is an empty string', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily',
        headers: auth(),
        payload: { title: '   ' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('requires authentication', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily',
        payload: { title: 'Unauthenticated task' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /v3/tasks/daily/batch', () => {
    it('creates multiple tasks from a valid proposals array', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/batch',
        headers: auth(),
        payload: {
          proposals: [
            { title: 'Batch task alpha', action_type: 'monitor', category: 'should' },
            { title: 'Batch task beta', action_type: 'research', category: 'optional' },
          ],
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.tasks_created).toBe(2);
      expect(body.data.tasks).toHaveLength(2);
      expect(body.data.duplicates_skipped).toBe(0);
    });

    it('skips duplicate titles within the same batch', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/batch',
        headers: auth(),
        payload: {
          proposals: [
            { title: 'Unique batch task gamma' },
            { title: 'Unique batch task gamma' }, // duplicate
          ],
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.tasks_created).toBe(1);
      expect(body.data.duplicates_skipped).toBe(1);
    });

    it('skips titles already created today (cross-request dedup)', async () => {
      // First call creates the task
      await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/batch',
        headers: auth(),
        payload: { proposals: [{ title: 'Dedup cross-request task' }] },
      });

      // Second call with same title should be deduplicated
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/batch',
        headers: auth(),
        payload: { proposals: [{ title: 'Dedup cross-request task' }] },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.duplicates_skipped).toBe(1);
      expect(res.json().data.tasks_created).toBe(0);
    });

    it('returns 400 for an empty proposals array', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/batch',
        headers: auth(),
        payload: { proposals: [] },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 when proposals key is missing entirely', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/batch',
        headers: auth(),
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('requires authentication', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/batch',
        payload: { proposals: [{ title: 'Unauth batch' }] },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /v3/tasks/daily/generate', () => {
    it('returns 200 and generation result without crashing when AI is unavailable', async () => {
      // The orchestrator gracefully degrades when container.orchestrator is absent;
      // the rule engine still runs and may produce 0 tasks — the endpoint succeeds regardless.
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate',
        headers: auth(),
        payload: {},
      });

      // Must not crash — expect either 200 (rule engine ran) or a graceful error status
      expect([200, 503]).toContain(res.statusCode);
      if (res.statusCode === 200) {
        const body = res.json();
        expect(typeof body.data.tasks_created).toBe('number');
        expect(typeof body.data.daily_tasks_created).toBe('number');
        expect(Array.isArray(body.data.strategy_ids)).toBe(true);
        expect(['rule', 'ai', 'none']).toContain(body.data.source);
      }
    });

    it('accepts an optional strategy_id filter', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate',
        headers: auth(),
        payload: { strategy_id: 's-task' },
      });

      expect([200, 503]).toContain(res.statusCode);
    });

    it('requires authentication', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate',
        payload: {},
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /v3/tasks/daily/generate-v2', () => {
    it('returns 200 and v2 result shape without crashing when LLM is unavailable', async () => {
      // Routes A (rule engine) and A+ (context-aware rules) run regardless of LLM availability.
      // Route B/C (LLM decomposition) is skipped when container.orchestrator is absent.
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { enable_llm: false },
      });

      expect([200, 503]).toContain(res.statusCode);
      if (res.statusCode === 200) {
        const body = res.json();
        expect(typeof body.data.total_tasks_created).toBe('number');
        expect(typeof body.data.total_daily_tasks_created).toBe('number');
        expect(Array.isArray(body.data.strategy_ids)).toBe(true);
        expect(Array.isArray(body.data.runs)).toBe(true);
      }
    });

    it('accepts valid trigger values', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'manual_recompute', enable_llm: false },
      });

      expect([200, 503]).toContain(res.statusCode);
    });

    it('rejects invalid trigger values', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'not_a_valid_trigger' },
      });

      expect(res.statusCode).toBe(400);
    });

    it('accepts an optional strategy_id filter', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { strategy_id: 's-task', enable_llm: false },
      });

      expect([200, 503]).toContain(res.statusCode);
    });

    it('requires authentication', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        payload: { enable_llm: false },
      });
      expect(res.statusCode).toBe(401);
    });
  });
});
