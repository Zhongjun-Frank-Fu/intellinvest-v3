/**
 * UserProfileConsumer Tests — P04-S12-T02
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UserProfileConsumer } from '../consumers/user-profile-consumer.js';

function createMockStreamBus() {
  const handlers = new Map<string, (msg: any) => Promise<void>>();
  return {
    subscribe: vi.fn(async (topic: string, _groupId: string, handler: any) => {
      handlers.set(topic, handler);
    }),
    _handlers: handlers,
    async simulateMessage(topic: string, msg: any) {
      const handler = handlers.get(topic);
      if (handler) await handler(msg);
    },
  };
}

function createMockRedis() {
  const store = new Map<string, Record<string, string>>();
  const ttls = new Map<string, number>();
  return {
    hset: vi.fn(async (key: string, ...fieldValues: string[]) => {
      const data = store.get(key) ?? {};
      for (let i = 0; i < fieldValues.length; i += 2) {
        data[fieldValues[i]!] = fieldValues[i + 1]!;
      }
      store.set(key, data);
    }),
    expire: vi.fn(async (key: string, seconds: number) => {
      ttls.set(key, seconds);
    }),
    _store: store,
    _ttls: ttls,
  };
}

function createMockLogger() {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as any;
}

describe('UserProfileConsumer', () => {
  let bus: ReturnType<typeof createMockStreamBus>;
  let redis: ReturnType<typeof createMockRedis>;
  let logger: ReturnType<typeof createMockLogger>;
  let consumer: UserProfileConsumer;

  beforeEach(() => {
    bus = createMockStreamBus();
    redis = createMockRedis();
    logger = createMockLogger();
    consumer = new UserProfileConsumer(bus, redis, logger);
  });

  it('subscribes to chat.user-profiles topic on start', async () => {
    await consumer.start();
    expect(bus.subscribe).toHaveBeenCalledWith('chat.user-profiles', 'user-profile-bridge', expect.any(Function));
  });

  it('does not double-start', async () => {
    await consumer.start();
    await consumer.start();
    expect(bus.subscribe).toHaveBeenCalledTimes(1);
  });

  it('writes profile to Redis HSET', async () => {
    await consumer.start();
    await bus.simulateMessage('chat.user-profiles', {
      key: 'user-1',
      value: {
        userId: 'user-1',
        top_intent: 'quote_check',
        intent_count: 42,
        preferred_language: 'zh',
        total_messages: 150,
        avg_confidence: 0.85,
        window_start: '2026-03-28T10:00:00Z',
        window_end: '2026-03-28T11:00:00Z',
      },
      timestamp: Date.now(),
    });

    expect(redis.hset).toHaveBeenCalledWith(
      'user-profile:user-1',
      'top_intent', 'quote_check',
      'intent_count', '42',
      'preferred_language', 'zh',
      'total_messages', '150',
      'avg_confidence', '0.85',
      'last_window', '2026-03-28T11:00:00Z',
      'last_active', expect.any(String),
    );
  });

  it('sets 7-day TTL on profile key', async () => {
    await consumer.start();
    await bus.simulateMessage('chat.user-profiles', {
      key: 'user-1',
      value: {
        userId: 'user-1',
        top_intent: 'test',
        intent_count: 1,
        preferred_language: 'en',
        total_messages: 10,
        avg_confidence: 0.5,
        window_start: '2026-03-28T10:00:00Z',
        window_end: '2026-03-28T11:00:00Z',
      },
      timestamp: Date.now(),
    });

    expect(redis.expire).toHaveBeenCalledWith('user-profile:user-1', 7 * 24 * 60 * 60);
  });

  it('handles Redis write errors gracefully', async () => {
    redis.hset.mockRejectedValueOnce(new Error('Redis connection lost'));

    await consumer.start();
    // Should not throw
    await bus.simulateMessage('chat.user-profiles', {
      key: 'user-1',
      value: { userId: 'user-1', top_intent: 'test', intent_count: 1, preferred_language: 'en', total_messages: 5, avg_confidence: 0.5, window_start: '', window_end: '' },
      timestamp: Date.now(),
    });

    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Redis connection lost' }),
      'UserProfileConsumer write error',
    );
  });

  it('defaults preferred_language to en when missing', async () => {
    await consumer.start();
    await bus.simulateMessage('chat.user-profiles', {
      key: 'user-2',
      value: { userId: 'user-2', top_intent: 'test', intent_count: 1, total_messages: 5, avg_confidence: 0.5, window_start: '', window_end: '' },
      timestamp: Date.now(),
    });

    expect(redis.hset).toHaveBeenCalledWith(
      'user-profile:user-2',
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      'preferred_language', 'en',
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
    );
  });

  it('tracks active state correctly', async () => {
    expect(consumer.isActive()).toBe(false);
    await consumer.start();
    expect(consumer.isActive()).toBe(true);
    await consumer.stop();
    expect(consumer.isActive()).toBe(false);
  });
});
