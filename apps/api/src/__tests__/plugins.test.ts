import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { corsPlugin } from '../plugins/cors.js';
import { auditPlugin } from '../plugins/audit.js';
import { tracePlugin } from '../plugins/trace.js';
import { InProcessEventBus } from '@intellinvest/domain/events';
import type { Env } from '@intellinvest/config';
import type { DomainEvent } from '@intellinvest/domain/events';

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB_DRIVER: 'sqlite',
    SQLITE_PATH: ':memory:',
    AI_PROVIDER: 'anthropic',
    ANTHROPIC_API_KEY: 'sk-test',
    JWT_SECRET: 'a-test-secret-that-is-at-least-32-chars',
    JWT_EXPIRY: '15m',
    REFRESH_TOKEN_EXPIRY: '7d',
    FF_COMMUNITY_ENABLED: false,
    FF_STREAMING_ENABLED: true,
    EVENT_BUS_IMPL: 'in-process',
    LOG_LEVEL: 'info',
    SERVICE_NAME: 'test',
    NODE_ENV: 'development',
    ...overrides,
  } as Env;
}

describe('CORS plugin', () => {
  it('allows request from dev origin in development mode', async () => {
    const app = Fastify({ logger: false });
    await corsPlugin(app, makeEnv({ NODE_ENV: 'development' }));
    app.get('/', async () => ({ ok: true }));
    await app.ready();

    const res = await app.inject({
      method: 'GET',
      url: '/',
      headers: { origin: 'http://localhost:4321' },
    });

    expect(res.headers['access-control-allow-origin']).toBe(
      'http://localhost:4321',
    );
    await app.close();
  });

  it('rejects request from disallowed origin in production mode', async () => {
    const app = Fastify({ logger: false });
    await corsPlugin(app, makeEnv({ NODE_ENV: 'production' }));
    app.get('/', async () => ({ ok: true }));
    await app.ready();

    const res = await app.inject({
      method: 'GET',
      url: '/',
      headers: { origin: 'http://evil-site.com' },
    });

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    await app.close();
  });

  it('allows request from production origin in production mode', async () => {
    const app = Fastify({ logger: false });
    await corsPlugin(app, makeEnv({ NODE_ENV: 'production' }));
    app.get('/', async () => ({ ok: true }));
    await app.ready();

    const res = await app.inject({
      method: 'GET',
      url: '/',
      headers: { origin: 'https://intellinvest.dev' },
    });

    expect(res.headers['access-control-allow-origin']).toBe(
      'https://intellinvest.dev',
    );
    await app.close();
  });
});

describe('audit plugin', () => {
  let app: FastifyInstance;
  let eventBus: InProcessEventBus;
  let captured: DomainEvent[];

  beforeAll(async () => {
    app = Fastify({ logger: false });
    eventBus = new InProcessEventBus();
    captured = [];

    eventBus.subscribe('*', async (event) => {
      captured.push(event);
    });

    await tracePlugin(app);
    await auditPlugin(app, eventBus);

    app.get('/read', async () => ({ ok: true }));
    app.post('/write', async () => ({ ok: true }));
    app.delete('/remove', async () => ({ ok: true }));

    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('does NOT publish audit event for GET requests', async () => {
    captured.length = 0;
    await app.inject({ method: 'GET', url: '/read' });
    expect(captured).toHaveLength(0);
  });

  it('publishes audit event for POST requests', async () => {
    captured.length = 0;
    await app.inject({ method: 'POST', url: '/write' });
    expect(captured).toHaveLength(1);
    expect(captured[0]!.event_type).toBe('audit.api_request');
    expect(captured[0]!.payload).toMatchObject({
      method: 'POST',
      url: '/write',
      statusCode: 200,
    });
  });

  it('publishes audit event for DELETE requests', async () => {
    captured.length = 0;
    await app.inject({ method: 'DELETE', url: '/remove' });
    expect(captured).toHaveLength(1);
    expect(captured[0]!.payload).toMatchObject({ method: 'DELETE' });
  });

  it('uses anonymous actor when no JWT user is present', async () => {
    captured.length = 0;
    await app.inject({ method: 'POST', url: '/write' });
    expect(captured[0]!.actor_id).toBe('anonymous');
    expect(captured[0]!.actor_type).toBe('system');
  });
});
