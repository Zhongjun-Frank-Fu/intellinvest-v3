import type { IRateLimiter, RateLimitHeaders } from './rate-limiter.js';
import type { Redis } from 'ioredis';

/**
 * Redis-backed sliding window rate limiter (T-002).
 * Uses sorted sets (ZRANGEBYSCORE) for accurate sliding window across multiple instances.
 */
export class RedisRateLimiter implements IRateLimiter {
  private prefix: string;

  constructor(
    private redis: Redis,
    private maxRequests: number,
    private windowMs: number,
    prefix = 'rl:ai:',
  ) {
    this.prefix = prefix;
  }

  async check(key: string): Promise<boolean> {
    const redisKey = this.prefix + key;
    const now = Date.now();
    const cutoff = now - this.windowMs;

    // Atomic: remove expired + count + add new entry
    const pipeline = this.redis.pipeline();
    pipeline.zremrangebyscore(redisKey, 0, cutoff);
    pipeline.zcard(redisKey);
    pipeline.zadd(redisKey, now, `${now}:${Math.random().toString(36).slice(2, 8)}`);
    pipeline.pexpire(redisKey, this.windowMs);

    const results = await pipeline.exec();
    if (!results) return false;

    const currentCount = (results[1]?.[1] as number) ?? 0;

    if (currentCount >= this.maxRequests) {
      // Over limit — remove the entry we just added
      const lastResult = results[2];
      if (lastResult) {
        // Remove the most recent member we just added
        await this.redis.zremrangebyscore(redisKey, now, now);
      }
      return false;
    }

    return true;
  }

  async getHeaders(key: string): Promise<RateLimitHeaders> {
    const redisKey = this.prefix + key;
    const now = Date.now();
    const cutoff = now - this.windowMs;

    const pipeline = this.redis.pipeline();
    pipeline.zremrangebyscore(redisKey, 0, cutoff);
    pipeline.zcard(redisKey);
    pipeline.zrange(redisKey, 0, 0); // oldest entry

    const results = await pipeline.exec();
    const count = (results?.[1]?.[1] as number) ?? 0;
    const oldest = (results?.[2]?.[1] as string[]) ?? [];

    const remaining = Math.max(0, this.maxRequests - count);
    const oldestTs = oldest.length > 0 ? parseInt(oldest[0]!.split(':')[0]!, 10) : now;
    const resetMs = count > 0 ? oldestTs + this.windowMs : now + this.windowMs;
    const retryAfterSec = remaining === 0 && count > 0
      ? Math.ceil((oldestTs + this.windowMs - now) / 1000)
      : 0;

    return {
      limit: this.maxRequests,
      remaining,
      reset: Math.ceil(resetMs / 1000),
      retryAfter: retryAfterSec > 0 ? retryAfterSec : null,
    };
  }
}
