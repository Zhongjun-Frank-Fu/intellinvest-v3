import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { verifyOwnership } from '../../utils/ownership.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { checkAiRateLimit } from '../../utils/rate-limit-headers.js';
import { safePublish } from '../../utils/events.js';
import { parseBodyWithSchema, parseParams } from '../../utils/validate.js';
import { MAX_STRATEGIES_PER_GOAL, STRATEGY_TRANSITIONS, TACTIC_TRANSITIONS, TASK_GENERATION_PERIOD, TASK_GENERATION_MARKET_DEFAULT } from '@intellinvest/config';
import { computeStrategyMetrics, compareVersions } from '../../utils/strategy-metrics.js';
import { generateTacticsForVersion, inferSemanticHints } from '../../services/tactic-generation.js';
import { BacktestEngine, listStrategies as listBacktestStrategies, getStrategyDefinition, backtestConfigSchema } from '../../services/backtest/index.js';
import type { Bar, BacktestConfig } from '../../services/backtest/types.js';
import { triggerAutoBacktest } from '../chat/backtest-trigger.js';
import { getDefaultBacktestParams, inferRiskLevel } from '../../utils/strategy-defaults.js';

// ─── Lazy migration helpers (old backtestConfig → new 8-type format) ────

function inferBacktestStrategyFromVersion(riskParams: Record<string, unknown>, methodology: string): string {
  const methLower = methodology.toLowerCase();
  if (methLower.includes('momentum')) return 'momentum';
  if (methLower.includes('mean reversion') || methLower.includes('value')) return 'mean_reversion';
  if (methLower.includes('turtle') || methLower.includes('breakout')) return 'turtle';
  if (methLower.includes('bollinger') || methLower.includes('volatility')) return 'bollinger';
  if (methLower.includes('rsi') || methLower.includes('oversold')) return 'rsi';
  if (methLower.includes('dual thrust')) return 'dual_thrust';
  const riskLevel = String(riskParams.risk_level ?? riskParams.risk_tolerance ?? '').toLowerCase();
  if (riskLevel.includes('aggress') || riskLevel === 'high') return 'momentum';
  if (riskLevel.includes('conserv') || riskLevel === 'low') return 'sma_crossover';
  return 'macd';
}

function resolveTickerFromAllocation(allocation: Record<string, unknown>): string | null {
  const allocs = allocation.allocations as Array<{ symbols?: string[] }> | undefined;
  if (Array.isArray(allocs)) {
    for (const a of allocs) {
      if (Array.isArray(a.symbols) && a.symbols.length > 0) return a.symbols[0]!;
    }
  }
  return null;
}

const createGoalSchema = z.object({
  title: z.string().min(1, 'title is required'),
  description: z.string().optional(),
  target_amount: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) > 0,
    { message: 'target_amount must be a positive number' },
  ).optional(),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'target_date must be YYYY-MM-DD format').optional(),
  priority: z.number().int().min(1).max(5, 'priority must be an integer between 1 and 5').optional(),
});

const createStrategySchema = z.object({
  goal_id: z.string().min(1, 'goal_id is required'),
  name: z.string().min(1, 'name is required'),
  methodology: z.string().min(1, 'methodology is required'),
  asset_allocation: z.record(z.unknown()),
  risk_parameters: z.record(z.unknown()),
  constraints: z.record(z.unknown()).optional(),
  rationale: z.string().optional(),
});

const updateGoalSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  target_amount: z.string().refine(
    (v) => !isNaN(Number(v)) && Number(v) > 0,
    { message: 'target_amount must be a positive number' },
  ).optional(),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'target_date must be YYYY-MM-DD format').optional(),
  priority: z.number().int().min(1).max(5).optional(),
  status: z.enum(['active', 'achieved', 'abandoned']).optional(),
}).refine(
  (data) => Object.values(data).some((v) => v !== undefined),
  { message: 'At least one field must be provided for update' },
);

const updateStrategySchema = z.object({
  name: z.string().min(1, 'name must not be empty').optional(),
}).refine(
  (data) => Object.values(data).some((v) => v !== undefined),
  { message: 'At least one field must be provided for update' },
);

const generateStrategySchema = z.object({
  goal_id: z.string().min(1, 'goal_id is required'),
  risk_tolerance: z.string().optional(),
  market_context: z.string().optional(),
  holdings_summary: z.string().optional(),
});

const refineStrategySchema = z.object({
  instructions: z.string().min(1, 'instructions are required'),
  risk_tolerance: z.string().optional(),
  market_context: z.string().optional(),
});

const createTacticSchema = z.object({
  title: z.string().min(1, 'title is required'),
  description: z.string().min(1, 'description is required'),
  action_type: z.enum(['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research']),
  target_asset: z.string().optional(),
  frequency: z.enum(['once', 'daily', 'weekly', 'monthly', 'quarterly']),
  priority: z.number().int().min(1).max(5).optional(),
});

const updateTacticSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  action_type: z.enum(['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research']).optional(),
  target_asset: z.string().nullable().optional(),
  frequency: z.enum(['once', 'daily', 'weekly', 'monthly', 'quarterly']).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  status: z.enum(['active', 'paused', 'completed', 'cancelled']).optional(),
}).refine(
  (data) => Object.values(data).some((v) => v !== undefined),
  { message: 'At least one field must be provided for update' },
);

export async function strategyRoutes(app: FastifyInstance, container: Container) {
  const { goalRepo, strategyRepo, tacticRepo, dailyTaskRepo, eventBus, aiRateLimiter, orchestrator } = container;
  const findStrategy = strategyRepo.findById.bind(strategyRepo);

  // ─── Goals ───────────────────────────────────────────────

  // POST /goals — create investment goal
  app.post('/goals', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, createGoalSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const goal = await goalRepo.create({
      userId: request.user.sub,
      title: parsed.data.title,
      description: parsed.data.description,
      targetAmount: parsed.data.target_amount,
      targetDate: parsed.data.target_date,
      priority: parsed.data.priority,
    });

    reply.status(201);
    return ok(request, { goal });
  });

  // GET /goals — list user goals
  app.get('/goals', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);
    const userId = request.user.sub;

    const [goals, total] = await Promise.all([
      goalRepo.findByUserId(userId, pageSize, paginationOffset({ page, pageSize })),
      goalRepo.countByUserId(userId),
    ]);

    return ok(request, { goals }, { total, page, page_size: pageSize });
  });

  // GET /goals/:id — single goal with linked strategies
  app.get('/goals/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const goalResult = await verifyOwnership(
      goalRepo.findById.bind(goalRepo), id, request.user.sub, request, reply, 'Goal',
    );
    if (!goalResult.ok) return goalResult.response;
    const goal = goalResult.data;

    const strategies = await strategyRepo.findByGoalId(id);

    return ok(request, { goal, strategies });
  });

  // GET /goals/:id/details — full goal context with strategies, tasks, executions
  app.get('/goals/:id/details', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const goalResult = await verifyOwnership(
      goalRepo.findById.bind(goalRepo), id, request.user.sub, request, reply, 'Goal',
    );
    if (!goalResult.ok) return goalResult.response;
    const goal = goalResult.data;

    // Load linked strategies with tactic counts
    const rawStrategies = await strategyRepo.findByGoalId(id);
    const strategiesWithMeta = await Promise.all(
      rawStrategies.map(async (s: Record<string, unknown>) => {
        const sid = String(s.id);
        const tactics = await tacticRepo.findByStrategyId(sid);
        const versions = await strategyRepo.findVersionsByStrategyId(sid);
        const latest = versions[0];
        const allocation = latest?.assetAllocation as Record<string, unknown> | null;
        const allocSummary = allocation?.allocations
          ? (allocation.allocations as Array<{ category: string; weight: number }>)
              .map((a) => `${a.weight}% ${a.category}`)
              .join(' / ')
          : null;
        return {
          id: sid,
          name: String(s.name),
          status: String(s.status),
          tactic_count: tactics.length,
          allocation_summary: allocSummary,
          methodology: latest?.methodology ?? null,
        };
      }),
    );

    // Collect active tasks chained through strategies → tactics → tasks → dailyTasks
    const activeTasks: Array<Record<string, unknown>> = [];
    const recentExecutions: Array<Record<string, unknown>> = [];
    let completedTaskCount = 0;

    for (const strat of rawStrategies) {
      const tactics = await tacticRepo.findByStrategyId(String(strat.id));
      for (const tactic of tactics) {
        const tasks = await dailyTaskRepo.findTasksByTacticId(String(tactic.id));
        for (const task of tasks) {
          const taskRecord = task as Record<string, unknown>;
          if (taskRecord.status === 'completed') completedTaskCount++;
          if (taskRecord.status === 'pending' || taskRecord.status === 'active') {
            activeTasks.push({
              id: taskRecord.id,
              title: taskRecord.title,
              action_type: taskRecord.actionType,
              target_asset: taskRecord.targetAsset,
              due_date: taskRecord.dueDate,
              status: taskRecord.status,
            });
          }
        }
      }
    }

    // Stats summary
    const stats = {
      strategy_count: rawStrategies.length,
      active_task_count: activeTasks.length,
      completed_task_count: completedTaskCount,
      execution_count: recentExecutions.length,
    };

    return ok(request, {
      goal,
      strategies: strategiesWithMeta,
      active_tasks: activeTasks.slice(0, 10),
      recent_executions: recentExecutions.slice(0, 5),
      stats,
    });
  });

  // POST /goals/:id/enhance — AI-enhanced description (one-time)
  app.post('/goals/:id/enhance', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const goalResult = await verifyOwnership(
      goalRepo.findById.bind(goalRepo), id, request.user.sub, request, reply, 'Goal',
    );
    if (!goalResult.ok) return goalResult.response;
    const goal = goalResult.data;

    const goalRecord = goal as Record<string, unknown>;

    // If description is already rich (>100 chars), skip AI call
    const currentDesc = String(goalRecord.description ?? '');
    if (currentDesc.length > 100) {
      return ok(request, { goal, skipped: true });
    }

    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }
    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    try {
      const result = await orchestrator.execute({
        use_case: 'goal.enhance',
        input: {
          title: String(goalRecord.title),
          target_amount: goalRecord.targetAmount ? String(goalRecord.targetAmount) : 'not set',
          target_date: goalRecord.targetDate ? String(goalRecord.targetDate) : 'not set',
          priority: String(goalRecord.priority ?? 3),
          current_description: currentDesc || 'none',
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
        options: { timeout_ms: 10_000 },
      });

      const output = result.output as Record<string, unknown>;
      const enhanced = typeof output.enhanced_description === 'string'
        ? output.enhanced_description
        : currentDesc;

      const updated = await goalRepo.update(id, request.user.sub, { description: enhanced });

      return ok(request, {
        goal: updated ?? goal,
        ai_run_id: result.ai_run_id,
        enhanced: true,
      });
    } catch {
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Description enhancement failed. Please try again.');
    }
  });

  // PATCH /goals/:id — update goal fields
  app.patch('/goals/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const parsed = parseBodyWithSchema(request.body, updateGoalSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const goalResult = await verifyOwnership(
      goalRepo.findById.bind(goalRepo), id, request.user.sub, request, reply, 'Goal',
    );
    if (!goalResult.ok) return goalResult.response;
    const goal = goalResult.data;

    const updated = await goalRepo.update(id, request.user.sub, {
      title: parsed.data.title,
      description: parsed.data.description,
      targetAmount: parsed.data.target_amount,
      targetDate: parsed.data.target_date,
      priority: parsed.data.priority,
      status: parsed.data.status,
    });

    if (!updated) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Goal not found');
    }

    safePublish(eventBus, createDomainEvent({
      event_type: 'goal.updated',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { goal_id: id, changes: parsed.data },
    }), request.log);

    return ok(request, { goal: updated });
  });

  // DELETE /goals/:id — delete a goal (only if no linked strategies)
  app.delete('/goals/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const goalResult = await verifyOwnership(
      goalRepo.findById.bind(goalRepo), id, request.user.sub, request, reply, 'Goal',
    );
    if (!goalResult.ok) return goalResult.response;
    const goal = goalResult.data;

    // Prevent deletion if goal has linked strategies
    const linkedStrategies = await strategyRepo.findByGoalId(id);
    if (linkedStrategies.length > 0) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot delete goal with linked strategies. Remove strategies first.');
    }

    const deleted = await goalRepo.delete(id, request.user.sub);
    if (!deleted) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Goal not found');
    }

    safePublish(eventBus, createDomainEvent({
      event_type: 'goal.deleted',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { goal_id: id, title: (goal as Record<string, unknown>).title },
    }), request.log);

    return ok(request, { message: 'Goal deleted' });
  });

  // ─── Strategies ──────────────────────────────────────────

  // POST / — create strategy
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, createStrategySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const { goal_id, name, methodology, asset_allocation, risk_parameters, constraints, rationale } = parsed.data;

    const goalResult = await verifyOwnership(
      goalRepo.findById.bind(goalRepo), goal_id, request.user.sub, request, reply, 'Goal',
    );
    if (!goalResult.ok) return goalResult.response;
    const goal = goalResult.data;

    if ((goal as Record<string, unknown>).status === 'abandoned') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot create strategy for an abandoned goal');
    }

    const existingCount = await strategyRepo.countByGoalId(goal_id);
    if (existingCount >= MAX_STRATEGIES_PER_GOAL) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Maximum ${MAX_STRATEGIES_PER_GOAL} strategies per goal`);
    }

    const nextVersion = await strategyRepo.getNextVersionNumber(goal_id);

    const strategy = await strategyRepo.create({
      userId: request.user.sub,
      goalId: goal_id,
      name,
    });

    const version = await strategyRepo.createVersion({
      strategyId: strategy.id,
      version: nextVersion,
      methodology,
      assetAllocation: asset_allocation,
      riskParameters: risk_parameters,
      constraints: constraints ?? null,
      rationale,
    });

    await safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.created',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: strategy.id, version_id: version.id },
    }), request.log);

    // CC-22: Publish version creation event for task refresh pipeline
    await safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.version.created',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: strategy.id, new_version_id: version.id, version: nextVersion },
    }), request.log);

    reply.status(201);
    return ok(request, { strategy, version });
  });

  // POST /generate — AI-generated strategy for a goal
  // Supports ?async=true → returns 202 with task_id for polling via GET /v3/ai-tasks/:id
  app.post('/generate', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, generateStrategySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const { goal_id, risk_tolerance, market_context, holdings_summary } = parsed.data;

    if (!container.orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }

    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    const goalResult = await verifyOwnership(
      goalRepo.findById.bind(goalRepo), goal_id, request.user.sub, request, reply, 'Goal',
    );
    if (!goalResult.ok) return goalResult.response;
    const goal = goalResult.data;

    // T-005: Async mode — enqueue and return 202
    const query = request.query as Record<string, string | undefined>;
    if (query.async === 'true') {
      const goalRecord = goal as Record<string, unknown>;
      const taskId = await container.aiTaskQueue.enqueue({
        userId: request.user.sub,
        useCase: 'strategy.generate',
        input: {
          goal_id,
          goal: `${goalRecord.title} — target: ${goalRecord.targetAmount ?? 'unspecified'}, date: ${goalRecord.targetDate ?? 'unspecified'}`,
          profile: risk_tolerance ?? 'moderate',
          market: market_context ?? 'current market conditions',
          holdings: holdings_summary ?? 'no existing holdings',
        },
        traceId: request.traceId,
      });
      reply.status(202);
      return ok(request, { task_id: taskId, status: 'pending', poll_url: `/v3/ai-tasks/${taskId}` });
    }

    const goalRecord = goal as Record<string, unknown>;
    if (goalRecord.status === 'abandoned') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot generate strategy for an abandoned goal');
    }

    const existingCount = await strategyRepo.countByGoalId(goal_id);
    if (existingCount >= MAX_STRATEGIES_PER_GOAL) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Maximum ${MAX_STRATEGIES_PER_GOAL} strategies per goal`);
    }

    try {
      const result = await container.orchestrator.execute({
        use_case: 'strategy.generate',
        input: {
          goal: `${goalRecord.title} — target: ${goalRecord.targetAmount ?? 'unspecified'}, date: ${goalRecord.targetDate ?? 'unspecified'}`,
          profile: risk_tolerance ?? 'moderate',
          market: market_context ?? 'current market conditions',
          holdings: holdings_summary ?? 'no existing holdings',
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      const output = result.output as Record<string, unknown>;
      const nextVersion = await strategyRepo.getNextVersionNumber(goal_id);

      // Safely extract and type-check AI output fields
      const aiName = typeof output.name === 'string' && output.name.length > 0
        ? output.name
        : `AI Strategy for ${goalRecord.title}`;
      const aiMethodology = typeof output.methodology === 'string' && output.methodology.length > 0
        ? output.methodology
        : 'ai-generated';
      const aiAllocation = output.asset_allocation != null && typeof output.asset_allocation === 'object' && !Array.isArray(output.asset_allocation)
        ? output.asset_allocation as Record<string, unknown>
        : {};
      const aiRiskParams = output.risk_parameters != null && typeof output.risk_parameters === 'object' && !Array.isArray(output.risk_parameters)
        ? output.risk_parameters as Record<string, unknown>
        : {};
      const aiConstraints = output.constraints != null && typeof output.constraints === 'object' && !Array.isArray(output.constraints)
        ? output.constraints as Record<string, unknown>
        : null;
      const aiRationale = typeof output.rationale === 'string' ? output.rationale : undefined;
      const aiBacktestConfig = output.backtest_config != null && typeof output.backtest_config === 'object' && !Array.isArray(output.backtest_config)
        ? output.backtest_config as Record<string, unknown> : null;

      const strategy = await strategyRepo.create({
        userId: request.user.sub,
        goalId: goal_id,
        name: aiName,
      });

      const genMetrics = computeStrategyMetrics(
        aiAllocation as Record<string, unknown>,
        aiRiskParams as Record<string, unknown>,
      );

      const version = await strategyRepo.createVersion({
        strategyId: strategy.id,
        version: nextVersion,
        methodology: aiMethodology,
        assetAllocation: aiAllocation,
        riskParameters: aiRiskParams,
        constraints: aiConstraints,
        rationale: aiRationale,
        aiRunId: result.ai_run_id,
        expectedReturn: genMetrics.expected_return,
        riskScore: genMetrics.risk_score,
        diversificationScore: genMetrics.diversification_score,
        maxDrawdownEstimate: genMetrics.max_drawdown_estimate,
        sharpeEstimate: genMetrics.sharpe_estimate,
        backtestConfig: aiBacktestConfig,
      });

      await safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.created',
        trace_id: request.traceId,
        actor_id: request.user.sub,
        actor_type: 'user',
        source_module: 'strategy',
        payload: {
          strategy_id: strategy.id,
          version_id: version.id,
          ai_generated: true,
          ai_run_id: result.ai_run_id,
        },
      }), request.log);

      // CC-22: Publish version creation event for task refresh pipeline
      await safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.version.created',
        trace_id: request.traceId,
        actor_id: request.user.sub,
        actor_type: 'user',
        source_module: 'strategy',
        payload: { strategy_id: strategy.id, new_version_id: version.id, version: nextVersion, ai_generated: true },
      }), request.log);

      reply.status(201);
      return ok(request, {
        strategy,
        version,
        ai_run_id: result.ai_run_id,
        usage: result.usage,
      });
    } catch {
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Strategy generation failed. Please try again.');
    }
  });

  // GET / — list user strategies
  app.get('/', { onRequest: [app.authenticate] }, async (request) => {
    const { page, pageSize } = parsePagination(request);
    const userId = request.user.sub;

    const [items, total] = await Promise.all([
      strategyRepo.findByUserId(userId, pageSize, paginationOffset({ page, pageSize })),
      strategyRepo.countByUserId(userId),
    ]);

    return ok(request, { strategies: items }, { total, page, page_size: pageSize });
  });

  // GET /:id — strategy details with version history (with lazy backtestConfig migration)
  app.get('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    const versions = await strategyRepo.findVersionsByStrategyId(id);

    // Lazy migration: upgrade old-format backtestConfig to new 8-type format
    for (const v of versions) {
      const bc = v.backtestConfig as Record<string, unknown> | null;
      if (bc && !bc.strategy_type) {
        try {
          const riskParams = (v.riskParameters ?? {}) as Record<string, unknown>;
          const methodology = v.methodology ?? '';
          const allocation = (v.assetAllocation ?? {}) as Record<string, unknown>;

          // Infer strategy type from risk params + methodology keywords
          const inferredType = inferBacktestStrategyFromVersion(riskParams, methodology);
          const inferredTicker = resolveTickerFromAllocation(allocation) ?? (bc.benchmark ? String(bc.benchmark) : 'SPY');
          const riskLevel = inferRiskLevel(riskParams);
          const inferredParams = getDefaultBacktestParams(inferredType, riskLevel);

          const upgraded = {
            ...bc,
            strategy_type: inferredType,
            primary_ticker: inferredTicker,
            params: inferredParams,
          };

          // Persist the upgrade (fire-and-forget, non-blocking)
          strategyRepo.updateVersion(v.id, { backtestConfig: upgraded }).catch(() => {});
          // Update in-memory for this response
          (v as Record<string, unknown>).backtestConfig = upgraded;
          request.log.info({ versionId: v.id, inferredType, inferredTicker }, '[lazy-migration] Upgraded backtestConfig');
        } catch {
          // Safe to ignore — old format still works
        }
      }
    }

    return ok(request, { strategy, versions });
  });

  // PATCH /:id/activate
  app.patch('/:id/activate', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    const allowed = STRATEGY_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes('active')) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Cannot activate strategy from '${currentStatus}' status`);
    }

    const strategy = await strategyRepo.updateStatus(id, request.user.sub, 'active');
    if (!strategy) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Strategy not found');
    }

    // Publish activation event (triggers AI task generation subscriber)
    safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.activated',
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { user_id: request.user.sub, strategy_id: id },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { strategy });
  });

  // PATCH /:id/pause
  app.patch('/:id/pause', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    const allowed = STRATEGY_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes('paused')) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Cannot pause strategy from '${currentStatus}' status`);
    }

    const strategy = await strategyRepo.updateStatus(id, request.user.sub, 'paused');
    if (!strategy) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Strategy not found');
    }

    await safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.paused',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: id, previous_status: currentStatus },
    }), request.log);

    return ok(request, { strategy });
  });

  // PATCH /:id — update strategy metadata (name)
  app.patch('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const parsed = parseBodyWithSchema(request.body, updateStrategySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    if (currentStatus === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot update an archived strategy');
    }

    const strategy = await strategyRepo.update(id, request.user.sub, {
      name: parsed.data.name,
    });

    if (!strategy) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Strategy not found');
    }

    safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.updated',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: id, changes: parsed.data },
    }), request.log);

    return ok(request, { strategy });
  });

  // DELETE /:id — delete strategy with cascade (versions → tactics → tasks → daily_tasks)
  app.delete('/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    if (currentStatus === 'active') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot delete an active strategy. Pause or archive it first.');
    }

    // Cascade delete: daily_tasks → tasks → tactics → versions → strategy
    const versionIds = await strategyRepo.getVersionIdsByStrategyId(id);
    if (versionIds.length > 0) {
      const tacticIds = await tacticRepo.findIdsByVersionIds(versionIds);
      if (tacticIds.length > 0) {
        await dailyTaskRepo.deleteTasksByTacticIds(tacticIds);
      }
      await tacticRepo.deleteByVersionIds(versionIds);
      await strategyRepo.deleteVersionsByStrategyId(id);
    }

    const deleted = await strategyRepo.delete(id, request.user.sub);
    if (!deleted) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Strategy not found');
    }

    safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.deleted',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: id, name: (current as Record<string, unknown>).name },
    }), request.log);

    return ok(request, { message: 'Strategy deleted' });
  });

  // PATCH /:id/archive — archive strategy (terminal state)
  app.patch('/:id/archive', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    const allowed = STRATEGY_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes('archived')) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Cannot archive strategy from '${currentStatus}' status`);
    }

    const strategy = await strategyRepo.updateStatus(id, request.user.sub, 'archived');
    if (!strategy) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Strategy not found');
    }

    safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.archived',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: id },
    }), request.log);

    return ok(request, { strategy });
  });

  // POST /:id/evaluate — AI-powered fitness evaluation against linked goal
  app.post('/:id/evaluate', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }
    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    const goalId = (current as Record<string, unknown>).goalId as string;
    const goal = await goalRepo.findById(goalId);
    if (!goal) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Linked goal not found');
    }

    // Check cache — skip re-evaluation if done within 24h
    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions to evaluate');
    }

    const evaluatedAt = (latestVersion as Record<string, unknown>).fitnessEvaluatedAt as string | null;
    const cachedScore = (latestVersion as Record<string, unknown>).fitnessScore as number | null;
    if (evaluatedAt && cachedScore !== null) {
      const elapsed = Date.now() - new Date(evaluatedAt).getTime();
      const force = (request.query as Record<string, unknown>)?.force === 'true';
      if (elapsed < 86_400_000 && !force) {
        return ok(request, {
          strategy_id: id,
          version_id: latestVersion.id,
          fitness_score: cachedScore,
          cached: true,
          evaluated_at: evaluatedAt,
        });
      }
    }

    try {
      const goalData = {
        title: (goal as Record<string, unknown>).title,
        description: (goal as Record<string, unknown>).description ?? null,
        target_amount: (goal as Record<string, unknown>).targetAmount ?? null,
        target_date: (goal as Record<string, unknown>).targetDate ?? null,
        priority: (goal as Record<string, unknown>).priority ?? 3,
        status: (goal as Record<string, unknown>).status,
      };

      const strategyData = {
        name: (current as Record<string, unknown>).name,
        status: (current as Record<string, unknown>).status,
        current_version: (current as Record<string, unknown>).currentVersion,
      };

      const versionData = {
        methodology: latestVersion.methodology,
        asset_allocation: latestVersion.assetAllocation,
        risk_parameters: latestVersion.riskParameters,
        constraints: latestVersion.constraints,
        rationale: latestVersion.rationale,
      };

      const result = await orchestrator.execute({
        use_case: 'strategy.evaluate',
        input: {
          goal_json: JSON.stringify(goalData),
          strategy_json: JSON.stringify(strategyData),
          version_json: JSON.stringify(versionData),
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
        options: { timeout_ms: 15_000 },
      });

      const output = result.output as Record<string, unknown>;
      const score = typeof output.fitness_score === 'number' ? output.fitness_score : 50;
      const now = new Date().toISOString();

      // Persist fitness score on the version row
      await strategyRepo.updateVersion(latestVersion.id, {
        fitnessScore: score,
        fitnessEvaluatedAt: now,
      });

      safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.evaluated',
        trace_id: request.traceId,
        actor_id: request.user.sub,
        actor_type: 'user',
        source_module: 'strategy',
        payload: {
          strategy_id: id,
          version_id: latestVersion.id,
          fitness_score: score,
          recommendation: output.recommendation,
          ai_run_id: result.ai_run_id,
        },
      }), request.log);

      return ok(request, {
        strategy_id: id,
        version_id: latestVersion.id,
        fitness_score: score,
        grade: output.grade,
        summary: output.summary,
        criteria: output.criteria,
        strengths: output.strengths,
        gaps: output.gaps,
        recommendation: output.recommendation,
        cached: false,
        evaluated_at: now,
        ai_run_id: result.ai_run_id,
        usage: result.usage,
      });
    } catch (err) {
      console.error('[strategy/evaluate] Fitness evaluation failed:', err);
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Strategy fitness evaluation failed. Please try again.');
    }
  });

  // POST /:id/preview-refine — AI preview without committing
  app.post('/:id/preview-refine', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const parsed = parseBodyWithSchema(request.body, refineStrategySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    if (currentStatus === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot refine an archived strategy');
    }

    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }
    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions to refine');
    }

    const goalId = (current as Record<string, unknown>).goalId as string;
    const goal = await goalRepo.findById(goalId);
    const goalTitle = goal ? String((goal as Record<string, unknown>).title) : 'unknown';

    try {
      const result = await orchestrator.execute({
        use_case: 'strategy.refine',
        input: {
          strategy_name: (current as Record<string, unknown>).name,
          goal: goalTitle,
          current_methodology: latestVersion.methodology,
          current_allocation: JSON.stringify(latestVersion.assetAllocation),
          current_risk: JSON.stringify(latestVersion.riskParameters),
          current_constraints: JSON.stringify(latestVersion.constraints ?? {}),
          current_backtest_config: JSON.stringify(latestVersion.backtestConfig ?? {}),
          instructions: parsed.data.instructions,
          risk_tolerance: parsed.data.risk_tolerance ?? 'unchanged',
          market_context: parsed.data.market_context ?? 'current market conditions',
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      const output = result.output as Record<string, unknown>;
      const aiMethodology = typeof output.methodology === 'string' && output.methodology.length > 0
        ? output.methodology : latestVersion.methodology;
      const aiAllocation = output.asset_allocation != null && typeof output.asset_allocation === 'object' && !Array.isArray(output.asset_allocation)
        ? output.asset_allocation as Record<string, unknown> : latestVersion.assetAllocation as Record<string, unknown>;
      const aiRiskParams = output.risk_parameters != null && typeof output.risk_parameters === 'object' && !Array.isArray(output.risk_parameters)
        ? output.risk_parameters as Record<string, unknown> : latestVersion.riskParameters as Record<string, unknown>;
      const aiConstraints = output.constraints != null && typeof output.constraints === 'object' && !Array.isArray(output.constraints)
        ? output.constraints as Record<string, unknown> : latestVersion.constraints as Record<string, unknown> | null;
      const aiRationale = typeof output.rationale === 'string' ? output.rationale : undefined;
      const aiBacktestConfig = output.backtest_config != null && typeof output.backtest_config === 'object' && !Array.isArray(output.backtest_config)
        ? output.backtest_config as Record<string, unknown> : latestVersion.backtestConfig as Record<string, unknown> | null;

      const newMetrics = computeStrategyMetrics(aiAllocation, aiRiskParams);
      const oldMetrics = computeStrategyMetrics(
        latestVersion.assetAllocation as Record<string, unknown>,
        latestVersion.riskParameters as Record<string, unknown>,
      );
      const comparison = compareVersions(
        { methodology: latestVersion.methodology, assetAllocation: latestVersion.assetAllocation as Record<string, unknown>, riskParameters: latestVersion.riskParameters as Record<string, unknown>, metrics: oldMetrics },
        { methodology: aiMethodology, assetAllocation: aiAllocation, riskParameters: aiRiskParams, metrics: newMetrics },
      );

      // Extract extended fields from AI output (v3.0.0 prompt)
      const aiRationaleDetailed = typeof output.rationale_detailed === 'string' ? output.rationale_detailed : undefined;
      const aiRiskAssessment = typeof output.risk_assessment === 'string' ? output.risk_assessment : undefined;
      const aiPredictedTactics = Array.isArray(output.predicted_tactics)
        ? (output.predicted_tactics as Array<Record<string, unknown>>).map(t => ({
            title: String(t.title ?? ''),
            action_type: String(t.action_type ?? 'monitor'),
            target_asset: t.target_asset ? String(t.target_asset) : null,
            frequency: String(t.frequency ?? 'weekly'),
            parameters: t.parameters != null && typeof t.parameters === 'object' ? t.parameters : undefined,
          }))
        : [];

      // Return preview WITHOUT creating any DB records
      return ok(request, {
        preview: {
          methodology: aiMethodology,
          asset_allocation: aiAllocation,
          risk_parameters: aiRiskParams,
          constraints: aiConstraints,
          backtest_config: aiBacktestConfig,
          rationale: aiRationale,
          rationale_detailed: aiRationaleDetailed,
          risk_assessment: aiRiskAssessment,
          predicted_tactics: aiPredictedTactics,
          metrics: newMetrics,
        },
        current: {
          version: latestVersion.version,
          methodology: latestVersion.methodology,
          asset_allocation: latestVersion.assetAllocation,
          risk_parameters: latestVersion.riskParameters,
          backtest_config: latestVersion.backtestConfig,
          metrics: oldMetrics,
        },
        comparison,
        ai_run_id: result.ai_run_id,
        usage: result.usage,
        source: 'llm',
      });
    } catch {
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Preview generation failed. Please try again.');
    }
  });

  // POST /:id/apply-refine — apply a previewed refinement (no AI call)
  app.post('/:id/apply-refine', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);

    const applySchema = z.object({
      methodology: z.string().min(1),
      asset_allocation: z.record(z.unknown()),
      risk_parameters: z.record(z.unknown()),
      constraints: z.record(z.unknown()).nullable().optional(),
      rationale: z.string().optional(),
      change_reason: z.string().min(1, 'change_reason is required'),
      ai_run_id: z.string().optional(),
      backtest_config: z.record(z.unknown()).nullable().optional(),
    });

    const parsed = parseBodyWithSchema(request.body, applySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    if (currentStatus === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot refine an archived strategy');
    }

    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions');
    }

    const nextVersion = latestVersion.version + 1;
    const metrics = computeStrategyMetrics(
      parsed.data.asset_allocation as Record<string, unknown>,
      parsed.data.risk_parameters as Record<string, unknown>,
    );

    const applyBacktestConfig = parsed.data.backtest_config != null
      ? parsed.data.backtest_config as Record<string, unknown>
      : (latestVersion.backtestConfig as Record<string, unknown> | null) ?? null;

    const version = await strategyRepo.createVersion({
      strategyId: id,
      version: nextVersion,
      methodology: parsed.data.methodology,
      assetAllocation: parsed.data.asset_allocation,
      riskParameters: parsed.data.risk_parameters,
      constraints: (parsed.data.constraints as Record<string, unknown> | null) ?? null,
      rationale: parsed.data.rationale,
      aiRunId: parsed.data.ai_run_id,
      changeReason: parsed.data.change_reason,
      expectedReturn: metrics.expected_return,
      riskScore: metrics.risk_score,
      diversificationScore: metrics.diversification_score,
      maxDrawdownEstimate: metrics.max_drawdown_estimate,
      sharpeEstimate: metrics.sharpe_estimate,
      backtestConfig: applyBacktestConfig,
    });

    await strategyRepo.update(id, request.user.sub, {});

    // Cancel old version tactics before generating new ones
    try {
      await tacticRepo.cancelByVersionId(latestVersion.id);
      request.log.info(`[apply-refine] Cancelled tactics for old version ${latestVersion.id}`);
    } catch (cancelErr) {
      request.log.warn(cancelErr, '[apply-refine] Failed to cancel old tactics');
    }

    // Auto-generate tactics for the new version (with inferred semantic hints)
    let tacticsGenerated = 0;
    try {
      const hints = inferSemanticHints(
        parsed.data.methodology,
        parsed.data.risk_parameters as Record<string, unknown>,
        applyBacktestConfig,
      );
      const tacticResult = await generateTacticsForVersion(
        String((current as Record<string, unknown>).name),
        version.id,
        parsed.data.asset_allocation as Record<string, unknown>,
        parsed.data.risk_parameters as Record<string, unknown>,
        (parsed.data.constraints as Record<string, unknown> | null) ?? null,
        request.user.sub,
        request.traceId,
        container,
        hints,
        applyBacktestConfig,
      );
      tacticsGenerated = tacticResult.tactics.length;
    } catch (tacticErr) {
      request.log.warn(tacticErr, '[apply-refine] Tactic generation failed');
    }

    // Fire-and-forget backtest after refinement
    triggerAutoBacktest(id, version.id, container, request.log);

    safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.refined',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: {
        strategy_id: id,
        version_id: version.id,
        from_version: latestVersion.version,
        to_version: nextVersion,
        ai_run_id: parsed.data.ai_run_id,
        old_tactics_cancelled: true,
      },
    }), request.log);

    safePublish(eventBus, createDomainEvent({
      event_type: 'strategy.version.created',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: {
        strategy_id: id,
        new_version_id: version.id,
        old_version_id: latestVersion.id,
        version: nextVersion,
        ai_generated: true,
      },
    }), request.log);

    return ok(request, {
      strategy: current,
      version,
      tactics_generated: tacticsGenerated,
      metrics,
      ai_run_id: parsed.data.ai_run_id,
    });
  });

  // POST /:id/refine — AI-powered refinement → creates new version
  app.post('/:id/refine', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const parsed = parseBodyWithSchema(request.body, refineStrategySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;
    const current = currentResult.data;

    const currentStatus = (current as Record<string, unknown>).status as string;
    if (currentStatus === 'archived') {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Cannot refine an archived strategy');
    }

    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }
    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    // Get current version as base for refinement
    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions to refine');
    }

    // Load linked goal for context
    const goalId = (current as Record<string, unknown>).goalId as string;
    const goal = await goalRepo.findById(goalId);
    const goalTitle = goal ? String((goal as Record<string, unknown>).title) : 'unknown';

    try {
      const result = await orchestrator.execute({
        use_case: 'strategy.refine',
        input: {
          strategy_name: (current as Record<string, unknown>).name,
          goal: goalTitle,
          current_methodology: latestVersion.methodology,
          current_allocation: JSON.stringify(latestVersion.assetAllocation),
          current_risk: JSON.stringify(latestVersion.riskParameters),
          current_constraints: JSON.stringify(latestVersion.constraints ?? {}),
          current_backtest_config: JSON.stringify(latestVersion.backtestConfig ?? {}),
          instructions: parsed.data.instructions,
          risk_tolerance: parsed.data.risk_tolerance ?? 'unchanged',
          market_context: parsed.data.market_context ?? 'current market conditions',
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      const output = result.output as Record<string, unknown>;
      const nextVersion = latestVersion.version + 1;

      const aiMethodology = typeof output.methodology === 'string' && output.methodology.length > 0
        ? output.methodology : latestVersion.methodology;
      const aiAllocation = output.asset_allocation != null && typeof output.asset_allocation === 'object' && !Array.isArray(output.asset_allocation)
        ? output.asset_allocation as Record<string, unknown> : latestVersion.assetAllocation;
      const aiRiskParams = output.risk_parameters != null && typeof output.risk_parameters === 'object' && !Array.isArray(output.risk_parameters)
        ? output.risk_parameters as Record<string, unknown> : latestVersion.riskParameters;
      const aiConstraints = output.constraints != null && typeof output.constraints === 'object' && !Array.isArray(output.constraints)
        ? output.constraints as Record<string, unknown> : latestVersion.constraints;
      const aiRationale = typeof output.rationale === 'string' ? output.rationale : undefined;
      const aiBacktestConfig = output.backtest_config != null && typeof output.backtest_config === 'object' && !Array.isArray(output.backtest_config)
        ? output.backtest_config as Record<string, unknown>
        : (latestVersion.backtestConfig as Record<string, unknown> | null) ?? null;

      const refineMetrics = computeStrategyMetrics(
        aiAllocation as Record<string, unknown>,
        aiRiskParams as Record<string, unknown>,
      );

      const version = await strategyRepo.createVersion({
        strategyId: id,
        version: nextVersion,
        methodology: aiMethodology,
        assetAllocation: aiAllocation,
        riskParameters: aiRiskParams,
        constraints: aiConstraints,
        rationale: aiRationale,
        aiRunId: result.ai_run_id,
        changeReason: parsed.data.instructions,
        expectedReturn: refineMetrics.expected_return,
        riskScore: refineMetrics.risk_score,
        diversificationScore: refineMetrics.diversification_score,
        maxDrawdownEstimate: refineMetrics.max_drawdown_estimate,
        sharpeEstimate: refineMetrics.sharpe_estimate,
        backtestConfig: aiBacktestConfig,
      });

      // Bump current_version on the strategy
      await strategyRepo.update(id, request.user.sub, {});

      // Cancel old version tactics before generating new ones
      try {
        await tacticRepo.cancelByVersionId(latestVersion.id);
        request.log.info(`[refine] Cancelled tactics for old version ${latestVersion.id}`);
      } catch (cancelErr) {
        request.log.warn(cancelErr, '[refine] Failed to cancel old tactics');
      }

      // Auto-generate tactics for the new version (with inferred semantic hints)
      let tacticsGenerated = 0;
      try {
        const refineHints = inferSemanticHints(
          aiMethodology,
          aiRiskParams as Record<string, unknown>,
          aiBacktestConfig,
        );
        const tacticResult = await generateTacticsForVersion(
          String((current as Record<string, unknown>).name),
          version.id,
          aiAllocation as Record<string, unknown>,
          aiRiskParams as Record<string, unknown>,
          (aiConstraints as Record<string, unknown> | null) ?? null,
          request.user.sub,
          request.traceId,
          container,
          refineHints,
          aiBacktestConfig,
        );
        tacticsGenerated = tacticResult.tactics.length;
        request.log.info(`[refine] Generated ${tacticsGenerated} tactics for version ${version.id}`);
      } catch (tacticErr) {
        request.log.warn(tacticErr, '[refine] Tactic generation failed, version created without tactics');
      }

      // Fire-and-forget backtest after refinement
      triggerAutoBacktest(id, version.id, container, request.log);

      safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.refined',
        trace_id: request.traceId,
        actor_id: request.user.sub,
        actor_type: 'user',
        source_module: 'strategy',
        payload: {
          strategy_id: id,
          version_id: version.id,
          from_version: latestVersion.version,
          to_version: nextVersion,
          ai_run_id: result.ai_run_id,
        },
      }), request.log);

      // CC-22: Publish version creation event for task refresh pipeline
      safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.version.created',
        trace_id: request.traceId,
        actor_id: request.user.sub,
        actor_type: 'user',
        source_module: 'strategy',
        payload: {
          strategy_id: id,
          new_version_id: version.id,
          old_version_id: latestVersion.id,
          version: nextVersion,
          ai_generated: true,
        },
      }), request.log);

      return ok(request, {
        strategy: current,
        version,
        tactics_generated: tacticsGenerated,
        metrics: refineMetrics,
        ai_run_id: result.ai_run_id,
        usage: result.usage,
      });
    } catch {
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Strategy refinement failed. Please try again.');
    }
  });

  // ─── Tactics ───────────────────────────────────────────────

  // GET /:id/tactics — list tactics for a strategy's current version (with task progress)
  app.get('/:id/tactics', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    const items = await tacticRepo.findByStrategyId(id);

    // Enrich each tactic with task completion progress
    const enriched = await Promise.all(
      items.map(async (tactic) => {
        const tasks = await dailyTaskRepo.findTasksByTacticId(String(tactic.id));
        const total = tasks.length;
        const completed = tasks.filter((t: { status: string }) => t.status === 'completed').length;
        return {
          ...tactic,
          task_count: total,
          task_completed: completed,
          progress: total > 0 ? Math.round((completed / total) * 100) : 0,
        };
      }),
    );

    return ok(request, { tactics: enriched });
  });

  // POST /v3/strategies/:id/generate-tasks — AI chain: generate tactics + tasks + daily tasks
  app.post('/:id/generate-tasks', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }
    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    // Get latest version
    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions');
    }

    try {
      // Step 1: Generate tactics from strategy
      const tacticResult = await orchestrator.execute({
        use_case: 'tactic.generate',
        input: {
          strategy: strategy.name,
          asset_allocation: JSON.stringify(latestVersion.assetAllocation),
          risk_parameters: JSON.stringify(latestVersion.riskParameters),
          constraints: JSON.stringify(latestVersion.constraints ?? {}),
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      // Parse AI output — expect array of tactic objects
      const tacticItems = Array.isArray(tacticResult.output)
        ? (tacticResult.output as Array<Record<string, unknown>>)
        : ((tacticResult.output as Record<string, unknown>)?.tactics as Array<Record<string, unknown>> ?? []);

      // Save tactics to DB
      const savedTactics = await tacticRepo.createMany(
        tacticItems.map((t) => ({
          strategyVersionId: latestVersion.id,
          title: String(t.title ?? 'Untitled'),
          description: String(t.description ?? ''),
          actionType: (t.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research') ?? 'monitor',
          targetAsset: t.target_asset ? String(t.target_asset) : undefined,
          frequency: (t.frequency as 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly') ?? 'weekly',
          priority: typeof t.priority === 'number' ? t.priority : 3,
          aiRunId: tacticResult.ai_run_id,
        })),
      );

      // Step 2: Batch-generate tasks for ALL tactics in a single AI call (eliminates N+1)
      const today = new Date().toISOString().slice(0, 10);
      const allTasks: Array<Record<string, unknown>> = [];
      const allDailyTasks: Array<Record<string, unknown>> = [];

      const tacticsInput = savedTactics.map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        actionType: t.actionType,
        targetAsset: t.targetAsset,
        frequency: t.frequency,
      }));

      const taskResult = await orchestrator.execute({
        use_case: 'task.generate',
        input: {
          tactics: JSON.stringify(tacticsInput),
          period: TASK_GENERATION_PERIOD,
          market: TASK_GENERATION_MARKET_DEFAULT,
          current_date: new Date().toISOString().slice(0, 10),
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      // Parse output — expect array of task objects, each with a tactic_id or tactic_title
      const rawOutput = taskResult.output as Record<string, unknown>;
      const taskItems = Array.isArray(rawOutput)
        ? rawOutput as Array<Record<string, unknown>>
        : (rawOutput?.tasks as Array<Record<string, unknown>> ?? []);

      // Build tactic lookup for assignment
      const tacticById = new Map(savedTactics.map((t) => [t.id, t]));
      const tacticByTitle = new Map(savedTactics.map((t) => [t.title.toLowerCase(), t]));

      for (const t of taskItems) {
        // Match task to tactic by id or title
        const exactMatch =
          (t.tactic_id ? tacticById.get(String(t.tactic_id)) : undefined) ??
          (t.tactic_title ? tacticByTitle.get(String(t.tactic_title).toLowerCase()) : undefined);

        if (!exactMatch) {
          request.log.warn(`[generate-tasks] Task "${t.title}" has no matching tactic, assigning to first`);
        }
        const matchedTactic = exactMatch ?? savedTactics[0];
        if (!matchedTactic) continue;

        try {
          const task = await dailyTaskRepo.createTask({
            tacticId: matchedTactic.id,
            title: String(t.title ?? 'Untitled Task'),
            description: t.description ? String(t.description) : undefined,
            actionType: (t.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research' | 'alert') ?? matchedTactic.actionType,
            targetAsset: t.target_asset ? String(t.target_asset) : matchedTactic.targetAsset ?? undefined,
            targetQuantity: t.target_quantity ? String(t.target_quantity) : undefined,
            dueDate: t.due_date ? String(t.due_date) : undefined,
            aiRunId: taskResult.ai_run_id,
          });
          allTasks.push(task as unknown as Record<string, unknown>);

          const scheduleDate = t.due_date ? String(t.due_date) : today;
          const dailyTask = await dailyTaskRepo.createDailyTask({
            taskId: task.id,
            scheduledDate: scheduleDate,
            category: typeof t.priority === 'number' && t.priority <= 2 ? 'must' : 'should',
          });
          allDailyTasks.push(dailyTask as unknown as Record<string, unknown>);
        } catch (taskSaveErr) {
          request.log.warn(`[generate-tasks] Failed to save task: ${taskSaveErr}`);
        }
      }

      // Publish domain event
      safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.tasks_generated',
        actor_id: request.user.sub,
        actor_type: 'ai',
        source_module: 'strategy',
        payload: {
          user_id: request.user.sub,
          strategy_id: id,
          tactic_count: savedTactics.length,
          task_count: allTasks.length,
          daily_task_count: allDailyTasks.length,
        },
        trace_id: request.traceId,
      }), request.log);

      return ok(request, {
        tactics: savedTactics,
        tasks_generated: allTasks.length,
        daily_tasks_generated: allDailyTasks.length,
        ai_run_id: tacticResult.ai_run_id,
      });
    } catch (err) {
      request.log.error(err, '[generate-tasks] Chain generation failed');
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Task generation failed. Please try again.');
    }
  });

  // POST /:id/tactics — manually create a single tactic
  app.post('/:id/tactics', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    if (strategy.status === 'archived') {
      reply.status(400);
      return fail(request, 'STRATEGY_ARCHIVED', 'Cannot add tactics to an archived strategy');
    }

    const parsed = parseBodyWithSchema(request.body, createTacticSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // Get the latest version to attach the tactic to
    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions — generate or create one first');
    }

    const tactic = await tacticRepo.create({
      strategyVersionId: latestVersion.id,
      title: parsed.data.title,
      description: parsed.data.description,
      actionType: parsed.data.action_type,
      targetAsset: parsed.data.target_asset,
      frequency: parsed.data.frequency,
      priority: parsed.data.priority,
    });

    safePublish(eventBus, createDomainEvent({
      event_type: 'tactic.created',
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: id, tactic_id: tactic.id },
      trace_id: request.traceId,
    }), request.log);

    reply.status(201);
    return ok(request, { tactic });
  });

  // PATCH /:id/tactics/:tacticId — update an individual tactic
  app.patch('/:id/tactics/:tacticId', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id, tacticId } = parseParams<{ id: string; tacticId: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    if (strategy.status === 'archived') {
      reply.status(400);
      return fail(request, 'STRATEGY_ARCHIVED', 'Cannot modify tactics of an archived strategy');
    }

    const parsed = parseBodyWithSchema(request.body, updateTacticSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // Verify the tactic belongs to this strategy
    const existing = await tacticRepo.findById(tacticId);
    if (!existing) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Tactic not found');
    }
    const versionIds = await strategyRepo.getVersionIdsByStrategyId(id);
    if (!versionIds.includes(existing.strategyVersionId)) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Tactic does not belong to this strategy');
    }

    // Enforce tactic status machine transitions
    if (parsed.data.status && parsed.data.status !== existing.status) {
      const allowed = TACTIC_TRANSITIONS[existing.status];
      if (!allowed || !allowed.includes(parsed.data.status)) {
        reply.status(400);
        return fail(request, 'INVALID_TRANSITION', `Cannot transition tactic from '${existing.status}' to '${parsed.data.status}'`);
      }
    }

    const updated = await tacticRepo.update(tacticId, {
      title: parsed.data.title,
      description: parsed.data.description,
      actionType: parsed.data.action_type,
      targetAsset: parsed.data.target_asset,
      frequency: parsed.data.frequency,
      priority: parsed.data.priority,
      status: parsed.data.status,
    });

    safePublish(eventBus, createDomainEvent({
      event_type: 'tactic.updated',
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: id, tactic_id: tacticId },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { tactic: updated });
  });

  // DELETE /:id/tactics/:tacticId — delete an individual tactic with cascade to tasks/daily_tasks
  app.delete('/:id/tactics/:tacticId', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id, tacticId } = parseParams<{ id: string; tacticId: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    if (strategy.status === 'archived') {
      reply.status(400);
      return fail(request, 'STRATEGY_ARCHIVED', 'Cannot delete tactics of an archived strategy');
    }

    // Verify the tactic belongs to this strategy
    const existing = await tacticRepo.findById(tacticId);
    if (!existing) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Tactic not found');
    }
    const versionIds = await strategyRepo.getVersionIdsByStrategyId(id);
    if (!versionIds.includes(existing.strategyVersionId)) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Tactic does not belong to this strategy');
    }

    // Cascade: daily_tasks → tasks → tactic (FK order)
    await dailyTaskRepo.deleteTasksByTacticIds([tacticId]);
    const deleted = await tacticRepo.delete(tacticId);

    safePublish(eventBus, createDomainEvent({
      event_type: 'tactic.deleted',
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'strategy',
      payload: { strategy_id: id, tactic_id: tacticId },
      trace_id: request.traceId,
    }), request.log);

    return ok(request, { deleted: !!deleted });
  });

  // POST /:id/tactics/:tacticId/generate-tasks — regenerate tasks for a single tactic
  app.post('/:id/tactics/:tacticId/generate-tasks', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id, tacticId } = parseParams<{ id: string; tacticId: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }
    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    // Verify the tactic belongs to this strategy
    const tactic = await tacticRepo.findById(tacticId);
    if (!tactic) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Tactic not found');
    }
    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const versionIds = new Set(versions.map((v: { id: string }) => v.id));
    if (!versionIds.has(tactic.strategyVersionId)) {
      reply.status(403);
      return fail(request, 'FORBIDDEN', 'Tactic does not belong to this strategy');
    }

    try {
      // Step 1: Clear existing tasks for this tactic (regeneration)
      await dailyTaskRepo.deleteTasksByTacticIds([tacticId]);

      // Step 2: Generate tasks via AI for this single tactic
      const today = new Date().toISOString().slice(0, 10);

      const tacticsInput = [{
        id: tactic.id,
        title: tactic.title,
        description: tactic.description,
        actionType: tactic.actionType,
        targetAsset: tactic.targetAsset,
        frequency: tactic.frequency,
      }];

      const taskResult = await orchestrator.execute({
        use_case: 'task.generate',
        input: {
          tactics: JSON.stringify(tacticsInput),
          period: TASK_GENERATION_PERIOD,
          market: TASK_GENERATION_MARKET_DEFAULT,
          current_date: new Date().toISOString().slice(0, 10),
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      // Parse output
      const rawOutput = taskResult.output as Record<string, unknown>;
      const taskItems = Array.isArray(rawOutput)
        ? rawOutput as Array<Record<string, unknown>>
        : (rawOutput?.tasks as Array<Record<string, unknown>> ?? []);

      const allTasks: Array<Record<string, unknown>> = [];
      const allDailyTasks: Array<Record<string, unknown>> = [];

      for (const t of taskItems) {
        try {
          const task = await dailyTaskRepo.createTask({
            tacticId: tactic.id,
            title: String(t.title ?? 'Untitled Task'),
            description: t.description ? String(t.description) : undefined,
            actionType: (t.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research' | 'alert') ?? tactic.actionType,
            targetAsset: t.target_asset ? String(t.target_asset) : tactic.targetAsset ?? undefined,
            targetQuantity: t.target_quantity ? String(t.target_quantity) : undefined,
            dueDate: t.due_date ? String(t.due_date) : undefined,
            aiRunId: taskResult.ai_run_id,
          });
          allTasks.push(task as unknown as Record<string, unknown>);

          const scheduleDate = t.due_date ? String(t.due_date) : today;
          const dailyTask = await dailyTaskRepo.createDailyTask({
            taskId: task.id,
            scheduledDate: scheduleDate,
            category: typeof t.priority === 'number' && t.priority <= 2 ? 'must' : 'should',
          });
          allDailyTasks.push(dailyTask as unknown as Record<string, unknown>);
        } catch (taskSaveErr) {
          request.log.warn(`[tactic-generate-tasks] Failed to save task: ${taskSaveErr}`);
        }
      }

      safePublish(eventBus, createDomainEvent({
        event_type: 'tactic.tasks_regenerated',
        actor_id: request.user.sub,
        actor_type: 'ai',
        source_module: 'strategy',
        payload: {
          user_id: request.user.sub,
          strategy_id: id,
          tactic_id: tacticId,
          task_count: allTasks.length,
          daily_task_count: allDailyTasks.length,
        },
        trace_id: request.traceId,
      }), request.log);

      return ok(request, {
        tactic_id: tacticId,
        tasks_generated: allTasks.length,
        daily_tasks_generated: allDailyTasks.length,
        ai_run_id: taskResult.ai_run_id,
      });
    } catch (err) {
      request.log.error(err, '[tactic-generate-tasks] Task regeneration failed');
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Task regeneration failed. Please try again.');
    }
  });

  // POST /:id/tactics/:tacticId/refine — AI-powered tactic refinement
  const refineTacticSchema = z.object({
    instructions: z.string().min(1, 'instructions are required'),
  });

  app.post('/:id/tactics/:tacticId/refine', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id, tacticId } = parseParams<{ id: string; tacticId: string }>(request.params);
    const ownershipResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownershipResult.ok) return ownershipResult.response;
    const strategy = ownershipResult.data;

    if (!orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }
    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    const parsed = parseBodyWithSchema(request.body, refineTacticSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // Verify the tactic belongs to this strategy
    const existing = await tacticRepo.findById(tacticId);
    if (!existing) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Tactic not found');
    }
    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const versionIds = new Set(versions.map((v: { id: string }) => v.id));
    if (!versionIds.has(existing.strategyVersionId)) {
      reply.status(403);
      return fail(request, 'FORBIDDEN', 'Tactic does not belong to this strategy');
    }

    try {
      const result = await orchestrator.execute({
        use_case: 'tactic.refine',
        input: {
          title: existing.title,
          description: existing.description,
          action_type: existing.actionType,
          target_asset: existing.targetAsset ?? 'none',
          frequency: existing.frequency,
          priority: String(existing.priority),
          parameters: JSON.stringify(existing.parameters ?? {}),
          strategy_name: strategy.name,
          instructions: parsed.data.instructions,
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      // Extract refined fields from AI output
      const output = result.output as Record<string, unknown>;

      const updated = await tacticRepo.update(tacticId, {
        title: typeof output.title === 'string' ? output.title : undefined,
        description: typeof output.description === 'string' ? output.description : undefined,
        actionType: typeof output.action_type === 'string'
          ? (output.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research')
          : undefined,
        targetAsset: typeof output.target_asset === 'string' ? output.target_asset : undefined,
        frequency: typeof output.frequency === 'string'
          ? (output.frequency as 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly')
          : undefined,
        priority: typeof output.priority === 'number' ? output.priority : undefined,
      });

      safePublish(eventBus, createDomainEvent({
        event_type: 'tactic.refined',
        actor_id: request.user.sub,
        actor_type: 'ai',
        source_module: 'strategy',
        payload: {
          strategy_id: id,
          tactic_id: tacticId,
          instructions: parsed.data.instructions,
        },
        trace_id: request.traceId,
      }), request.log);

      return ok(request, {
        tactic: updated,
        rationale: typeof output.rationale === 'string' ? output.rationale : null,
        ai_run_id: result.ai_run_id,
      });
    } catch (err) {
      request.log.error(err, '[tactic-refine] Refinement failed');
      reply.status(500);
      return fail(request, 'AI_ERROR', 'Tactic refinement failed. Please try again.');
    }
  });

  // ─── Backtest ─────────────────────────────────────────────

  const backtestSchema = z.object({
    strategy_id: z.string().optional(), // override: use specific backtest strategy
    strategy_params: z.record(z.unknown()).optional(),
    initial_capital: z.number().min(100).max(100_000_000).optional(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });

  // POST /:id/backtest — run backtest for a strategy's allocation
  app.post('/:id/backtest', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const ownership = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!ownership.ok) return ownership.response;

    const parsed = parseBodyWithSchema(request.body ?? {}, backtestSchema, request, reply);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    // Get latest version's allocation
    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions to backtest');
    }

    const allocation = latestVersion.assetAllocation as Record<string, unknown>;
    const riskParams = latestVersion.riskParameters as Record<string, unknown>;

    // Map allocation to representative ETF ticker
    const primaryTicker = resolveAllocationTicker(allocation);

    // Infer backtest strategy from risk parameters + methodology
    const backtestStrategyId = body.strategy_id ?? inferBacktestStrategy(riskParams, latestVersion.methodology ?? '');

    const today = new Date().toISOString().split('T')[0]!;
    const yearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]!;
    const startDate = body.start_date ?? yearAgo;
    const endDate = body.end_date ?? today;
    const initialCapital = body.initial_capital ?? 10000;

    // Fetch OHLCV data
    const bars = await fetchBacktestBars(primaryTicker, startDate, endDate, container);
    if (bars.length < 30) {
      reply.status(422);
      return fail(request, 'INSUFFICIENT_DATA', `Only ${bars.length} bars for ${primaryTicker} (need ≥ 30)`);
    }

    // Auto-tune strategy params for more meaningful backtests when user doesn't specify
    const userParams = body.strategy_params ?? {};
    const strategyParams = Object.keys(userParams).length > 0
      ? userParams
      : tuneDefaultParams(backtestStrategyId, bars);

    // Run backtest
    const config: BacktestConfig = {
      symbols: [primaryTicker],
      strategy: backtestStrategyId,
      strategyParams,
      initialCapital,
      startDate,
      endDate,
      benchmark: 'SPY',
      slippage: { type: 'percentage', value: 0.001 },
      commission: { type: 'per_trade', value: 1.0 },
    };

    const engine = new BacktestEngine();
    try {
      const result = await engine.run(config, bars);
      const m = result.metrics;

      // Persist key metrics to the strategy version
      await strategyRepo.updateVersion(latestVersion.id, {
        expectedReturn: m.annualizedReturn,
        riskScore: m.volatility,
        maxDrawdownEstimate: m.maxDrawdown,
        sharpeEstimate: m.sharpeRatio,
      });

      const sampleRate = Math.max(1, Math.floor(result.equityCurve.length / 80));

      return ok(request, {
        strategy_id: id,
        version_id: latestVersion.id,
        ticker: primaryTicker,
        backtest_strategy: backtestStrategyId,
        backtest_strategy_name: getStrategyDefinition(backtestStrategyId)?.name ?? backtestStrategyId,
        period: `${startDate} to ${endDate}`,
        bars_processed: result.totalBarsProcessed,
        execution_time_ms: result.executionTimeMs,
        metrics: {
          total_return: m.totalReturn,
          annualized_return: m.annualizedReturn,
          max_drawdown: m.maxDrawdown,
          sharpe_ratio: m.sharpeRatio,
          sortino_ratio: m.sortinoRatio,
          calmar_ratio: m.calmarRatio,
          volatility: m.volatility,
          win_rate: m.winRate,
          profit_factor: m.profitFactor,
          total_trades: m.totalTrades,
          avg_trade_pnl: m.avgTradePnL,
          avg_holding_days: m.avgHoldingDays,
          expectancy: m.expectancy,
          sqn: m.sqn,
          var_95: m.var95,
          cvar_95: m.cvar95,
          alpha: m.alpha,
          beta: m.beta,
        },
        benchmark_return: result.benchmarkMetrics?.totalReturn ?? null,
        initial_capital: initialCapital,
        final_capital: result.equityCurve[result.equityCurve.length - 1]?.equity ?? initialCapital,
        equity_curve: result.equityCurve
          .filter((_, i) => i % sampleRate === 0 || i === result.equityCurve.length - 1)
          .map(s => ({ date: s.date, equity: s.equity, drawdown: s.drawdown })),
        benchmark_curve: result.benchmarkEquityCurve.length > 0
          ? result.benchmarkEquityCurve
              .filter((_, i) => i % sampleRate === 0 || i === result.benchmarkEquityCurve.length - 1)
              .map(s => ({ date: s.date, equity: s.equity }))
          : null,
        drawdown_series: result.equityCurve
          .filter((_, i) => i % sampleRate === 0 || i === result.equityCurve.length - 1)
          .map(s => ({ date: s.date, drawdown: s.drawdown })),
        monthly_returns: result.monthlyReturns,
        trades: result.trades.slice(-20).map(t => ({
          entry_date: t.entryDate,
          exit_date: t.exitDate,
          side: t.side,
          entry_price: t.entryPrice,
          exit_price: t.exitPrice,
          pnl: t.pnl,
          pnl_pct: t.pnlPct,
          holding_days: t.holdingDays,
        })),
        monte_carlo: result.monteCarlo ? {
          equity_p5: result.monteCarlo.equityDistribution.p5,
          equity_p50: result.monteCarlo.equityDistribution.p50,
          equity_p95: result.monteCarlo.equityDistribution.p95,
          max_drawdown_p95: result.monteCarlo.drawdownDistribution.p95,
          probability_of_ruin: result.monteCarlo.probabilityOfRuin,
        } : null,
        available_strategies: listBacktestStrategies().map(s => ({ id: s.id, name: s.name, category: s.category })),
        warnings: result.warnings,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Backtest failed';
      reply.status(500);
      return fail(request, 'BACKTEST_ERROR', message);
    }
  });

  // ─── PATCH /:id/backtest-config — Update backtest configuration ──────────

  app.patch<{ Params: { id: string } }>('/:id/backtest-config', {
    onRequest: [app.authenticate],
  }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);

    const parsed = parseBodyWithSchema(request.body, backtestConfigSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const currentResult = await verifyOwnership(findStrategy, id, request.user.sub, request, reply, 'Strategy');
    if (!currentResult.ok) return currentResult.response;

    const versions = await strategyRepo.findVersionsByStrategyId(id);
    const latestVersion = versions[0];
    if (!latestVersion) {
      reply.status(400);
      return fail(request, 'NO_VERSION', 'Strategy has no versions');
    }

    const existing = (latestVersion.backtestConfig as Record<string, unknown> | null) ?? {};
    const updated: Record<string, unknown> = {
      ...existing,
      strategy_type: parsed.data.strategy_type,
    };
    if (parsed.data.primary_ticker) updated.primary_ticker = parsed.data.primary_ticker;
    if (parsed.data.params) {
      updated.params = { ...((existing as Record<string, unknown>).params as Record<string, unknown> ?? {}), ...parsed.data.params };
    }

    await strategyRepo.updateVersion(latestVersion.id, { backtestConfig: updated });

    return ok(request, {
      strategy_id: id,
      version_id: latestVersion.id,
      backtest_config: updated,
    });
  });
}

// ─── Asset Allocation → Ticker Mapping ──────────────────────────────────────

/**
 * Map a strategy's asset allocation to a representative ETF ticker.
 * The highest-weighted asset class determines the primary backtest ticker.
 */
const ALLOCATION_TICKER_MAP: Record<string, string> = {
  // Standard asset classes
  'us equities': 'SPY', 'us equity': 'SPY', 'us stocks': 'SPY', 'domestic equity': 'SPY',
  'large cap': 'SPY', 'large-cap': 'SPY', 's&p 500': 'SPY', 's&p500': 'SPY',
  'stocks': 'SPY', 'equities': 'SPY',
  'tech': 'QQQ', 'technology': 'QQQ', 'nasdaq': 'QQQ', 'growth': 'QQQ',
  'international': 'VEA', 'international equities': 'VEA', 'developed markets': 'VEA', 'ex-us': 'VEA',
  'emerging': 'VWO', 'emerging markets': 'VWO', 'em equities': 'VWO',
  'bonds': 'BND', 'fixed income': 'BND', 'bond': 'BND', 'us bonds': 'BND',
  'treasury': 'TLT', 'treasuries': 'TLT', 'long-term bonds': 'TLT',
  'corporate bonds': 'LQD', 'investment grade': 'LQD',
  'high yield': 'HYG', 'high-yield bonds': 'HYG', 'junk bonds': 'HYG',
  'real estate': 'VNQ', 'reits': 'VNQ', 'reit': 'VNQ',
  'commodities': 'DBC', 'commodity': 'DBC', 'gold': 'GLD',
  'crypto': 'BITO', 'cryptocurrency': 'BITO', 'bitcoin': 'BITO',
  'small cap': 'IWM', 'small-cap': 'IWM', 'russell 2000': 'IWM',
  'smallcapgrowth': 'IWM', 'small cap growth': 'IWM', 'smallcapvalue': 'IWM', 'smallcap': 'IWM',
  'mid cap': 'IJH', 'mid-cap': 'IJH',
  'midcapgrowth': 'IJH', 'mid cap growth': 'IJH', 'midcap': 'IJH',
  'dividend': 'VYM', 'dividends': 'VYM', 'income': 'VYM',
  'dividendstocks': 'VYM', 'dividend stocks': 'VYM',
  'value': 'VTV', 'value stocks': 'VTV',
  'cash': 'SHV', 'money market': 'SHV', 'short-term': 'SHV',
  'tips': 'TIP', 'inflation protected': 'TIP',
  // AI-generated camelCase keys (from strategy generation)
  'aichips': 'SOXX', 'ai chips': 'SOXX', 'semiconductors': 'SOXX', 'semiconductor': 'SOXX', 'chips': 'SOXX',
  'cloudinfra': 'SKYY', 'cloud infra': 'SKYY', 'cloud infrastructure': 'SKYY', 'cloud': 'SKYY',
  'aisoftware': 'IGV', 'ai software': 'IGV', 'software': 'IGV',
  'techstocks': 'QQQ', 'tech stocks': 'QQQ',
  'growthetfs': 'VUG', 'growth etfs': 'VUG', 'growthstocks': 'VUG', 'growth stocks': 'VUG',
  'ai': 'BOTZ', 'artificial intelligence': 'BOTZ', 'robotics': 'BOTZ',
  'healthcare': 'XLV', 'health care': 'XLV', 'biotech': 'XBI',
  'energy': 'XLE', 'oil': 'USO', 'clean energy': 'ICLN', 'cleanenergy': 'ICLN',
  'financials': 'XLF', 'banks': 'KBE',
  'industrials': 'XLI', 'industrial': 'XLI',
  'consumer': 'XLY', 'consumer discretionary': 'XLY',
  'staples': 'XLP', 'consumer staples': 'XLP',
  'utilities': 'XLU', 'utility': 'XLU',
  'materials': 'XLB', 'material': 'XLB',
};

function resolveAllocationTicker(allocation: Record<string, unknown>): string {
  // Find the highest-weighted non-cash allocation
  let maxWeight = 0;
  let maxKey = '';

  for (const [key, value] of Object.entries(allocation)) {
    const weight = typeof value === 'number' ? value : parseFloat(String(value)) || 0;
    if (weight > maxWeight && key.toLowerCase() !== 'cash') {
      maxWeight = weight;
      maxKey = key;
    }
  }

  if (!maxKey) return 'SPY';

  // Check if the key itself looks like a ticker (all caps, 1-5 chars)
  if (/^[A-Z]{1,5}$/.test(maxKey)) return maxKey;

  // Normalize: camelCase → lowercase (e.g. "aiChips" → "aichips")
  const lower = maxKey.toLowerCase().trim();
  if (ALLOCATION_TICKER_MAP[lower]) return ALLOCATION_TICKER_MAP[lower];

  // Try splitting camelCase with spaces: "aiChips" → "ai chips"
  const spaced = maxKey.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim();
  if (ALLOCATION_TICKER_MAP[spaced]) return ALLOCATION_TICKER_MAP[spaced];

  // Partial match: check if any map key is contained in the normalized key
  for (const [mapKey, ticker] of Object.entries(ALLOCATION_TICKER_MAP)) {
    if (lower.includes(mapKey) && mapKey !== 'cash' && mapKey !== 'ai') return ticker;
  }

  return 'SPY';
}

/**
 * Auto-tune strategy parameters based on asset volatility for more meaningful backtests.
 * Uses recent bar data to estimate volatility and adjust thresholds accordingly.
 */
function tuneDefaultParams(strategyId: string, bars: Bar[]): Record<string, unknown> {
  // Estimate annualized volatility from recent data
  const closes = bars.slice(-60).map(b => b.close);
  const returns: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    returns.push((closes[i]! - closes[i - 1]!) / closes[i - 1]!);
  }
  const avgReturn = returns.reduce((s, v) => s + v, 0) / (returns.length || 1);
  const variance = returns.reduce((s, v) => s + (v - avgReturn) ** 2, 0) / (returns.length || 1);
  const dailyVol = Math.sqrt(variance);
  const annualVol = dailyVol * Math.sqrt(252);

  // High vol (>30%): use shorter lookback, tighter thresholds → more trades
  // Low vol (<15%): use longer lookback, wider thresholds → fewer false signals
  const isHighVol = annualVol > 0.30;
  const isLowVol = annualVol < 0.15;

  switch (strategyId) {
    case 'momentum':
      return {
        lookbackDays: isHighVol ? 10 : isLowVol ? 30 : 15,
        entryThreshold: isHighVol ? 0.03 : isLowVol ? 0.04 : 0.035,
        exitThreshold: isHighVol ? -0.02 : isLowVol ? -0.025 : -0.02,
        positionSize: 0.95,
      };
    case 'sma_crossover':
      return {
        fastPeriod: isHighVol ? 8 : isLowVol ? 12 : 10,
        slowPeriod: isHighVol ? 21 : isLowVol ? 40 : 30,
        positionSize: 0.95,
      };
    case 'macd':
      return {
        fastPeriod: isHighVol ? 8 : 12,
        slowPeriod: isHighVol ? 17 : 26,
        signalPeriod: isHighVol ? 7 : 9,
        positionSize: 0.95,
      };
    case 'rsi':
      return {
        period: isHighVol ? 10 : 14,
        overbought: isHighVol ? 65 : 70,
        oversold: isHighVol ? 35 : 30,
        positionSize: 0.95,
      };
    case 'bollinger':
      return {
        period: isHighVol ? 15 : 20,
        stdDev: isHighVol ? 1.8 : 2.0,
        mode: 'reversion',
        positionSize: 0.95,
      };
    default:
      return {};
  }
}

/**
 * Infer a suitable backtest strategy from risk parameters and methodology text.
 */
function inferBacktestStrategy(riskParams: Record<string, unknown>, methodology: string): string {
  const riskLevel = String(riskParams.risk_level ?? riskParams.risk_tolerance ?? '').toLowerCase();
  const methText = (methodology || String(riskParams.methodology ?? riskParams.approach ?? '')).toLowerCase();

  // Match methodology keywords to strategies
  if (methText.includes('momentum')) return 'momentum';
  if (methText.includes('mean reversion') || methText.includes('mean-reversion')) return 'mean_reversion';
  if (methText.includes('turtle') || methText.includes('breakout')) return 'turtle';
  if (methText.includes('bollinger') || methText.includes('band')) return 'bollinger';
  if (methText.includes('macd') || methText.includes('convergence')) return 'macd';
  if (methText.includes('rsi') || methText.includes('oversold') || methText.includes('overbought')) return 'rsi';
  if (methText.includes('ichimoku') || methText.includes('cloud')) return 'ichimoku_cloud';
  if (methText.includes('keltner') || methText.includes('channel')) return 'keltner_breakout';
  if (methText.includes('adx') || methText.includes('trend filter')) return 'adx_trend';
  if (methText.includes('stochastic')) return 'stochastic_rsi';
  if (methText.includes('dividend') || methText.includes('income') || methText.includes('yield')) return 'sma_crossover';
  if (methText.includes('diversif') || methText.includes('balanced')) return 'macd';
  if (methText.includes('concentrated') || methText.includes('aggressive')) return 'momentum';
  if (methText.includes('conservative') || methText.includes('preservation')) return 'sma_crossover';

  // Map explicit risk tolerance
  if (riskLevel === 'aggressive' || riskLevel === 'high') return 'momentum';
  if (riskLevel === 'conservative' || riskLevel === 'low') return 'sma_crossover';
  if (riskLevel === 'moderate' || riskLevel === 'medium') return 'macd';

  // Infer from maxDrawdown tolerance if present
  const maxDD = Number(riskParams.maxDrawdown ?? riskParams.max_drawdown ?? 0);
  if (maxDD > 0) {
    if (maxDD >= 30) return 'momentum';       // aggressive
    if (maxDD >= 20) return 'macd';            // moderate
    if (maxDD >= 10) return 'rsi';             // conservative-moderate
    return 'sma_crossover';                    // conservative
  }

  return 'macd'; // balanced default
}

async function fetchBacktestBars(
  symbol: string,
  startDate: string,
  endDate: string,
  container: Container,
): Promise<Bar[]> {
  let rawBars = await container.ohlcvRepo.findBars(symbol, startDate, endDate, 'daily');

  if (rawBars.length < 30) {
    try {
      const freshBars = await container.marketAdapters.fetchHistoricalBars(symbol, startDate, endDate, 'daily');
      if (freshBars.length > 0) {
        await container.ohlcvRepo.upsertBars(
          freshBars.map(b => ({
            symbol,
            barDate: b.date,
            timeframe: 'daily' as const,
            open: String(b.open),
            high: String(b.high),
            low: String(b.low),
            close: String(b.close),
            volume: b.volume,
            source: 'strategy_backtest',
          })),
        );
        rawBars = await container.ohlcvRepo.findBars(symbol, startDate, endDate, 'daily');
      }
    } catch { /* API unavailable */ }
  }

  return rawBars.map(b => ({
    date: (b.barDate ?? '') as string,
    open: Number(b.open),
    high: Number(b.high),
    low: Number(b.low),
    close: Number(b.close),
    volume: Number(b.volume ?? 0),
  }));
}
