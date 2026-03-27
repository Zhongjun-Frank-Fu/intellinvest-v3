/**
 * ITokenBudget — Atomic token budget counter interface (ADR-010).
 *
 * Tracks daily and monthly token consumption per user.
 * Redis implementation uses Lua scripting for atomic check+increment.
 */

export interface ITokenBudget {
  /** Attempt to consume tokens. Returns whether the operation was allowed and remaining budget. */
  consume(userId: string, tokens: number): Promise<{ allowed: boolean; remaining: number }>;
}

/** Minimal Redis client interface for token budget. */
export interface BudgetRedisLike {
  eval(script: string, numkeys: number, ...args: unknown[]): Promise<unknown>;
}

/**
 * Redis-backed atomic token budget counter.
 *
 * Uses a Lua script for atomic check + increment to prevent concurrent overspend.
 * Keys auto-expire: daily keys after 24h, monthly keys after 31 days.
 */
export class RedisTokenBudget implements ITokenBudget {
  private readonly luaScript = `
    local daily = tonumber(redis.call('GET', KEYS[1]) or '0')
    local monthly = tonumber(redis.call('GET', KEYS[2]) or '0')
    local tokens = tonumber(ARGV[1])
    local dailyLimit = tonumber(ARGV[2])
    local monthlyLimit = tonumber(ARGV[3])
    if daily + tokens > dailyLimit or monthly + tokens > monthlyLimit then
      return {0, dailyLimit - daily, monthlyLimit - monthly}
    end
    redis.call('INCRBY', KEYS[1], tokens)
    redis.call('INCRBY', KEYS[2], tokens)
    redis.call('EXPIRE', KEYS[1], 86400)
    redis.call('EXPIRE', KEYS[2], 2678400)
    return {1, dailyLimit - daily - tokens, monthlyLimit - monthly - tokens}
  `;

  constructor(
    private redis: BudgetRedisLike,
    private dailyLimit: number,
    private monthlyLimit: number,
  ) {}

  async consume(userId: string, tokens: number): Promise<{ allowed: boolean; remaining: number }> {
    const today = new Date().toISOString().slice(0, 10);
    const month = new Date().toISOString().slice(0, 7);
    const dailyKey = `budget:daily:${userId}:${today}`;
    const monthlyKey = `budget:monthly:${userId}:${month}`;

    const result = await this.redis.eval(
      this.luaScript, 2, dailyKey, monthlyKey,
      tokens, this.dailyLimit, this.monthlyLimit,
    ) as [number, number, number];

    return { allowed: result[0] === 1, remaining: Math.min(result[1], result[2]) };
  }
}

/**
 * In-memory token budget counter — development/testing fallback.
 */
export class InMemoryTokenBudget implements ITokenBudget {
  private daily = new Map<string, number>();
  private monthly = new Map<string, number>();

  async consume(userId: string, tokens: number): Promise<{ allowed: boolean; remaining: number }> {
    const today = new Date().toISOString().slice(0, 10);
    const month = new Date().toISOString().slice(0, 7);
    const dailyKey = `${userId}:${today}`;
    const monthlyKey = `${userId}:${month}`;

    const dailyUsed = this.daily.get(dailyKey) ?? 0;
    const monthlyUsed = this.monthly.get(monthlyKey) ?? 0;

    if (dailyUsed + tokens > this.dailyLimit || monthlyUsed + tokens > this.monthlyLimit) {
      return {
        allowed: false,
        remaining: Math.min(this.dailyLimit - dailyUsed, this.monthlyLimit - monthlyUsed),
      };
    }

    this.daily.set(dailyKey, dailyUsed + tokens);
    this.monthly.set(monthlyKey, monthlyUsed + tokens);

    return {
      allowed: true,
      remaining: Math.min(this.dailyLimit - dailyUsed - tokens, this.monthlyLimit - monthlyUsed - tokens),
    };
  }

  constructor(
    private dailyLimit: number,
    private monthlyLimit: number,
  ) {}
}
