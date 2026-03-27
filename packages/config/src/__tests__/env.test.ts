import { describe, it, expect } from 'vitest';
import { parseEnv, createDbConfig } from '../env.js';

const VALID_ENV = {
  ANTHROPIC_API_KEY: 'sk-ant-test-key-1234567890',
  JWT_SECRET: 'a]super]secret]key]that]is]at]least]32]chars',
};

describe('parseEnv', () => {
  it('parses valid env with defaults applied', () => {
    const env = parseEnv(VALID_ENV);

    expect(env.DB_DRIVER).toBe('sqlite');
    expect(env.SQLITE_PATH).toBe('./dev.db');
    expect(env.AI_PROVIDER).toBe('anthropic');
    expect(env.ANTHROPIC_API_KEY).toBe(VALID_ENV.ANTHROPIC_API_KEY);
    expect(env.JWT_SECRET).toBe(VALID_ENV.JWT_SECRET);
    expect(env.JWT_EXPIRY).toBe('15m');
    expect(env.REFRESH_TOKEN_EXPIRY).toBe('7d');
    expect(env.FF_COMMUNITY_ENABLED).toBe(false);
    expect(env.FF_STREAMING_ENABLED).toBe(true);
    expect(env.EVENT_BUS_IMPL).toBe('in-process');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.SERVICE_NAME).toBe('intellinvest-api');
    expect(env.NODE_ENV).toBe('development');
  });

  it('accepts missing ANTHROPIC_API_KEY (optional)', () => {
    expect(() =>
      parseEnv({ JWT_SECRET: VALID_ENV.JWT_SECRET }),
    ).not.toThrow();
  });

  it('throws on missing JWT_SECRET', () => {
    expect(() =>
      parseEnv({ ANTHROPIC_API_KEY: VALID_ENV.ANTHROPIC_API_KEY }),
    ).toThrow();
  });

  it('throws when JWT_SECRET is too short', () => {
    expect(() =>
      parseEnv({ ...VALID_ENV, JWT_SECRET: 'short' }),
    ).toThrow();
  });

  it('accepts explicit overrides', () => {
    const env = parseEnv({
      ...VALID_ENV,
      DB_DRIVER: 'pg',
      DATABASE_URL: 'postgres://localhost:5432/test',
      LOG_LEVEL: 'debug',
      NODE_ENV: 'production',
      FF_COMMUNITY_ENABLED: 'true',
    });

    expect(env.DB_DRIVER).toBe('pg');
    expect(env.LOG_LEVEL).toBe('debug');
    expect(env.NODE_ENV).toBe('production');
    expect(env.FF_COMMUNITY_ENABLED).toBe(true);
  });

  it('coerces boolean feature flags from strings', () => {
    const on = parseEnv({ ...VALID_ENV, FF_COMMUNITY_ENABLED: '1' });
    expect(on.FF_COMMUNITY_ENABLED).toBe(true);

    const off = parseEnv({ ...VALID_ENV, FF_STREAMING_ENABLED: '0' });
    expect(off.FF_STREAMING_ENABLED).toBe(false);

    const trueStr = parseEnv({ ...VALID_ENV, FF_COMMUNITY_ENABLED: 'true' });
    expect(trueStr.FF_COMMUNITY_ENABLED).toBe(true);

    const falseStr = parseEnv({ ...VALID_ENV, FF_STREAMING_ENABLED: 'false' });
    expect(falseStr.FF_STREAMING_ENABLED).toBe(false);
  });

  it('rejects invalid DB_DRIVER enum value', () => {
    expect(() =>
      parseEnv({ ...VALID_ENV, DB_DRIVER: 'mysql' }),
    ).toThrow();
  });
});

describe('createDbConfig', () => {
  it('returns sqlite config with SQLITE_PATH', () => {
    const env = parseEnv(VALID_ENV);
    const dbConfig = createDbConfig(env);

    expect(dbConfig.driver).toBe('sqlite');
    expect(dbConfig.url).toBe('file:./dev.db');
  });

  it('returns pg config with DATABASE_URL', () => {
    const env = parseEnv({
      ...VALID_ENV,
      DB_DRIVER: 'pg',
      DATABASE_URL: 'postgres://localhost:5432/test',
    });
    const dbConfig = createDbConfig(env);

    expect(dbConfig.driver).toBe('pg');
    expect(dbConfig.url).toBe('postgres://localhost:5432/test');
  });

  it('throws when pg driver has no DATABASE_URL', () => {
    expect(() => parseEnv({ ...VALID_ENV, DB_DRIVER: 'pg' })).toThrow('DATABASE_URL is required');
  });
});
