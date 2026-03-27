/**
 * L1 in-memory LRU cache for market data (ADR-005 §2.1)
 *
 * Architecture: L1 (this) → L2 (SQLite/DB) → L3 (External API)
 * - TTL-based expiration
 * - True LRU eviction (accessed items move to end)
 * - Hit/miss stats for observability
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/** TTL presets (milliseconds) */
export const CACHE_TTL = {
  QUOTE: 60_000,        // 60s — stock quotes
  INDEX: 300_000,        // 5min — market indices
  INDICATOR: 1_800_000,  // 30min — technical indicators
  NEWS: 1_800_000,       // 30min — news articles
  SECTOR: 86_400_000,    // 24h — sector performance (daily)
  MOVER: 86_400_000,     // 24h — market movers (daily)
  SENTIMENT: 900_000,    // 15min — social sentiment
} as const;

export class MarketCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private maxSize: number;
  private hits = 0;
  private misses = 0;

  constructor(maxSize = 500) {
    this.maxSize = maxSize;
  }

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses++;
      return undefined;
    }
    // LRU: move to end (most recently used)
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits++;
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    // If key exists, delete first (to reposition at end)
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    // Evict LRU (first entry) if at capacity
    if (this.store.size >= this.maxSize) {
      const firstKey = this.store.keys().next().value;
      if (firstKey !== undefined) this.store.delete(firstKey);
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  /** Invalidate all keys matching a prefix (e.g., 'quote:' clears all quotes). */
  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) this.store.delete(key);
    }
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }

  /** Cache statistics for observability (ADR-005 §4) */
  get stats() {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? Math.round((this.hits / total) * 100) : 0,
      size: this.store.size,
      maxSize: this.maxSize,
    };
  }

  resetStats(): void {
    this.hits = 0;
    this.misses = 0;
  }
}
