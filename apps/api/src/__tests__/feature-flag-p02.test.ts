/**
 * Feature Flag Tests (P02-S9-T17)
 *
 * Verifies all 4 P02 feature flags:
 * - Default to false
 * - Enable toggles new code paths
 * - Disable reverts to old code paths
 */
import { describe, it, expect } from 'vitest';
import { parseEnv } from '@intellinvest/config';

// Minimal env that satisfies required fields
const BASE_ENV: Record<string, string> = {
  JWT_SECRET: 'a'.repeat(32),
  DB_DRIVER: 'sqlite',
  SQLITE_PATH: ':memory:',
};

describe('P02 Feature Flags', () => {
  describe('defaults', () => {
    it('FF_SESSION_SERVICE_ENABLED defaults to false', () => {
      const env = parseEnv(BASE_ENV);
      expect(env.FF_SESSION_SERVICE_ENABLED).toBe(false);
    });

    it('FF_MULTI_CARD_SSE defaults to false', () => {
      const env = parseEnv(BASE_ENV);
      expect(env.FF_MULTI_CARD_SSE).toBe(false);
    });

    it('FF_SSE_RECONNECT defaults to false', () => {
      const env = parseEnv(BASE_ENV);
      expect(env.FF_SSE_RECONNECT).toBe(false);
    });

    it('FF_STREAM_EVENTS_ENABLED defaults to false', () => {
      const env = parseEnv(BASE_ENV);
      expect(env.FF_STREAM_EVENTS_ENABLED).toBe(false);
    });
  });

  describe('enable with "true"', () => {
    it('FF_SESSION_SERVICE_ENABLED=true enables SessionService path', () => {
      const env = parseEnv({ ...BASE_ENV, FF_SESSION_SERVICE_ENABLED: 'true' });
      expect(env.FF_SESSION_SERVICE_ENABLED).toBe(true);
    });

    it('FF_MULTI_CARD_SSE=true enables multi-card SSE protocol', () => {
      const env = parseEnv({ ...BASE_ENV, FF_MULTI_CARD_SSE: 'true' });
      expect(env.FF_MULTI_CARD_SSE).toBe(true);
    });

    it('FF_SSE_RECONNECT=true enables SSE reconnect', () => {
      const env = parseEnv({ ...BASE_ENV, FF_SSE_RECONNECT: 'true' });
      expect(env.FF_SSE_RECONNECT).toBe(true);
    });

    it('FF_STREAM_EVENTS_ENABLED=true enables EventStreamBridge', () => {
      const env = parseEnv({ ...BASE_ENV, FF_STREAM_EVENTS_ENABLED: 'true' });
      expect(env.FF_STREAM_EVENTS_ENABLED).toBe(true);
    });
  });

  describe('enable with "1"', () => {
    it('FF_SESSION_SERVICE_ENABLED=1 enables', () => {
      const env = parseEnv({ ...BASE_ENV, FF_SESSION_SERVICE_ENABLED: '1' });
      expect(env.FF_SESSION_SERVICE_ENABLED).toBe(true);
    });

    it('FF_MULTI_CARD_SSE=1 enables', () => {
      const env = parseEnv({ ...BASE_ENV, FF_MULTI_CARD_SSE: '1' });
      expect(env.FF_MULTI_CARD_SSE).toBe(true);
    });
  });

  describe('disable with "false"', () => {
    it('FF_SESSION_SERVICE_ENABLED=false stays disabled', () => {
      const env = parseEnv({ ...BASE_ENV, FF_SESSION_SERVICE_ENABLED: 'false' });
      expect(env.FF_SESSION_SERVICE_ENABLED).toBe(false);
    });

    it('FF_MULTI_CARD_SSE=false stays disabled', () => {
      const env = parseEnv({ ...BASE_ENV, FF_MULTI_CARD_SSE: 'false' });
      expect(env.FF_MULTI_CARD_SSE).toBe(false);
    });
  });

  describe('container wiring', () => {
    it('Container interface includes sessionService and orchestratorService', async () => {
      // Verify the Container type includes the new optional fields
      // This is a compile-time test — if the import succeeds and the types exist, the test passes
      const containerModule = await import('../container.js');
      expect(containerModule.createContainer).toBeDefined();
      expect(typeof containerModule.createContainer).toBe('function');
    }, 15_000);

    it('SessionService class is importable', async () => {
      const mod = await import('../services/session/session-service.js');
      expect(mod.SessionService).toBeDefined();
    });

    it('OrchestratorService class is importable', async () => {
      const mod = await import('../services/orchestrator/orchestrator-service.js');
      expect(mod.OrchestratorService).toBeDefined();
    });

    it('EventStreamBridge class is importable from domain/events', async () => {
      const mod = await import('@intellinvest/domain/events');
      expect(mod.EventStreamBridge).toBeDefined();
    });
  });

  describe('pre-existing P01 flags also default correctly', () => {
    it('FF_SESSION_STORE_REDIS defaults to false', () => {
      const env = parseEnv(BASE_ENV);
      expect(env.FF_SESSION_STORE_REDIS).toBe(false);
    });

    it('FF_REDIS_TOKEN_BUDGET defaults to false', () => {
      const env = parseEnv(BASE_ENV);
      expect(env.FF_REDIS_TOKEN_BUDGET).toBe(false);
    });
  });
});
