import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

/**
 * M5 Paper Trading E2E — full execution flow:
 * Register → Create Portfolio → Create ExecutionIntent → List → Approve → Verify Status → Ownership
 */
describe('Execution E2E — paper trading flow', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;
  let portfolioId: string;
  let intentId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp({ withAI: true }));
    const result = await registerAndLogin(app, 'exec-e2e@test.com');
    token = result.token;
    userId = result.user.id;

    // Seed goal, strategy, portfolio, and a position
    const { db } = container;

    await db.run(sql`
      INSERT INTO user_goals (id, user_id, title, priority, status)
      VALUES ('goal-exec', ${userId}, 'Growth Goal', 1, 'active')
    `);

    await db.run(sql`
      INSERT INTO strategies (id, user_id, goal_id, name, current_version, status)
      VALUES ('strat-exec', ${userId}, 'goal-exec', 'Growth Strategy', 1, 'active')
    `);

    await db.run(sql`
      INSERT INTO portfolios (id, user_id, name, portfolio_type, base_currency, linked_strategy_id, status)
      VALUES ('port-exec', ${userId}, 'Paper Trading Portfolio', 'paper', 'USD', 'strat-exec', 'active')
    `);
    portfolioId = 'port-exec';

    await db.run(sql`
      INSERT INTO positions (id, portfolio_id, symbol, asset_type, quantity, cost_basis, current_price, market_value)
      VALUES ('pos-exec-1', 'port-exec', 'AAPL', 'stock', '50', '7500', '175.00', '8750')
    `);
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ── Test 1: Create ExecutionIntent ─────────────────────
  it('POST /v3/execution — creates a buy execution intent', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/execution',
      headers: auth(),
      payload: {
        portfolio_id: portfolioId,
        intent_type: 'buy',
        symbol: 'MSFT',
        quantity: '10',
        rationale: 'Diversify into tech',
        risk_level: 'medium',
        risk_warnings: ['earnings_upcoming'],
        proposed_by: 'user',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.intent).toBeDefined();
    expect(body.data.intent.symbol).toBe('MSFT');
    expect(body.data.intent.intentType).toBe('buy');
    expect(body.data.intent.quantity).toBe('10');
    expect(body.data.intent.status).toBe('proposed');
    expect(body.data.intent.proposedBy).toBe('user');

    intentId = body.data.intent.id;
  });

  // ── Test 2: List pending intents ───────────────────────
  it('GET /v3/execution/pending — lists pending intents', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/execution/pending',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.intents.length).toBeGreaterThanOrEqual(1);

    const found = body.data.intents.find(
      (i: { id: string }) => i.id === intentId,
    );
    expect(found).toBeDefined();
    expect(found.symbol).toBe('MSFT');
    expect(found.status).toBe('proposed');
  });

  // ── Test 3: Approve intent → OrderRequest + broker fill ─
  it('POST /v3/execution/:id/approve — approves intent and fills order', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/v3/execution/${intentId}/approve`,
      headers: auth(),
      payload: {
        order_type: 'market',
        time_in_force: 'day',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);

    // Intent should be approved
    expect(body.data.intent).toBeDefined();
    expect(body.data.intent.status).toBe('approved');

    // OrderRequest should be created
    expect(body.data.order).toBeDefined();
    expect(body.data.order.symbol).toBe('MSFT');
    expect(body.data.order.side).toBe('buy');
    expect(body.data.order.orderType).toBe('market');
    expect(body.data.order.quantity).toBe('10');

    // OrderResult should be filled (MockBrokerAdapter always fills)
    expect(body.data.result).toBeDefined();
    expect(body.data.result.status).toBe('filled');
    expect(body.data.result.filledQuantity).toBe('10');
    expect(body.data.result.commission).toBe('0.00');
  });

  // ── Test 4: Get intent detail — verify status transition ─
  it('GET /v3/execution/:id — returns intent with orders after approval', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/execution/${intentId}`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.intent).toBeDefined();
    expect(body.data.intent.status).toBe('approved');

    // Orders list should contain the order request
    expect(body.data.orders).toBeDefined();
    expect(body.data.orders.length).toBe(1);
    expect(body.data.orders[0].symbol).toBe('MSFT');
  });

  // ── Test 5: Cannot re-approve an already approved intent ─
  it('POST /v3/execution/:id/approve — rejects double approval', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/v3/execution/${intentId}/approve`,
      headers: auth(),
      payload: { order_type: 'market' },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.success).toBe(false);
  });

  // ── Test 6: Execution history includes the approved intent ─
  it('GET /v3/execution/history — shows execution history', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/execution/history',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.intents.length).toBeGreaterThanOrEqual(1);

    const found = body.data.intents.find(
      (i: { id: string }) => i.id === intentId,
    );
    expect(found).toBeDefined();
  });

  // ── Test 7: Reject flow ──────────────────────────────────
  it('POST /v3/execution/:id/reject — rejects a proposed intent', async () => {
    // Create a second intent to reject
    const createRes = await app.inject({
      method: 'POST',
      url: '/v3/execution',
      headers: auth(),
      payload: {
        portfolio_id: portfolioId,
        intent_type: 'sell',
        symbol: 'AAPL',
        quantity: '5',
        risk_level: 'low',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const secondIntentId = createRes.json().data.intent.id;

    const rejectRes = await app.inject({
      method: 'POST',
      url: `/v3/execution/${secondIntentId}/reject`,
      headers: auth(),
    });

    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.json().data.intent.status).toBe('rejected');
  });

  // ── Test 8: AI risk check ────────────────────────────────
  it('POST /v3/execution/:id/risk-check — runs AI risk evaluation', async () => {
    // Create a fresh intent to risk-check
    const createRes = await app.inject({
      method: 'POST',
      url: '/v3/execution',
      headers: auth(),
      payload: {
        portfolio_id: portfolioId,
        intent_type: 'buy',
        symbol: 'TSLA',
        quantity: '20',
        risk_level: 'high',
        risk_warnings: ['high_volatility'],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const riskIntentId = createRes.json().data.intent.id;

    const riskRes = await app.inject({
      method: 'POST',
      url: `/v3/execution/${riskIntentId}/risk-check`,
      headers: auth(),
    });

    expect(riskRes.statusCode).toBe(200);
    const body = riskRes.json();
    expect(body.data.risk_report).toBeDefined();
    expect(body.data.ai_run_id).toBe('mock-run-id');
  });

  // ── Test 9: Ownership — other user cannot access ─────────
  describe('ownership isolation', () => {
    let otherToken: string;

    beforeAll(async () => {
      const other = await registerAndLogin(app, 'other-exec@test.com');
      otherToken = other.token;
    });

    const otherAuth = () => ({ authorization: `Bearer ${otherToken}` });

    it('GET /v3/execution/:id — 404 for another user', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/execution/${intentId}`,
        headers: otherAuth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('POST /v3/execution/:id/approve — 404 for another user', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/execution/${intentId}/approve`,
        headers: otherAuth(),
        payload: { order_type: 'market' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('POST /v3/execution — 404 when using another user portfolio', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/execution',
        headers: otherAuth(),
        payload: {
          portfolio_id: portfolioId,
          intent_type: 'buy',
          symbol: 'GOOG',
          quantity: '5',
          risk_level: 'low',
        },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  // ── Test 10: Validation errors ───────────────────────────
  describe('validation', () => {
    it('rejects missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/execution',
        headers: auth(),
        payload: {
          portfolio_id: portfolioId,
          // missing intent_type, symbol, quantity, risk_level
        },
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects invalid quantity', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/execution',
        headers: auth(),
        payload: {
          portfolio_id: portfolioId,
          intent_type: 'buy',
          symbol: 'MSFT',
          quantity: '-5',
          risk_level: 'low',
        },
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects invalid intent_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/execution',
        headers: auth(),
        payload: {
          portfolio_id: portfolioId,
          intent_type: 'invalid',
          symbol: 'MSFT',
          quantity: '10',
          risk_level: 'low',
        },
      });
      expect(res.statusCode).toBe(400);
    });

    it('requires authentication on all endpoints', async () => {
      const endpoints = [
        { method: 'GET' as const, url: '/v3/execution/pending' },
        { method: 'GET' as const, url: '/v3/execution/history' },
        { method: 'GET' as const, url: `/v3/execution/${intentId}` },
        { method: 'POST' as const, url: '/v3/execution' },
        { method: 'POST' as const, url: `/v3/execution/${intentId}/approve` },
        { method: 'POST' as const, url: `/v3/execution/${intentId}/reject` },
      ];

      for (const ep of endpoints) {
        const res = await app.inject({ method: ep.method, url: ep.url });
        expect(res.statusCode).toBe(401);
      }
    });
  });

  // ─── Execution — Extended Coverage ──────────────────────

  describe('Execution — Extended Coverage', () => {
    it('GET /v3/execution/history → 200 with intents array', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/execution/history',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(Array.isArray(res.json().data.intents)).toBe(true);
      expect(res.json().data.intents.length).toBeGreaterThanOrEqual(1);
    });

    it('GET /v3/execution/:id → 200 with intent + orders', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/execution/${intentId}`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.intent).toBeDefined();
      expect(res.json().data.orders).toBeDefined();
      expect(Array.isArray(res.json().data.orders)).toBe(true);
    });

    it('GET /v3/execution/:id for non-existent → 404', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/execution/non-existent-intent-id',
        headers: auth(),
      });
      expect(res.statusCode).toBe(404);
    });

    it('POST /v3/execution/:id/reject on pending → 200', async () => {
      // Create a fresh intent to reject
      const createRes = await app.inject({
        method: 'POST',
        url: '/v3/execution',
        headers: auth(),
        payload: {
          portfolio_id: portfolioId,
          intent_type: 'buy',
          symbol: 'NVDA',
          quantity: '3',
          risk_level: 'medium',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const pendingId = createRes.json().data.intent.id;

      const res = await app.inject({
        method: 'POST',
        url: `/v3/execution/${pendingId}/reject`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.intent.status).toBe('rejected');
    });

    it('POST /v3/execution/:id/reject on already-approved → 400', async () => {
      // intentId was already approved in earlier tests
      const res = await app.inject({
        method: 'POST',
        url: `/v3/execution/${intentId}/reject`,
        headers: auth(),
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().success).toBe(false);
    });

    it('GET /v3/execution/history without auth → 401', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/execution/history',
      });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/execution/pending supports pagination', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/execution/pending?page=1&limit=5',
        headers: auth(),
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.intents).toBeDefined();
    });
  });
});
