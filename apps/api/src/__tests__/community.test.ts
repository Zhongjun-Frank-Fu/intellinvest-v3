import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

describe('Community module', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;
  let goalId: string;
  let strategyId: string;
  let publishedId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());
    const result = await registerAndLogin(app, 'community@test.com');
    token = result.token;
    userId = result.user.id;

    // Create a goal and strategy for publishing
    const goalRes = await app.inject({
      method: 'POST',
      url: '/v3/strategies/goals',
      headers: { authorization: `Bearer ${token}` },
      payload: { title: 'Community Test Goal' },
    });
    goalId = goalRes.json().data.goal.id;

    const stratRes = await app.inject({
      method: 'POST',
      url: '/v3/strategies',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        goal_id: goalId,
        name: 'Community Test Strategy',
        methodology: 'test',
        asset_allocation: { stocks: 70, bonds: 30 },
        risk_parameters: { max_drawdown: 0.15 },
      },
    });
    strategyId = stratRes.json().data.strategy.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ─── GET /v3/community ────────────────────────────────

  it('GET /v3/community — lists published strategies (empty initially)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/community',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.strategies).toEqual([]);
    expect(body.meta.pagination.total).toBe(0);
  });

  it('GET /v3/community — is public (no auth required)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/community',
    });
    expect(res.statusCode).toBe(200);
  });

  // ─── POST /v3/community/publish ───────────────────────

  it('POST /v3/community/publish — publishes a strategy', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/community/publish',
      headers: auth(),
      payload: {
        strategy_id: strategyId,
        title: 'My Awesome Strategy',
        description: 'A diversified approach to growth investing.',
        tags: ['growth', 'diversified'],
        risk_level: 'moderate',
        expected_return: '12%',
      },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.strategy.title).toBe('My Awesome Strategy');
    expect(body.data.strategy.riskLevel).toBe('moderate');
    expect(body.data.strategy.authorId).toBe(userId);
    publishedId = body.data.strategy.id;
  });

  it('POST /v3/community/publish — rejects missing required fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/community/publish',
      headers: auth(),
      payload: { title: 'Incomplete' },
    });
    expect(res.statusCode).toBe(400);
  });

  // ─── GET /v3/community — after publish ────────────────

  it('GET /v3/community — shows published strategy', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/community',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.strategies.length).toBe(1);
    expect(body.data.strategies[0].title).toBe('My Awesome Strategy');
    expect(body.meta.pagination.total).toBe(1);
  });

  it('GET /v3/community?sort=trending — accepts sort param', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/community?sort=trending',
    });
    expect(res.statusCode).toBe(200);
  });

  it('GET /v3/community?sort=top — accepts sort param', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/community?sort=top',
    });
    expect(res.statusCode).toBe(200);
  });

  // ─── GET /v3/community/:id ────────────────────────────

  it('GET /v3/community/:id — returns published strategy detail', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/community/${publishedId}`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.strategy.id).toBe(publishedId);
    expect(res.json().data.strategy.title).toBe('My Awesome Strategy');
  });

  it('GET /v3/community/:id — returns 404 for non-existent', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/community/non-existent',
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── POST /v3/community/:id/reviews ───────────────────

  it('POST /v3/community/:id/reviews — submits a review', async () => {
    const { token: reviewerToken } = await registerAndLogin(app, 'reviewer@test.com');
    const res = await app.inject({
      method: 'POST',
      url: `/v3/community/${publishedId}/reviews`,
      headers: { authorization: `Bearer ${reviewerToken}` },
      payload: { rating: 5, comment: 'Excellent strategy!' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.review.rating).toBe(5);
    expect(res.json().data.review.comment).toBe('Excellent strategy!');
  });

  it('POST /v3/community/:id/reviews — rejects invalid rating', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/v3/community/${publishedId}/reviews`,
      headers: auth(),
      payload: { rating: 6, comment: 'Too high' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('POST /v3/community/:id/reviews — rejects rating below 1', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/v3/community/${publishedId}/reviews`,
      headers: auth(),
      payload: { rating: 0 },
    });
    expect(res.statusCode).toBe(400);
  });

  it('POST /v3/community/:id/reviews — returns 404 for non-existent strategy', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/community/non-existent/reviews',
      headers: auth(),
      payload: { rating: 3 },
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── GET /v3/community/:id/reviews ────────────────────

  it('GET /v3/community/:id/reviews — lists reviews', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/community/${publishedId}/reviews`,
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.reviews.length).toBeGreaterThanOrEqual(1);
    expect(body.meta.pagination.total).toBeGreaterThanOrEqual(1);
  });

  // ─── POST /v3/community/:id/clone ─────────────────────

  it('POST /v3/community/:id/clone — clones a community strategy', async () => {
    const { token: clonerToken } = await registerAndLogin(app, 'cloner@test.com');

    // Cloner needs a goal for the cloned strategy
    await app.inject({
      method: 'POST',
      url: '/v3/strategies/goals',
      headers: { authorization: `Bearer ${clonerToken}` },
      payload: { title: 'Clone Goal' },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/v3/community/${publishedId}/clone`,
      headers: { authorization: `Bearer ${clonerToken}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.clone).toBeDefined();
    expect(res.json().data.strategy).toBeDefined();
    expect(res.json().data.strategy.name).toContain('Clone');
  });

  it('POST /v3/community/:id/clone — rejects duplicate clone', async () => {
    const { token: dupToken } = await registerAndLogin(app, 'dup-cloner@test.com');

    // Clone once
    await app.inject({
      method: 'POST',
      url: `/v3/community/${publishedId}/clone`,
      headers: { authorization: `Bearer ${dupToken}` },
    });

    // Try to clone again
    const res = await app.inject({
      method: 'POST',
      url: `/v3/community/${publishedId}/clone`,
      headers: { authorization: `Bearer ${dupToken}` },
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('ALREADY_CLONED');
  });

  it('POST /v3/community/:id/clone — returns 404 for non-existent', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/community/non-existent/clone',
      headers: auth(),
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── DELETE /v3/community/:id — unlist ────────────────

  it('DELETE /v3/community/:id — author can unlist', async () => {
    // Publish a second strategy to unlist
    const strat2Res = await app.inject({
      method: 'POST',
      url: '/v3/strategies',
      headers: auth(),
      payload: {
        goal_id: goalId,
        name: 'Unlist Test Strategy',
        methodology: 'test',
        asset_allocation: { stocks: 50, bonds: 50 },
        risk_parameters: { max_drawdown: 0.1 },
      },
    });
    const strat2Id = strat2Res.json().data.strategy.id;

    const pubRes = await app.inject({
      method: 'POST',
      url: '/v3/community/publish',
      headers: auth(),
      payload: {
        strategy_id: strat2Id,
        title: 'Unlist Me',
        risk_level: 'conservative',
      },
    });
    const unlistId = pubRes.json().data.strategy.id;

    const res = await app.inject({
      method: 'DELETE',
      url: `/v3/community/${unlistId}`,
      headers: auth(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.strategy.status).toBe('unlisted');
  });

  it('DELETE /v3/community/:id — non-author gets 403', async () => {
    const { token: otherToken } = await registerAndLogin(app, 'non-author@test.com');
    const res = await app.inject({
      method: 'DELETE',
      url: `/v3/community/${publishedId}`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('DELETE /v3/community/:id — returns 404 for non-existent', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/v3/community/non-existent',
      headers: auth(),
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── 401 Auth tests ───────────────────────────────────

  describe('401 on protected endpoints', () => {
    it('POST /v3/community/publish — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/community/publish',
        payload: { strategy_id: 'x', title: 'No Auth', risk_level: 'moderate' },
      });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/community/:id/reviews — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/community/${publishedId}/reviews`,
        payload: { rating: 3 },
      });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/community/:id/clone — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/v3/community/${publishedId}/clone`,
      });
      expect(res.statusCode).toBe(401);
    });

    it('DELETE /v3/community/:id — 401 without token', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/community/${publishedId}`,
      });
      expect(res.statusCode).toBe(401);
    });
  });
});

describe('Community — Extended', () => {
  let app2: FastifyInstance;
  let token2: string;
  let userId2: string;

  beforeAll(async () => {
    ({ app: app2 } = await createFullTestApp());
    const result = await registerAndLogin(app2, 'community-ext@test.com');
    token2 = result.token;
    userId2 = result.user.id;
  });
  afterAll(async () => { await app2.close(); });

  const auth2 = () => ({ authorization: `Bearer ${token2}` });

  it('GET /v3/community supports pagination params', async () => {
    const res = await app2.inject({
      method: 'GET',
      url: '/v3/community?page=1&pageSize=5',
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.pagination).toBeDefined();
    expect(body.meta.pagination.page).toBe(1);
  });

  it('GET /v3/community supports search query', async () => {
    const res = await app2.inject({
      method: 'GET',
      url: '/v3/community?search=growth',
    });
    expect(res.statusCode).toBe(200);
  });

  it('POST /v3/community/publish requires auth', async () => {
    const res = await app2.inject({
      method: 'POST',
      url: '/v3/community/publish',
      payload: { strategy_id: 'x', title: 'T', risk_level: 'high' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('POST /v3/community/:id/reviews requires auth', async () => {
    const res = await app2.inject({
      method: 'POST',
      url: '/v3/community/some-id/reviews',
      payload: { rating: 3 },
    });
    expect(res.statusCode).toBe(401);
  });

  it('POST /v3/community/:id/clone requires auth', async () => {
    const res = await app2.inject({
      method: 'POST',
      url: '/v3/community/some-id/clone',
    });
    expect(res.statusCode).toBe(401);
  });
});
