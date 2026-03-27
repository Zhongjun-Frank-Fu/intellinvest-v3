import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Task Generation V2', () => {
  let app: FastifyInstance;
  let token: string;
  let strategyId: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token } = await registerAndLogin(app, 'taskgen-v2@test.com'));

    // Setup: create goal -> strategy -> activate -> add tactic
    const goalRes = await app.inject({
      method: 'POST',
      url: '/v3/strategies/goals',
      headers: { authorization: `Bearer ${token}` },
      payload: { title: 'V2 Gen Goal' },
    });
    const goalId = goalRes.json().data.goal.id;

    const stratRes = await app.inject({
      method: 'POST',
      url: '/v3/strategies',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        goal_id: goalId,
        name: 'V2 Gen Strategy',
        methodology: 'momentum',
        asset_allocation: { stocks: 70, bonds: 30 },
        risk_parameters: { max_drawdown: 0.15 },
      },
    });
    strategyId = stratRes.json().data.strategy.id;

    // Activate the strategy
    await app.inject({
      method: 'PATCH',
      url: `/v3/strategies/${strategyId}/activate`,
      headers: { authorization: `Bearer ${token}` },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ═══════════ Auth Tests ═══════════

  describe('Auth enforcement', () => {
    it('POST /v3/tasks/daily/generate-v2 — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        payload: {},
      });
      expect(res.statusCode).toBe(401);
    });
  });

  // ═══════════ Basic Generation ═══════════

  describe('POST /v3/tasks/daily/generate-v2', () => {
    it('returns 200 with v2 result shape', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: {},
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.user_id).toBeDefined();
      expect(body.data.total_tasks_created).toBeDefined();
      expect(body.data.total_daily_tasks_created).toBeDefined();
      expect(body.data.strategy_ids).toBeDefined();
      expect(Array.isArray(body.data.strategy_ids)).toBe(true);
      expect(body.data.runs).toBeDefined();
      expect(Array.isArray(body.data.runs)).toBe(true);
    });

    it('returns result with strategy_id filter', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { strategy_id: strategyId },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.strategy_ids).toBeDefined();
    });

    it('returns empty result with non-existent strategy_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { strategy_id: 'non-existent-strategy' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.total_tasks_created).toBe(0);
      expect(body.data.strategy_ids).toEqual([]);
    });
  });

  // ═══════════ Trigger Values ═══════════

  describe('Trigger variants', () => {
    it('accepts trigger=manual_recompute (default)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'manual_recompute' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('accepts trigger=scheduled_refresh', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'scheduled_refresh' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('accepts trigger=market_event', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'market_event' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('accepts trigger=portfolio_change', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'portfolio_change' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('accepts trigger=user_open_app', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'user_open_app' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('accepts trigger=strategy_changed', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'strategy_changed' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('accepts trigger=goal_changed', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'goal_changed' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('accepts trigger=user_chat_request', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'user_chat_request' },
      });

      expect(res.statusCode).toBe(200);
    });

    it('rejects invalid trigger value', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { trigger: 'invalid_trigger' },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ═══════════ enable_llm flag ═══════════

  describe('enable_llm flag', () => {
    it('accepts enable_llm=false for rule-only mode', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { enable_llm: false },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it('accepts enable_llm=true (default)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { enable_llm: true },
      });

      expect(res.statusCode).toBe(200);
    });
  });

  // ═══════════ Run Result Shape ═══════════

  describe('Run result shape validation', () => {
    it('each run has expected fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: {},
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();

      for (const run of body.data.runs) {
        expect(run.generation_run_id).toBeDefined();
        expect(run.tactic_id).toBeDefined();
        expect(run.trigger).toBeDefined();
        expect(run.source).toBeDefined();
        expect(typeof run.candidates_produced).toBe('number');
        expect(typeof run.candidates_valid).toBe('number');
        expect(typeof run.candidates_materialized).toBe('number');
        expect(typeof run.latency_ms).toBe('number');
      }
    });
  });

  // ═══════════ Graceful Degradation ═══════════

  describe('Graceful degradation without AI', () => {
    it('does not crash when AI is unavailable (no orchestrator)', async () => {
      // The test app is created without withAI, so orchestrator is undefined.
      // enable_llm=true should still not crash — it should fall back gracefully.
      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: auth(),
        payload: { enable_llm: true },
      });

      // Should return 200 — the pipeline handles missing orchestrator gracefully
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });
  });

  // ═══════════ Empty State ═══════════

  describe('Empty state — user with no active strategies', () => {
    it('returns empty result for user without strategies', async () => {
      const { token: freshToken } = await registerAndLogin(app, 'no-strat@test.com');

      const res = await app.inject({
        method: 'POST',
        url: '/v3/tasks/daily/generate-v2',
        headers: { authorization: `Bearer ${freshToken}` },
        payload: {},
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.total_tasks_created).toBe(0);
      expect(body.data.total_daily_tasks_created).toBe(0);
      expect(body.data.strategy_ids).toEqual([]);
      expect(body.data.runs).toEqual([]);
    });
  });
});
