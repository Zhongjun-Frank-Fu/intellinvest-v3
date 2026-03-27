import type { ISessionStore } from './session-store.js';

interface Logger {
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

/**
 * Write-through session store — Redis primary with InMemory fallback + async DB persist.
 *
 * Behavior:
 * - Reads/writes go to Redis (primary)
 * - On Redis failure, degrades to InMemory (fallback)
 * - Every write triggers a fire-and-forget DB persist (async, non-blocking)
 * - DB persist failures are logged but never throw
 */
export class WriteThroughSessionStore implements ISessionStore {
  constructor(
    private primary: ISessionStore,
    private fallback: ISessionStore,
    private dbPersist: (conversationId: string, state: unknown) => Promise<void>,
    private logger: Logger,
  ) {}

  async get(conversationId: string): Promise<unknown | null> {
    try {
      return await this.primary.get(conversationId);
    } catch (err) {
      this.logger.warn({ err }, '[SessionStore] Primary get failed, using fallback');
      return this.fallback.get(conversationId);
    }
  }

  async set(conversationId: string, state: unknown, ttl?: number): Promise<void> {
    try {
      await this.primary.set(conversationId, state, ttl);
    } catch (err) {
      this.logger.warn({ err }, '[SessionStore] Primary set failed, using fallback');
      await this.fallback.set(conversationId, state, ttl);
    }
    // Async DB write-through — fire-and-forget
    this.dbPersist(conversationId, state).catch((e) =>
      this.logger.error({ err: e }, '[SessionStore] DB persist failed'),
    );
  }

  async delete(conversationId: string): Promise<void> {
    await this.primary.delete(conversationId).catch(() => {});
    await this.fallback.delete(conversationId).catch(() => {});
  }

  async isHealthy(): Promise<boolean> {
    return this.primary.isHealthy();
  }
}
