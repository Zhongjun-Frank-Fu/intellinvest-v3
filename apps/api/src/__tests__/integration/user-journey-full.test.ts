/**
 * Full User Journey Integration Tests
 *
 * Tests end-to-end user workflows that span multiple modules:
 * register -> goal -> strategy -> portfolio -> positions -> isolation
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from '../helpers/test-app.js';

describe('Full User Journey — Happy Path', () => {
  let app: FastifyInstance;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    const result = await registerAndLogin(app, 'journey@test.com');
    token = result.token;
    userId = result.user.id;
  });
  afterAll(async () => { await app.close(); });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // Track IDs across tests
  let goalId: string;
  let strategyId: string;
  let portfolioId: string;
  let positionId: string;

  it('Step 1: user profile returns registered user', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/identity/me', headers: auth() });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.user.email).toBe('journey@test.com');
    expect(body.data.user.id).toBe(userId);
  });

  it('Step 2: create investment goal', async () => {
    const res = await app.inject({
      method: 'POST', url: '/v3/strategies/goals', headers: auth(),
      payload: { title: 'Retirement Fund', description: 'Build wealth for retirement', target_amount: '1000000', priority: 1 },
    });
    expect(res.statusCode).toBe(201);
    goalId = res.json().data.goal.id;
    expect(goalId).toBeDefined();
  });

  it('Step 3: list goals shows created goal', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/strategies/goals', headers: auth() });
    expect(res.statusCode).toBe(200);
    const goals = res.json().data.goals;
    expect(goals.some((g: any) => g.id === goalId)).toBe(true);
  });

  it('Step 4: create strategy linked to goal', async () => {
    const res = await app.inject({
      method: 'POST', url: '/v3/strategies', headers: auth(),
      payload: {
        goal_id: goalId,
        name: 'Growth Strategy',
        methodology: 'growth-investing',
        asset_allocation: { stocks: 80, bonds: 15, cash: 5 },
        risk_parameters: { max_drawdown: 0.15, volatility_target: 0.18 },
      },
    });
    expect(res.statusCode).toBe(201);
    strategyId = res.json().data.strategy.id;
    expect(strategyId).toBeDefined();
  });

  it('Step 5: list strategies shows created strategy', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/strategies', headers: auth() });
    expect(res.statusCode).toBe(200);
    const strategies = res.json().data.strategies;
    expect(Array.isArray(strategies)).toBe(true);
    expect(strategies.length).toBeGreaterThanOrEqual(1);
  });

  it('Step 6: create portfolio', async () => {
    const res = await app.inject({
      method: 'POST', url: '/v3/portfolios', headers: auth(),
      payload: { name: 'Main Portfolio', portfolio_type: 'paper', base_currency: 'USD' },
    });
    expect(res.statusCode).toBe(201);
    portfolioId = res.json().data.portfolio.id;
    expect(portfolioId).toBeDefined();
  });

  it('Step 7: add position to portfolio', async () => {
    const res = await app.inject({
      method: 'POST', url: `/v3/portfolios/${portfolioId}/positions`, headers: auth(),
      payload: { symbol: 'AAPL', asset_type: 'stock', quantity: '10', cost_basis: '150' },
    });
    expect(res.statusCode).toBe(201);
    positionId = res.json().data.position.id;
    expect(positionId).toBeDefined();
  });

  it('Step 8: portfolio positions list includes added position', async () => {
    const res = await app.inject({
      method: 'GET', url: `/v3/portfolios/${portfolioId}/positions`, headers: auth(),
    });
    expect(res.statusCode).toBe(200);
    const positions = res.json().data.positions;
    expect(Array.isArray(positions)).toBe(true);
    // Should have CASH + AAPL
    expect(positions.length).toBeGreaterThanOrEqual(2);
  });

  it('Step 9: view market data (no auth required)', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/market/state' });
    expect(res.statusCode).toBe(200);
  });

  it('Step 10: view notifications', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/notifications', headers: auth() });
    expect(res.statusCode).toBe(200);
  });

  it('Step 11: get settings', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/identity/settings', headers: auth() });
    expect(res.statusCode).toBe(200);
  });

  it('Step 12: cross-user isolation — other user cannot see journey user data', async () => {
    const { token: otherToken } = await registerAndLogin(app, 'other-journey@test.com');
    const res = await app.inject({
      method: 'GET', url: `/v3/portfolios/${portfolioId}`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect([403, 404]).toContain(res.statusCode);
  });
});
