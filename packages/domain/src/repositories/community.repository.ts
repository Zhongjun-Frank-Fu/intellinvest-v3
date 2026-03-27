import { eq, desc, sql, and } from 'drizzle-orm';
import { publishedStrategies, strategyReviews, strategyClones } from '../schema/community.js';
import type { DatabaseClient } from '../db.js';

export interface PublishStrategyDTO {
  strategyId: string;
  authorId: string;
  title: string;
  description?: string;
  tags?: string[];
  riskLevel: 'conservative' | 'moderate' | 'aggressive';
  expectedReturn?: string;
}

export class CommunityRepository {
  constructor(private db: DatabaseClient) {}

  // ── Published Strategies ──

  /** List published strategies, newest first. */
  async findPublished(limit = 20, offset = 0) {
    return this.db
      .select()
      .from(publishedStrategies)
      .where(eq(publishedStrategies.status, 'published'))
      .orderBy(desc(publishedStrategies.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count published strategies. */
  async countPublished(): Promise<number> {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(publishedStrategies)
      .where(eq(publishedStrategies.status, 'published'));
    return result[0]?.count ?? 0;
  }

  /** Find trending (most cloned). */
  async findTrending(limit = 10) {
    return this.db
      .select()
      .from(publishedStrategies)
      .where(eq(publishedStrategies.status, 'published'))
      .orderBy(desc(publishedStrategies.cloneCount))
      .limit(limit);
  }

  /** Find top rated. */
  async findTopRated(limit = 10) {
    return this.db
      .select()
      .from(publishedStrategies)
      .where(eq(publishedStrategies.status, 'published'))
      .orderBy(desc(publishedStrategies.avgRating))
      .limit(limit);
  }

  /** Find by id. */
  async findById(id: string) {
    const result = await this.db
      .select()
      .from(publishedStrategies)
      .where(eq(publishedStrategies.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  /** Publish a strategy. */
  async publish(dto: PublishStrategyDTO) {
    const [row] = await this.db
      .insert(publishedStrategies)
      .values({
        strategyId: dto.strategyId,
        authorId: dto.authorId,
        title: dto.title,
        description: dto.description,
        tags: dto.tags ?? [],
        riskLevel: dto.riskLevel,
        expectedReturn: dto.expectedReturn,
      })
      .returning();
    return row!;
  }

  /** Unlist a published strategy. */
  async unlist(id: string) {
    const [row] = await this.db
      .update(publishedStrategies)
      .set({ status: 'unlisted', updatedAt: new Date().toISOString() })
      .where(eq(publishedStrategies.id, id))
      .returning();
    return row ?? null;
  }

  // ── Reviews ──

  /** List reviews for a published strategy. */
  async findReviews(publishedStrategyId: string, limit = 20, offset = 0) {
    return this.db
      .select()
      .from(strategyReviews)
      .where(eq(strategyReviews.publishedStrategyId, publishedStrategyId))
      .orderBy(desc(strategyReviews.createdAt))
      .limit(limit)
      .offset(offset);
  }

  /** Count reviews. */
  async countReviews(publishedStrategyId: string): Promise<number> {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(strategyReviews)
      .where(eq(strategyReviews.publishedStrategyId, publishedStrategyId));
    return result[0]?.count ?? 0;
  }

  /** Add a review. */
  async addReview(publishedStrategyId: string, authorId: string, rating: number, comment?: string) {
    const [review] = await this.db
      .insert(strategyReviews)
      .values({ publishedStrategyId, authorId, rating, comment })
      .returning();

    // Update avg rating and review count on the published strategy
    const allReviews = await this.db
      .select({ rating: strategyReviews.rating })
      .from(strategyReviews)
      .where(eq(strategyReviews.publishedStrategyId, publishedStrategyId));

    const avg = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
    await this.db
      .update(publishedStrategies)
      .set({
        avgRating: avg.toFixed(2),
        reviewCount: allReviews.length,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(publishedStrategies.id, publishedStrategyId));

    return review!;
  }

  // ── Clones ──

  /** Record a clone. */
  async recordClone(publishedStrategyId: string, userId: string, clonedStrategyId: string) {
    const [clone] = await this.db
      .insert(strategyClones)
      .values({ publishedStrategyId, userId, clonedStrategyId })
      .returning();

    // Increment clone count
    await this.db.run(
      sql`UPDATE published_strategies SET clone_count = clone_count + 1, updated_at = datetime('now') WHERE id = ${publishedStrategyId}`,
    );

    return clone!;
  }

  /** Check if user already cloned. */
  async hasCloned(publishedStrategyId: string, userId: string): Promise<boolean> {
    const result = await this.db
      .select({ id: strategyClones.id })
      .from(strategyClones)
      .where(and(
        eq(strategyClones.publishedStrategyId, publishedStrategyId),
        eq(strategyClones.userId, userId),
      ))
      .limit(1);
    return result.length > 0;
  }
}
