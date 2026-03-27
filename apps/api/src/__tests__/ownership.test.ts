import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

/**
 * Cross-user ownership boundary tests.
 * Verifies that User A cannot access User B's resources.
 */
describe('Cross-user ownership isolation', () => {
  let app: FastifyInstance;
  let container: Container;
  let tokenA: string;
  let tokenB: string;
  let userIdA: string;
  let userIdB: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());

    const resultA = await registerAndLogin(app, 'userA@test.com', 'securepass12345', 'User A');
    tokenA = resultA.token;
    userIdA = resultA.user.id;

    const resultB = await registerAndLogin(app, 'userB@test.com', 'securepass12345', 'User B');
    tokenB = resultB.token;
    userIdB = resultB.user.id;

    const { db } = container;

    // Seed User A's data
    await db.run(sql`
      INSERT INTO user_goals (id, user_id, title) VALUES ('goal-A', ${userIdA}, 'A Goal')
    `);
    await db.run(sql`
      INSERT INTO strategies (id, user_id, goal_id, name, status)
      VALUES ('strat-A', ${userIdA}, 'goal-A', 'A Strategy', 'active')
    `);
    await db.run(sql`
      INSERT INTO strategy_versions (id, strategy_id, version, methodology, asset_allocation, risk_parameters)
      VALUES ('sv-A', 'strat-A', 1, 'test', '{}', '{}')
    `);
    await db.run(sql`
      INSERT INTO portfolios (id, user_id, name, portfolio_type)
      VALUES ('port-A', ${userIdA}, 'A Portfolio', 'live')
    `);
    await db.run(sql`
      INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis)
      VALUES ('pos-A', 'port-A', 'AAPL', 'stock', '10', '1500')
    `);
    await db.run(sql`
      INSERT INTO tactics (id, strategy_version_id, title, description, action_type, frequency)
      VALUES ('tac-A', 'sv-A', 'A Tactic', 'Desc', 'buy', 'daily')
    `);
    await db.run(sql`
      INSERT INTO tasks (id, tactic_id, title, action_type, status)
      VALUES ('task-A', 'tac-A', 'A Task', 'buy', 'active')
    `);
    const today = new Date().toISOString().slice(0, 10);
    await db.run(sql`
      INSERT INTO daily_tasks (id, task_id, scheduled_date, category, status)
      VALUES ('dt-A', 'task-A', ${today}, 'must', 'pending')
    `);

    // Seed User B's data
    await db.run(sql`
      INSERT INTO user_goals (id, user_id, title) VALUES ('goal-B', ${userIdB}, 'B Goal')
    `);
    await db.run(sql`
      INSERT INTO portfolios (id, user_id, name, portfolio_type)
      VALUES ('port-B', ${userIdB}, 'B Portfolio', 'live')
    `);
  });

  afterAll(async () => {
    await app.close();
  });

  const authA = () => ({ authorization: `Bearer ${tokenA}` });
  const authB = () => ({ authorization: `Bearer ${tokenB}` });

  // ─── Portfolio isolation ─────────────────────────────────

  it('User B cannot access User A portfolio', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios/port-A',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot access User A positions', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios/port-A/positions',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot sync User A portfolio', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/portfolios/port-A/sync',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User A can access own portfolio', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios/port-A',
      headers: authA(),
    });
    expect(res.statusCode).toBe(200);
  });

  // ─── Strategy isolation ──────────────────────────────────

  it('User B cannot access User A strategy', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/strategies/strat-A',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot activate User A strategy', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/strategies/strat-A/activate',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot pause User A strategy', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/strategies/strat-A/pause',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot create strategy under User A goal', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/strategies',
      headers: authB(),
      payload: {
        goal_id: 'goal-A',
        name: 'Hijack',
        methodology: 'test',
        asset_allocation: {},
        risk_parameters: {},
      },
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── Task isolation ──────────────────────────────────────

  it('User B cannot view User A daily task', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/tasks/daily/dt-A',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot complete User A daily task', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/tasks/daily/dt-A/complete',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('User B cannot skip User A daily task', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/tasks/daily/dt-A/skip',
      headers: authB(),
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── Strategy generate isolation ────────────────────────

  it('User B cannot generate strategy under User A goal', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/strategies/generate',
      headers: authB(),
      payload: { goal_id: 'goal-A' },
    });
    // Without orchestrator: 503 (before ownership check), or 404 with orchestrator
    expect([404, 503]).toContain(res.statusCode);
  });

  // ─── List isolation ──────────────────────────────────────

  it('User B portfolio list does not include User A portfolios', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios',
      headers: authB(),
    });
    expect(res.statusCode).toBe(200);
    const names = res.json().data.portfolios.map((p: { name: string }) => p.name);
    expect(names).not.toContain('A Portfolio');
  });

  it('User B strategy list does not include User A strategies', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/strategies',
      headers: authB(),
    });
    expect(res.statusCode).toBe(200);
    const names = res.json().data.strategies.map((s: { name: string }) => s.name);
    expect(names).not.toContain('A Strategy');
  });

  it('User B daily tasks do not include User A tasks', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/tasks/daily',
      headers: authB(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.tasks.length).toBe(0);
  });
});
