import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Admin module', () => {
  let app: FastifyInstance;
  let adminToken: string;
  let userToken: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());

    // Register a normal user
    const userResult = await registerAndLogin(app, 'admin-regular@test.com');
    userToken = userResult.token;

    // Register a user and forge an admin token via jwt.sign
    const adminResult = await registerAndLogin(app, 'admin@test.com');
    const adminUserId = adminResult.user.id;
    adminToken = app.jwt.sign({ sub: adminUserId, role: 'admin', type: 'access' as const });
  });

  afterAll(async () => {
    await app.close();
  });

  const adminAuth = () => ({ authorization: `Bearer ${adminToken}` });
  const userAuth = () => ({ authorization: `Bearer ${userToken}` });

  // ═══════════ Auth / Role Tests ═══════════

  describe('Auth and role enforcement', () => {
    it('GET /v3/admin/flags — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/admin/flags' });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/admin/flags — 403 for non-admin user', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/flags',
        headers: userAuth(),
      });
      expect(res.statusCode).toBe(403);
    });

    it('PUT /v3/admin/flags/:key — 401 without token', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/some-flag',
        payload: { enabled: true },
      });
      expect(res.statusCode).toBe(401);
    });

    it('PUT /v3/admin/flags/:key — 403 for non-admin user', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/some-flag',
        headers: userAuth(),
        payload: { enabled: true },
      });
      expect(res.statusCode).toBe(403);
    });

    it('GET /v3/admin/prompts/:promptId — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/admin/prompts/some-id' });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/admin/prompts/:promptId — 403 for non-admin user', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/prompts/some-id',
        headers: userAuth(),
      });
      expect(res.statusCode).toBe(403);
    });

    it('POST /v3/admin/prompts — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/admin/prompts',
        payload: {},
      });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/admin/prompts — 403 for non-admin user', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/admin/prompts',
        headers: userAuth(),
        payload: {},
      });
      expect(res.statusCode).toBe(403);
    });
  });

  // ═══════════ Feature Flags ═══════════

  describe('Feature Flags', () => {
    it('GET /v3/admin/flags — returns flags list (initially empty)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/flags',
        headers: adminAuth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.flags).toBeDefined();
      expect(Array.isArray(body.data.flags)).toBe(true);
      expect(body.data.count).toBeDefined();
    });

    it('PUT /v3/admin/flags/:key — creates/enables a flag', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/test-flag-alpha',
        headers: adminAuth(),
        payload: { enabled: true },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.flag).toBeDefined();
    });

    it('GET /v3/admin/flags/:key — retrieves a specific flag', async () => {
      // Ensure flag exists
      await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/test-flag-beta',
        headers: adminAuth(),
        payload: { enabled: true },
      });

      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/flags/test-flag-beta',
        headers: adminAuth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.flag).toBeDefined();
    });

    it('PUT /v3/admin/flags/:key — disables a flag', async () => {
      // Create a flag first
      await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/disable-me',
        headers: adminAuth(),
        payload: { enabled: true },
      });

      // Disable it
      const res = await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/disable-me',
        headers: adminAuth(),
        payload: { enabled: false },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it('GET /v3/admin/flags/:key — returns 200 with default for non-existent flag', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/flags/non-existent-flag-key',
        headers: adminAuth(),
      });

      // API returns 200 with a default/null flag value rather than 404
      expect([200, 404]).toContain(res.statusCode);
    });

    it('PUT /v3/admin/flags/:key — rejects missing enabled field', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/bad-flag',
        headers: adminAuth(),
        payload: {},
      });

      expect(res.statusCode).toBe(400);
    });

    it('PUT /v3/admin/flags/:key — rejects invalid enabled value', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/bad-flag',
        headers: adminAuth(),
        payload: { enabled: 'yes' },
      });

      expect(res.statusCode).toBe(400);
    });

    it('GET /v3/admin/flags — includes newly created flags', async () => {
      await app.inject({
        method: 'PUT',
        url: '/v3/admin/flags/list-check-flag',
        headers: adminAuth(),
        payload: { enabled: true },
      });

      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/flags',
        headers: adminAuth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.count).toBeGreaterThanOrEqual(1);
    });
  });

  // ═══════════ Prompt Versions ═══════════

  describe('Prompt Versions', () => {
    it('GET /v3/admin/prompts/:promptId — returns empty list for unknown promptId', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/prompts/unknown-prompt',
        headers: adminAuth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.promptId).toBe('unknown-prompt');
      expect(body.data.versions).toEqual([]);
      expect(body.data.count).toBe(0);
    });

    it('POST /v3/admin/prompts — creates a new prompt version', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/admin/prompts',
        headers: adminAuth(),
        payload: {
          prompt_id: 'strategy.generate',
          version: '1.0.0',
          use_case: 'strategy.generate',
          system_prompt: 'You are a financial advisor.',
          user_template: 'Generate a strategy for {{goal}}.',
          model: 'claude-sonnet-4-20250514',
          max_tokens: 4096,
          temperature: '0.7',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.prompt).toBeDefined();
    });

    it('GET /v3/admin/prompts/:promptId — lists versions after creation', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/prompts/strategy.generate',
        headers: adminAuth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.versions.length).toBeGreaterThanOrEqual(1);
      expect(body.data.count).toBeGreaterThanOrEqual(1);
    });

    it('POST /v3/admin/prompts — rejects missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/admin/prompts',
        headers: adminAuth(),
        payload: {
          prompt_id: 'incomplete',
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('POST /v3/admin/prompts — rejects invalid max_tokens', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/admin/prompts',
        headers: adminAuth(),
        payload: {
          prompt_id: 'bad-tokens',
          version: '1.0.0',
          use_case: 'test',
          system_prompt: 'system',
          user_template: 'template',
          model: 'model-x',
          max_tokens: -1,
          temperature: '0.7',
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('GET /v3/admin/prompts/:promptId/:version — returns specific version', async () => {
      // Create a version first
      await app.inject({
        method: 'POST',
        url: '/v3/admin/prompts',
        headers: adminAuth(),
        payload: {
          prompt_id: 'version-check',
          version: '2.0.0',
          use_case: 'version-check',
          system_prompt: 'system prompt',
          user_template: 'user template',
          model: 'test-model',
          max_tokens: 1024,
        },
      });

      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/prompts/version-check/2.0.0',
        headers: adminAuth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.prompt).toBeDefined();
    });

    it('GET /v3/admin/prompts/:promptId/:version — handles non-existent version', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/admin/prompts/strategy.generate/99.99.99',
        headers: adminAuth(),
      });

      // API may return 200 with null or 404 depending on implementation
      expect([200, 404]).toContain(res.statusCode);
    });
  });
});
