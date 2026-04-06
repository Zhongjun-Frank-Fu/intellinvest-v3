import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';
import type { Container } from '../container.js';

describe('Conversation module', () => {
  let app: FastifyInstance;
  let container: Container;
  let token: string;
  let userId: string;
  let conversationId: string;

  beforeAll(async () => {
    ({ app, container } = await createFullTestApp());
    const result = await registerAndLogin(app, 'conversation@test.com');
    token = result.token;
    userId = result.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ─── POST /v3/conversations ────────────────────────────

  it('POST /v3/conversations — creates a conversation with title', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/conversations',
      headers: auth(),
      payload: { title: 'My Investment Chat' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.title).toBe('My Investment Chat');
    expect(body.data.user_id).toBe(userId);
    conversationId = body.data.id;
  });

  it('POST /v3/conversations — creates with default title when omitted', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/conversations',
      headers: auth(),
      payload: {},
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.title).toBe('New Conversation');
  });

  it('POST /v3/conversations — creates with context', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/conversations',
      headers: auth(),
      payload: { title: 'Strategy Discussion', context: 'strategy' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.context).toBe('strategy');
  });

  // ─── GET /v3/conversations ─────────────────────────────

  it('GET /v3/conversations — lists user conversations (paginated)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/conversations',
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.conversations.length).toBeGreaterThanOrEqual(3);
    expect(body.meta.pagination.total).toBeGreaterThanOrEqual(3);
  });

  it('GET /v3/conversations — empty for new user', async () => {
    const { token: freshToken } = await registerAndLogin(app, 'no-conv@test.com');
    const res = await app.inject({
      method: 'GET',
      url: '/v3/conversations',
      headers: { authorization: `Bearer ${freshToken}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.conversations).toEqual([]);
    expect(res.json().meta.pagination.total).toBe(0);
  });

  // ─── GET /v3/conversations/:id ─────────────────────────

  it('GET /v3/conversations/:id — returns single conversation', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/conversations/${conversationId}`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.id).toBe(conversationId);
    expect(res.json().data.title).toBe('My Investment Chat');
  });

  it('GET /v3/conversations/:id — returns 404 for non-existent', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/conversations/non-existent',
      headers: auth(),
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── GET /v3/conversations/:id/messages ────────────────

  it('GET /v3/conversations/:id/messages — returns empty messages initially', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/v3/conversations/${conversationId}/messages`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data).toEqual([]);
    expect(body.meta.pagination.total).toBe(0);
  });

  it('GET /v3/conversations/:id/messages — returns messages after adding via repo', async () => {
    // Add messages directly via repo
    await container.conversationRepo.addMessage({
      conversationId,
      role: 'user',
      content: 'How should I invest?',
    });
    await container.conversationRepo.addMessage({
      conversationId,
      role: 'assistant',
      content: 'Consider diversifying your portfolio.',
    });

    const res = await app.inject({
      method: 'GET',
      url: `/v3/conversations/${conversationId}/messages`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.length).toBe(2);
    expect(body.data[0].role).toBe('user');
    expect(body.data[0].content).toBe('How should I invest?');
    expect(body.data[1].role).toBe('assistant');
    expect(body.meta.pagination.total).toBe(2);
  });

  it('GET /v3/conversations/:id/messages — returns 404 for non-existent conversation', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/conversations/non-existent/messages',
      headers: auth(),
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── PATCH /v3/conversations/:id ───────────────────────

  it('PATCH /v3/conversations/:id — updates title', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: `/v3/conversations/${conversationId}`,
      headers: auth(),
      payload: { title: 'Renamed Chat' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.title).toBe('Renamed Chat');
  });

  it('PATCH /v3/conversations/:id — archives conversation', async () => {
    // Create a conversation to archive
    const createRes = await app.inject({
      method: 'POST',
      url: '/v3/conversations',
      headers: auth(),
      payload: { title: 'To Be Archived' },
    });
    const archiveId = createRes.json().data.id;

    const res = await app.inject({
      method: 'PATCH',
      url: `/v3/conversations/${archiveId}`,
      headers: auth(),
      payload: { status: 'archived' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.status).toBe('archived');
  });

  it('PATCH /v3/conversations/:id — returns 404 for non-existent', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/v3/conversations/non-existent',
      headers: auth(),
      payload: { title: 'Nope' },
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── DELETE /v3/conversations/:id ──────────────────────

  it('DELETE /v3/conversations/:id — deletes conversation', async () => {
    // Create a conversation to delete
    const createRes = await app.inject({
      method: 'POST',
      url: '/v3/conversations',
      headers: auth(),
      payload: { title: 'Delete Me' },
    });
    const deleteId = createRes.json().data.id;

    const res = await app.inject({
      method: 'DELETE',
      url: `/v3/conversations/${deleteId}`,
      headers: auth(),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.deleted).toBe(true);

    // Verify it is gone
    const getRes = await app.inject({
      method: 'GET',
      url: `/v3/conversations/${deleteId}`,
      headers: auth(),
    });
    expect(getRes.statusCode).toBe(404);
  });

  it('DELETE /v3/conversations/:id — returns 404 for non-existent', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/v3/conversations/non-existent',
      headers: auth(),
    });
    expect(res.statusCode).toBe(404);
  });

  // ─── Cross-user isolation ─────────────────────────────

  describe('Cross-user isolation', () => {
    let otherToken: string;

    beforeAll(async () => {
      ({ token: otherToken } = await registerAndLogin(app, 'other-conv@test.com'));
    });

    it('other user cannot GET conversation', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/conversations/${conversationId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot GET messages', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/conversations/${conversationId}/messages`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot PATCH conversation', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/conversations/${conversationId}`,
        headers: { authorization: `Bearer ${otherToken}` },
        payload: { title: 'Hijacked' },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot DELETE conversation', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/conversations/${conversationId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  // ─── 401 Auth tests ───────────────────────────────────

  describe('401 on all protected endpoints', () => {
    it('POST /v3/conversations — 401 without token', async () => {
      const res = await app.inject({ method: 'POST', url: '/v3/conversations', payload: { title: 'No Auth' } });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/conversations — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/conversations' });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/conversations/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: `/v3/conversations/${conversationId}` });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/conversations/:id/messages — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: `/v3/conversations/${conversationId}/messages` });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/conversations/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: `/v3/conversations/${conversationId}`, payload: { title: 'x' } });
      expect(res.statusCode).toBe(401);
    });

    it('DELETE /v3/conversations/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'DELETE', url: `/v3/conversations/${conversationId}` });
      expect(res.statusCode).toBe(401);
    });
  });
});
