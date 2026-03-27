import { describe, it, expect } from 'vitest';
import { createContainer } from '../container.js';

const VALID_ENV = {
  ANTHROPIC_API_KEY: 'sk-ant-test-key-1234567890',
  JWT_SECRET: 'a-super-secret-key-that-is-at-least-32-chars',
  DB_DRIVER: 'sqlite',
  SQLITE_PATH: ':memory:',
};

describe('createContainer', () => {
  it('creates container with all required fields', async () => {
    const container = await createContainer(VALID_ENV);

    expect(container.env).toBeDefined();
    expect(container.env.DB_DRIVER).toBe('sqlite');
    expect(container.db).toBeDefined();
    expect(container.eventBus).toBeDefined();
    expect(container.userRepo).toBeDefined();
  });

  it('throws when JWT_SECRET is missing', async () => {
    await expect(
      createContainer({
        ANTHROPIC_API_KEY: 'sk-test',
      }),
    ).rejects.toThrow();
  });

  it('creates container without orchestrator when no AI keys provided', async () => {
    const container = await createContainer({
      JWT_SECRET: 'a-super-secret-key-that-is-at-least-32-chars',
      DB_DRIVER: 'sqlite',
      SQLITE_PATH: ':memory:',
    });
    expect(container.orchestrator).toBeUndefined();
  });

  it('creates mock broker by default', async () => {
    const container = await createContainer(VALID_ENV);
    expect(container.broker).toBeDefined();
    expect(container.broker.providerId).toBe('mock-broker');
  });

  it('accepts env overrides for all fields', async () => {
    const container = await createContainer({
      ...VALID_ENV,
      LOG_LEVEL: 'debug',
      NODE_ENV: 'test',
    });

    expect(container.env.LOG_LEVEL).toBe('debug');
    expect(container.env.NODE_ENV).toBe('test');
  });
});
