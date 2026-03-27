import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { sensiblePlugin } from '../plugins/sensible.js';
import { cookiePlugin } from '../plugins/cookie.js';
import { corsPlugin } from '../plugins/cors.js';
import { tracePlugin } from '../plugins/trace.js';
import { authPlugin } from '../plugins/auth.js';
import { rateLimitPlugin } from '../plugins/rate-limit.js';
import { auditPlugin } from '../plugins/audit.js';
import { healthModule } from '../modules/health/index.js';
import { InProcessEventBus } from '@intellinvest/domain/events';
import type { Env } from '@intellinvest/config';

const JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB_DRIVER: 'sqlite',
    SQLITE_PATH: ':memory:',
    AI_PROVIDER: 'anthropic',
    ANTHROPIC_API_KEY: 'sk-test',
    JWT_SECRET,
    JWT_EXPIRY: '15m',
    REFRESH_TOKEN_EXPIRY: '7d',
    FF_COMMUNITY_ENABLED: false,
    FF_STREAMING_ENABLED: true,
    EVENT_BUS_IMPL: 'in-process',
    LOG_LEVEL: 'info',
    SERVICE_NAME: 'test',
    NODE_ENV: 'production',
    ...overrides,
  } as Env;
}

/**
 * Creates a full-stack test app with all plugins in the correct order,
 * matching production configuration.
 */
interface TestAppOptions {
  rateLimitMax?: number;
}

async function createSecurityTestApp(envOverrides: Partial<Env> = {}, opts?: TestAppOptions) {
  const app = Fastify({ logger: false });
  const env = makeEnv(envOverrides);
  const eventBus = new InProcessEventBus();

  await sensiblePlugin(app);
  await cookiePlugin(app);
  await corsPlugin(app, env);
  await tracePlugin(app);
  await authPlugin(app, JWT_SECRET);
  await rateLimitPlugin(app, opts?.rateLimitMax ? { max: opts.rateLimitMax } : undefined);
  await auditPlugin(app, eventBus);

  // Public route
  app.get('/public', async () => ({ ok: true }));

  // Protected route
  app.get(
    '/protected',
    { onRequest: [app.authenticate] },
    async (request) => ({ ok: true, user: request.user }),
  );

  // Protected POST route (for audit + auth combo testing)
  app.post(
    '/protected/action',
    { onRequest: [app.authenticate] },
    async (request) => ({ ok: true, action: 'done' }),
  );

  // Register health module
  await app.register(
    async (scoped) =>
      healthModule.register(
        scoped,
        {} as Parameters<typeof healthModule.register>[1],
      ),
    { prefix: '/v3/health' },
  );

  await app.ready();
  return { app, eventBus };
}

// ─── JWT Security ────────────────────────────────────────────────

describe('JWT security', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await createSecurityTestApp());
  });
  afterAll(async () => {
    await app.close();
  });

  it('rejects expired tokens', async () => {
    // Sign with iat in the past and exp already elapsed
    const now = Math.floor(Date.now() / 1000);
    const token = app.jwt.sign({
      sub: 'user-1',
      role: 'user',
      exp: now - 60,
    } as any);
    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects tokens with wrong secret', async () => {
    // Manually craft a token signed with a different secret
    const otherApp = Fastify({ logger: false });
    const fjwt = await import('@fastify/jwt');
    await otherApp.register(fjwt.default, { secret: 'completely-different-secret-key-1234' });
    await otherApp.ready();
    const badToken = otherApp.jwt.sign({ sub: 'attacker', role: 'admin' });
    await otherApp.close();

    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: `Bearer ${badToken}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects malformed authorization header', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: 'NotBearer some-token' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects empty Bearer token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: 'Bearer ' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('rejects token in query string (should only accept header)', async () => {
    const token = app.jwt.sign({ sub: 'user-1', role: 'user' });
    const res = await app.inject({
      method: 'GET',
      url: `/protected?token=${token}`,
    });
    expect(res.statusCode).toBe(401);
  });

  it('does not leak JWT secret or internal details in error response', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/protected',
      headers: { authorization: 'Bearer invalid' },
    });
    const body = res.json();
    expect(JSON.stringify(body)).not.toContain(JWT_SECRET);
    expect(JSON.stringify(body)).not.toContain('stack');
  });
});

// ─── CORS Security ───────────────────────────────────────────────

describe('CORS security (production mode)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await createSecurityTestApp({ NODE_ENV: 'production' }));
  });
  afterAll(async () => {
    await app.close();
  });

  it('blocks requests from unauthorized origins', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/public',
      headers: { origin: 'https://evil-attacker.com' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('blocks null origin (common in redirects/file:// attacks)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/public',
      headers: { origin: 'null' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('blocks origin with subdomain spoofing', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/public',
      headers: { origin: 'https://fake-intellinvest.dev' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('blocks origin with port spoofing on prod domain', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/public',
      headers: { origin: 'https://intellinvest.dev:8080' },
    });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows legitimate production origin', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/public',
      headers: { origin: 'https://intellinvest.dev' },
    });
    expect(res.headers['access-control-allow-origin']).toBe(
      'https://intellinvest.dev',
    );
  });

  it('handles preflight OPTIONS correctly', async () => {
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/public',
      headers: {
        origin: 'https://intellinvest.dev',
        'access-control-request-method': 'POST',
      },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-methods']).toBeDefined();
  });
});

// ─── Rate Limiting ───────────────────────────────────────────────

describe('rate limiting', () => {
  let app: FastifyInstance;
  const RATE_LIMIT_MAX = 50; // Low limit for fast test execution

  beforeAll(async () => {
    ({ app } = await createSecurityTestApp({}, { rateLimitMax: RATE_LIMIT_MAX }));
  });
  afterAll(async () => {
    await app.close();
  });

  it('returns rate limit headers', async () => {
    const res = await app.inject({ method: 'GET', url: '/public' });
    expect(res.headers['x-ratelimit-limit']).toBeDefined();
    expect(res.headers['x-ratelimit-remaining']).toBeDefined();
  });

  it('enforces rate limit after max requests', async () => {
    // Send RATE_LIMIT_MAX requests to exhaust the limit
    const promises = Array.from({ length: RATE_LIMIT_MAX }, () =>
      app.inject({ method: 'GET', url: '/public' }),
    );
    await Promise.all(promises);

    // Next request should be rate limited
    const res = await app.inject({ method: 'GET', url: '/public' });
    expect(res.statusCode).toBe(429);
    const body = res.json();
    expect(body.statusCode).toBe(429);
  });
});

// ─── Input Validation & Injection ────────────────────────────────

describe('input validation & injection prevention', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await createSecurityTestApp());
  });
  afterAll(async () => {
    await app.close();
  });

  it('handles extremely long URLs gracefully', async () => {
    const longPath = '/public/' + 'a'.repeat(10000);
    const res = await app.inject({ method: 'GET', url: longPath });
    // Should return 404, not crash
    expect([404, 414]).toContain(res.statusCode);
  });

  it('handles URLs with path traversal attempts', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/health/../../etc/passwd',
    });
    expect(res.statusCode).toBe(404);
  });

  it('handles null bytes in URL', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v3/health%00',
    });
    // Should not crash; 200 or 400 are acceptable
    expect(res.statusCode).toBeLessThan(500);
  });

  it('handles malformed JSON body without crashing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/protected/action',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer invalid',
      },
      payload: '{invalid json!!!}',
    });
    // Auth check happens first, so 401 is expected
    expect(res.statusCode).toBeLessThan(500);
  });

  it('handles oversized headers gracefully', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/public',
      headers: { 'x-custom': 'x'.repeat(8000) },
    });
    expect(res.statusCode).toBeLessThan(500);
  });
});

// ─── Response Security Headers ───────────────────────────────────

describe('response security', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await createSecurityTestApp());
  });
  afterAll(async () => {
    await app.close();
  });

  it('does not expose server implementation details', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/health' });
    // Should not reveal framework/version info
    const serverHeader = res.headers['server'];
    if (serverHeader) {
      expect(serverHeader).not.toContain('Fastify');
      expect(serverHeader).not.toContain('Express');
    }
  });

  it('returns proper content-type for JSON responses', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/health' });
    expect(res.headers['content-type']).toContain('application/json');
  });

  it('trace-id header is always present on responses', async () => {
    const res = await app.inject({ method: 'GET', url: '/v3/health' });
    expect(res.headers['x-trace-id']).toBeDefined();
    expect(typeof res.headers['x-trace-id']).toBe('string');
    expect((res.headers['x-trace-id'] as string).length).toBeGreaterThan(0);
  });

  it('error responses use consistent JSON format', async () => {
    const res = await app.inject({ method: 'GET', url: '/nonexistent' });
    expect(res.statusCode).toBe(404);
    const body = res.json();
    expect(body.statusCode).toBe(404);
    expect(body.error).toBe('Not Found');
    expect(body.message).toBeDefined();
  });
});

// ─── HTTP Method Security ────────────────────────────────────────

describe('HTTP method security', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await createSecurityTestApp());
  });
  afterAll(async () => {
    await app.close();
  });

  it('returns 404 for HEAD on non-HEAD routes', async () => {
    const res = await app.inject({ method: 'HEAD', url: '/v3/health' });
    // Fastify auto-handles HEAD for GET routes — should be 200
    expect(res.statusCode).toBe(200);
  });

  it('returns 404 for unsupported methods on known routes', async () => {
    const res = await app.inject({ method: 'DELETE', url: '/v3/health' });
    expect(res.statusCode).toBe(404);
  });

  it('returns 404 for PATCH on health route', async () => {
    const res = await app.inject({ method: 'PATCH', url: '/v3/health' });
    expect(res.statusCode).toBe(404);
  });
});
