/**
 * AnalyticsCache Tests — P04-S15-T03
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnalyticsCache } from '../utils/analytics-cache.js';

function createMockRedis() {
  const store = new Map<string, { value: string; ttl: number }>();
  return {
    get: vi.fn(async (key: string) => store.get(key)?.value ?? null),
    set: vi.fn(async (key: string, value: string, _mode: string, ttl: number) => {
      store.set(key, { value, ttl });
    }),
    _store: store,
  };
}

describe('AnalyticsCache', () => {
  let redis: ReturnType<typeof createMockRedis>;
  let cache: AnalyticsCache;

  beforeEach(() => {
    redis = createMockRedis();
    cache = new AnalyticsCache(redis);
  });

  it('returns null on cache miss', async () => {
    const result = await cache.get('intent-distribution', '7d');
    expect(result).toBeNull();
  });

  it('caches and retrieves data', async () => {
    const data = { intents: [{ intent: 'test', count: 5 }] };
    await cache.set('intent-distribution', data, '7d');
    const result = await cache.get('intent-distribution', '7d');
    expect(result).toEqual(data);
  });

  it('uses correct TTL for intent-distribution (300s)', async () => {
    await cache.set('intent-distribution', { test: true }, '7d');
    expect(redis.set).toHaveBeenCalledWith(
      'cache:admin:analytics:intent-distribution:7d',
      expect.any(String),
      'EX',
      300,
    );
  });

  it('uses correct TTL for system-health (30s)', async () => {
    await cache.set('system-health', { test: true });
    expect(redis.set).toHaveBeenCalledWith(
      'cache:admin:analytics:system-health',
      expect.any(String),
      'EX',
      30,
    );
  });

  it('skips cache for alerts (TTL=0)', async () => {
    await cache.set('alerts', { alerts: [] });
    expect(redis.set).not.toHaveBeenCalled();
    const result = await cache.get('alerts');
    expect(result).toBeNull();
  });

  it('returns null when Redis is null (no-cache mode)', async () => {
    const noCache = new AnalyticsCache(null);
    await noCache.set('intent-distribution', { data: true }, '7d');
    const result = await noCache.get('intent-distribution', '7d');
    expect(result).toBeNull();
  });

  it('handles Redis errors gracefully on get', async () => {
    redis.get.mockRejectedValueOnce(new Error('connection lost'));
    const result = await cache.get('intent-distribution', '7d');
    expect(result).toBeNull();
  });

  it('handles Redis errors gracefully on set', async () => {
    redis.set.mockRejectedValueOnce(new Error('connection lost'));
    // Should not throw
    await expect(cache.set('intent-distribution', { data: true }, '7d')).resolves.toBeUndefined();
  });

  it('builds key with period', async () => {
    await cache.set('session-quality', { test: true }, '24h');
    expect(redis.set).toHaveBeenCalledWith(
      'cache:admin:analytics:session-quality:24h',
      expect.any(String),
      'EX',
      300,
    );
  });

  it('builds key without period', async () => {
    await cache.set('system-health', { test: true });
    expect(redis.set).toHaveBeenCalledWith(
      'cache:admin:analytics:system-health',
      expect.any(String),
      'EX',
      30,
    );
  });

  it('uses correct TTL for user-activity (60s)', async () => {
    await cache.set('user-activity', { test: true }, '7d');
    expect(redis.set).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      'EX',
      60,
    );
  });
});
