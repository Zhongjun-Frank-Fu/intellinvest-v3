import { eq } from 'drizzle-orm';
import { featureFlags } from '../schema/feature-flags.js';
import type { DatabaseClient } from '../db.js';

export class FeatureFlagRepository {
  constructor(private db: DatabaseClient) {}

  /** Get a flag by key. */
  async getFlag(key: string) {
    const result = await this.db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.flagKey, key))
      .limit(1);
    return result[0] ?? null;
  }

  /** Set a flag value. */
  async setFlag(key: string, enabled: boolean, updatedBy?: string) {
    const now = new Date().toISOString();
    await this.db
      .insert(featureFlags)
      .values({ flagKey: key, enabled, updatedBy, updatedAt: now })
      .onConflictDoUpdate({
        target: featureFlags.flagKey,
        set: { enabled, updatedBy, updatedAt: now },
      });
  }

  /** List all flags. */
  async listFlags() {
    return this.db.select().from(featureFlags);
  }

  /** List flags by scope. */
  async getFlagsForScope(scope: 'global' | 'user') {
    return this.db
      .select()
      .from(featureFlags)
      .where(eq(featureFlags.scope, scope));
  }
}
