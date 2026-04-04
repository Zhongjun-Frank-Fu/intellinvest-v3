import { eq, and, sql, gte, lte, inArray } from 'drizzle-orm';
import { dailyTasks } from '../schema/tasks.js';
import { tasks } from '../schema/tasks.js';
import { tactics } from '../schema/tactics.js';
import { strategyVersions } from '../schema/strategies.js';
import { strategies } from '../schema/strategies.js';
import type { DatabaseClient } from '../db.js';

export class DailyTaskRepository {
  constructor(private db: DatabaseClient) {}

  async findById(id: string) {
    const result = await this.db
      .select()
      .from(dailyTasks)
      .where(eq(dailyTasks.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  /** Find a daily task by ID and verify ownership in a single query */
  async findByIdAndUser(dailyTaskId: string, userId: string) {
    const result = await this.db
      .select({
        dailyTask: dailyTasks,
        task: tasks,
        tacticTitle: tactics.title,
        strategyName: strategies.name,
        strategyId: strategies.id,
        strategyVersion: strategyVersions.version,
        strategyCurrentVersion: strategies.currentVersion,
      })
      .from(dailyTasks)
      .innerJoin(tasks, eq(dailyTasks.taskId, tasks.id))
      .innerJoin(tactics, eq(tasks.tacticId, tactics.id))
      .innerJoin(strategyVersions, eq(tactics.strategyVersionId, strategyVersions.id))
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(eq(dailyTasks.id, dailyTaskId), eq(strategies.userId, userId)),
      )
      .limit(1);
    return result[0] ?? null;
  }

  /** Verify that a daily task belongs to a user (via JOIN chain) */
  async belongsToUser(dailyTaskId: string, userId: string): Promise<boolean> {
    const result = await this.db
      .select({ id: dailyTasks.id })
      .from(dailyTasks)
      .innerJoin(tasks, eq(dailyTasks.taskId, tasks.id))
      .innerJoin(tactics, eq(tasks.tacticId, tactics.id))
      .innerJoin(strategyVersions, eq(tactics.strategyVersionId, strategyVersions.id))
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(eq(dailyTasks.id, dailyTaskId), eq(strategies.userId, userId)),
      )
      .limit(1);
    return result.length > 0;
  }

  async findByDateAndUser(userId: string, date: string, limit: number, offset: number) {
    return this.db
      .select({
        dailyTask: dailyTasks,
        task: tasks,
        tacticTitle: tactics.title,
        strategyName: strategies.name,
        strategyId: strategies.id,
        strategyVersion: strategyVersions.version,
        strategyCurrentVersion: strategies.currentVersion,
      })
      .from(dailyTasks)
      .innerJoin(tasks, eq(dailyTasks.taskId, tasks.id))
      .innerJoin(tactics, eq(tasks.tacticId, tactics.id))
      .innerJoin(strategyVersions, eq(tactics.strategyVersionId, strategyVersions.id))
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(
          eq(dailyTasks.scheduledDate, date),
          eq(strategies.userId, userId),
        ),
      )
      .limit(limit)
      .offset(offset);
  }

  async countByDateAndUser(userId: string, date: string) {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(dailyTasks)
      .innerJoin(tasks, eq(dailyTasks.taskId, tasks.id))
      .innerJoin(tactics, eq(tasks.tacticId, tactics.id))
      .innerJoin(strategyVersions, eq(tactics.strategyVersionId, strategyVersions.id))
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(
          eq(dailyTasks.scheduledDate, date),
          eq(strategies.userId, userId),
        ),
      );
    return Number(result[0]?.count ?? 0);
  }

  /** Create a task (parent of daily tasks). */
  async createTask(data: {
    tacticId: string;
    title: string;
    description?: string;
    actionType: 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research' | 'alert';
    targetAsset?: string;
    targetQuantity?: string;
    dueDate?: string;
    aiRunId?: string;
  }) {
    const [row] = await this.db.insert(tasks).values(data).returning();
    return row!;
  }

  /** Create a daily task. */
  async createDailyTask(data: {
    taskId: string;
    scheduledDate: string;
    category?: 'must' | 'should' | 'optional';
  }) {
    const [row] = await this.db
      .insert(dailyTasks)
      .values({ taskId: data.taskId, scheduledDate: data.scheduledDate, category: data.category ?? 'should' })
      .returning();
    return row!;
  }

  async complete(id: string, note?: string) {
    const now = new Date().toISOString();
    const [dt] = await this.db
      .update(dailyTasks)
      .set({
        status: 'completed',
        completionNote: note ?? null,
        completedAt: now,
        updatedAt: now,
      })
      .where(eq(dailyTasks.id, id))
      .returning();
    return dt ?? null;
  }

  /** Find pending daily tasks for a user on a specific date (for AI context injection). */
  async findPendingByDateAndUser(userId: string, date: string) {
    return this.db
      .select({ dailyTask: dailyTasks, task: tasks })
      .from(dailyTasks)
      .innerJoin(tasks, eq(dailyTasks.taskId, tasks.id))
      .innerJoin(tactics, eq(tasks.tacticId, tactics.id))
      .innerJoin(strategyVersions, eq(tactics.strategyVersionId, strategyVersions.id))
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(
          eq(dailyTasks.scheduledDate, date),
          eq(strategies.userId, userId),
          eq(dailyTasks.status, 'pending'),
        ),
      );
  }

  /** Find daily tasks with full details for a date range. */
  async findByDateRangeAndUser(
    userId: string,
    startDate: string,
    endDate: string,
    limit: number,
    offset: number,
  ) {
    return this.db
      .select({
        dailyTask: dailyTasks,
        task: tasks,
        tacticTitle: tactics.title,
        strategyName: strategies.name,
        strategyId: strategies.id,
        strategyVersion: strategyVersions.version,
        strategyCurrentVersion: strategies.currentVersion,
      })
      .from(dailyTasks)
      .innerJoin(tasks, eq(dailyTasks.taskId, tasks.id))
      .innerJoin(tactics, eq(tasks.tacticId, tactics.id))
      .innerJoin(strategyVersions, eq(tactics.strategyVersionId, strategyVersions.id))
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(
          gte(dailyTasks.scheduledDate, startDate),
          lte(dailyTasks.scheduledDate, endDate),
          eq(strategies.userId, userId),
        ),
      )
      .limit(limit)
      .offset(offset);
  }

  /** Count daily tasks by status for a date range (for summary stats). */
  async countByDateRangeAndUser(
    userId: string,
    startDate: string,
    endDate: string,
  ) {
    return this.db
      .select({
        status: dailyTasks.status,
        category: dailyTasks.category,
        actionType: tasks.actionType,
        count: sql<number>`count(*)`,
      })
      .from(dailyTasks)
      .innerJoin(tasks, eq(dailyTasks.taskId, tasks.id))
      .innerJoin(tactics, eq(tasks.tacticId, tactics.id))
      .innerJoin(strategyVersions, eq(tactics.strategyVersionId, strategyVersions.id))
      .innerJoin(strategies, eq(strategyVersions.strategyId, strategies.id))
      .where(
        and(
          gte(dailyTasks.scheduledDate, startDate),
          lte(dailyTasks.scheduledDate, endDate),
          eq(strategies.userId, userId),
        ),
      )
      .groupBy(dailyTasks.status, dailyTasks.category, tasks.actionType);
  }

  async skip(id: string, note?: string, refreshReason?: string) {
    const now = new Date().toISOString();
    const updates: Record<string, unknown> = {
      status: 'skipped',
      completionNote: note ?? null,
      updatedAt: now,
    };
    if (refreshReason) updates.refreshReason = refreshReason;
    const [dt] = await this.db
      .update(dailyTasks)
      .set(updates)
      .where(eq(dailyTasks.id, id))
      .returning();
    return dt ?? null;
  }

  /** Find tasks by tactic ID (for goal detail chain: goal → strategy → tactic → tasks). */
  async findTasksByTacticId(tacticId: string) {
    return this.db
      .select()
      .from(tasks)
      .where(eq(tasks.tacticId, tacticId));
  }

  /** Delete daily tasks by task IDs (cascade helper). */
  async deleteDailyTasksByTaskIds(taskIds: string[]) {
    if (taskIds.length === 0) return;
    await this.db.delete(dailyTasks).where(inArray(dailyTasks.taskId, taskIds));
  }

  /** Delete tasks by tactic IDs (cascade helper). Returns deleted task IDs. */
  async deleteTasksByTacticIds(tacticIds: string[]) {
    if (tacticIds.length === 0) return [];
    // First get task IDs for daily_task cascade
    const taskRows = await this.db
      .select({ id: tasks.id })
      .from(tasks)
      .where(inArray(tasks.tacticId, tacticIds));
    const taskIds = taskRows.map((r) => r.id);

    // Delete daily_tasks first (FK dependency)
    if (taskIds.length > 0) {
      await this.db.delete(dailyTasks).where(inArray(dailyTasks.taskId, taskIds));
    }
    // Then delete tasks
    await this.db.delete(tasks).where(inArray(tasks.tacticId, tacticIds));
    return taskIds;
  }
}
