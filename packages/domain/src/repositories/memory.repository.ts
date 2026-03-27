import { eq, and, desc } from 'drizzle-orm';
import { userMemories } from '../schema/user-memory.js';
import type { DatabaseClient } from '../db.js';

type MemoryCategory = 'preference' | 'behavior' | 'emotion' | 'constraint';

export class MemoryRepository {
  constructor(private db: DatabaseClient) {}

  /** Find recent memories for a user, newest first. */
  async findRecent(userId: string, limit = 10) {
    return this.db
      .select()
      .from(userMemories)
      .where(eq(userMemories.userId, userId))
      .orderBy(desc(userMemories.updatedAt))
      .limit(limit);
  }

  /** Find memories by category. */
  async findByCategory(userId: string, category: MemoryCategory) {
    return this.db
      .select()
      .from(userMemories)
      .where(and(eq(userMemories.userId, userId), eq(userMemories.category, category)));
  }

  /** Upsert a memory — update if (userId, category, key) exists, create otherwise. */
  async upsert(userId: string, category: string, key: string, value: string) {
    // Cast to enum for type safety
    const cat = category as MemoryCategory;
    const existing = await this.db
      .select()
      .from(userMemories)
      .where(and(
        eq(userMemories.userId, userId),
        eq(userMemories.category, cat),
        eq(userMemories.key, key),
      ))
      .limit(1);

    if (existing[0]) {
      const [row] = await this.db
        .update(userMemories)
        .set({ value, updatedAt: new Date().toISOString() })
        .where(eq(userMemories.id, existing[0].id))
        .returning();
      return row!;
    }

    const [row] = await this.db
      .insert(userMemories)
      .values({ userId, category: cat, key, value })
      .returning();
    return row!;
  }

  /** Delete a specific memory. */
  async delete(id: string, userId: string) {
    await this.db
      .delete(userMemories)
      .where(and(eq(userMemories.id, id), eq(userMemories.userId, userId)));
  }

  /** Delete all memories for a user (GDPR). */
  async deleteByUserId(userId: string) {
    await this.db.delete(userMemories).where(eq(userMemories.userId, userId));
  }
}
