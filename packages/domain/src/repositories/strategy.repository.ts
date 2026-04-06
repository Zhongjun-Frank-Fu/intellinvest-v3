import { eq, and, sql, inArray } from 'drizzle-orm';
import { strategies, strategyVersions } from '../schema/strategies.js';
import type { DatabaseClient } from '../db.js';

export interface CreateStrategyDTO {
  userId: string;
  goalId: string;
  name: string;
}

export interface UpdateStrategyDTO {
  name?: string;
  goalId?: string;
}

export interface CreateStrategyVersionDTO {
  strategyId: string;
  version: number;
  methodology: string;
  assetAllocation: Record<string, unknown>;
  riskParameters: Record<string, unknown>;
  constraints?: Record<string, unknown> | null;
  rationale?: string;
  aiRunId?: string;
  changeReason?: string;
  expectedReturn?: number;
  riskScore?: number;
  diversificationScore?: number;
  maxDrawdownEstimate?: number;
  sharpeEstimate?: number;
  backtestConfig?: Record<string, unknown> | null;
}

export class StrategyRepository {
  constructor(private db: DatabaseClient) {}

  async findById(id: string) {
    const result = await this.db
      .select()
      .from(strategies)
      .where(eq(strategies.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  async findByUserId(userId: string, limit: number, offset: number) {
    return this.db
      .select()
      .from(strategies)
      .where(eq(strategies.userId, userId))
      .limit(limit)
      .offset(offset);
  }

  async countByUserId(userId: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(strategies)
      .where(eq(strategies.userId, userId));
    return Number(result[0]?.count ?? 0);
  }

  /** Find active strategies for a user (for task generation context). */
  async findActiveByUserId(userId: string) {
    return this.db
      .select()
      .from(strategies)
      .where(and(eq(strategies.userId, userId), eq(strategies.status, 'active')));
  }

  async findByGoalId(goalId: string) {
    return this.db
      .select()
      .from(strategies)
      .where(eq(strategies.goalId, goalId));
  }

  async countByGoalId(goalId: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(strategies)
      .where(eq(strategies.goalId, goalId));
    return Number(result[0]?.count ?? 0);
  }

  async getNextVersionNumber(goalId: string): Promise<number> {
    const result = await this.db
      .select({ maxVersion: sql<number>`coalesce(max(${strategyVersions.version}), 0)` })
      .from(strategyVersions)
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(eq(strategies.goalId, goalId));
    return (Number(result[0]?.maxVersion ?? 0)) + 1;
  }

  async create(data: CreateStrategyDTO) {
    const [strategy] = await this.db
      .insert(strategies)
      .values(data)
      .returning();
    return strategy!;
  }

  async update(id: string, userId: string, data: UpdateStrategyDTO) {
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (data.name !== undefined) updates.name = data.name;
    if (data.goalId !== undefined) updates.goalId = data.goalId;

    const [strategy] = await this.db
      .update(strategies)
      .set(updates)
      .where(and(eq(strategies.id, id), eq(strategies.userId, userId)))
      .returning();
    return strategy ?? null;
  }

  async updateStatus(
    id: string,
    userId: string,
    status: 'draft' | 'active' | 'paused' | 'archived',
  ) {
    const [strategy] = await this.db
      .update(strategies)
      .set({ status, updatedAt: new Date().toISOString() })
      .where(and(eq(strategies.id, id), eq(strategies.userId, userId)))
      .returning();
    return strategy ?? null;
  }

  /** Delete a strategy by id + user_id. Returns deleted row or null. */
  async delete(id: string, userId: string) {
    const [deleted] = await this.db
      .delete(strategies)
      .where(and(eq(strategies.id, id), eq(strategies.userId, userId)))
      .returning();
    return deleted ?? null;
  }

  /** Delete all versions for a strategy. Used before deleting the strategy itself. */
  async deleteVersionsByStrategyId(strategyId: string) {
    await this.db
      .delete(strategyVersions)
      .where(eq(strategyVersions.strategyId, strategyId));
  }

  /** Get version IDs for a strategy (needed for cascade deletion of tactics). */
  async getVersionIdsByStrategyId(strategyId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: strategyVersions.id })
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, strategyId));
    return rows.map((r) => r.id);
  }

  async createVersion(data: CreateStrategyVersionDTO) {
    const [version] = await this.db
      .insert(strategyVersions)
      .values(data)
      .returning();
    return version!;
  }

  async findVersionsByStrategyId(strategyId: string) {
    return this.db
      .select()
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, strategyId));
  }

  /** Update fitness score, evaluation timestamp, or computed metrics on a version row. */
  async updateVersion(versionId: string, data: {
    fitnessScore?: number;
    fitnessEvaluatedAt?: string;
    expectedReturn?: number;
    riskScore?: number;
    diversificationScore?: number;
    maxDrawdownEstimate?: number;
    sharpeEstimate?: number;
    backtestConfig?: Record<string, unknown> | null;
  }) {
    const updates: Record<string, unknown> = {};
    if (data.fitnessScore !== undefined) updates.fitnessScore = data.fitnessScore;
    if (data.fitnessEvaluatedAt !== undefined) updates.fitnessEvaluatedAt = data.fitnessEvaluatedAt;
    if (data.expectedReturn !== undefined) updates.expectedReturn = data.expectedReturn;
    if (data.riskScore !== undefined) updates.riskScore = data.riskScore;
    if (data.diversificationScore !== undefined) updates.diversificationScore = data.diversificationScore;
    if (data.maxDrawdownEstimate !== undefined) updates.maxDrawdownEstimate = data.maxDrawdownEstimate;
    if (data.sharpeEstimate !== undefined) updates.sharpeEstimate = data.sharpeEstimate;
    if (data.backtestConfig !== undefined) updates.backtestConfig = data.backtestConfig;

    const [version] = await this.db
      .update(strategyVersions)
      .set(updates)
      .where(eq(strategyVersions.id, versionId))
      .returning();
    return version ?? null;
  }
}
