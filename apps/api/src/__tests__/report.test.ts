import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

describe('Report module', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;
  let reportId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp({ withAI: true }));
    const result = await registerAndLogin(app, 'report@test.com');
    token = result.token;
    userId = result.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ── 1. Empty list initially ───────────────────────────────────────────────

  it('GET /v3/reports — returns empty list initially', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/reports',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.reports).toEqual([]);
    expect(body.meta.pagination.total).toBe(0);
  });

  // ── 2. 404 for nonexistent report ─────────────────────────────────────────

  it('GET /v3/reports/:id — 404 for nonexistent id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/reports/nonexistent-id',
      headers: auth(),
    });

    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.success).toBe(false);
  });

  // ── 3. Generate a report (sync path) ─────────────────────────────────────

  it('POST /v3/reports/generate — creates a report with valid payload', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/reports/generate',
      headers: auth(),
      payload: {
        report_type: 'daily',
        period_start: '2026-03-01',
        period_end: '2026-03-25',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.report).toBeDefined();
    expect(body.data.report.reportType).toBe('daily');
    expect(body.data.report.periodStart).toBe('2026-03-01');
    expect(body.data.report.periodEnd).toBe('2026-03-25');

    reportId = body.data.report.id;
  });

  // ── 4. Validation errors ──────────────────────────────────────────────────

  it('POST /v3/reports/generate — 400 for missing fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/reports/generate',
      headers: auth(),
      payload: {},
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().success).toBe(false);
  });

  it('POST /v3/reports/generate — 400 for missing period_start', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/reports/generate',
      headers: auth(),
      payload: {
        report_type: 'weekly',
        period_end: '2026-03-25',
      },
    });

    expect(res.statusCode).toBe(400);
  });

  it('POST /v3/reports/generate — 400 for invalid date format', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/reports/generate',
      headers: auth(),
      payload: {
        report_type: 'daily',
        period_start: '01-03-2026',
        period_end: '25-03-2026',
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().success).toBe(false);
  });

  it('POST /v3/reports/generate — 400 for invalid report_type', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/reports/generate',
      headers: auth(),
      payload: {
        report_type: 'quarterly',
        period_start: '2026-03-01',
        period_end: '2026-03-25',
      },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().success).toBe(false);
  });

  // ── 5. Fetch the generated report by id ──────────────────────────────────

  it('GET /v3/reports/:id — returns the report after generation', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/reports/${reportId}`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.report.id).toBe(reportId);
    expect(body.data.report.reportType).toBe('daily');
  });

  // ── 6. List includes the generated report ────────────────────────────────

  it('GET /v3/reports — lists generated report after creation', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/reports',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.reports.length).toBeGreaterThanOrEqual(1);
    expect(body.meta.pagination.total).toBeGreaterThanOrEqual(1);
    const found = body.data.reports.find((r: { id: string }) => r.id === reportId);
    expect(found).toBeDefined();
  });

  // ── 7. All endpoints require authentication ───────────────────────────────

  describe('401 on all protected endpoints without token', () => {
    it('GET /v3/reports — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/reports' });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/reports/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/reports/some-id' });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/reports/generate — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/reports/generate',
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

  describe('Ownership: other user cannot access another user\'s report', () => {
    let otherToken: string;

    beforeAll(async () => {
      ({ token: otherToken } = await registerAndLogin(app, 'other-report@test.com'));
    });

    it('GET /v3/reports/:id — other user gets 404', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/reports/${reportId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('GET /v3/reports — other user sees empty list (not owner\'s reports)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/reports',
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      const found = body.data.reports.find((r: { id: string }) => r.id === reportId);
      expect(found).toBeUndefined();
    });
  });

  // ── All valid report_types are accepted ──────────────────────────────────

  describe('All valid report_type values', () => {
    const validTypes = ['weekly', 'monthly', 'strategy_review'] as const;

    for (const reportType of validTypes) {
      it(`POST /v3/reports/generate — accepts report_type="${reportType}"`, async () => {
        const res = await app.inject({
          method: 'POST',
          url: '/v3/reports/generate',
          headers: auth(),
          payload: {
            report_type: reportType,
            period_start: '2026-03-01',
            period_end: '2026-03-25',
          },
        });
        expect(res.statusCode).toBe(200);
        expect(res.json().data.report.reportType).toBe(reportType);
      });
    }
  });
});
