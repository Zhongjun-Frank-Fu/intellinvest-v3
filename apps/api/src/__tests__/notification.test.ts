import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

describe('Notification module', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;
  let notificationId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());
    const result = await registerAndLogin(app, 'notification@test.com');
    token = result.token;
    userId = result.user.id;

    // Seed notifications via repo
    const n1 = await container.notificationRepo.create({
      userId,
      type: 'info',
      title: 'Welcome to IntelliInvest',
      description: 'Get started by creating a goal.',
      icon: 'star',
    });
    notificationId = n1.id;

    await container.notificationRepo.create({
      userId,
      type: 'success',
      title: 'Strategy generated',
      description: 'Your strategy is ready.',
    });

    await container.notificationRepo.create({
      userId,
      type: 'warning',
      title: 'Market volatility alert',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ─── GET /v3/notifications ─────────────────────────────

  it('GET /v3/notifications — returns paginated list', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/notifications',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.notifications.length).toBe(3);
    expect(body.meta.pagination.total).toBe(3);
  });

  it('GET /v3/notifications — empty for user with no notifications', async () => {
    const { token: freshToken } = await registerAndLogin(app, 'no-notif@test.com');
    const res = await app.inject({
      method: 'GET',
      url: '/v3/notifications',
      headers: { authorization: `Bearer ${freshToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.notifications).toEqual([]);
    expect(body.meta.pagination.total).toBe(0);
  });

  // ─── GET /v3/notifications/unread-count ────────────────

  it('GET /v3/notifications/unread-count — returns unread count', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/notifications/unread-count',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.unread_count).toBe(3);
  });

  it('GET /v3/notifications/unread-count — returns 0 for new user', async () => {
    const { token: freshToken } = await registerAndLogin(app, 'unread-zero@test.com');
    const res = await app.inject({
      method: 'GET',
      url: '/v3/notifications/unread-count',
      headers: { authorization: `Bearer ${freshToken}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.unread_count).toBe(0);
  });

  // ─── PATCH /v3/notifications/:id/read ──────────────────

  it('PATCH /v3/notifications/:id/read — marks notification as read', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/v3/notifications/${notificationId}/read`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.notification.read).toBe(true);

    // Unread count should decrease by 1
    const countRes = await app.inject({
      method: 'GET',
      url: '/v3/notifications/unread-count',
      headers: auth(),
    });
    expect(countRes.json().data.unread_count).toBe(2);
  });

  it('PATCH /v3/notifications/:id/read — returns 404 for non-existent', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/notifications/non-existent/read',
      headers: auth(),
    });
    expect(res.statusCode).toBe(404);
  });

  it('PATCH /v3/notifications/:id/read — returns 404 for other user notification', async () => {
    const { token: otherToken } = await registerAndLogin(app, 'other-notif@test.com');
    const res = await app.inject({
      method: 'PATCH',
      url: `/v3/notifications/${notificationId}/read`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── POST /v3/notifications/read-all ───────────────────

  it('POST /v3/notifications/read-all — marks all as read', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/notifications/read-all',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.message).toBe('All notifications marked as read');

    // Verify unread count is now 0
    const countRes = await app.inject({
      method: 'GET',
      url: '/v3/notifications/unread-count',
      headers: auth(),
    });
    expect(countRes.json().data.unread_count).toBe(0);
  });

  // ─── 401 Auth tests ───────────────────────────────────

  describe('401 on all protected endpoints', () => {
    it('GET /v3/notifications — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/notifications' });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/notifications/unread-count — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/notifications/unread-count' });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/notifications/:id/read — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: `/v3/notifications/${notificationId}/read` });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/notifications/read-all — 401 without token', async () => {
      const res = await app.inject({ method: 'POST', url: '/v3/notifications/read-all' });
      expect(res.statusCode).toBe(401);
    });
  });
});
