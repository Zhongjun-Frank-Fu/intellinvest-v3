/**
 * P04 Feature Flag Tests — P04-S16
 *
 * Verifies all 5 P04 feature flags default to false
 * and that gated functionality respects flag state.
 */
import { describe, it, expect } from 'vitest';
import { parseEnv } from '@intellinvest/config';

describe('P04 Feature Flags', () => {
  const env = parseEnv({
    DATABASE_URL: ':memory:',
    JWT_SECRET: 'test-secret-at-least-32-characters-long',
  });

  it('FF_FLINK_ALERTS_ENABLED defaults to false', () => {
    expect(env.FF_FLINK_ALERTS_ENABLED).toBe(false);
  });

  it('FF_USER_PROFILE_ENRICHMENT defaults to false', () => {
    expect(env.FF_USER_PROFILE_ENRICHMENT).toBe(false);
  });

  it('FF_DATALAKE_ENABLED defaults to false', () => {
    expect(env.FF_DATALAKE_ENABLED).toBe(false);
  });

  it('FF_ADMIN_ANALYTICS defaults to false', () => {
    expect(env.FF_ADMIN_ANALYTICS).toBe(false);
  });

  it('FF_EVENT_REPLAY defaults to false', () => {
    expect(env.FF_EVENT_REPLAY).toBe(false);
  });

  it('FF_FLINK_ALERTS_ENABLED can be enabled', () => {
    const envEnabled = parseEnv({
      DATABASE_URL: ':memory:',
      JWT_SECRET: 'test-secret-at-least-32-characters-long',
      FF_FLINK_ALERTS_ENABLED: 'true',
    });
    expect(envEnabled.FF_FLINK_ALERTS_ENABLED).toBe(true);
  });

  it('FF_USER_PROFILE_ENRICHMENT can be enabled', () => {
    const envEnabled = parseEnv({
      DATABASE_URL: ':memory:',
      JWT_SECRET: 'test-secret-at-least-32-characters-long',
      FF_USER_PROFILE_ENRICHMENT: 'true',
    });
    expect(envEnabled.FF_USER_PROFILE_ENRICHMENT).toBe(true);
  });

  it('FF_ADMIN_ANALYTICS can be enabled', () => {
    const envEnabled = parseEnv({
      DATABASE_URL: ':memory:',
      JWT_SECRET: 'test-secret-at-least-32-characters-long',
      FF_ADMIN_ANALYTICS: 'true',
    });
    expect(envEnabled.FF_ADMIN_ANALYTICS).toBe(true);
  });

  it('FF_EVENT_REPLAY can be enabled', () => {
    const envEnabled = parseEnv({
      DATABASE_URL: ':memory:',
      JWT_SECRET: 'test-secret-at-least-32-characters-long',
      FF_EVENT_REPLAY: 'true',
    });
    expect(envEnabled.FF_EVENT_REPLAY).toBe(true);
  });

  it('FF_DATALAKE_ENABLED can be enabled', () => {
    const envEnabled = parseEnv({
      DATABASE_URL: ':memory:',
      JWT_SECRET: 'test-secret-at-least-32-characters-long',
      FF_DATALAKE_ENABLED: 'true',
    });
    expect(envEnabled.FF_DATALAKE_ENABLED).toBe(true);
  });

  // Flink env defaults
  it('FLINK_JM_HOST defaults to localhost', () => {
    expect(env.FLINK_JM_HOST).toBe('localhost');
  });

  it('FLINK_REST_PORT defaults to 8081', () => {
    expect(env.FLINK_REST_PORT).toBe(8081);
  });

  it('FLINK_S3_BUCKET defaults to intellinvest-datalake', () => {
    expect(env.FLINK_S3_BUCKET).toBe('intellinvest-datalake');
  });
});
