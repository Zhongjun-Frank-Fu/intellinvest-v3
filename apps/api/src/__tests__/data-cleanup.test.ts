/**
 * DataCleanupService Tests — P04-S16-T02
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DataCleanupService, type CleanupResult } from '../services/data-cleanup.js';

function createMockDb() {
  return {
    execute: vi.fn(async () => ({ rows: [], rowCount: 0 })),
  };
}

function createMockRedis() {
  return {
    del: vi.fn(async () => 2),
  };
}

function createMockLogger() {
  return {
    info: vi.fn(),
    error: vi.fn(),
  };
}

describe('DataCleanupService', () => {
  let db: ReturnType<typeof createMockDb>;
  let redis: ReturnType<typeof createMockRedis>;
  let logger: ReturnType<typeof createMockLogger>;

  beforeEach(() => {
    db = createMockDb();
    redis = createMockRedis();
    logger = createMockLogger();
  });

  it('cleans all layers successfully', async () => {
    const service = new DataCleanupService(db, redis, logger);
    const result = await service.deleteUserData('user-123');

    expect(result.fully_successful).toBe(true);
    expect(result.user_id).toBe('user-123');
    expect(result.layers.redis.success).toBe(true);
    expect(result.layers.redis.deleted_keys).toBe(2);
    expect(result.layers.olap.success).toBe(true);
    expect(result.layers.olap.anonymized_tables).toContain('chat_semantic');
    expect(result.layers.olap.anonymized_tables).toContain('chat_commands');
    expect(result.layers.app_db.success).toBe(true);
    expect(result.layers.app_db.deleted).toBe(true);
  });

  it('works without Redis (null)', async () => {
    const service = new DataCleanupService(db, null, logger);
    const result = await service.deleteUserData('user-123');

    expect(result.fully_successful).toBe(true);
    expect(result.layers.redis.deleted_keys).toBe(0);
    expect(result.layers.redis.success).toBe(true);
  });

  it('handles Redis failure gracefully', async () => {
    redis.del.mockRejectedValueOnce(new Error('Redis down'));
    const service = new DataCleanupService(db, redis, logger);
    const result = await service.deleteUserData('user-123');

    expect(result.fully_successful).toBe(false);
    expect(result.layers.redis.success).toBe(false);
    expect(result.layers.olap.success).toBe(true);
    expect(result.layers.app_db.success).toBe(true);
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-123' }),
      'Redis cleanup failed',
    );
  });

  it('handles OLAP failure gracefully', async () => {
    (db.execute as any).mockImplementation(async (query: string) => {
      if (query.includes('analytics.chat_semantic')) throw new Error('OLAP down');
      return { rows: [], rowCount: 0 };
    });

    const service = new DataCleanupService(db, redis, logger);
    const result = await service.deleteUserData('user-123');

    expect(result.fully_successful).toBe(false);
    expect(result.layers.olap.success).toBe(false);
  });

  it('handles App DB failure gracefully', async () => {
    (db.execute as any).mockImplementation(async (query: string) => {
      if (query.startsWith('DELETE FROM notifications')) throw new Error('DB error');
      return { rows: [], rowCount: 0 };
    });

    const service = new DataCleanupService(db, redis, logger);
    const result = await service.deleteUserData('user-123');

    expect(result.fully_successful).toBe(false);
    expect(result.layers.app_db.success).toBe(false);
  });

  it('deletes correct Redis keys', async () => {
    const service = new DataCleanupService(db, redis, logger);
    await service.deleteUserData('user-xyz');

    expect(redis.del).toHaveBeenCalledWith(
      'user-profile:user-xyz',
      'cache:admin:analytics:user-activity:user-xyz',
    );
  });

  it('anonymizes OLAP data with hashed user ID', async () => {
    const service = new DataCleanupService(db, redis, logger);
    await service.deleteUserData('user-123');

    // Check that OLAP UPDATE calls use anonymized ID
    const olapCalls = (db.execute.mock.calls as any[]).filter(
      (args: any[]) => String(args[0]).includes('analytics.chat_semantic') && String(args[0]).includes('UPDATE'),
    );
    expect(olapCalls.length).toBe(1);
    expect(olapCalls[0][1][0]).toMatch(/^anon_/);
    expect(olapCalls[0][1][1]).toBe('user-123');
  });

  it('executes app DB deletes in correct order', async () => {
    const service = new DataCleanupService(db, redis, logger);
    await service.deleteUserData('user-123');

    // Find app DB delete calls (exclude OLAP queries)
    const deleteCalls = (db.execute.mock.calls as any[])
      .filter((args: any[]) => String(args[0]).startsWith('DELETE FROM') && !String(args[0]).includes('analytics.'))
      .map((args: any[]) => String(args[0]));

    // users should be last
    expect(deleteCalls[deleteCalls.length - 1]).toContain('DELETE FROM users');
    // notifications should be first
    expect(deleteCalls[0]).toContain('DELETE FROM notifications');
  });

  it('logs completion with success status', async () => {
    const service = new DataCleanupService(db, redis, logger);
    await service.deleteUserData('user-123');

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-123', fully_successful: true }),
      'GDPR data cleanup completed',
    );
  });
});
