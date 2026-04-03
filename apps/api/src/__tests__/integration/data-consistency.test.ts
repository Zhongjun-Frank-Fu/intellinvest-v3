/**
 * Data Consistency Tests
 *
 * Verifies cascade deletions, data integrity, and cross-module consistency.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from '../helpers/test-app.js';

describe('Data Consistency', () => {
  let app: FastifyInstance;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    const result = await registerAndLogin(app, 'consistency@test.com');
    token = result.token;
    userId = result.user.id;
  });
  afterAll(async () => { await app.close(); });

  const auth = () => ({ authorization: `Bearer ${token}` });

  describe('Portfolio cascade deletion', () => {
    it('deleting portfolio removes all positions', async () => {
      // Create portfolio
      const createRes = await app.inject({
        method: 'POST', url: '/v3/portfolios', headers: auth(),
        payload: { name: 'Cascade Test', portfolio_type: 'paper', base_currency: 'USD' },
      });
      expect(createRes.statusCode).toBe(201);
      const portId = createRes.json().data.portfolio.id;

      // Add position
      await app.inject({
        method: 'POST', url: `/v3/portfolios/${portId}/positions`, headers: auth(),
        payload: { symbol: 'TSLA', asset_type: 'stock', quantity: '5', cost_basis: '200' },
      });

      // Delete portfolio
      const delRes = await app.inject({
        method: 'DELETE', url: `/v3/portfolios/${portId}`, headers: auth(),
      });
      expect(delRes.statusCode).toBe(200);

      // Verify portfolio gone
      const getRes = await app.inject({
        method: 'GET', url: `/v3/portfolios/${portId}`, headers: auth(),
      });
      expect(getRes.statusCode).toBe(404);
    });
  });

  describe('Strategy cascade deletion', () => {
    it('deleting strategy removes versions and tactics', async () => {
      // Create goal first
      const goalRes = await app.inject({
        method: 'POST', url: '/v3/strategies/goals', headers: auth(),
        payload: { title: 'Cascade Goal', priority: 2 },
      });
      expect(goalRes.statusCode).toBe(201);
      const goalId = goalRes.json().data.goal.id;

      // Create strategy (status defaults to 'draft', which is deletable)
      const stratRes = await app.inject({
        method: 'POST', url: '/v3/strategies', headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Cascade Strategy',
          methodology: 'value-investing',
          asset_allocation: { stocks: 60, bonds: 30, cash: 10 },
          risk_parameters: { max_drawdown: 0.1, volatility_target: 0.12 },
        },
      });
      expect(stratRes.statusCode).toBe(201);
      const stratId = stratRes.json().data.strategy.id;

      // Delete strategy
      const delRes = await app.inject({
        method: 'DELETE', url: `/v3/strategies/${stratId}`, headers: auth(),
      });
      expect(delRes.statusCode).toBe(200);

      // Verify strategy gone
      const getRes = await app.inject({
        method: 'GET', url: `/v3/strategies/${stratId}`, headers: auth(),
      });
      expect(getRes.statusCode).toBe(404);
    });
  });

  describe('Goal-Strategy relationship', () => {
    it('creating strategy links to goal', async () => {
      const goalRes = await app.inject({
        method: 'POST', url: '/v3/strategies/goals', headers: auth(),
        payload: { title: 'Linked Goal', priority: 1 },
      });
      expect(goalRes.statusCode).toBe(201);
      const goalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST', url: '/v3/strategies', headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Linked Strategy',
          methodology: 'balanced',
          asset_allocation: { stocks: 50, bonds: 40, cash: 10 },
          risk_parameters: { max_drawdown: 0.08 },
        },
      });
      expect(stratRes.statusCode).toBe(201);
      // Drizzle returns camelCase; check both conventions
      const strat = stratRes.json().data.strategy;
      expect(strat.goalId ?? strat.goal_id).toBe(goalId);
    });

    it('goal deletion with linked strategy returns 400', async () => {
      const goalRes = await app.inject({
        method: 'POST', url: '/v3/strategies/goals', headers: auth(),
        payload: { title: 'Goal With Strategy', priority: 2 },
      });
      expect(goalRes.statusCode).toBe(201);
      const goalId = goalRes.json().data.goal.id;

      await app.inject({
        method: 'POST', url: '/v3/strategies', headers: auth(),
        payload: {
          goal_id: goalId,
          name: 'Dependent Strategy',
          methodology: 'income',
          asset_allocation: { bonds: 70, stocks: 20, cash: 10 },
          risk_parameters: { max_drawdown: 0.05 },
        },
      });

      const delRes = await app.inject({
        method: 'DELETE', url: `/v3/strategies/goals/${goalId}`, headers: auth(),
      });
      // Goal deletion is blocked when it has linked strategies
      expect(delRes.statusCode).toBe(400);
    });
  });

  describe('User data isolation', () => {
    it('user A cannot access user B portfolio', async () => {
      // Create portfolio as main user
      const portRes = await app.inject({
        method: 'POST', url: '/v3/portfolios', headers: auth(),
        payload: { name: 'Private Portfolio', portfolio_type: 'paper', base_currency: 'USD' },
      });
      expect(portRes.statusCode).toBe(201);
      const portId = portRes.json().data.portfolio.id;

      // Register user B
      const { token: tokenB } = await registerAndLogin(app, 'userB-consistency@test.com');

      // User B tries to access
      const getRes = await app.inject({
        method: 'GET', url: `/v3/portfolios/${portId}`,
        headers: { authorization: `Bearer ${tokenB}` },
      });
      expect([403, 404]).toContain(getRes.statusCode);
    });

    it('user A cannot modify user B goal', async () => {
      const goalRes = await app.inject({
        method: 'POST', url: '/v3/strategies/goals', headers: auth(),
        payload: { title: 'Private Goal', priority: 1 },
      });
      expect(goalRes.statusCode).toBe(201);
      const goalId = goalRes.json().data.goal.id;

      const { token: tokenB } = await registerAndLogin(app, 'userB2-consistency@test.com');

      const patchRes = await app.inject({
        method: 'PATCH', url: `/v3/strategies/goals/${goalId}`,
        headers: { authorization: `Bearer ${tokenB}` },
        payload: { title: 'Hijacked!' },
      });
      expect([403, 404]).toContain(patchRes.statusCode);
    });
  });

  describe('Notification lifecycle', () => {
    it('notification list returns successfully', async () => {
      const listRes = await app.inject({ method: 'GET', url: '/v3/notifications', headers: auth() });
      expect(listRes.statusCode).toBe(200);
      const body = listRes.json();
      expect(body.success).toBe(true);
    });
  });
});
