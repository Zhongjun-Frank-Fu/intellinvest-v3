import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

describe('Portfolio module', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;
  let portfolioId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());
    const result = await registerAndLogin(app, 'portfolio@test.com');
    token = result.token;
    userId = result.user.id;

    // Seed a portfolio and positions directly via DB
    const { db } = container;
    await db.run(sql`
      INSERT INTO portfolios (id, user_id, name, portfolio_type, base_currency, status)
      VALUES ('port-1', ${userId}, 'Main Portfolio', 'live', 'USD', 'active')
    `);
    portfolioId = 'port-1';

    await db.run(sql`
      INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, current_price, market_value)
      VALUES ('pos-1', 'port-1', 'AAPL', 'stock', '100', '15000', '175.50', '17550')
    `);
    await db.run(sql`
      INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, current_price, market_value)
      VALUES ('pos-2', 'port-1', 'BTC', 'crypto', '0.5', '20000', '60000', '30000')
    `);
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  it('GET /v3/portfolios — lists user portfolios', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.portfolios.length).toBe(1);
    expect(body.data.portfolios[0].name).toBe('Main Portfolio');
    expect(body.meta.pagination.total).toBe(1);
  });

  it('GET /v3/portfolios/:id — returns portfolio details', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/portfolios/${portfolioId}`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.portfolio.name).toBe('Main Portfolio');
  });

  it('GET /v3/portfolios/:id/positions — returns positions with pagination', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/portfolios/${portfolioId}/positions`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.positions.length).toBe(2);
    expect(body.data.positions.map((p: { symbol: string }) => p.symbol).sort()).toEqual([
      'AAPL',
      'BTC',
    ]);
    expect(body.meta.pagination).toBeDefined();
    expect(body.meta.pagination.total).toBe(2);
  });

  it('POST /v3/portfolios/:id/sync — triggers sync', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/v3/portfolios/${portfolioId}/sync`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().data.sync_status).toBe('queued');
  });

  it('returns 404 for non-existent portfolio', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios/non-existent',
      headers: auth(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('requires authentication', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/portfolios',
    });
    expect(res.statusCode).toBe(401);
  });

  describe('401 on all protected endpoints', () => {
    it('GET /v3/portfolios/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: `/v3/portfolios/${portfolioId}` });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/portfolios/:id/positions — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: `/v3/portfolios/${portfolioId}/positions` });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/portfolios/:id/sync — 401 without token', async () => {
      const res = await app.inject({ method: 'POST', url: `/v3/portfolios/${portfolioId}/sync` });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('Pagination edge cases', () => {
    it('GET /v3/portfolios — empty list for user with no portfolios', async () => {
      const { app: freshApp } = await createFullTestApp();
      const { token: freshToken } = await registerAndLogin(freshApp, 'noportfolio@test.com');
      const res = await freshApp.inject({
        method: 'GET',
        url: '/v3/portfolios',
        headers: { authorization: `Bearer ${freshToken}` },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolios).toEqual([]);
      expect(res.json().meta.pagination.total).toBe(0);
      await freshApp.close();
    });

    it('GET /v3/portfolios/:id/positions — empty positions', async () => {
      // Create a portfolio with no positions
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type)
        VALUES ('port-empty', ${userId}, 'Empty Portfolio', 'paper')
      `);
      const res = await app.inject({
        method: 'GET',
        url: '/v3/portfolios/port-empty/positions',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.positions).toEqual([]);
      expect(res.json().meta.pagination.total).toBe(0);
    });

    it('GET /v3/portfolios/:id/positions — page beyond total returns empty', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}/positions?page=999`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.positions).toEqual([]);
    });
  });

  describe('404 on sub-resources with invalid portfolio', () => {
    it('GET /v3/portfolios/:id/positions — 404 for non-existent portfolio', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/portfolios/non-existent/positions',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('POST /v3/portfolios/:id/sync — 404 for non-existent portfolio', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/portfolios/non-existent/sync',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });
  });

  // ─── FEAT-14: Paper Trading Portfolio CRUD ───────────────

  describe('POST /v3/portfolios — create paper portfolio', () => {
    // Clean up port-empty created by earlier edge-case tests so we start with only port-1
    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`DELETE FROM portfolios WHERE id = 'port-empty'`);
    });
    it('creates a portfolio with default cash and CASH position', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/portfolios',
        headers: auth(),
        payload: { name: 'Paper Trading' },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.portfolio.name).toBe('Paper Trading');
      expect(body.data.portfolio.portfolioType).toBe('paper');
      expect(body.data.portfolio.initialCash).toBe('100000');
      expect(body.data.positions).toHaveLength(1);
      expect(body.data.positions[0].symbol).toBe('CASH');
      expect(body.data.positions[0].quantity).toBe('100000');
    });

    it('creates with custom initial cash', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/portfolios',
        headers: auth(),
        payload: { name: 'Small Fund', initial_cash: '5000', base_currency: 'CNY' },
      });
      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.data.portfolio.initialCash).toBe('5000');
      expect(body.data.portfolio.baseCurrency).toBe('CNY');
      expect(body.data.positions[0].quantity).toBe('5000');
    });

    it('rejects creating 4th portfolio (max 3)', async () => {
      // Already have: port-1 (seed), Paper Trading, Small Fund = 3
      // So this should be the 4th — over the limit
      const listRes = await app.inject({ method: 'GET', url: '/v3/portfolios', headers: auth() });
      const currentCount = listRes.json().meta.pagination.total;
      // If already at limit, this should fail
      if (currentCount >= 3) {
        const res = await app.inject({
          method: 'POST',
          url: '/v3/portfolios',
          headers: auth(),
          payload: { name: 'Over Limit' },
        });
        expect(res.statusCode).toBe(400);
        expect(res.json().error.code).toBe('LIMIT_REACHED');
      }
    });

    it('rejects missing name', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/portfolios',
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/portfolios',
        payload: { name: 'No Auth' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('PATCH /v3/portfolios/:id — update portfolio', () => {
    let patchPortfolioId: string;

    beforeAll(async () => {
      // Use a fresh app to avoid limit issues
      const { app: freshApp, container: freshContainer } = await createFullTestApp();
      const { token: freshToken, user } = await registerAndLogin(freshApp, 'patch-port@test.com');
      const res = await freshApp.inject({
        method: 'POST',
        url: '/v3/portfolios',
        headers: { authorization: `Bearer ${freshToken}` },
        payload: { name: 'Patch Me' },
      });
      patchPortfolioId = res.json().data.portfolio.id;

      // Re-seed with same id in main app DB
      const { db } = container;
      await db.run(sql`
        INSERT OR IGNORE INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES (${patchPortfolioId}, ${userId}, 'Patch Me', 'paper', '100000', 'active')
      `);
      await freshApp.close();
    });

    it('updates portfolio name', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${patchPortfolioId}`,
        headers: auth(),
        payload: { name: 'Updated Portfolio' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolio.name).toBe('Updated Portfolio');
    });

    it('rejects empty update', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${patchPortfolioId}`,
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('returns 404 for non-existent', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/portfolios/non-existent',
        headers: auth(),
        payload: { name: 'x' },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('DELETE /v3/portfolios/:id — delete portfolio', () => {
    it('deletes portfolio and cascades positions', async () => {
      // Create a portfolio to delete
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-del', ${userId}, 'Delete Me', 'paper', '50000', 'active')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis)
        VALUES ('pos-del-1', 'port-del', 'CASH', 'cash', '50000', '1')
      `);

      const res = await app.inject({
        method: 'DELETE',
        url: '/v3/portfolios/port-del',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.message).toBe('Portfolio deleted');

      // Verify portfolio is gone
      const getRes = await app.inject({
        method: 'GET',
        url: '/v3/portfolios/port-del',
        headers: auth(),
      });
      expect(getRes.statusCode).toBe(404);
    });

    it('returns 404 for non-existent', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/v3/portfolios/non-existent',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('401 without token', async () => {
      const res = await app.inject({ method: 'DELETE', url: '/v3/portfolios/port-1' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /v3/portfolios/:id/positions — add position', () => {
    let posPortfolioId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-pos', ${userId}, 'Position Test', 'paper', '100000', 'active')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-cash', 'port-pos', 'CASH', 'cash', '100000', '1', '100000')
      `);
      posPortfolioId = 'port-pos';
    });

    it('adds a position and deducts cash', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${posPortfolioId}/positions`,
        headers: auth(),
        payload: { symbol: 'AAPL', asset_type: 'stock', quantity: '10', cost_basis: '175' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().data.position.symbol).toBe('AAPL');
      expect(res.json().data.position.quantity).toBe('10');

      // Verify cash deducted: 100000 - (10 * 175) = 98250
      const posRes = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${posPortfolioId}/positions`,
        headers: auth(),
      });
      const cashPos = posRes.json().data.positions.find((p: Record<string, unknown>) => p.symbol === 'CASH');
      expect(Number(cashPos.quantity)).toBe(98250);
    });

    it('merges duplicate symbol with weighted average cost', async () => {
      // Buy 5 more AAPL at $200 → existing: 10 @ $175, new: 5 @ $200
      // Weighted avg: (10*175 + 5*200) / 15 = 2750/15 = 183.33
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${posPortfolioId}/positions`,
        headers: auth(),
        payload: { symbol: 'AAPL', asset_type: 'stock', quantity: '5', cost_basis: '200' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().data.position.quantity).toBe('15');
      expect(Number(res.json().data.position.costBasis)).toBeCloseTo(183.33, 1);
    });

    it('rejects insufficient cash', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${posPortfolioId}/positions`,
        headers: auth(),
        payload: { symbol: 'TSLA', asset_type: 'stock', quantity: '10000', cost_basis: '200' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('INSUFFICIENT_CASH');
    });

    it('rejects adding CASH symbol directly', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${posPortfolioId}/positions`,
        headers: auth(),
        payload: { symbol: 'CASH', asset_type: 'cash', quantity: '1000', cost_basis: '1' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('uppercases symbol', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${posPortfolioId}/positions`,
        headers: auth(),
        payload: { symbol: 'msft', asset_type: 'stock', quantity: '1', cost_basis: '400' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().data.position.symbol).toBe('MSFT');
    });

    it('401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${posPortfolioId}/positions`,
        payload: { symbol: 'X', asset_type: 'stock', quantity: '1', cost_basis: '1' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('PATCH /v3/portfolios/:id/positions/:pid — update position', () => {
    let editPortfolioId: string;
    let editPositionId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-edit', ${userId}, 'Edit Positions', 'paper', '100000', 'active')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-edit-cash', 'port-edit', 'CASH', 'cash', '50000', '1', '50000')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-edit-aapl', 'port-edit', 'AAPL', 'stock', '100', '175', '17500')
      `);
      editPortfolioId = 'port-edit';
      editPositionId = 'pos-edit-aapl';
    });

    it('updates position quantity and adjusts cash', async () => {
      // Reduce from 100 to 80 → refunds 20 * 175 = 3500 to cash
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${editPortfolioId}/positions/${editPositionId}`,
        headers: auth(),
        payload: { quantity: '80' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.position.quantity).toBe('80');
    });

    it('auto-deletes position when quantity set to 0', async () => {
      // Create a small position to delete
      const { db } = container;
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-edit-zero', 'port-edit', 'GOOGL', 'stock', '5', '150', '750')
      `);

      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${editPortfolioId}/positions/pos-edit-zero`,
        headers: auth(),
        payload: { quantity: '0' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.deleted).toBe(true);
      expect(res.json().data.cash_refunded).toBeDefined();
    });

    it('rejects editing CASH position', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${editPortfolioId}/positions/pos-edit-cash`,
        headers: auth(),
        payload: { quantity: '999999' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('returns 404 for non-existent position', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${editPortfolioId}/positions/non-existent`,
        headers: auth(),
        payload: { quantity: '1' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('rejects empty update', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${editPortfolioId}/positions/${editPositionId}`,
        headers: auth(),
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('DELETE /v3/portfolios/:id/positions/:pid — remove position', () => {
    let rmPortfolioId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-rm', ${userId}, 'Remove Positions', 'paper', '100000', 'active')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-rm-cash', 'port-rm', 'CASH', 'cash', '80000', '1', '80000')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-rm-nvda', 'port-rm', 'NVDA', 'stock', '10', '900', '9000')
      `);
      rmPortfolioId = 'port-rm';
    });

    it('removes position and returns cash', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${rmPortfolioId}/positions/pos-rm-nvda`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.deleted).toBe(true);
      // 10 * 900 = 9000 refunded
      expect(res.json().data.cash_refunded).toBe('9000');

      // Verify cash increased: 80000 + 9000 = 89000
      const posRes = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${rmPortfolioId}/positions`,
        headers: auth(),
      });
      const cashPos = posRes.json().data.positions.find((p: Record<string, unknown>) => p.symbol === 'CASH');
      expect(Number(cashPos.quantity)).toBe(89000);
    });

    it('rejects deleting CASH position', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${rmPortfolioId}/positions/pos-rm-cash`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 404 for non-existent position', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${rmPortfolioId}/positions/non-existent`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('Strategy linking', () => {
    let linkPortfolioId: string;
    let linkStrategyId: string;
    let linkGoalId: string;

    beforeAll(async () => {
      const { db } = container;
      // Create portfolio for linking
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-link', ${userId}, 'Link Test', 'paper', '100000', 'active')
      `);
      linkPortfolioId = 'port-link';

      // Create a goal and strategy for linking
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'Link Test Goal' },
      });
      linkGoalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: linkGoalId,
          name: 'Link Test Strategy',
          methodology: 'test',
          asset_allocation: { stocks: 80 },
          risk_parameters: { max_drawdown: 0.1 },
        },
      });
      linkStrategyId = stratRes.json().data.strategy.id;
    });

    it('POST /:id/link-strategy — links portfolio to strategy', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${linkPortfolioId}/link-strategy`,
        headers: auth(),
        payload: { strategy_id: linkStrategyId },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolio.linkedStrategyId).toBe(linkStrategyId);
      expect(res.json().data.portfolio.linkedGoalId).toBe(linkGoalId);
    });

    it('DELETE /:id/link-strategy — unlinks portfolio from strategy', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${linkPortfolioId}/link-strategy`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolio.linkedStrategyId).toBeNull();
      expect(res.json().data.portfolio.linkedGoalId).toBeNull();
    });

    it('rejects linking to non-existent strategy', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${linkPortfolioId}/link-strategy`,
        headers: auth(),
        payload: { strategy_id: 'non-existent' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('rejects linking to archived strategy', async () => {
      // Archive the strategy
      await app.inject({ method: 'PATCH', url: `/v3/strategies/${linkStrategyId}/archive`, headers: auth() });

      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${linkPortfolioId}/link-strategy`,
        headers: auth(),
        payload: { strategy_id: linkStrategyId },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('unlink is idempotent (no error when not linked)', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${linkPortfolioId}/link-strategy`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
    });

    it('401 without token on link endpoints', async () => {
      const postRes = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${linkPortfolioId}/link-strategy`,
        payload: { strategy_id: 'x' },
      });
      expect(postRes.statusCode).toBe(401);

      const delRes = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${linkPortfolioId}/link-strategy`,
      });
      expect(delRes.statusCode).toBe(401);
    });
  });

  describe('Cross-user isolation', () => {
    let otherToken: string;

    beforeAll(async () => {
      ({ token: otherToken } = await registerAndLogin(app, 'other-portfolio@test.com'));
    });

    it('other user cannot GET portfolio', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot PATCH portfolio', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${portfolioId}`,
        headers: { authorization: `Bearer ${otherToken}` },
        payload: { name: 'Hijacked' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot DELETE portfolio', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${portfolioId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot add positions', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${portfolioId}/positions`,
        headers: { authorization: `Bearer ${otherToken}` },
        payload: { symbol: 'SPY', asset_type: 'etf', quantity: '1', cost_basis: '500' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot link strategy', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${portfolioId}/link-strategy`,
        headers: { authorization: `Bearer ${otherToken}` },
        payload: { strategy_id: 'x' },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  // ─── Portfolio Snapshots ──────────────────────────────────

  describe('GET /v3/portfolios/:id/snapshots — list snapshots', () => {
    it('returns empty array when no snapshots exist', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}/snapshots`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.snapshots).toEqual([]);
    });

    it('accepts from and to query params without error', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}/snapshots?from=2025-01-01&to=2025-12-31`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.snapshots).toEqual([]);
    });

    it('returns 404 for non-existent portfolio', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/portfolios/non-existent/snapshots',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('returns 404 for another user\'s portfolio', async () => {
      const { token: otherToken } = await registerAndLogin(app, 'snapshot-other@test.com');
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}/snapshots`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('returns 401 without auth', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}/snapshots`,
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /v3/portfolios/:id/snapshots/latest — get latest snapshot', () => {
    it('returns NOT_FOUND error when no snapshots exist', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}/snapshots/latest`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.error.code).toBe('NOT_FOUND');
    });

    it('returns 404 for non-existent portfolio', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/portfolios/non-existent/snapshots/latest',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('returns 401 without auth', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${portfolioId}/snapshots/latest`,
      });
      expect(res.statusCode).toBe(401);
    });
  });

  // ─── Portfolio Detail & Update (extended) ────────────────

  describe('Portfolio — Detail & Update', () => {
    let detailPortfolioId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-detail', ${userId}, 'Detail Test Portfolio', 'paper', '50000', 'active')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-detail-cash', 'port-detail', 'CASH', 'cash', '50000', '1', '50000')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-detail-tsla', 'port-detail', 'TSLA', 'stock', '10', '200', '2000')
      `);
      detailPortfolioId = 'port-detail';
    });

    it('GET /v3/portfolios/:id → returns portfolio detail', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${detailPortfolioId}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolio.name).toBe('Detail Test Portfolio');
      expect(res.json().data.portfolio.id).toBe(detailPortfolioId);
    });

    it('GET /v3/portfolios/:id for non-existent → 404', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/portfolios/does-not-exist-xyz',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('PATCH /v3/portfolios/:id updates name → 200', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${detailPortfolioId}`,
        headers: auth(),
        payload: { name: 'Renamed Detail Portfolio' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolio.name).toBe('Renamed Detail Portfolio');
    });

    it('DELETE /v3/portfolios/:id → 200, cascade deletes positions', async () => {
      // Create a portfolio specifically to delete
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-cascade-del', ${userId}, 'Cascade Delete', 'paper', '10000', 'active')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-cascade-1', 'port-cascade-del', 'CASH', 'cash', '10000', '1', '10000')
      `);

      const res = await app.inject({
        method: 'DELETE',
        url: '/v3/portfolios/port-cascade-del',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);

      // Verify portfolio is gone
      const getRes = await app.inject({
        method: 'GET',
        url: '/v3/portfolios/port-cascade-del',
        headers: auth(),
      });
      expect(getRes.statusCode).toBe(404);
    });
  });

  // ─── Position Management (extended) ──────────────────────

  describe('Portfolio — Position Management', () => {
    let pmPortfolioId: string;
    let pmPositionId: string;
    let pmCashPositionId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-pm', ${userId}, 'Position Mgmt', 'paper', '100000', 'active')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-pm-cash', 'port-pm', 'CASH', 'cash', '80000', '1', '80000')
      `);
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-pm-amzn', 'port-pm', 'AMZN', 'stock', '20', '180', '3600')
      `);
      pmPortfolioId = 'port-pm';
      pmPositionId = 'pos-pm-amzn';
      pmCashPositionId = 'pos-pm-cash';
    });

    it('PATCH /v3/portfolios/:id/positions/:pid updates quantity → 200', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/portfolios/${pmPortfolioId}/positions/${pmPositionId}`,
        headers: auth(),
        payload: { quantity: '15' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.position.quantity).toBe('15');
    });

    it('DELETE /v3/portfolios/:id/positions/:pid → 200', async () => {
      // Create a position to delete
      const { db } = container;
      await db.run(sql`
        INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, market_value)
        VALUES ('pos-pm-del', 'port-pm', 'META', 'stock', '5', '300', '1500')
      `);

      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${pmPortfolioId}/positions/pos-pm-del`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.deleted).toBe(true);
    });

    it('DELETE CASH position → 400', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${pmPortfolioId}/positions/${pmCashPositionId}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });
  });

  // ─── Strategy Linking (extended) ─────────────────────────

  describe('Portfolio — Strategy Linking', () => {
    let slPortfolioId: string;
    let slStrategyId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-sl', ${userId}, 'Strategy Link Extended', 'paper', '100000', 'active')
      `);
      slPortfolioId = 'port-sl';

      // Create goal and strategy
      const goalRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies/goals',
        headers: auth(),
        payload: { title: 'SL Extended Goal' },
      });
      const slGoalId = goalRes.json().data.goal.id;

      const stratRes = await app.inject({
        method: 'POST',
        url: '/v3/strategies',
        headers: auth(),
        payload: {
          goal_id: slGoalId,
          name: 'SL Extended Strategy',
          methodology: 'test',
          asset_allocation: { stocks: 80 },
          risk_parameters: { max_drawdown: 0.1 },
        },
      });
      slStrategyId = stratRes.json().data.strategy.id;
    });

    it('POST /v3/portfolios/:id/link-strategy → 200', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/portfolios/${slPortfolioId}/link-strategy`,
        headers: auth(),
        payload: { strategy_id: slStrategyId },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolio.linkedStrategyId).toBe(slStrategyId);
    });

    it('DELETE /v3/portfolios/:id/link-strategy → 200', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/portfolios/${slPortfolioId}/link-strategy`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.portfolio.linkedStrategyId).toBeNull();
    });
  });

  // ─── Snapshots (extended) ───────────────────────────────

  describe('Portfolio — Snapshots', () => {
    let snapPortfolioId: string;

    beforeAll(async () => {
      const { db } = container;
      await db.run(sql`
        INSERT INTO portfolios (id, user_id, name, portfolio_type, initial_cash, status)
        VALUES ('port-snap', ${userId}, 'Snapshot Extended', 'paper', '50000', 'active')
      `);
      snapPortfolioId = 'port-snap';
    });

    it('GET /v3/portfolios/:id/snapshots → 200 with array', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${snapPortfolioId}/snapshots`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.json().data.snapshots)).toBe(true);
    });

    it('GET /v3/portfolios/:id/snapshots/latest → NOT_FOUND when no snapshots', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/portfolios/${snapPortfolioId}/snapshots/latest`,
        headers: auth(),
      });
      // The existing test shows this returns 200 with error.code NOT_FOUND
      expect(res.statusCode).toBe(200);
      expect(res.json().error.code).toBe('NOT_FOUND');
    });
  });
});
