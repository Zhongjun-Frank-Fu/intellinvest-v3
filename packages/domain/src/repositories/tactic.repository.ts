import { eq, desc, inArray } from 'drizzle-orm';
import { tactics } from '../schema/tactics.js';
import { strategyVersions } from '../schema/strategies.js';
import type { DatabaseClient } from '../db.js';

export class TacticRepository {
  constructor(private db: DatabaseClient) {}

  /** Find tactics for a specific strategy version. */
  async findByStrategyVersionId(strategyVersionId: string) {
    return this.db
      .select()
      .from(tactics)
      .where(eq(tactics.strategyVersionId, strategyVersionId));
  }

  /**
   * Find tactics for the current (latest) version of a strategy.
   * Joins through strategy_versions to locate the correct version.
   */
  async findByStrategyId(strategyId: string) {
    // Find the latest version for this strategy
    const latestVersion = await this.db
      .select()
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, strategyId))
      .orderBy(desc(strategyVersions.version))
      .limit(1);

    if (latestVersion.length === 0) return [];

    return this.db
      .select()
      .from(tactics)
      .where(eq(tactics.strategyVersionId, latestVersion[0]!.id));
  }

  /** Find a single tactic by ID. */
  async findById(id: string) {
    const result = await this.db
      .select()
      .from(tactics)
      .where(eq(tactics.id, id));
    return result[0] ?? null;
  }

  /** Create a new tactic. */
  async create(data: {
    strategyVersionId: string;
    title: string;
    description: string;
    actionType: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research';
    targetAsset?: string;
    frequency: 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly';
    parameters?: Record<string, unknown>;
    priority?: number;
    aiRunId?: string;
  }) {
    const [row] = await this.db
      .insert(tactics)
      .values(data)
      .returning();
    return row!;
  }

  /** Bulk insert tactics. */
  async createMany(items: Array<{
    strategyVersionId: string;
    title: string;
    description: string;
    actionType: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research';
    targetAsset?: string;
    frequency: 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly';
    parameters?: Record<string, unknown>;
    priority?: number;
    aiRunId?: string;
  }>) {
    if (items.length === 0) return [];
    return this.db.insert(tactics).values(items).returning();
  }

  /** Count tactics for a strategy version. */
  async countByStrategyVersionId(strategyVersionId: string) {
    const result = await this.db
      .select()
      .from(tactics)
      .where(eq(tactics.strategyVersionId, strategyVersionId));
    return result.length;
  }

  /** Update a tactic by ID. */
  async update(id: string, data: {
    title?: string;
    description?: string;
    actionType?: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research';
    targetAsset?: string | null;
    frequency?: 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly';
    priority?: number;
    status?: 'active' | 'paused' | 'completed' | 'cancelled';
  }) {
    const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() };
    if (data.title !== undefined) updates.title = data.title;
    if (data.description !== undefined) updates.description = data.description;
    if (data.actionType !== undefined) updates.actionType = data.actionType;
    if (data.targetAsset !== undefined) updates.targetAsset = data.targetAsset;
    if (data.frequency !== undefined) updates.frequency = data.frequency;
    if (data.priority !== undefined) updates.priority = data.priority;
    if (data.status !== undefined) updates.status = data.status;

    const [row] = await this.db
      .update(tactics)
      .set(updates)
      .where(eq(tactics.id, id))
      .returning();
    return row ?? null;
  }

  /** Delete a tactic by ID. */
  async delete(id: string) {
    const [deleted] = await this.db
      .delete(tactics)
      .where(eq(tactics.id, id))
      .returning();
    return deleted ?? null;
  }

  /** Cancel all active tactics for a strategy version (lifecycle: version superseded). */
  async cancelByVersionId(strategyVersionId: string) {
    return this.db
      .update(tactics)
      .set({ status: 'cancelled', updatedAt: new Date().toISOString() })
      .where(eq(tactics.strategyVersionId, strategyVersionId));
  }

  /** Bulk delete tactics by strategy version IDs (cascade helper). */
  async deleteByVersionIds(versionIds: string[]) {
    if (versionIds.length === 0) return;
    await this.db
      .delete(tactics)
      .where(inArray(tactics.strategyVersionId, versionIds));
  }

  /** Get tactic IDs by version IDs (for cascade to tasks). */
  async findIdsByVersionIds(versionIds: string[]): Promise<string[]> {
    if (versionIds.length === 0) return [];
    const rows = await this.db
      .select({ id: tactics.id })
      .from(tactics)
      .where(inArray(tactics.strategyVersionId, versionIds));
    return rows.map((r) => r.id);
  }
}
