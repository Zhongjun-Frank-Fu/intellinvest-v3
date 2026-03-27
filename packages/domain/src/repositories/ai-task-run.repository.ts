import { eq, and, desc, sql } from 'drizzle-orm';
import { aiTaskRuns } from '../schema/ai-task-runs.js';
import type { DatabaseClient } from '../db.js';

export interface CreateAiTaskRunDTO {
  userId: string;
  useCase: string;
  input: string; // JSON string
  traceId: string;
}

export class AiTaskRunRepository {
  constructor(private db: DatabaseClient) {}

  async create(dto: CreateAiTaskRunDTO) {
    const rows = await this.db
      .insert(aiTaskRuns)
      .values({
        userId: dto.userId,
        useCase: dto.useCase,
        input: dto.input,
        traceId: dto.traceId,
        status: 'pending',
      })
      .returning();
    return rows[0]!;
  }

  async findById(id: string) {
    const rows = await this.db
      .select()
      .from(aiTaskRuns)
      .where(eq(aiTaskRuns.id, id));
    return rows[0] ?? null;
  }

  async findByUserId(userId: string, limit = 20, offset = 0) {
    return this.db
      .select()
      .from(aiTaskRuns)
      .where(eq(aiTaskRuns.userId, userId))
      .orderBy(desc(aiTaskRuns.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async markRunning(id: string) {
    await this.db
      .update(aiTaskRuns)
      .set({ status: 'running', startedAt: new Date().toISOString() })
      .where(eq(aiTaskRuns.id, id));
  }

  async markCompleted(id: string, output: string, aiRunId?: string) {
    await this.db
      .update(aiTaskRuns)
      .set({
        status: 'completed',
        output,
        aiRunId: aiRunId ?? null,
        completedAt: new Date().toISOString(),
      })
      .where(eq(aiTaskRuns.id, id));
  }

  async markFailed(id: string, errorMessage: string) {
    await this.db
      .update(aiTaskRuns)
      .set({
        status: 'failed',
        errorMessage,
        completedAt: new Date().toISOString(),
      })
      .where(eq(aiTaskRuns.id, id));
  }

  async countByUserId(userId: string): Promise<number> {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(aiTaskRuns)
      .where(eq(aiTaskRuns.userId, userId));
    return result[0]?.count ?? 0;
  }
}
