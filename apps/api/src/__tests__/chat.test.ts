import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Chat module', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token } = await registerAndLogin(app, 'chat@test.com'));
  });
  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  describe('POST /v3/chat', () => {
    it('returns 503 when orchestrator is not configured', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: 'Hello AI' },
      });

      expect(res.statusCode).toBe(503);
      const body = res.json();
      expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('rejects empty message', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects missing message', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: {},
      });

      expect(res.statusCode).toBe(400);
    });

    it('returns 401 without auth', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        payload: { message: 'Hello' },
      });

      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /v3/chat/stream', () => {
    it('returns 503 when orchestrator is not configured', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: { message: 'Hello AI' },
      });

      expect(res.statusCode).toBe(503);
      const body = res.json();
      expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
    });

    it('rejects empty message', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        headers: auth(),
        payload: { message: '   ' },
      });

      expect(res.statusCode).toBe(400);
    });

    it('returns 401 without auth', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat/stream',
        payload: { message: 'Hello' },
      });

      expect(res.statusCode).toBe(401);
    });
  });

  describe('POST /v3/chat — message edge cases', () => {
    it('rejects whitespace-only message', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/chat',
        headers: auth(),
        payload: { message: '   \t\n  ' },
      });

      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /v3/chat/history', () => {
    it('returns empty history stub', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/chat/history',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.messages).toEqual([]);
      expect(body.meta.pagination.total).toBe(0);
    });

    it('returns 401 without auth', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/chat/history',
      });

      expect(res.statusCode).toBe(401);
    });
  });
});
