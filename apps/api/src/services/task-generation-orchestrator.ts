/**
 * Task Generation Orchestrator — DB wrapper around the pure task-generator.
 *
 * Flow:
 *   1. Fetch active strategies → tactics → existing tasks
 *   2. Run pure rule engine (generateTasksFromTactics)
 *   3. If rule engine yields 0 tasks → invoke AI fallback (with rich context)
 *   4. Batch insert new tasks + daily_tasks
 *   5. Publish domain events
 */

import type { Container } from '../container.js';
import {
  generateTasksFromTactics,
  type TacticInput,
  type ExistingTask,
  type NewTaskSpec,
} from './task-generator.js';
import { generateTasksWithAI, type AIFallbackContext } from './task-ai-fallback.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../utils/events.js';

export interface TaskGenerationResult {
  tasksCreated: number;
  dailyTasksCreated: number;
  strategyIds: string[];
  /** 'rule' if rule engine produced tasks, 'ai' if AI fallback was used, 'none' if nothing generated */
  source: 'rule' | 'ai' | 'none';
}

/**
 * Generate daily tasks for a user from their active strategies' tactics.
 *
 * @param userId    Target user
 * @param container DI container
 * @param opts      Optional: limit to a single strategy, provide trace ID, enable AI fallback
 */
export async function runTaskGeneration(
  userId: string,
  container: Container,
  opts?: { strategyId?: string; traceId?: string; enableAIFallback?: boolean },
): Promise<TaskGenerationResult> {
  const { strategyRepo, tacticRepo, dailyTaskRepo, eventBus } = container;
  const today = new Date().toISOString().slice(0, 10);
  const traceId = opts?.traceId ?? `tg-${Date.now()}`;
  const enableAI = opts?.enableAIFallback ?? true;

  // 1. Fetch active strategies
  const activeStrategies = opts?.strategyId
    ? await strategyRepo.findActiveByUserId(userId).then(list =>
        list.filter(s => s.id === opts.strategyId))
    : await strategyRepo.findActiveByUserId(userId);

  if (activeStrategies.length === 0) {
    return { tasksCreated: 0, dailyTasksCreated: 0, strategyIds: [], source: 'none' };
  }

  let totalTasksCreated = 0;
  let totalDailyCreated = 0;
  const processedStrategyIds: string[] = [];
  let generationSource: 'rule' | 'ai' | 'none' = 'none';

  for (const strategy of activeStrategies) {
    // 2. Get tactics for latest version
    const rawTactics = await tacticRepo.findByStrategyId(strategy.id);
    if (rawTactics.length === 0) continue;

    // 3. Normalize tactics to TacticInput
    const tacticInputs: TacticInput[] = rawTactics.map(t => ({
      id: t.id,
      title: t.title,
      description: t.description,
      actionType: t.actionType as TacticInput['actionType'],
      targetAsset: t.targetAsset,
      frequency: t.frequency as TacticInput['frequency'],
      priority: t.priority,
      status: t.status,
      parameters: t.parameters as Record<string, unknown> | null,
    }));

    // 4. Get existing tasks for these tactics
    const existingTasks: ExistingTask[] = [];
    for (const tactic of tacticInputs) {
      const tasks = await dailyTaskRepo.findTasksByTacticId(tactic.id);
      for (const task of tasks) {
        existingTasks.push({
          id: task.id,
          tacticId: task.tacticId,
          scheduledDate: task.dueDate,
          status: task.status,
        });
      }
    }

    // 5. Run pure rule engine
    let newSpecs: NewTaskSpec[] = generateTasksFromTactics(tacticInputs, existingTasks, today);

    if (newSpecs.length > 0) {
      if (generationSource === 'none') generationSource = 'rule';
    }

    // 6. AI Fallback — if rule engine produced nothing and AI is enabled
    if (newSpecs.length === 0 && enableAI && container.orchestrator) {
      const fallbackContext: AIFallbackContext = {
        userId,
        strategyName: String(strategy.name),
        tactics: tacticInputs,
        existingTaskCount: existingTasks.length,
        today,
      };
      try {
        const aiSpecs = await generateTasksWithAI(fallbackContext, container);
        if (aiSpecs.length > 0) {
          newSpecs = aiSpecs;
          generationSource = 'ai';
        }
      } catch (err) {
        console.warn('[task-orchestrator] AI fallback failed, skipping:', err instanceof Error ? err.message : err);
      }
    }

    if (newSpecs.length === 0) continue;

    // 7. Batch insert
    for (const spec of newSpecs) {
      const task = await dailyTaskRepo.createTask({
        tacticId: spec.tacticId,
        title: spec.title,
        description: spec.description,
        actionType: spec.actionType,
        targetAsset: spec.targetAsset,
        targetQuantity: spec.targetQuantity,
        dueDate: spec.scheduledDate,
      });

      await dailyTaskRepo.createDailyTask({
        taskId: task.id,
        scheduledDate: spec.scheduledDate,
        category: spec.category,
      });

      totalDailyCreated++;
    }

    totalTasksCreated += newSpecs.length;
    processedStrategyIds.push(strategy.id);
  }

  // 8. Publish event
  if (totalTasksCreated > 0) {
    await safePublish(
      eventBus,
      createDomainEvent({
        event_type: 'task.generated',
        trace_id: traceId,
        actor_id: userId,
        actor_type: 'system',
        source_module: 'task-generator',
        payload: {
          user_id: userId,
          tasks_created: totalTasksCreated,
          strategy_ids: processedStrategyIds,
          date: today,
          source: generationSource,
        },
      }),
    );
  }

  return {
    tasksCreated: totalTasksCreated,
    dailyTasksCreated: totalDailyCreated,
    strategyIds: processedStrategyIds,
    source: generationSource,
  };
}
