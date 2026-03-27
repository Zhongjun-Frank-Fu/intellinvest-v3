/**
 * Task Refresh Handler (Phase 5) — Diff-based task invalidation.
 *
 * Subscribes to strategy.version.created events. When a strategy version changes:
 *   1. Diff old vs new tactic sets
 *   2. Cancel tasks linked to removed tactics
 *   3. Mark tasks for changed tactics as needing refresh
 *   4. Trigger generation for new/changed tactics
 *
 * Design: event-driven, single-writer per user (SQLite safe).
 */

import type { Container } from '../container.js';
import type { TacticDiff, TaskRefreshPlan } from '@intellinvest/domain';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../utils/events.js';
import { runTaskGenerationV2 } from './task-generation-orchestrator-v2.js';

// ── Types ────────────────────────────────────────────────

interface TacticRecord {
  id: string;
  title: string;
  description: string;
  actionType: string;
  targetAsset: string | null;
  frequency: string;
  priority: number;
  status: string;
}

// ── Public API ───────────────────────────────────────────

export async function handleStrategyVersionCreated(
  payload: {
    strategy_id: string;
    old_version_id: string;
    new_version_id: string;
    user_id: string;
    change_reason?: string;
  },
  container: Container,
): Promise<TaskRefreshPlan> {
  const { tacticRepo, dailyTaskRepo, eventBus } = container;

  // 1. Get tactics from old and new versions
  const oldTactics = await tacticRepo.findByStrategyVersionId(payload.old_version_id);
  const newTactics = await tacticRepo.findByStrategyVersionId(payload.new_version_id);

  // 2. Compute diff
  const diff = computeTacticDiff(
    oldTactics as TacticRecord[],
    newTactics as TacticRecord[],
  );

  // 3. Build refresh plan
  const plan = await buildRefreshPlan(diff, oldTactics as TacticRecord[], container);

  // 4. Execute plan
  await executePlan(plan, payload.user_id, payload.strategy_id, container);

  // 5. Publish event
  await safePublish(
    eventBus,
    createDomainEvent({
      event_type: 'task.generated',
      trace_id: `refresh-${payload.new_version_id}`,
      actor_id: payload.user_id,
      actor_type: 'system',
      source_module: 'task-refresh-handler',
      payload: {
        action: 'strategy_version_refresh',
        strategy_id: payload.strategy_id,
        old_version_id: payload.old_version_id,
        new_version_id: payload.new_version_id,
        tasks_cancelled: plan.tasks_to_cancel.length,
        tasks_refreshed: plan.tasks_to_refresh.length,
        tactics_regenerated: plan.tactics_to_generate.length,
        diff,
      },
    }),
  );

  return plan;
}

// ── Tactic Diff Engine ──────────────────────────────────

export function computeTacticDiff(
  oldTactics: TacticRecord[],
  newTactics: TacticRecord[],
): TacticDiff {
  const oldMap = new Map(oldTactics.map(t => [t.id, t]));
  const newMap = new Map(newTactics.map(t => [t.id, t]));

  const added: string[] = [];
  const removed: string[] = [];
  const changed: Array<{ tactic_id: string; changed_fields: string[] }> = [];
  const unchanged: string[] = [];

  // Find removed and changed
  for (const [id, oldT] of oldMap) {
    const newT = newMap.get(id);
    if (!newT) {
      removed.push(id);
    } else {
      const changedFields = diffTacticFields(oldT, newT);
      if (changedFields.length > 0) {
        changed.push({ tactic_id: id, changed_fields: changedFields });
      } else {
        unchanged.push(id);
      }
    }
  }

  // Find added
  for (const id of newMap.keys()) {
    if (!oldMap.has(id)) {
      added.push(id);
    }
  }

  return { added, removed, changed, unchanged };
}

function diffTacticFields(oldT: TacticRecord, newT: TacticRecord): string[] {
  const fields: string[] = [];
  if (oldT.title !== newT.title) fields.push('title');
  if (oldT.description !== newT.description) fields.push('description');
  if (oldT.actionType !== newT.actionType) fields.push('actionType');
  if (oldT.targetAsset !== newT.targetAsset) fields.push('targetAsset');
  if (oldT.frequency !== newT.frequency) fields.push('frequency');
  if (oldT.priority !== newT.priority) fields.push('priority');
  if (oldT.status !== newT.status) fields.push('status');
  return fields;
}

// ── Refresh Plan Builder ────────────────────────────────

async function buildRefreshPlan(
  diff: TacticDiff,
  oldTactics: TacticRecord[],
  container: Container,
): Promise<TaskRefreshPlan> {
  const { dailyTaskRepo } = container;

  const tasksToCancelIds: string[] = [];
  const tasksToRefreshIds: string[] = [];

  // Tasks linked to removed tactics → cancel
  for (const tacticId of diff.removed) {
    const tasks = await dailyTaskRepo.findTasksByTacticId(tacticId);
    const pendingTasks = tasks.filter(t => t.status === 'pending' || t.status === 'active');
    tasksToCancelIds.push(...pendingTasks.map(t => t.id));
  }

  // Tasks linked to changed tactics → refresh
  for (const change of diff.changed) {
    const tasks = await dailyTaskRepo.findTasksByTacticId(change.tactic_id);
    const pendingTasks = tasks.filter(t => t.status === 'pending' || t.status === 'active');
    tasksToRefreshIds.push(...pendingTasks.map(t => t.id));
  }

  // Tactics to generate: new ones + changed ones
  const tacticsToGenerate = [
    ...diff.added,
    ...diff.changed.map(c => c.tactic_id),
  ];

  return {
    tasks_to_cancel: tasksToCancelIds,
    tasks_to_refresh: tasksToRefreshIds,
    tactics_to_generate: tacticsToGenerate,
    refresh_reason: `Strategy version changed: +${diff.added.length} added, -${diff.removed.length} removed, ~${diff.changed.length} changed`,
  };
}

// ── Plan Execution ──────────────────────────────────────

async function executePlan(
  plan: TaskRefreshPlan,
  userId: string,
  strategyId: string,
  container: Container,
): Promise<void> {
  const { dailyTaskRepo } = container;

  // Cancel orphaned tasks
  for (const taskId of plan.tasks_to_cancel) {
    try {
      await dailyTaskRepo.skip(
        taskId,
        'Cancelled: tactic removed in strategy update',
        'tactic_removed',
      );
    } catch {
      // Task may already be completed/skipped — safe to ignore
    }
  }

  // Mark refreshed tasks (skip with reason, new ones will be generated)
  for (const taskId of plan.tasks_to_refresh) {
    try {
      await dailyTaskRepo.skip(
        taskId,
        'Refreshed: tactic updated in strategy version',
        'version_updated',
      );
    } catch {
      // Safe to ignore
    }
  }

  // Trigger regeneration for new/changed tactics
  if (plan.tactics_to_generate.length > 0) {
    await runTaskGenerationV2(userId, container, {
      strategyId,
      trigger: 'strategy_changed',
      enableLLM: !!container.orchestrator,
    });
  }
}
