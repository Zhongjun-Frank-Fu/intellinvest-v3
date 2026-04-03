import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Strategy module', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token } = await registerAndLogin(app, 'strategy@test.com'));
  });
  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  describe('Goals', () => {
    it('POST /v3/strategies/goals — creates a goal', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: {
          title: 'Retirement Fund',
          description: 'Save for retirement',
          target_amount: '1000000',
          priority: 1,
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.goal.title).toBe('Retirement Fund');
    });

    it('GET /v3/strategies/goals — lists goals with pagination', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.goals.length).toBeGreaterThanOrEqual(1);
      expect(body.meta.pagination).toBeDefined();
      expect(body.meta.pagination.total).toBeGreaterThanOrEqual(1);
    });

    it('rejects goal creation without title', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { description: 'No title' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('requires authentication', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals',
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('Strategies', () => {
    let goalId: string;
    let strategyId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Growth Goal' },
      });
      goalId = goalRes.json().data.goal.id;
    });

    it('POST /v3/strategies — creates a strategy with version', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Aggressive Growth',
          methodology: 'momentum',
          asset_allocation: { stocks: 80, bonds: 20 },
          risk_parameters: { max_drawdown: 0.15 },
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.strategy.name).toBe('Aggressive Growth');
      expect(body.data.version.methodology).toBe('momentum');
      strategyId = body.data.strategy.id;
    });

    it('GET /v3/strategies — lists strategies', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategies.length).toBeGreaterThanOrEqual(1);
    });

    it('GET /v3/strategies/:id — returns strategy with versions', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/strategies/${strategyId}`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.strategy.id).toBe(strategyId);
      expect(body.data.versions.length).toBe(1);
    });

    it('PATCH /v3/strategies/:id/activate — activates strategy', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${strategyId}/activate`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('active');
    });

    it('PATCH /v3/strategies/:id/pause — pauses strategy', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${strategyId}/pause`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('paused');
    });

    it('returns 404 for non-existent strategy', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/non-existent-id',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('rejects strategy creation with missing fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: { name: 'Incomplete' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects strategy creation with invalid goal_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: 'non-existent',
          name: 'Bad Goal',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('POST /v3/strategies/generate', () => {
    let genGoalId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'AI Generate Goal' },
      });
      genGoalId = goalRes.json().data.goal.id;
    });

    it('returns 503 when orchestrator is not configured', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/generate',
        headers: auth(),
        payload: { goal_id: genGoalId },
      });

      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('rejects missing goal_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/generate',
        headers: auth(),
        payload: {},
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 401 without auth', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/generate',
        payload: { goal_id: 'some-goal' },
      });

      expect(res.statusCode).toBe(401);
    });
  });

  describe('401 on all protected endpoints', () => {
    it('POST /v3/strategies — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        payload: { goal_id: 'x', name: 'x', methodology: 'x', asset_allocation: {}, risk_parameters: {} },
      });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/strategies — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/strategies' });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/strategies/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/strategies/some-id' });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/strategies/:id/activate — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: '/v3/strategies/some-id/activate' });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/strategies/:id/pause — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: '/v3/strategies/some-id/pause' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('Pagination edge cases', () => {
    it('GET /v3/strategies — returns empty list for new user', async () => {
      const { app: freshApp } = await createFullTestApp();
      const { token: freshToken } = await registerAndLogin(freshApp, 'fresh@test.com');
      const res = await freshApp.inject({
        method: 'GET',
        url: '/v3/strategies',
        headers: { authorization: `Bearer ${freshToken}` },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategies).toEqual([]);
      expect(res.json().meta.pagination.total).toBe(0);
      await freshApp.close();
    });

    it('GET /v3/strategies/goals — page beyond total returns empty', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals?page=999',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.goals).toEqual([]);
    });
  });

  describe('State transition validation', () => {
    let stateStrategyId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'State Machine Goal' },
      });
      const stateGoalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: stateGoalId,
          name: 'State Machine Strategy',
          methodology: 'test',
          asset_allocation: { stocks: 100 },
          risk_parameters: { max_drawdown: 0.2 },
        },
      });
      stateStrategyId = stratRes.json().data.strategy.id;
    });

    it('draft → active is allowed', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${stateStrategyId}/activate`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('active');
    });

    it('active → paused is allowed', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${stateStrategyId}/pause`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('paused');
    });

    it('paused → active is allowed', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${stateStrategyId}/activate`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('active');
    });

    it('draft → paused is NOT allowed', async () => {
      // Create a fresh draft strategy
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Draft Pause Goal' },
      });
      const gid = goalRes.json().data.goal.id;
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: gid,
          name: 'Draft Strat',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/pause`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('PATCH /v3/strategies/:id — update strategy', () => {
    let updateGoalId: string;
    let updateStrategyId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Update Test Goal' },
      });
      updateGoalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: updateGoalId,
          name: 'Original Name',
          methodology: 'test',
          asset_allocation: { stocks: 100 },
          risk_parameters: { max_drawdown: 0.2 },
        },
      });
      updateStrategyId = stratRes.json().data.strategy.id;
    });

    it('updates strategy name', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${updateStrategyId}`,
        headers: auth(),
        payload: { name: 'Updated Name' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.name).toBe('Updated Name');
    });

    it('rejects update with empty body', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${updateStrategyId}`,
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects update on archived strategy', async () => {
      // Create & archive a strategy
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: updateGoalId,
          name: 'Archive Me',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/archive`, headers: auth() });

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}`,
        headers: auth(),
        payload: { name: 'New Name' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 for non-existent strategy', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/strategies/non-existent-id',
        headers: auth(),
        payload: { name: 'Whatever' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('401 without token', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${updateStrategyId}`,
        payload: { name: 'x' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('DELETE /v3/strategies/:id — delete strategy', () => {
    let deleteGoalId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Delete Test Goal' },
      });
      deleteGoalId = goalRes.json().data.goal.id;
    });

    it('deletes a draft strategy', async () => {
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: deleteGoalId,
          name: 'Delete Me Draft',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;

      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${sid}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.message).toBe('Strategy deleted');

      // Verify it's gone
      const getRes = await app.inject({
        method: 'GET',
        url: `/v3/strategies/${sid}`,
        headers: auth(),
      });
      expect(getRes.statusCode).toBe(404);
    });

    it('blocks deleting an active strategy', async () => {
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: deleteGoalId,
          name: 'Active Strategy',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/activate`, headers: auth() });

      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${sid}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 for non-existent strategy', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/v3/strategies/non-existent-id',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('401 without token', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/v3/strategies/some-id',
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('PATCH /v3/strategies/:id/archive — archive strategy', () => {
    let archiveGoalId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Archive Test Goal' },
      });
      archiveGoalId = goalRes.json().data.goal.id;
    });

    it('archives a draft strategy', async () => {
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: archiveGoalId,
          name: 'Archive Draft',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/archive`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('archived');
    });

    it('archives an active strategy', async () => {
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: archiveGoalId,
          name: 'Archive Active',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/activate`, headers: auth() });

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/archive`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('archived');
    });

    it('rejects re-archiving an already archived strategy', async () => {
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: archiveGoalId,
          name: 'Double Archive',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/archive`, headers: auth() });

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/archive`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /v3/strategies/:id/refine — AI refine', () => {
    let refineGoalId: string;
    let refineStrategyId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Refine Test Goal' },
      });
      refineGoalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: refineGoalId,
          name: 'Refine Strategy',
          methodology: 'momentum',
          asset_allocation: { stocks: 80 },
          risk_parameters: { max_drawdown: 0.1 },
        },
      });
      refineStrategyId = stratRes.json().data.strategy.id;
    });

    it('returns 503 when orchestrator is not configured', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${refineStrategyId}/refine`,
        headers: auth(),
        payload: { instructions: 'Make it more conservative' },
      });
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('rejects missing instructions', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${refineStrategyId}/refine`,
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('returns 404 for non-existent strategy', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/non-existent-id/refine',
        headers: auth(),
        payload: { instructions: 'test' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${refineStrategyId}/refine`,
        payload: { instructions: 'test' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('Tactic CRUD', () => {
    let tacticGoalId: string;
    let tacticStrategyId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Tactic CRUD Goal' },
      });
      tacticGoalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: tacticGoalId,
          name: 'Tactic CRUD Strategy',
          methodology: 'test',
          asset_allocation: { stocks: 100 },
          risk_parameters: { max_drawdown: 0.2 },
        },
      });
      tacticStrategyId = stratRes.json().data.strategy.id;
    });

    it('POST /:id/tactics — creates a tactic', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticStrategyId}/tactics`,
        headers: auth(),
        payload: {
          title: 'Buy AAPL',
          description: 'Accumulate Apple shares',
          action_type: 'buy',
          frequency: 'weekly',
          target_asset: 'AAPL',
          priority: 2,
        },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.tactic.title).toBe('Buy AAPL');
      expect(body.data.tactic.actionType).toBe('buy');
      expect(body.data.tactic.frequency).toBe('weekly');
    });

    it('POST /:id/tactics — rejects missing fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticStrategyId}/tactics`,
        headers: auth(),
        payload: { title: 'Incomplete' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('POST /:id/tactics — blocks on archived strategy', async () => {
      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: tacticGoalId,
          name: 'Archived For Tactic',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      const sid = stratRes.json().data.strategy.id;
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/archive`, headers: auth() });

      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${sid}/tactics`,
        headers: auth(),
        payload: {
          title: 'Blocked',
          description: 'Should fail',
          action_type: 'buy',
          frequency: 'once',
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('STRATEGY_ARCHIVED');
    });

    it('PATCH /:id/tactics/:tacticId — updates a tactic', async () => {
      // Create a tactic first
      const createRes = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticStrategyId}/tactics`,
        headers: auth(),
        payload: {
          title: 'Monitor SPY',
          description: 'Watch S&P 500',
          action_type: 'monitor',
          frequency: 'daily',
        },
      });
      const tacticId = createRes.json().data.tactic.id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${tacticStrategyId}/tactics/${tacticId}`,
        headers: auth(),
        payload: { title: 'Monitor QQQ', frequency: 'weekly' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.tactic.title).toBe('Monitor QQQ');
      expect(res.json().data.tactic.frequency).toBe('weekly');
    });

    it('PATCH /:id/tactics/:tacticId — rejects empty update', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticStrategyId}/tactics`,
        headers: auth(),
        payload: {
          title: 'Empty Update',
          description: 'Test',
          action_type: 'hold',
          frequency: 'once',
        },
      });
      const tacticId = createRes.json().data.tactic.id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${tacticStrategyId}/tactics/${tacticId}`,
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('PATCH /:id/tactics/:tacticId — 404 for non-existent tactic', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${tacticStrategyId}/tactics/non-existent`,
        headers: auth(),
        payload: { title: 'Whatever' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('DELETE /:id/tactics/:tacticId — deletes a tactic', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticStrategyId}/tactics`,
        headers: auth(),
        payload: {
          title: 'Delete Me',
          description: 'To be deleted',
          action_type: 'research',
          frequency: 'once',
        },
      });
      const tacticId = createRes.json().data.tactic.id;

      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${tacticStrategyId}/tactics/${tacticId}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.deleted).toBe(true);

      // Verify the tactic is gone
      const listRes = await app.inject({
        method: 'GET',
        url: `/v3/strategies/${tacticStrategyId}/tactics`,
        headers: auth(),
      });
      const remaining = listRes.json().data.tactics.map((t: Record<string, unknown>) => t.id);
      expect(remaining).not.toContain(tacticId);
    });

    it('DELETE /:id/tactics/:tacticId — 404 for non-existent tactic', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${tacticStrategyId}/tactics/non-existent`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('401 without token on tactic endpoints', async () => {
      const postRes = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticStrategyId}/tactics`,
        payload: { title: 'x', description: 'x', action_type: 'buy', frequency: 'once' },
      });
      expect(postRes.statusCode).toBe(401);

      const patchRes = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${tacticStrategyId}/tactics/some-id`,
        payload: { title: 'x' },
      });
      expect(patchRes.statusCode).toBe(401);

      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${tacticStrategyId}/tactics/some-id`,
      });
      expect(deleteRes.statusCode).toBe(401);
    });
  });

  describe('Cross-user isolation', () => {
    let otherToken: string;
    let isolationStrategyId: string;

    beforeAll(async () => {
      ({ token: otherToken } = await registerAndLogin(app, 'other-user@test.com'));

      // Create a strategy with the original user
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Isolation Goal' },
      });
      const gid = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: gid,
          name: 'Private Strategy',
          methodology: 'test',
          asset_allocation: {},
          risk_parameters: {},
        },
      });
      isolationStrategyId = stratRes.json().data.strategy.id;
    });

    it('other user cannot PATCH strategy', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${isolationStrategyId}`,
        headers: { authorization: `Bearer ${otherToken}` },
        payload: { name: 'Hijacked' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot DELETE strategy', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${isolationStrategyId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot archive strategy', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${isolationStrategyId}/archive`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot add tactics', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${isolationStrategyId}/tactics`,
        headers: { authorization: `Bearer ${otherToken}` },
        payload: {
          title: 'Injected',
          description: 'Should fail',
          action_type: 'buy',
          frequency: 'once',
        },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('Goal validation edge cases', () => {
    it('rejects negative target_amount', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Bad Amount', target_amount: '-500' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects invalid target_date format', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Bad Date', target_date: 'not-a-date' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects out-of-range priority', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Bad Priority', priority: 10 },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  // ─── Goal Details ────────────────────────────────────────

  describe('Strategy — Goal Details', () => {
    let detailGoalId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Detail Goal' },
      });
      detailGoalId = goalRes.json().data.goal.id;

      // Create a strategy linked to this goal
      await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: detailGoalId,
          name: 'Detail Strategy',
          methodology: 'test',
          asset_allocation: { stocks: 100 },
          risk_parameters: { max_drawdown: 0.1 },
        },
      });
    });

    it('GET /v3/strategies/goals/:id → returns goal with strategies', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/strategies/goals/${detailGoalId}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.goal).toBeDefined();
      expect(res.json().data.goal.id).toBe(detailGoalId);
    });

    it('GET /v3/strategies/goals/:id for non-existent → 404', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/strategies/goals/non-existent-goal-id',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('PATCH /v3/strategies/goals/:id updates title → 200', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/goals/${detailGoalId}`,
        headers: auth(),
        payload: { title: 'Updated Detail Goal' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.goal.title).toBe('Updated Detail Goal');
    });

    it('DELETE /v3/strategies/goals/:id without linked strategies → 200', async () => {
      // Create a goal with no strategies
      const emptyGoalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Lonely Goal' },
      });
      const emptyGoalId = emptyGoalRes.json().data.goal.id;

      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/goals/${emptyGoalId}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
    });

    it('DELETE /v3/strategies/goals/:id with linked strategies → 400/409', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/goals/${detailGoalId}`,
        headers: auth(),
      });
      // Should reject because goal has linked strategies
      expect([400, 409]).toContain(res.statusCode);
    });
  });

  // ─── State Transitions (extended) ───────────────────────

  describe('Strategy — State Transitions', () => {
    let transGoalId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Transition Goal' },
      });
      transGoalId = goalRes.json().data.goal.id;
    });

    const createDraftStrategy = async (name: string) => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: transGoalId,
          name,
          methodology: 'test',
          asset_allocation: { stocks: 100 },
          risk_parameters: { max_drawdown: 0.2 },
        },
      });
      return res.json().data.strategy.id;
    };

    it('PATCH /v3/strategies/:id/activate on draft → 200, status=active', async () => {
      const sid = await createDraftStrategy('Trans Activate Draft');
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/activate`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('active');
    });

    it('PATCH /v3/strategies/:id/activate on already active → 400', async () => {
      const sid = await createDraftStrategy('Trans Double Activate');
      // Activate it first
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/activate`, headers: auth() });
      // Try to activate again
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/activate`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
    });

    it('PATCH /v3/strategies/:id/pause on active → 200, status=paused', async () => {
      const sid = await createDraftStrategy('Trans Pause Active');
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/activate`, headers: auth() });

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/pause`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.strategy.status).toBe('paused');
    });

    it('PATCH /v3/strategies/:id/pause on draft → 400', async () => {
      const sid = await createDraftStrategy('Trans Pause Draft');
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/strategies/${sid}/pause`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('DELETE /v3/strategies/:id on draft → 200', async () => {
      const sid = await createDraftStrategy('Trans Delete Draft');
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${sid}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
    });

    it('DELETE /v3/strategies/:id on active → 400', async () => {
      const sid = await createDraftStrategy('Trans Delete Active');
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${sid}/activate`, headers: auth() });

      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/strategies/${sid}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });
  });

  // ─── Tactics (extended) ─────────────────────────────────

  describe('Strategy — Tactics', () => {
    let tacticsGoalId: string;
    let tacticsStrategyId: string;

    beforeAll(async () => {
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Extended Tactics Goal' },
      });
      tacticsGoalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: tacticsGoalId,
          name: 'Extended Tactics Strategy',
          methodology: 'test',
          asset_allocation: { stocks: 100 },
          risk_parameters: { max_drawdown: 0.15 },
        },
      });
      tacticsStrategyId = stratRes.json().data.strategy.id;
    });

    it('GET /v3/strategies/:id/tactics → returns tactics array', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/strategies/${tacticsStrategyId}/tactics`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.json().data.tactics)).toBe(true);
    });

    it('POST /v3/strategies/:id/tactics with valid data → 201', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticsStrategyId}/tactics`,
        headers: auth(),
        payload: {
          title: 'Extended Buy GOOGL',
          description: 'Accumulate Alphabet shares',
          action_type: 'buy',
          frequency: 'monthly',
          target_asset: 'GOOGL',
          priority: 1,
        },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().data.tactic.title).toBe('Extended Buy GOOGL');
      expect(res.json().data.tactic.actionType).toBe('buy');
    });

    it('POST /v3/strategies/:id/tactics with missing fields → 400', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/strategies/${tacticsStrategyId}/tactics`,
        headers: auth(),
        payload: { title: 'Missing Action' },
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
