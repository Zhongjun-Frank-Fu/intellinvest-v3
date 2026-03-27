import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Identity module', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
  });
  afterAll(async () => {
    await app.close();
  });

  describe('POST /v3/identity/register', () => {
    it('registers a new user and returns JWT', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'new@example.com',
          password: 'securepass123',
          display_name: 'New User',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.user.email).toBe('new@example.com');
      expect(body.data.user.displayName).toBe('New User');
      expect(body.data.token).toBeDefined();
      // password hash should NOT be in response
      expect(body.data.user.passwordHash).toBeUndefined();
      expect(body.data.user.password_hash).toBeUndefined();
    });

    it('rejects duplicate email', async () => {
      await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'dupe@example.com',
          password: 'securepass123',
          display_name: 'First',
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'dupe@example.com',
          password: 'securepass123',
          display_name: 'Second',
        },
      });

      expect(res.statusCode).toBe(409);
      const body = res.json();
      expect(body.success).toBe(false);
      expect(body.error.code).toBe('EMAIL_EXISTS');
    });

    it('rejects missing fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: { email: 'nopass@example.com' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects invalid email format', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'not-an-email',
          password: 'securepass123',
          display_name: 'Bad Email',
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects short password', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'short@example.com',
          password: '123',
          display_name: 'Short',
        },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('POST /v3/identity/login', () => {
    it('logs in with valid credentials', async () => {
      // Register first
      await app.inject({
        method: 'POST',
        url: '/v3/identity/register',
        payload: {
          email: 'login@example.com',
          password: 'securepass123',
          display_name: 'Login User',
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: 'login@example.com', password: 'securepass123' },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.token).toBeDefined();
      expect(body.data.user.email).toBe('login@example.com');
    });

    it('rejects invalid password', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: 'login@example.com', password: 'wrongpassword' },
      });
      expect(res.statusCode).toBe(401);
      expect(res.json().success).toBe(false);
    });

    it('rejects non-existent email', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: 'noexist@example.com', password: 'password123' },
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejects missing fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: 'login@example.com' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('GET /v3/identity/me', () => {
    it('returns current user profile with valid JWT', async () => {
      const { token } = await registerAndLogin(app, 'me@example.com');

      const res = await app.inject({
        method: 'GET',
        url: '/v3/identity/me',
        headers: { authorization: `Bearer ${token}` },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.user.email).toBe('me@example.com');
    });

    it('returns 401 without token', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/identity/me',
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('PATCH /v3/identity/me', () => {
    it('updates user profile', async () => {
      const { token } = await registerAndLogin(app, 'patch@example.com');

      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/identity/me',
        headers: { authorization: `Bearer ${token}` },
        payload: { display_name: 'Updated Name' },
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().data.user.displayName).toBe('Updated Name');
    });

    it('rejects empty update', async () => {
      const { token } = await registerAndLogin(app, 'empty@example.com');

      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/identity/me',
        headers: { authorization: `Bearer ${token}` },
        payload: {},
      });
      expect(res.statusCode).toBe(400);
    });

    it('returns 401 without token', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/identity/me',
        payload: { display_name: 'Hacker' },
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejects invalid onboarding_status', async () => {
      const { token } = await registerAndLogin(app, 'badstatus@example.com');

      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/identity/me',
        headers: { authorization: `Bearer ${token}` },
        payload: { onboarding_status: 'hacked' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('accepts valid onboarding_status', async () => {
      const { token } = await registerAndLogin(app, 'goodstatus@example.com');

      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/identity/me',
        headers: { authorization: `Bearer ${token}` },
        payload: { onboarding_status: 'in_progress' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.user.onboardingStatus).toBe('in_progress');
    });
  });

  describe('PATCH /v3/identity/me — simultaneous updates', () => {
    it('updates display_name and onboarding_status together', async () => {
      const { token } = await registerAndLogin(app, 'both@example.com');

      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/identity/me',
        headers: { authorization: `Bearer ${token}` },
        payload: { display_name: 'Both Updated', onboarding_status: 'completed' },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().data.user.displayName).toBe('Both Updated');
      expect(res.json().data.user.onboardingStatus).toBe('completed');
    });
  });

  describe('POST /v3/identity/login — empty strings', () => {
    it('rejects empty email string', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: '', password: 'password123' },
      });
      expect(res.statusCode).toBe(400);
    });

    it('rejects empty password string', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/identity/login',
        payload: { email: 'login@example.com', password: '' },
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('response envelope', () => {
    it('includes trace_id and timestamp in meta', async () => {
      const { token } = await registerAndLogin(app, 'meta@example.com');

      const res = await app.inject({
        method: 'GET',
        url: '/v3/identity/me',
        headers: { authorization: `Bearer ${token}` },
      });

      const body = res.json();
      expect(body.meta.trace_id).toBeDefined();
      expect(body.meta.timestamp).toBeDefined();
    });
  });
});
