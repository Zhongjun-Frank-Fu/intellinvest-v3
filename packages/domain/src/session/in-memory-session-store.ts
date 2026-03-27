import type { ISessionStore } from './session-store.js';

interface StoreEntry {
  state: unknown;
  expiresAt: number;
}

/**
 * In-memory session store — development/testing fallback.
 * Data is lost on process restart.
 */
export class InMemorySessionStore implements ISessionStore {
  private store = new Map<string, StoreEntry>();

  async get(conversationId: string): Promise<unknown | null> {
    const entry = this.store.get(conversationId);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(conversationId);
      return null;
    }
    return entry.state;
  }

  async set(conversationId: string, state: unknown, ttl = 86_400_000): Promise<void> {
    this.store.set(conversationId, { state, expiresAt: Date.now() + ttl });
  }

  async delete(conversationId: string): Promise<void> {
    this.store.delete(conversationId);
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }

  /** Number of entries (for testing/debugging). */
  get size(): number {
    return this.store.size;
  }
}
