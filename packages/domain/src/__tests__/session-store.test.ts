/**
 * P01-S4-T01: SessionStore unit tests
 *
 * Covers InMemorySessionStore, RedisSessionStore (mock), WriteThroughSessionStore.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { InMemorySessionStore } from '../session/in-memory-session-store.js';
import { RedisSessionStore, type RedisLike } from '../session/redis-session-store.js';
import { WriteThroughSessionStore } from '../session/write-through-session-store.js';

const SAMPLE_STATE = { active_flow: null, version: 2, turn_id: 1 };

// ─── InMemorySessionStore ──────────────────────────────────────────────────

describe('InMemorySessionStore', () => {
  let store: InMemorySessionStore;

  beforeEach(() => {
    store = new InMemorySessionStore();
  });

  it('set → get returns correct state', async () => {
    await store.set('conv-1', SAMPLE_STATE);
    const result = await store.get('conv-1');
    expect(result).toEqual(SAMPLE_STATE);
  });

  it('get returns null for missing key', async () => {
    const result = await store.get('nonexistent');
    expect(result).toBeNull();
  });

  it('TTL expired → get returns null', async () => {
    await store.set('conv-ttl', SAMPLE_STATE, 1); // 1ms TTL
    await new Promise((r) => setTimeout(r, 10));
    const result = await store.get('conv-ttl');
    expect(result).toBeNull();
  });

  it('delete → get returns null', async () => {
    await store.set('conv-del', SAMPLE_STATE);
    await store.delete('conv-del');
    const result = await store.get('conv-del');
    expect(result).toBeNull();
  });

  it('isHealthy returns true', async () => {
    expect(await store.isHealthy()).toBe(true);
  });
});

// ─── RedisSessionStore (mock) ──────────────────────────────────────────────

describe('RedisSessionStore', () => {
  let mockRedis: RedisLike;
  let store: RedisSessionStore;
  const data = new Map<string, string>();

  beforeEach(() => {
    data.clear();
    mockRedis = {
      async get(key: string) { return data.get(key) ?? null; },
      async set(key: string, value: string) { data.set(key, value); return 'OK'; },
      async del(key: string | string[]) {
        const keys = Array.isArray(key) ? key : [key];
        let count = 0;
        for (const k of keys) { if (data.delete(k)) count++; }
        return count;
      },
      async ping() { return 'PONG'; },
    };
    store = new RedisSessionStore(mockRedis, 86_400_000);
  });

  it('set → get returns correct state', async () => {
    await store.set('conv-1', SAMPLE_STATE);
    const result = await store.get('conv-1');
    expect(result).toEqual(SAMPLE_STATE);
  });

  it('get returns null for missing key', async () => {
    const result = await store.get('nonexistent');
    expect(result).toBeNull();
  });

  it('set calls redis.set with PX TTL', async () => {
    const setSpy = vi.spyOn(mockRedis, 'set');
    await store.set('conv-1', SAMPLE_STATE, 5000);
    expect(setSpy).toHaveBeenCalledWith(
      'session:conv-1',
      JSON.stringify(SAMPLE_STATE),
      'PX',
      5000,
    );
  });

  it('delete removes the key', async () => {
    await store.set('conv-del', SAMPLE_STATE);
    await store.delete('conv-del');
    const result = await store.get('conv-del');
    expect(result).toBeNull();
  });

  it('isHealthy returns true when ping succeeds', async () => {
    expect(await store.isHealthy()).toBe(true);
  });

  it('isHealthy returns false when ping fails', async () => {
    mockRedis.ping = async () => { throw new Error('Connection refused'); };
    expect(await store.isHealthy()).toBe(false);
  });
});

// ─── WriteThroughSessionStore ──────────────────────────────────────────────

describe('WriteThroughSessionStore', () => {
  let primary: InMemorySessionStore;
  let fallback: InMemorySessionStore;
  let dbPersist: ReturnType<typeof vi.fn>;
  let logger: { warn: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let store: WriteThroughSessionStore;

  beforeEach(() => {
    primary = new InMemorySessionStore();
    fallback = new InMemorySessionStore();
    dbPersist = vi.fn().mockResolvedValue(undefined);
    logger = { warn: vi.fn(), error: vi.fn() };
    store = new WriteThroughSessionStore(primary, fallback, dbPersist, logger);
  });

  it('reads from primary when available', async () => {
    await primary.set('conv-1', SAMPLE_STATE);
    const result = await store.get('conv-1');
    expect(result).toEqual(SAMPLE_STATE);
  });

  it('falls back to fallback when primary throws', async () => {
    await fallback.set('conv-1', SAMPLE_STATE);
    vi.spyOn(primary, 'get').mockRejectedValue(new Error('Redis down'));
    const result = await store.get('conv-1');
    expect(result).toEqual(SAMPLE_STATE);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('set triggers async DB persist', async () => {
    await store.set('conv-1', SAMPLE_STATE);
    // Wait for microtask (fire-and-forget)
    await new Promise((r) => setTimeout(r, 10));
    expect(dbPersist).toHaveBeenCalledWith('conv-1', SAMPLE_STATE);
  });

  it('DB persist failure logs error but does not throw', async () => {
    dbPersist.mockRejectedValue(new Error('DB write failed'));
    await store.set('conv-1', SAMPLE_STATE);
    await new Promise((r) => setTimeout(r, 10));
    expect(logger.error).toHaveBeenCalled();
  });

  it('set falls back when primary throws', async () => {
    vi.spyOn(primary, 'set').mockRejectedValue(new Error('Redis down'));
    await store.set('conv-1', SAMPLE_STATE);
    const result = await fallback.get('conv-1');
    expect(result).toEqual(SAMPLE_STATE);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('isHealthy reflects primary status', async () => {
    expect(await store.isHealthy()).toBe(true);
    vi.spyOn(primary, 'isHealthy').mockResolvedValue(false);
    expect(await store.isHealthy()).toBe(false);
  });
});
