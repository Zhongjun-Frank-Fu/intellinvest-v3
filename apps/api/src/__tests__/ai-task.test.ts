import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

describe('AI-Task polling module', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;
  let taskId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp({ withAI: true }));
    const result = await registerAndLogin(app, 'aitask@test.com');
    token = result.token;
    userId = result.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ── 1. Empty list initially ───────────────────────────────────────────────

  it('GET /v3/ai-tasks — returns empty list initially', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/ai-tasks',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.tasks).toEqual([]);
    expect(body.meta.pagination.total).toBe(0);
  });

  // ── 2. 404 for nonexistent task ───────────────────────────────────────────

  it('GET /v3/ai-tasks/:id — 404 for nonexistent task', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/ai-tasks/nonexistent-task-id',
      headers: auth(),
    });

    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
  });

  // ── 3. Async report generation returns 202 with task_id ──────────────────

  it('POST /v3/reports/generate?async=true — returns 202 with task_id and poll_url', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/reports/generate?async=true',
      headers: auth(),
      payload: {
        report_type: 'daily',
        period_start: '2026-03-01',
        period_end: '2026-03-25',
      },
    });

    expect(res.statusCode).toBe(202);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.task_id).toBeDefined();
    expect(body.data.status).toBe('pending');
    expect(body.data.poll_url).toBe(`/v3/ai-tasks/${body.data.task_id}`);

    taskId = body.data.task_id;
  });

  // ── 4. Poll the returned task ─────────────────────────────────────────────

  it('GET /v3/ai-tasks/:id — returns task with status after async enqueue', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/ai-tasks/${taskId}`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.task).toBeDefined();
    expect(body.data.task.id).toBe(taskId);
    expect(body.data.task.status).toBeDefined();
    expect(body.data.task.use_case).toBe('report.generate');
    expect(body.data.task.created_at).toBeDefined();
  });

  // ── 5. List includes the task after creation ──────────────────────────────

  it('GET /v3/ai-tasks — lists the task after async enqueue', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/ai-tasks',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.tasks.length).toBeGreaterThanOrEqual(1);
    expect(body.meta.pagination.total).toBeGreaterThanOrEqual(1);
    const found = body.data.tasks.find((t: { id: string }) => t.id === taskId);
    expect(found).toBeDefined();
    expect(found.use_case).toBe('report.generate');
  });

  // ── 6. Pagination on task list ────────────────────────────────────────────

  it('GET /v3/ai-tasks — pagination metadata is present', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/ai-tasks?page=1&page_size=10',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.pagination).toBeDefined();
    expect(body.meta.pagination.page).toBe(1);
    expect(body.meta.pagination.page_size).toBe(10);
  });

  // ── 7. All endpoints require authentication ───────────────────────────────

  describe('401 on all protected endpoints without token', () => {
    it('GET /v3/ai-tasks — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/ai-tasks' });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/ai-tasks/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/ai-tasks/some-id' });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/reports/generate?async=true — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/reports/generate?async=true',
        payload: {
          report_type: 'daily',
          period_start: '2026-03-01',
          period_end: '2026-03-25',
        },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  // ── 8. Ownership isolation ────────────────────────────────────────────────

  describe('Ownership: other user cannot poll another user\'s task', () => {
    let otherToken: string;

    beforeAll(async () => {
      ({ token: otherToken } = await registerAndLogin(app, 'other-aitask@test.com'));
    });

    it('GET /v3/ai-tasks/:id — other user gets 404 for owner\'s task', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/ai-tasks/${taskId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    });

    it('GET /v3/ai-tasks — other user sees empty list (not owner\'s tasks)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/ai-tasks',
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      const found = body.data.tasks.find((t: { id: string }) => t.id === taskId);
      expect(found).toBeUndefined();
    });
  });

  // ── Async path: validation errors still surface ───────────────────────────

  describe('Async path validation', () => {
    it('POST /v3/reports/generate?async=true — 400 for invalid report_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/reports/generate?async=true',
        headers: auth(),
        payload: {
          report_type: 'invalid_type',
          period_start: '2026-03-01',
          period_end: '2026-03-25',
        },
      });
      expect(res.statusCode).toBe(400);
    });

    it('POST /v3/reports/generate?async=true — 400 for invalid date format', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/reports/generate?async=true',
        headers: auth(),
        payload: {
          report_type: 'weekly',
          period_start: '03/01/2026',
          period_end: '03/25/2026',
        },
      });
      expect(res.statusCode).toBe(400);
    });

    it('POST /v3/reports/generate?async=true — 400 for missing payload', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/reports/generate?async=true',
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
