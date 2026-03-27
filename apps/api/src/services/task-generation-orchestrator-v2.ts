/**
 * Task Generation Orchestrator v2 — Contract v0.1 + Round 2 Sensing.
 *
 * Pipeline:
 *   1. Fetch active strategies → tactics
 *   2. For each strategy:
 *      a. Route A:  Run frequency-based rule engine (always)
 *      b. Route A+: Build TaskGenerationContext (S5) → run context-aware rules (M2+)
 *      c. Route B/C: LLM decomposition per active tactic (if AI enabled)
 *   3. Handle recursive decomposition (ADaPT depth ≤ 3)
 *   4. Publish domain events
 *   5. Return TaskGenerationResult with full audit data
 *
 * Backward compatible: the v1 orchestrator still works.
 * This v2 is called by a new route or can replace v1 when ready.
 */

import type { Container } from '../container.js';
import type {
  TaskGenerationResult,
  TaskGenerationRunResult,
  CandidateTask,
  ScoredCandidate,
  GenerationTrigger,
} from '@intellinvest/domain';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../utils/events.js';
import {
  DECOMPOSITION_MAX_DEPTH,
  DECOMPOSITION_MAX_CANDIDATES,
  TASK_GENERATE_MAX_PER_TACTIC,
} from '@intellinvest/config';

// Module imports
import {
  generateTasksFromTactics,
  generateContextAwareTasks,
  type TacticInput,
  type ExistingTask,
  type NewTaskSpec,
} from './task-generator.js';
import { buildDecompositionInput, type ContextBuilderInput } from './task-context-builder.js';
import { buildTaskGenerationContext } from './sensors/snapshot-manager.js';
import { decomposeWithLLM, buildDecomposerAudit, DecompositionError } from './task-llm-decomposer.js';
import { validateDecompositionOutput } from './task-candidate-validator.js';
import { scoreCandidates, computeScoringMetrics } from './task-complexity-scorer.js';
import { createId } from '@intellinvest/domain';

// ── Public API ───────────────────────────────────────────

export interface TaskGenerationOpts {
  strategyId?: string;
  traceId?: string;
  trigger?: GenerationTrigger;
  enableLLM?: boolean;
  /** Max recursive decomposition depth (default: DECOMPOSITION_MAX_DEPTH) */
  maxDepth?: number;
  /** User preferences from semantic pipeline (EnrichedContext → UserPreferences).
   *  Injected when trigger = 'user_chat_request' from chat handler. */
  userPreferences?: import('@intellinvest/domain').UserPreferences;
}

export async function runTaskGenerationV2(
  userId: string,
  container: Container,
  opts?: TaskGenerationOpts,
): Promise<TaskGenerationResult> {
  const { strategyRepo, tacticRepo, dailyTaskRepo, eventBus } = container;
  const today = new Date().toISOString().slice(0, 10);
  const traceId = opts?.traceId ?? `tg2-${Date.now()}`;
  const trigger = opts?.trigger ?? 'scheduled_refresh';
  const enableLLM = opts?.enableLLM ?? true;
  const maxDepth = opts?.maxDepth ?? DECOMPOSITION_MAX_DEPTH;

  // 1. Fetch active strategies
  const activeStrategies = opts?.strategyId
    ? await strategyRepo.findActiveByUserId(userId).then(list =>
        list.filter(s => s.id === opts.strategyId))
    : await strategyRepo.findActiveByUserId(userId);

  if (activeStrategies.length === 0) {
    return {
      user_id: userId,
      runs: [],
      total_tasks_created: 0,
      total_daily_tasks_created: 0,
      strategy_ids: [],
    };
  }

  const allRuns: TaskGenerationRunResult[] = [];
  let totalTasksCreated = 0;
  let totalDailyCreated = 0;
  const processedStrategyIds: string[] = [];

  for (const strategy of activeStrategies) {
    const rawTactics = await tacticRepo.findByStrategyId(strategy.id);
    if (rawTactics.length === 0) continue;

    processedStrategyIds.push(strategy.id);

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

    // Get existing tasks for rule engine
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

    // ── Route A: Always run the frequency-based rule engine first ──
    const ruleSpecs: NewTaskSpec[] = generateTasksFromTactics(tacticInputs, existingTasks, today);

    // Materialize rule-generated tasks
    for (const spec of ruleSpecs) {
      await materializeTask(spec, null, container);
      totalTasksCreated++;
      totalDailyCreated++;
    }

    // ── Route A+: Context-aware rule engine (Round 2 Sensing) ──
    const contextRunId = `ctx_${today.replace(/-/g, '')}_${createId().slice(0, 8)}`;
    let contextAwareCount = 0;
    try {
      const genContext = await buildTaskGenerationContext(
        {
          userId,
          strategyId: strategy.id,
          generationRunId: contextRunId,
          trigger,
        },
        container,
      );

      const contextResult = generateContextAwareTasks(genContext, today);

      for (const spec of contextResult.tasks) {
        await materializeTask(spec, contextRunId, container);
        contextAwareCount++;
      }

      if (contextResult.reasons.length > 0) {
        console.info(
          `[orchestrator-v2] Route A+ for strategy ${strategy.id}: ` +
          `${contextAwareCount} context-aware tasks. ${contextResult.reasons.join('; ')}`,
        );
      }
    } catch (err) {
      // Context-aware pipeline is additive — failure doesn't block Route A or Route B/C
      console.warn(`[orchestrator-v2] Route A+ failed for strategy ${strategy.id}:`, err);
    }

    totalTasksCreated += contextAwareCount;
    totalDailyCreated += contextAwareCount;

    // ── Route B/C: LLM decomposition for active tactics ──
    if (enableLLM && container.orchestrator) {
      const activeTactics = tacticInputs.filter(t => t.status === 'active');

      for (const tactic of activeTactics) {
        const startMs = Date.now();
        const generationRunId = `run_${today.replace(/-/g, '')}_${createId().slice(0, 8)}`;

        const runResult = await processLLMDecomposition({
          userId,
          strategyId: strategy.id,
          tactic,
          generationRunId,
          trigger,
          container,
          maxDepth,
          currentDepth: 0,
          startMs,
          userPreferences: opts?.userPreferences,
        });

        allRuns.push(runResult);
        totalTasksCreated += runResult.candidates_materialized;
        totalDailyCreated += runResult.candidates_materialized;
      }
    }
  }

  // Publish aggregate event
  if (totalTasksCreated > 0) {
    await safePublish(
      eventBus,
      createDomainEvent({
        event_type: 'task.generated',
        trace_id: traceId,
        actor_id: userId,
        actor_type: 'system',
        source_module: 'task-generation-orchestrator-v2',
        payload: {
          user_id: userId,
          tasks_created: totalTasksCreated,
          strategy_ids: processedStrategyIds,
          date: today,
          runs: allRuns.length,
          trigger,
        },
      }),
    );
  }

  return {
    user_id: userId,
    runs: allRuns,
    total_tasks_created: totalTasksCreated,
    total_daily_tasks_created: totalDailyCreated,
    strategy_ids: processedStrategyIds,
  };
}

// ── LLM Decomposition Pipeline ──────────────────────────

interface LLMDecompositionInput {
  userId: string;
  strategyId: string;
  tactic: TacticInput;
  generationRunId: string;
  trigger: GenerationTrigger;
  container: Container;
  maxDepth: number;
  currentDepth: number;
  startMs: number;
  parentCandidateId?: string;
  userPreferences?: import('@intellinvest/domain').UserPreferences;
}

async function processLLMDecomposition(
  params: LLMDecompositionInput,
): Promise<TaskGenerationRunResult> {
  const { userId, strategyId, tactic, generationRunId, trigger, container, currentDepth, startMs } = params;

  // Build context
  const contextInput: ContextBuilderInput = {
    userId,
    generationRunId,
    trigger,
    tacticId: tactic.id,
    strategyId,
    parentCandidateId: params.parentCandidateId,
    currentDepth,
  };

  let decompositionInput;
  try {
    decompositionInput = await buildDecompositionInput(contextInput, container);
  } catch (err) {
    console.warn(`[orchestrator-v2] Context build failed for tactic ${tactic.id}:`, err);
    return makeEmptyRunResult(generationRunId, tactic.id, trigger, Date.now() - startMs, 'fallback');
  }

  // Inject user preferences from semantic pipeline if available
  if (params.userPreferences) {
    decompositionInput.user_preferences = params.userPreferences;
  }

  // Call LLM
  let decomposerResult;
  try {
    decomposerResult = await decomposeWithLLM(decompositionInput, container.orchestrator!);
  } catch (err) {
    if (err instanceof DecompositionError) {
      console.warn(`[orchestrator-v2] LLM decomposition failed: ${err.message}`);
    }
    return makeEmptyRunResult(generationRunId, tactic.id, trigger, Date.now() - startMs, 'fallback');
  }

  // Validate
  const validation = validateDecompositionOutput(decomposerResult.output, decompositionInput);

  // Score valid candidates
  const scored = scoreCandidates(validation.valid_candidates, decompositionInput);
  const metrics = computeScoringMetrics(scored);

  // Materialize terminal candidates
  let materialized = 0;
  const candidatesNeedingExpansion: ScoredCandidate[] = [];

  for (const sc of scored) {
    if (sc.candidate.needs_further_decomposition && currentDepth < params.maxDepth - 1) {
      candidatesNeedingExpansion.push(sc);
    } else {
      // Materialize as a task
      const spec = candidateToTaskSpec(sc.candidate, tactic);
      await materializeTask(spec, generationRunId, container);
      materialized++;
    }
  }

  // Recursive decomposition for non-terminal candidates (ADaPT)
  for (const sc of candidatesNeedingExpansion) {
    const childResult = await processLLMDecomposition({
      ...params,
      generationRunId: `${generationRunId}_d${currentDepth + 1}`,
      currentDepth: currentDepth + 1,
      parentCandidateId: sc.candidate.candidate_id,
    });
    materialized += childResult.candidates_materialized;
  }

  // Build audit record
  const audit = buildDecomposerAudit(
    decompositionInput,
    decomposerResult,
    validation.status,
    validation.valid_candidates.length,
  );

  return {
    generation_run_id: generationRunId,
    tactic_id: tactic.id,
    trigger,
    source: 'llm',
    candidates_produced: decomposerResult.output.candidates.length,
    candidates_valid: validation.valid_candidates.length,
    candidates_materialized: materialized,
    validation_result: validation.status,
    latency_ms: Date.now() - startMs,
    token_input: audit.tokenInput,
    token_output: audit.tokenOutput,
  };
}

// ── Task Materialization ────────────────────────────────

function candidateToTaskSpec(
  candidate: CandidateTask,
  tactic: TacticInput,
): NewTaskSpec {
  // Map proposal-level task_type → execution-level actionType
  const typeMap: Record<string, NewTaskSpec['actionType']> = {
    rebalance_review: 'rebalance',
    risk_alert: 'alert',
    watchlist_action: 'monitor',
    research_task: 'research',
    execution_check: 'monitor',
    strategy_update_review: 'research',
  };

  // Map priority_hint → category
  const categoryMap: Record<string, NewTaskSpec['category']> = {
    critical: 'must',
    high: 'must',
    medium: 'should',
    low: 'optional',
  };

  return {
    tacticId: tactic.id,
    title: candidate.summary,
    description: candidate.reasoning,
    actionType: typeMap[candidate.task_type] ?? 'monitor',
    targetAsset: candidate.target_assets[0] === 'PORTFOLIO' ? undefined : candidate.target_assets[0],
    scheduledDate: new Date().toISOString().slice(0, 10),
    category: categoryMap[candidate.priority_hint] ?? 'should',
  };
}

async function materializeTask(
  spec: NewTaskSpec,
  generationRunId: string | null,
  container: Container,
): Promise<void> {
  const { dailyTaskRepo } = container;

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
}

// ── Helpers ──────────────────────────────────────────────

function makeEmptyRunResult(
  generationRunId: string,
  tacticId: string,
  trigger: GenerationTrigger,
  latencyMs: number,
  source: 'rule' | 'llm' | 'hybrid' | 'fallback',
): TaskGenerationRunResult {
  return {
    generation_run_id: generationRunId,
    tactic_id: tacticId,
    trigger,
    source,
    candidates_produced: 0,
    candidates_valid: 0,
    candidates_materialized: 0,
    validation_result: 'skipped',
    latency_ms: latencyMs,
  };
}
