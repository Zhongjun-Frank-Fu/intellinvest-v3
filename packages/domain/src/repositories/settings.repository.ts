import { eq } from 'drizzle-orm';
import { userSettings } from '../schema/settings.js';
import type { DatabaseClient } from '../db.js';

export class SettingsRepository {
  constructor(private db: DatabaseClient) {}

  /** Get settings for a user (creates defaults if none exist). */
  async getByUserId(userId: string) {
    const result = await this.db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    if (result[0]) return result[0];

    // Auto-create default settings on first access
    const [row] = await this.db
      .insert(userSettings)
      .values({ userId })
      .returning();
    return row!;
  }

  /** Update settings for a user. */
  async update(userId: string, data: Partial<{
    theme: 'light' | 'dark' | 'auto';
    language: string;
    currency: string;
    timezone: string;
    notificationsEnabled: Record<string, boolean>;
    tradingDefaults: Record<string, unknown>;
  }>) {
    // Ensure settings exist first
    await this.getByUserId(userId);

    const [row] = await this.db
      .update(userSettings)
      .set({
        ...data,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(userSettings.userId, userId))
      .returning();
    return row!;
  }

  /** Delete settings (for account deletion). */
  async deleteByUserId(userId: string) {
    await this.db.delete(userSettings).where(eq(userSettings.userId, userId));
  }
}
