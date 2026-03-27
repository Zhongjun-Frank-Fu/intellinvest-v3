import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { healthModule } from '../modules/health/index.js';
import { tracePlugin } from '../plugins/trace.js';

/**
 * Lightweight test app that only registers the plugins needed for testing.
 * Full container requires env vars (JWT_SECRET, ANTHROPIC_API_KEY) —
 * we avoid that here by testing modules in isolation.
 */
async function createTestApp() {
  const app = Fastify({ logger: false });

  // Minimal plugins for testing
  await tracePlugin(app);

  // Register health module directly
  await app.register(
    async (scoped) =>
      healthModule.register(scoped, {} as Parameters<typeof healthModule.register>[1]),
    { prefix: '/v3/health' },
  );

  await app.ready();
  return app;
}

describe('API Server', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /v3/health', () => {
    it('returns 200 with status ok', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/health',
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.status).toBe('ok');
      expect(typeof body.data.version).toBe('string');
      expect(body.data.version).toMatch(/^\d+\.\d+\.\d+/);
      expect(body.data.timestamp).toBeDefined();
      expect(body.meta.trace_id).toBeDefined();
    });
  });

  describe('trace-id propagation', () => {
    it('generates trace-id when not provided', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/health',
      });

      expect(res.headers['x-trace-id']).toBeDefined();
      expect(typeof res.headers['x-trace-id']).toBe('string');
    });

    it('echoes back provided trace-id', async () => {
      const traceId = 'test-trace-id-12345';
      const res = await app.inject({
        method: 'GET',
        url: '/v3/health',
        headers: { 'x-trace-id': traceId },
      });

      expect(res.headers['x-trace-id']).toBe(traceId);
    });
  });

  describe('404 handling', () => {
    it('returns 404 for unknown routes', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/nonexistent',
      });

      expect(res.statusCode).toBe(404);
    });
  });
});
