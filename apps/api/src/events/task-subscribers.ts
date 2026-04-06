/**
 * Task Event Subscribers — Handles cascading updates when strategies/tactics change.
 *
 * Events handled:
 *   strategy.activated  → runTaskGeneration for that strategy
 *   strategy.archived   → cancel all pending tasks
 *   strategy.paused     → cancel all pending tasks
 *   tactic.created      → auto-generate tasks for the parent strategy
 *   tactic.updated      → emit tactic.updated.tasks-stale for affected pending tasks
 *   tactic.deleted      → cancel all tasks for that tactic
 *   task.completed       → emit task.completed.feedback for buy/sell portfolio impact
 *   strategy.version.created → diff-based task refresh (cancel/refresh/regen)
 */

import type { DomainEvent, IEventBus } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';
import type { Container } from '../container.js';
import { runTaskGeneration } from '../services/task-generation-orchestrator.js';
import { handleStrategyVersionCreated } from '../services/task-refresh-handler.js';

export function registerTaskSubscribers(container: Container, logger: FastifyBaseLogger) {
  const {
    eventBus,
    dailyTaskRepo,
    tacticRepo,
    strategyRepo,
    portfolioRepo,
    notificationRepo,
  } = container;

  // ── Tactics ready → generate tasks ──────────────
  // Triggered AFTER ai-subscribers.ts generates tactics for the strategy.
  // This ordering ensures tactics exist before task generation runs.
  // Flow: strategy.activated → [ai-subscriber: tactics] → strategy.tactics_ready → [here: tasks]
  eventBus.subscribe('strategy.tactics_ready', async (event: DomainEvent) => {
    const payload = event.payload as { user_id: string; strategy_id: string };
    try {
      const result = await runTaskGeneration(payload.user_id, container, {
        strategyId: payload.strategy_id,
        traceId: event.trace_id,
      });

      if (result.tasksCreated > 0) {
        await notificationRepo.create({
          userId: payload.user_id,
          type: 'info',
          title: 'Tasks Generated',
          description: `${result.tasksCreated} new task(s) created from your strategy.`,
        });
      }

      logger.info({ eventType: 'strategy.tactics_ready', tasksCreated: result.tasksCreated }, 'task-subscriber: strategy.tactics_ready handled');
    } catch (err) {
      logger.error({ err, eventType: 'strategy.tactics_ready', strategyId: payload.strategy_id }, 'task-subscriber: strategy.tactics_ready failed');
    }
  });

  // ── Strategy archived/paused → cancel pending tasks ──
  for (const eventType of ['strategy.archived', 'strategy.paused'] as const) {
    eventBus.subscribe(eventType, async (event: DomainEvent) => {
      const payload = event.payload as { user_id: string; strategy_id: string };
      try {
        // Find all tactics for this strategy, then cancel their tasks
        const tacticsList = await tacticRepo.findByStrategyId(payload.strategy_id);
        const tacticIds = tacticsList.map(t => t.id);
        if (tacticIds.length === 0) return;

        const deletedIds = await dailyTaskRepo.deleteTasksByTacticIds(tacticIds);

        if (deletedIds.length > 0) {
          await notificationRepo.create({
            userId: payload.user_id,
            type: 'info',
            title: 'Tasks Cancelled',
            description: `${deletedIds.length} task(s) cancelled due to strategy ${eventType === 'strategy.archived' ? 'archival' : 'pause'}.`,
          });
        }

        logger.info({ eventType, cancelledCount: deletedIds.length, strategyId: payload.strategy_id }, `task-subscriber: ${eventType} handled`);
      } catch (err) {
        logger.error({ err, eventType, strategyId: payload.strategy_id }, `task-subscriber: ${eventType} failed`);
      }
    });
  }

  // ── Tactic created → auto-generate tasks for parent strategy ──
  eventBus.subscribe('tactic.created', async (event: DomainEvent) => {
    const payload = event.payload as { user_id: string; strategy_id: string; tactic_id: string };
    try {
      const result = await runTaskGeneration(payload.user_id, container, {
        strategyId: payload.strategy_id,
        traceId: event.trace_id,
      });

      if (result.tasksCreated > 0) {
        await notificationRepo.create({
          userId: payload.user_id,
          type: 'info',
          title: 'Tasks Auto-Generated',
          description: `${result.tasksCreated} new task(s) created from newly added tactic.`,
        });
      }

      logger.info({ eventType: 'tactic.created', tasksCreated: result.tasksCreated, strategyId: payload.strategy_id }, 'task-subscriber: tactic.created handled');
    } catch (err) {
      logger.error({ err, eventType: 'tactic.created', tacticId: payload.tactic_id, strategyId: payload.strategy_id }, 'task-subscriber: tactic.created failed');
    }
  });

  // ── Tactic updated → mark affected tasks stale and notify ──
  eventBus.subscribe('tactic.updated', async (event: DomainEvent) => {
    const payload = event.payload as {
      user_id: string;
      tactic_id: string;
      changes: Record<string, unknown>;
    };
    try {
      const existingTasks = await dailyTaskRepo.findTasksByTacticId(payload.tactic_id);
      const pendingTasks = existingTasks.filter(t => t.status === 'pending' || t.status === 'active');

      if (pendingTasks.length === 0) return;

      // Emit a domain event so downstream subscribers (e.g., task regeneration)
      // can invalidate or re-generate tasks for this tactic.
      // TODO: When a batch update or invalidation method is added to DailyTaskRepository,
      // use it here to mark these tasks as stale directly instead of relying solely on the event.
      await eventBus.publish({
        event_id: crypto.randomUUID(),
        event_type: 'tactic.updated.tasks-stale',
        trace_id: event.trace_id,
        actor_id: payload.user_id,
        actor_type: 'system',
        source_module: 'task-subscriber',
        payload: {
          tactic_id: payload.tactic_id,
          stale_task_ids: pendingTasks.map(t => t.id),
          changes: payload.changes,
        },
        schema_version: '1.0',
        created_at: new Date().toISOString(),
      });

      await notificationRepo.create({
        userId: payload.user_id,
        type: 'info',
        title: 'Tasks May Need Review',
        description: `${pendingTasks.length} pending task(s) affected by tactic update. New tasks will reflect the changes.`,
      });

      logger.info(
        { eventType: 'tactic.updated', tacticId: payload.tactic_id, staleTaskCount: pendingTasks.length },
        'task-subscriber: tactic.updated — emitted tasks-stale event',
      );
    } catch (err) {
      logger.error({ err, eventType: 'tactic.updated', tacticId: payload.tactic_id }, 'task-subscriber: tactic.updated failed');
    }
  });

  // ── Tactic deleted → cancel all tasks for that tactic ──
  eventBus.subscribe('tactic.deleted', async (event: DomainEvent) => {
    const payload = event.payload as { user_id: string; tactic_id: string };
    try {
      const deletedIds = await dailyTaskRepo.deleteTasksByTacticIds([payload.tactic_id]);

      if (deletedIds.length > 0) {
        await notificationRepo.create({
          userId: payload.user_id,
          type: 'info',
          title: 'Tasks Removed',
          description: `${deletedIds.length} task(s) removed due to tactic deletion.`,
        });
      }

      logger.info({ eventType: 'tactic.deleted', tacticId: payload.tactic_id, removedCount: deletedIds.length }, 'task-subscriber: tactic.deleted handled');
    } catch (err) {
      logger.error({ err, eventType: 'tactic.deleted', tacticId: payload.tactic_id }, 'task-subscriber: tactic.deleted failed');
    }
  });

  // ── Strategy version created → diff-based task refresh (Phase 5) ──
  eventBus.subscribe('strategy.version.created', async (event: DomainEvent) => {
    const payload = event.payload as {
      strategy_id: string;
      old_version_id: string;
      new_version_id: string;
      user_id: string;
      change_reason?: string;
    };
    try {
      const plan = await handleStrategyVersionCreated(payload, container);
      const total = plan.tasks_to_cancel.length + plan.tasks_to_refresh.length + plan.tactics_to_generate.length;

      if (total > 0) {
        await notificationRepo.create({
          userId: payload.user_id,
          type: 'info',
          title: 'Strategy Updated — Tasks Refreshed',
          description: `${plan.tasks_to_cancel.length} cancelled, ${plan.tasks_to_refresh.length} refreshed, ${plan.tactics_to_generate.length} tactic(s) regenerated.`,
          href: `/tasks/regenerate?strategy_id=${payload.strategy_id}`,
        });
      }

      logger.info(
        { eventType: 'strategy.version.created', strategyId: payload.strategy_id, cancelled: plan.tasks_to_cancel.length, refreshed: plan.tasks_to_refresh.length, regenerated: plan.tactics_to_generate.length },
        'task-subscriber: strategy.version.created handled',
      );
    } catch (err) {
      logger.error({ err, eventType: 'strategy.version.created', strategyId: payload.strategy_id }, 'task-subscriber: strategy.version.created failed');
    }
  });

  // ── Task completed → emit portfolio feedback event for buy/sell actions ──
  eventBus.subscribe('task.completed', async (event: DomainEvent) => {
    const payload = event.payload as {
      daily_task_id: string;
      task_id: string;
    };
    const userId = event.actor_id;
    try {
      const dt = await dailyTaskRepo.findByIdAndUser(payload.daily_task_id, userId);
      if (!dt) return;

      const { task } = dt;

      // Only process buy/sell actions with a target asset
      if (!task.targetAsset) return;
      if (task.actionType !== 'buy' && task.actionType !== 'sell') return;

      // Emit a domain event for portfolio subscribers to record the completion impact.
      // TODO: Wire a portfolio subscriber to handle this event — it should:
      //   1. Traverse task → tactic → strategyVersion → strategy to find the linked portfolio
      //   2. Record a pending position change (buy/sell of targetAsset/targetQuantity)
      //   3. Optionally trigger execution via the broker adapter
      await eventBus.publish({
        event_id: crypto.randomUUID(),
        event_type: 'task.completed.feedback',
        trace_id: event.trace_id,
        actor_id: userId,
        actor_type: 'user',
        source_module: 'task-subscriber',
        payload: {
          daily_task_id: payload.daily_task_id,
          task_id: payload.task_id,
          action_type: task.actionType,
          target_asset: task.targetAsset,
          target_quantity: task.targetQuantity ?? null,
        },
        schema_version: '1.0',
        created_at: new Date().toISOString(),
      });

      logger.info(
        { eventType: 'task.completed', actionType: task.actionType, targetAsset: task.targetAsset, dailyTaskId: payload.daily_task_id },
        'task-subscriber: task.completed — emitted feedback event for portfolio',
      );
    } catch (err) {
      logger.error({ err, eventType: 'task.completed', dailyTaskId: payload.daily_task_id }, 'task-subscriber: task.completed failed');
    }
  });
}
