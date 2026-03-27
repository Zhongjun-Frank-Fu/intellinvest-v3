import type { ISessionStore } from './session-store.js';

/** Minimal Redis client interface — compatible with ioredis. */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: unknown[]): Promise<unknown>;
  del(key: string | string[]): Promise<number>;
  ping(): Promise<string>;
}

/**
 * Redis-backed session store (ADR-010 L0 layer).
 *
 * Uses JSON serialization for state storage.
 * Version migration is handled by the caller (WriteThroughSessionStore or bridge),
 * not by this class — keeps the domain layer free of API-layer types.
 */
export class RedisSessionStore implements ISessionStore {
  constructor(
    private redis: RedisLike,
    private defaultTtlMs: number = 86_400_000,
  ) {}

  async get(conversationId: string): Promise<unknown | null> {
    const raw = await this.redis.get(`session:${conversationId}`);
    if (!raw) return null;
    return JSON.parse(raw);
  }

  async set(conversationId: string, state: unknown, ttl?: number): Promise<void> {
    const ttlMs = ttl ?? this.defaultTtlMs;
    await this.redis.set(
      `session:${conversationId}`,
      JSON.stringify(state),
      'PX',
      ttlMs,
    );
  }

  async delete(conversationId: string): Promise<void> {
    await this.redis.del(`session:${conversationId}`);
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.redis.ping();
      return true;
    } catch {
      return false;
    }
  }
}
