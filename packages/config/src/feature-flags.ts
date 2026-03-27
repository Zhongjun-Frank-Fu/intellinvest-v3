/**
 * Runtime feature flag reader with in-memory cache.
 * Data Architecture v0.2 — Layer E (Operational / Config)
 *
 * Usage:
 *   const flags = new FeatureFlagReader(flagRepo);
 *   if (await flags.isEnabled('ai.emotion_detection')) { ... }
 */

export interface FlagStore {
  getFlag(key: string): Promise<{ enabled: boolean } | null>;
  listFlags(): Promise<Array<{ flagKey: string; enabled: boolean }>>;
}

export class FeatureFlagReader {
  private cache = new Map<string, { enabled: boolean; cachedAt: number }>();
  private readonly cacheTtlMs: number;

  constructor(
    private store: FlagStore,
    opts?: { cacheTtlMs?: number },
  ) {
    this.cacheTtlMs = opts?.cacheTtlMs ?? 60_000; // 1 min default
  }

  /** Check if a flag is enabled. Returns false if flag doesn't exist. */
  async isEnabled(key: string): Promise<boolean> {
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.cachedAt < this.cacheTtlMs) {
      return cached.enabled;
    }

    try {
      const flag = await this.store.getFlag(key);
      const enabled = flag?.enabled ?? false;
      this.cache.set(key, { enabled, cachedAt: Date.now() });
      return enabled;
    } catch {
      // On DB error, return cached value or false
      return cached?.enabled ?? false;
    }
  }

  /** Pre-load all flags into cache. Call at startup for warm cache. */
  async warmCache(): Promise<void> {
    try {
      const flags = await this.store.listFlags();
      const now = Date.now();
      for (const flag of flags) {
        this.cache.set(flag.flagKey, { enabled: flag.enabled, cachedAt: now });
      }
    } catch {
      // Non-critical — flags will load on-demand
    }
  }

  /** Invalidate cache for a specific key or all. */
  invalidate(key?: string): void {
    if (key) {
      this.cache.delete(key);
    } else {
      this.cache.clear();
    }
  }
}
