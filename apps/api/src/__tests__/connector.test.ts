import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Connector module', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    ({ app } = await createFullTestApp());
    ({ token } = await registerAndLogin(app, 'connector@test.com'));
  });

  afterAll(async () => {
    await app.close();
  });

  const auth = () => ({ authorization: `Bearer ${token}` });

  // ═══════════ Auth Tests ═══════════

  describe('Auth enforcement', () => {
    it('GET /v3/connectors — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/connectors' });
      expect(res.statusCode).toBe(401);
    });

    it('POST /v3/connectors/register — 401 without token', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        payload: {
          connector_type: 'broker',
          provider_name: 'alpaca',
          credentials_ref: 'vault://alpaca/key',
        },
      });
      expect(res.statusCode).toBe(401);
    });

    it('GET /v3/connectors/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'GET', url: '/v3/connectors/some-id' });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/connectors/:id/connect — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: '/v3/connectors/some-id/connect' });
      expect(res.statusCode).toBe(401);
    });

    it('PATCH /v3/connectors/:id/disconnect — 401 without token', async () => {
      const res = await app.inject({ method: 'PATCH', url: '/v3/connectors/some-id/disconnect' });
      expect(res.statusCode).toBe(401);
    });

    it('DELETE /v3/connectors/:id — 401 without token', async () => {
      const res = await app.inject({ method: 'DELETE', url: '/v3/connectors/some-id' });
      expect(res.statusCode).toBe(401);
    });
  });

  // ═══════════ Registration ═══════════

  describe('POST /v3/connectors/register', () => {
    it('registers a broker connector', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: 'alpaca',
          credentials_ref: 'vault://alpaca/key-1',
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.connector).toBeDefined();
      expect(body.data.connector.providerName).toBe('alpaca');
    });

    it('registers an email connector', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'email',
          provider_name: 'gmail',
          credentials_ref: 'vault://gmail/oauth',
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.connector).toBeDefined();
    });

    it('registers a messaging connector with metadata', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'messaging',
          provider_name: 'slack',
          credentials_ref: 'vault://slack/token',
          metadata: { channel: '#alerts' },
        },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
    });

    it('rejects invalid connector_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'invalid',
          provider_name: 'test',
          credentials_ref: 'vault://test',
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('rejects missing provider_name', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          credentials_ref: 'vault://test',
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('rejects missing credentials_ref', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: 'test',
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('rejects empty provider_name', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: '',
          credentials_ref: 'vault://test',
        },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  // ═══════════ List & Detail ═══════════

  describe('GET /v3/connectors', () => {
    it('lists user connectors', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/connectors',
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.connectors).toBeDefined();
      expect(Array.isArray(body.data.connectors)).toBe(true);
      expect(body.data.connectors.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('GET /v3/connectors/:id', () => {
    let connectorId: string;

    beforeAll(async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: 'detail-test',
          credentials_ref: 'vault://detail/key',
        },
      });
      connectorId = createRes.json().data.connector.id;
    });

    it('returns connector detail', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/connectors/${connectorId}`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.connector.id).toBe(connectorId);
      expect(body.data.connector.providerName).toBe('detail-test');
    });

    it('returns 404 for non-existent connector', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v3/connectors/non-existent-id',
        headers: auth(),
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ═══════════ Connect / Disconnect ═══════════

  describe('PATCH /v3/connectors/:id/connect', () => {
    let connectorId: string;

    beforeAll(async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: 'connect-test',
          credentials_ref: 'vault://connect/key',
        },
      });
      connectorId = createRes.json().data.connector.id;
    });

    it('marks connector as connected', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/connectors/${connectorId}/connect`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.connector.status).toBe('connected');
    });

    it('returns 404 for non-existent connector', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/connectors/non-existent-id/connect',
        headers: auth(),
      });

      expect(res.statusCode).toBe(404);
    });
  });

  describe('PATCH /v3/connectors/:id/disconnect', () => {
    let connectorId: string;

    beforeAll(async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: 'disconnect-test',
          credentials_ref: 'vault://disconnect/key',
        },
      });
      connectorId = createRes.json().data.connector.id;

      // Connect first
      await app.inject({
        method: 'PATCH',
        url: `/v3/connectors/${connectorId}/connect`,
        headers: auth(),
      });
    });

    it('marks connector as disconnected', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/connectors/${connectorId}/disconnect`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.connector.status).toBe('disconnected');
    });

    it('returns 404 for non-existent connector', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v3/connectors/non-existent-id/disconnect',
        headers: auth(),
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ═══════════ Delete ═══════════

  describe('DELETE /v3/connectors/:id', () => {
    it('removes a connector', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: 'delete-test',
          credentials_ref: 'vault://delete/key',
        },
      });
      const connectorId = createRes.json().data.connector.id;

      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/connectors/${connectorId}`,
        headers: auth(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.message).toBe('Connector removed');

      // Verify it's gone
      const getRes = await app.inject({
        method: 'GET',
        url: `/v3/connectors/${connectorId}`,
        headers: auth(),
      });
      expect(getRes.statusCode).toBe(404);
    });

    it('returns 404 for non-existent connector', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/v3/connectors/non-existent-id',
        headers: auth(),
      });

      expect(res.statusCode).toBe(404);
    });
  });

  // ═══════════ Cross-user Isolation ═══════════

  describe('Cross-user isolation', () => {
    let otherToken: string;
    let connectorId: string;

    beforeAll(async () => {
      ({ token: otherToken } = await registerAndLogin(app, 'connector-other@test.com'));

      const createRes = await app.inject({
        method: 'POST',
        url: '/v3/connectors/register',
        headers: auth(),
        payload: {
          connector_type: 'broker',
          provider_name: 'isolation-test',
          credentials_ref: 'vault://isolation/key',
        },
      });
      connectorId = createRes.json().data.connector.id;
    });

    it('other user cannot GET connector', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/v3/connectors/${connectorId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot connect connector', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/connectors/${connectorId}/connect`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot disconnect connector', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/v3/connectors/${connectorId}/disconnect`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });

    it('other user cannot delete connector', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/v3/connectors/${connectorId}`,
        headers: { authorization: `Bearer ${otherToken}` },
      });
      expect(res.statusCode).toBe(404);
    });
  });
});
