import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { authPlugin } from '../plugins/auth.js';
import { tracePlugin } from '../plugins/trace.js';
import { sensiblePlugin } from '../plugins/sensible.js';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

async function createAuthTestApp() {
  const app = Fastify({ logger: false });

  await sensiblePlugin(app);
  await tracePlugin(app);
  await authPlugin(app, JWT_SECRET);

  // Public route
  app.get('/public', async () => ({ ok: true }));

  // Protected route using authenticate decorator
  app.get(
    '/protected',
    { onRequest: [app.authenticate] },
    async (request) => ({
      ok: true,
      user: request.user,
    }),
  );

  await app.ready();
  return app;
}

describe('auth plugin', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await createAuthTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows access to public routes without token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/public',
    });
    expect(res.statusCode).toBe(200);
  });

  it('returns 401 when protected route is accessed without token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/protected',
    });
    expect(res.statusCode).toBe(401);
  });

  it('returns 401 when token is invalid', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: 'Bearer invalid-jwt-token' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('allows access with a valid JWT', async () => {
    const token = app.jwt.sign({ sub: 'user-123', role: 'user' });
    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.user.sub).toBe('user-123');
    expect(body.user.role).toBe('user');
  });

  it('provides jwt.sign on the app instance', () => {
    expect(typeof app.jwt.sign).toBe('function');
  });
});
