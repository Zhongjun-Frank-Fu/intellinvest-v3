import { eq, and, sql } from 'drizzle-orm';
import { userGoals } from '../schema/strategies.js';
import type { DatabaseClient } from '../db.js';

export interface CreateGoalDTO {
  userId: string;
  title: string;
  description?: string;
  targetAmount?: string;
  targetDate?: string;
  priority?: number;
}

export interface UpdateGoalDTO {
  title?: string;
  description?: string;
  targetAmount?: string;
  targetDate?: string;
  priority?: number;
  status?: 'active' | 'achieved' | 'abandoned';
}

export class GoalRepository {
  constructor(private db: DatabaseClient) {}

  async findById(id: string) {
    const result = await this.db
      .select()
      .from(userGoals)
      .where(eq(userGoals.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  async findByUserId(userId: string, limit: number, offset: number) {
    return this.db
      .select()
      .from(userGoals)
      .where(eq(userGoals.userId, userId))
      .limit(limit)
      .offset(offset);
  }

  async countByUserId(userId: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(userGoals)
      .where(eq(userGoals.userId, userId));
    return Number(result[0]?.count ?? 0);
  }

  async create(data: CreateGoalDTO) {
    const [goal] = await this.db
      .insert(userGoals)
      .values(data)
      .returning();
    return goal!;
  }

  async update(id: string, userId: string, data: UpdateGoalDTO) {
    const [goal] = await this.db
      .update(userGoals)
      .set({ ...data, updatedAt: new Date().toISOString() })
      .where(and(eq(userGoals.id, id), eq(userGoals.userId, userId)))
      .returning();
    return goal ?? null;
  }

  async delete(id: string, userId: string) {
    const [deleted] = await this.db
      .delete(userGoals)
      .where(and(eq(userGoals.id, id), eq(userGoals.userId, userId)))
      .returning();
    return deleted ?? null;
  }
}
