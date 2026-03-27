/**
 * Rate limiter interface (T-002).
 * Implementations: InMemoryRateLimiter (default), RedisRateLimiter (multi-instance).
 */
export interface IRateLimiter {
  /** Check if a request is allowed for the given key. Returns true if allowed. */
  check(key: string): boolean | Promise<boolean>;
  /** Get rate limit info for response headers. */
  getHeaders(key: string): RateLimitHeaders | Promise<RateLimitHeaders>;
}

export interface RateLimitHeaders {
  limit: number;
  remaining: number;
  reset: number;
  retryAfter: number | null;
}

/**
 * In-memory per-user rate limiter for AI endpoints.
 * Sliding window counter: limits requests per user within a time window.
 */
export class RateLimiter implements IRateLimiter {
  private windows = new Map<string, number[]>();

  constructor(
    private maxRequests: number,
    private windowMs: number,
  ) {}

  check(key: string): boolean {
    const now = Date.now();
    this.prune(key, now);

    const timestamps = this.windows.get(key)!;
    if (timestamps.length >= this.maxRequests) {
      return false;
    }

    timestamps.push(now);
    return true;
  }

  getHeaders(key: string): RateLimitHeaders {
    const now = Date.now();
    this.prune(key, now);

    const timestamps = this.windows.get(key) ?? [];
    const remaining = Math.max(0, this.maxRequests - timestamps.length);
    const resetMs = timestamps.length > 0 ? timestamps[0]! + this.windowMs : now + this.windowMs;
    const retryAfterSec = remaining === 0 && timestamps.length > 0
      ? Math.ceil((timestamps[0]! + this.windowMs - now) / 1000)
      : 0;

    return {
      limit: this.maxRequests,
      remaining,
      reset: Math.ceil(resetMs / 1000),
      retryAfter: retryAfterSec > 0 ? retryAfterSec : null,
    };
  }

  private prune(key: string, now: number) {
    const cutoff = now - this.windowMs;
    let timestamps = this.windows.get(key);
    if (!timestamps) {
      timestamps = [];
      this.windows.set(key, timestamps);
      return;
    }
    while (timestamps.length > 0 && timestamps[0]! < cutoff) {
      timestamps.shift();
    }
    // Clean up empty keys to prevent memory leak
    if (timestamps.length === 0) {
      this.windows.delete(key);
      // Re-set for current check() call that expects the key to exist
      this.windows.set(key, []);
    }
  }
}
