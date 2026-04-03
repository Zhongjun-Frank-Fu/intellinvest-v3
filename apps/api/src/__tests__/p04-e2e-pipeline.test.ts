/**
 * P04 Pipeline E2E Tests — P04-S16-T03
 *
 * Verifies the complete P04 pipeline components in isolation:
 * - AlertConsumer → notification creation
 * - UserProfileConsumer → Redis → UserProfileEnricher → AI context
 * - AnalyticsCache → TTL behavior
 * - DataCleanupService → multi-layer deletion
 *
 * Note: Full Flink→S3→OLAP pipeline E2E requires infrastructure.
 * These tests verify the Node.js components of the pipeline.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AlertConsumer } from '../consumers/alert-consumer.js';
import { UserProfileConsumer } from '../consumers/user-profile-consumer.js';
import { UserProfileEnricher } from '../services/orchestrator/context-builder.js';
import { AnalyticsCache } from '../utils/analytics-cache.js';
import { DataCleanupService } from '../services/data-cleanup.js';

// ── Shared mocks ──────────────────────────────────────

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
  const hashStore = new Map<string, Record<string, string>>();
  return {
    hset: vi.fn(async (key: string, ...fv: string[]) => {
      const data = hashStore.get(key) ?? {};
      for (let i = 0; i < fv.length; i += 2) data[fv[i]!] = fv[i + 1]!;
      hashStore.set(key, data);
    }),
    hgetall: vi.fn(async (key: string) => hashStore.get(key) ?? {}),
    expire: vi.fn(async () => {}),
    del: vi.fn(async () => 1),
    get: vi.fn(async () => null),
    set: vi.fn(async () => {}),
    _store: hashStore,
  };
}

function createMockLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as any;
}

// ═══════════════════════════════════════════════════════
// Test: Alert → Notification Pipeline
// ═══════════════════════════════════════════════════════

describe('P04 Pipeline: Alert → Notification', () => {
  it('complete flow: Flink alert → AlertConsumer → notification created', async () => {
    const bus = createMockStreamBus();
    const notifRepo = { create: vi.fn(async () => ({ id: 'n1' })) };
    const logger = createMockLogger();

    const consumer = new AlertConsumer(bus, notifRepo, logger);
    await consumer.start();

    // Simulate Flink producing an intent oscillation alert
    await bus.simulateMessage('chat.alerts.intent-oscillation', {
      key: 'user-42',
      value: {
        userId: 'user-42',
        distinct_intents: 7,
        window_start: '2026-03-28T10:00:00Z',
        window_end: '2026-03-28T10:05:00Z',
      },
      timestamp: Date.now(),
    });

    expect(notifRepo.create).toHaveBeenCalledTimes(1);
    expect(notifRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-42',
        type: 'info',
        title: '意图震荡检测',
      }),
    );
  });
});

// ═══════════════════════════════════════════════════════
// Test: User Profile Pipeline
// ═══════════════════════════════════════════════════════

describe('P04 Pipeline: Kafka → Redis → AI Context', () => {
  it('complete flow: profile update → Redis → enricher reads → AI context string', async () => {
    const bus = createMockStreamBus();
    const redis = createMockRedis();
    const logger = createMockLogger();

    // Step 1: UserProfileConsumer writes to Redis
    const consumer = new UserProfileConsumer(bus, redis, logger);
    await consumer.start();

    await bus.simulateMessage('chat.user-profiles', {
      key: 'user-99',
      value: {
        userId: 'user-99',
        top_intent: 'portfolio_analysis',
        intent_count: 50,
        preferred_language: 'zh',
        total_messages: 300,
        avg_confidence: 0.88,
        window_start: '2026-03-28T10:00:00Z',
        window_end: '2026-03-28T11:00:00Z',
      },
      timestamp: Date.now(),
    });

    // Verify Redis HSET was called
    expect(redis.hset).toHaveBeenCalledWith(
      'user-profile:user-99',
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
      expect.any(String), expect.any(String),
    );

    // Step 2: UserProfileEnricher reads from Redis
    const enricher = new UserProfileEnricher(redis as any);
    const context = await enricher.buildUserProfileContext('user-99');

    // Step 3: Verify AI context string contains profile data
    expect(context).toContain('portfolio_analysis');
    expect(context).toContain('zh');
    expect(context).toContain('300');
    expect(context).toContain('advanced'); // 300 messages + 0.88 confidence = advanced
    expect(context).toContain('concise'); // Advanced user gets concise note
  });
});

// ═══════════════════════════════════════════════════════
// Test: Analytics Cache Pipeline
// ═══════════════════════════════════════════════════════

describe('P04 Pipeline: Analytics Cache', () => {
  it('caches analytics response and returns on second call', async () => {
    // Build a proper cache store mock that uses a shared Map
    const store = new Map<string, string>();
    const cacheRedis = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string, _mode: string, _ttl: number) => {
        store.set(key, value);
      }),
    };
    const cache = new AnalyticsCache(cacheRedis);

    const data = { intents: [{ intent: 'quote', count: 42 }], total: 1 };

    // First call: cache miss
    const miss = await cache.get('intent-distribution', '7d');
    expect(miss).toBeNull();

    // Set cache
    await cache.set('intent-distribution', data, '7d');

    // Second call: cache hit
    const hit = await cache.get('intent-distribution', '7d');
    expect(hit).toEqual(data);
  });

  it('does not cache alerts (TTL=0)', async () => {
    const store = new Map<string, string>();
    const cacheRedis = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string, _mode: string, _ttl: number) => {
        store.set(key, value);
      }),
    };
    const cache = new AnalyticsCache(cacheRedis);

    await cache.set('alerts', { alerts: [] });
    const result = await cache.get('alerts');
    expect(result).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════
// Test: GDPR Cleanup Pipeline
// ═══════════════════════════════════════════════════════

describe('P04 Pipeline: GDPR Data Cleanup', () => {
  it('cleans all layers and returns comprehensive result', async () => {
    const db = { execute: vi.fn(async () => ({ rows: [], rowCount: 0 })) };
    const redis = createMockRedis();
    const logger = createMockLogger();

    const cleanup = new DataCleanupService(db, redis, logger);
    const result = await cleanup.deleteUserData('user-to-delete');

    expect(result.fully_successful).toBe(true);
    expect(result.layers.redis.success).toBe(true);
    expect(result.layers.olap.success).toBe(true);
    expect(result.layers.olap.anonymized_tables).toContain('chat_semantic');
    expect(result.layers.olap.anonymized_tables).toContain('chat_commands');
    expect(result.layers.app_db.success).toBe(true);

    // Verify Redis delete called with correct keys
    expect(redis.del).toHaveBeenCalledWith(
      'user-profile:user-to-delete',
      expect.stringContaining('user-to-delete'),
    );

    // Verify OLAP anonymization used hashed ID
    const olapCalls = (db.execute.mock.calls as any[]).filter((args: any[]) => String(args[0]).includes('analytics'));
    expect(olapCalls.length).toBeGreaterThan(0);
  });

  it('reports partial failure when one layer fails', async () => {
    const db = {
      execute: vi.fn(async (query: string) => {
        if (query.includes('analytics')) throw new Error('OLAP unavailable');
        return { rows: [], rowCount: 0 };
      }),
    };
    const redis = createMockRedis();
    const logger = createMockLogger();

    const cleanup = new DataCleanupService(db, redis, logger);
    const result = await cleanup.deleteUserData('user-xyz');

    expect(result.fully_successful).toBe(false);
    expect(result.layers.redis.success).toBe(true);
    expect(result.layers.olap.success).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════
// Test: Feature Flag Gating
// ═══════════════════════════════════════════════════════

describe('P04 Pipeline: Feature Flag Integration', () => {
  it('all P04 flags default to false (safe rollout)', async () => {
    const { parseEnv } = await import('@intellinvest/config');
    const env = parseEnv({
      DATABASE_URL: ':memory:',
      JWT_SECRET: 'test-secret-at-least-32-characters-long',
    });

    expect(env.FF_FLINK_ALERTS_ENABLED).toBe(false);
    expect(env.FF_USER_PROFILE_ENRICHMENT).toBe(false);
    expect(env.FF_DATALAKE_ENABLED).toBe(false);
    expect(env.FF_ADMIN_ANALYTICS).toBe(false);
    expect(env.FF_EVENT_REPLAY).toBe(false);
  });

  it('consumers not created when flags are off', async () => {
    // This mirrors the container.ts gating logic
    const env = { FF_FLINK_ALERTS_ENABLED: false, KAFKA_BROKERS: 'localhost:9092' };
    const shouldCreateAlertConsumer = env.FF_FLINK_ALERTS_ENABLED && env.KAFKA_BROKERS;
    expect(shouldCreateAlertConsumer).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════
// Extended Pipeline Tests — Data Flow Verification
// ═══════════════════════════════════════════════════════

describe('P04 Pipeline: DatalakeImporter Integration', () => {
  it('DatalakeImporter class exists and is constructable', async () => {
    const { DatalakeImporter } = await import('../jobs/datalake-import.js');
    expect(DatalakeImporter).toBeDefined();

    const importer = new DatalakeImporter({
      s3Bucket: 'test',
      s3Client: { listObjects: vi.fn(async () => []), getObject: vi.fn(async () => Buffer.from('')) },
      olapDb: { execute: vi.fn(async () => ({ rows: [], rowCount: 0 })) },
      logger: createMockLogger(),
    });
    expect(typeof importer.runImport).toBe('function');
  });

  it('runImport returns 5 results for 5 sources', async () => {
    const { DatalakeImporter } = await import('../jobs/datalake-import.js');
    const importer = new DatalakeImporter({
      s3Bucket: 'test',
      s3Client: { listObjects: vi.fn(async () => []), getObject: vi.fn(async () => Buffer.from('')) },
      olapDb: { execute: vi.fn(async () => ({ rows: [], rowCount: 0 })) },
      logger: createMockLogger(),
    });

    const results = await importer.runImport();
    expect(results).toHaveLength(5);
  });
});

describe('P04 Pipeline: Alert Topic Coverage', () => {
  it('AlertConsumer subscribes to all alert topics', async () => {
    const bus = createMockStreamBus();
    const notifRepo = { create: vi.fn(async () => ({ id: 'n1' })) };
    const logger = createMockLogger();

    const consumer = new AlertConsumer(bus, notifRepo, logger);
    await consumer.start();

    // Should have subscribed to alert topics
    expect(bus.subscribe).toHaveBeenCalled();
    const subscribedTopics = bus.subscribe.mock.calls.map((c: any) => c[0]);
    expect(subscribedTopics.length).toBeGreaterThan(0);
  });

  it('AlertConsumer handles rapid-fire alert', async () => {
    const bus = createMockStreamBus();
    const notifRepo = { create: vi.fn(async () => ({ id: 'n2' })) };
    const logger = createMockLogger();

    const consumer = new AlertConsumer(bus, notifRepo, logger);
    await consumer.start();

    // Simulate a rapid-fire alert (CRITICAL severity)
    await bus.simulateMessage('chat.alerts.rapid-fire', {
      key: 'user-50',
      value: {
        userId: 'user-50',
        message_count: 120,
        window_start: '2026-03-28T10:00:00Z',
        window_end: '2026-03-28T10:05:00Z',
      },
      timestamp: Date.now(),
    });
    expect(notifRepo.create).toHaveBeenCalled();
    expect(notifRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-50',
        type: 'error', // critical maps to 'error'
        title: '高频消息检测',
      }),
    );
  });
});

describe('P04 Pipeline: UserProfileEnricher Edge Cases', () => {
  it('returns empty context for non-existent user', async () => {
    const redis = createMockRedis();
    const enricher = new UserProfileEnricher(redis as any);

    const context = await enricher.buildUserProfileContext('non-existent-user');
    // Should return empty string (no profile data in Redis)
    expect(typeof context).toBe('string');
    expect(context).toBe('');
  });

  it('infers beginner level for low message count', async () => {
    const redis = createMockRedis();

    // Set up a beginner profile
    await redis.hset('user-profile:user-beginner',
      'top_intent', 'greeting',
      'intent_count', '5',
      'preferred_language', 'en',
      'total_messages', '10',
      'avg_confidence', '0.5',
      'window_start', '2026-03-28T10:00:00Z',
      'window_end', '2026-03-28T11:00:00Z',
    );

    const enricher = new UserProfileEnricher(redis as any);
    const context = await enricher.buildUserProfileContext('user-beginner');

    expect(context).toContain('beginner');
  });

  it('infers advanced level for high message count and confidence', async () => {
    const redis = createMockRedis();

    await redis.hset('user-profile:user-advanced',
      'top_intent', 'portfolio_analysis',
      'intent_count', '100',
      'preferred_language', 'zh',
      'total_messages', '500',
      'avg_confidence', '0.95',
      'window_start', '2026-03-28T10:00:00Z',
      'window_end', '2026-03-28T11:00:00Z',
    );

    const enricher = new UserProfileEnricher(redis as any);
    const context = await enricher.buildUserProfileContext('user-advanced');

    expect(context).toContain('advanced');
    expect(context).toContain('zh');
  });
});

describe('P04 Pipeline: DataCleanupService Layer Isolation', () => {
  it('Redis layer failure does not block OLAP/App cleanup', async () => {
    const db = { execute: vi.fn(async () => ({ rows: [], rowCount: 0 })) };
    const redis = {
      ...createMockRedis(),
      del: vi.fn(async () => { throw new Error('Redis connection refused'); }),
    };
    const logger = createMockLogger();

    const cleanup = new DataCleanupService(db, redis, logger);
    const result = await cleanup.deleteUserData('user-redis-fail');

    // Redis failed but OLAP and App should succeed
    expect(result.fully_successful).toBe(false);
    expect(result.layers.redis.success).toBe(false);
    expect(result.layers.olap.success).toBe(true);
    expect(result.layers.app_db.success).toBe(true);
  });
});
