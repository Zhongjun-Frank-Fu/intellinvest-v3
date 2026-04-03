/**
 * Analytics Cache — P04-S15-T03
 *
 * Redis-based cache for Admin Analytics API responses.
 * Falls back to no-cache when Redis is unavailable.
 *
 * TTL strategy:
 *   - intent-distribution, session-quality, card-usage, ai-cost: 5min
 *   - alerts: no cache (real-time)
 *   - user-activity: 1min
 *   - system-health: 30s
 */

/** Minimal Redis interface for GET/SET */
interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', ttl: number): Promise<unknown>;
}

const KEY_PREFIX = 'cache:admin:analytics:';

const TTL_MAP: Record<string, number> = {
  'intent-distribution': 300,  // 5min
  'session-quality': 300,      // 5min
  'card-usage': 300,           // 5min
  'ai-cost': 300,              // 5min
  'alerts': 0,                 // no cache
  'user-activity': 60,         // 1min
  'system-health': 30,         // 30s
};

export class AnalyticsCache {
  constructor(private readonly redis: CacheStore | null) {}

  /**
   * Get cached response for an analytics endpoint.
   * Returns null on cache miss or when caching is disabled.
   */
  async get<T>(endpoint: string, period?: string): Promise<T | null> {
    if (!this.redis) return null;

    const ttl = TTL_MAP[endpoint] ?? 0;
    if (ttl === 0) return null;

    try {
      const key = this.buildKey(endpoint, period);
      const cached = await this.redis.get(key);
      if (!cached) return null;
      return JSON.parse(cached) as T;
    } catch {
      return null;
    }
  }

  /**
   * Set cached response for an analytics endpoint.
   */
  async set(endpoint: string, data: unknown, period?: string): Promise<void> {
    if (!this.redis) return;

    const ttl = TTL_MAP[endpoint] ?? 0;
    if (ttl === 0) return;

    try {
      const key = this.buildKey(endpoint, period);
      await this.redis.set(key, JSON.stringify(data), 'EX', ttl);
    } catch {
      // Cache write failure — non-critical, continue
    }
  }

  private buildKey(endpoint: string, period?: string): string {
    return period
      ? `${KEY_PREFIX}${endpoint}:${period}`
      : `${KEY_PREFIX}${endpoint}`;
  }
}
