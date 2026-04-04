import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { safePublish } from '../../utils/events.js';
import { parseBody, parseBodyWithSchema, parseParams, parseQuery } from '../../utils/validate.js';
import { runTaskGeneration } from '../../services/task-generation-orchestrator.js';
import { runTaskGenerationV2 } from '../../services/task-generation-orchestrator-v2.js';
import { TASK_UPCOMING_DAYS, TASK_TITLE_MAX_LENGTH, TASK_DESCRIPTION_MAX_LENGTH, TASK_GENERATE_MAX_TOTAL, GENERATION_TRIGGERS } from '@intellinvest/config';
import { z } from 'zod';

/**
 * Find the first active tactic for a user. Used as fallback when creating
 * tasks without an explicit tactic_id (e.g. user-created tasks).
 */
async function findDefaultTacticId(userId: string, container: Container): Promise<string | null> {
  const strategies = await container.strategyRepo.findActiveByUserId(userId);
  for (const s of strategies) {
    const tactics = await container.tacticRepo.findByStrategyId(String(s.id));
    if (tactics.length > 0) return String(tactics[0]!.id);
  }
  return null;
}

export async function taskRoutes(app: FastifyInstance, container: Container) {
  const { dailyTaskRepo, eventBus } = container;

  // GET /daily — today's task list (or ?date=YYYY-MM-DD)
  app.get('/daily', { onRequest: [app.authenticate] }, async (request, reply) => {
    const query = parseQuery<{ date?: string }>(request.query);
    if (query.date && !/^\d{4}-\d{2}-\d{2}$/.test(query.date)) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'date must be in YYYY-MM-DD format');
    }
    const date = query.date ?? new Date().toISOString().slice(0, 10);
    const { page, pageSize } = parsePagination(request);
    const userId = request.user.sub;

    const [rows, total] = await Promise.all([
      dailyTaskRepo.findByDateAndUser(
        userId,
        date,
        pageSize,
        paginationOffset({ page, pageSize }),
      ),
      dailyTaskRepo.countByDateAndUser(userId, date),
    ]);

    const tasks = rows.map((r) => ({
      ...r.dailyTask,
      task: r.task,
      tactic_title: r.tacticTitle,
      strategy_name: r.strategyName,
      strategy_id: r.strategyId,
      strategy_version: r.strategyVersion,
      is_current_version: r.strategyVersion === r.strategyCurrentVersion,
    }));

    return ok(request, { tasks, date }, { total, page, page_size: pageSize });
  });

  // GET /daily/:id — task details (single query with ownership check)
  app.get('/daily/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const result = await dailyTaskRepo.findByIdAndUser(id, request.user.sub);

    if (!result) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Daily task not found');
    }

    const enriched = {
      ...result.dailyTask,
      task: result.task,
      tactic_title: result.tacticTitle,
      strategy_name: result.strategyName,
      strategy_id: result.strategyId,
      strategy_version: result.strategyVersion,
      is_current_version: result.strategyVersion === result.strategyCurrentVersion,
    };
    return ok(request, { daily_task: enriched });
  });

  // PATCH /daily/:id/complete (single ownership query)
  app.patch('/daily/:id/complete', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const body = parseBody<{ note?: string }>(request.body);

    const owned = await dailyTaskRepo.belongsToUser(id, request.user.sub);
    if (!owned) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Daily task not found');
    }

    const dt = await dailyTaskRepo.complete(id, body.note);
    if (!dt) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Daily task not found');
    }

    await safePublish(eventBus, createDomainEvent({
      event_type: 'task.completed',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'task',
      payload: { daily_task_id: dt.id, task_id: dt.taskId },
    }), request.log);

    return ok(request, { daily_task: dt });
  });

  // PATCH /daily/:id/skip (with ownership check + event)
  app.patch('/daily/:id/skip', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = parseParams<{ id: string }>(request.params);
    const body = parseBody<{ note?: string }>(request.body);

    const owned = await dailyTaskRepo.belongsToUser(id, request.user.sub);
    if (!owned) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Daily task not found');
    }

    const dt = await dailyTaskRepo.skip(id, body.note);
    if (!dt) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'Daily task not found');
    }

    await safePublish(eventBus, createDomainEvent({
      event_type: 'task.skipped',
      trace_id: request.traceId,
      actor_id: request.user.sub,
      actor_type: 'user',
      source_module: 'task',
      payload: { daily_task_id: dt.id, task_id: dt.taskId },
    }), request.log);

    return ok(request, { daily_task: dt });
  });

  // ── New endpoints (FEAT-15) ──────────────────────────

  // GET /daily/upcoming — next N days tasks
  app.get('/daily/upcoming', { onRequest: [app.authenticate] }, async (request) => {
    const query = parseQuery<{ days?: string }>(request.query);
    const days = Math.min(Math.max(parseInt(query.days ?? String(TASK_UPCOMING_DAYS), 10), 1), 30);
    const userId = request.user.sub;
    const { page, pageSize } = parsePagination(request);

    const today = new Date();
    const startDate = today.toISOString().slice(0, 10);
    const endDate = new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10);

    const rows = await dailyTaskRepo.findByDateRangeAndUser(
      userId, startDate, endDate, pageSize, paginationOffset({ page, pageSize }),
    );

    const tasks = rows.map((r) => ({
      ...r.dailyTask,
      task: r.task,
      tactic_title: r.tacticTitle,
      strategy_name: r.strategyName,
      strategy_id: r.strategyId,
      strategy_version: r.strategyVersion,
      is_current_version: r.strategyVersion === r.strategyCurrentVersion,
    }));
    return ok(request, { tasks, start_date: startDate, end_date: endDate });
  });

  // GET /daily/stats — summary counts by status/type for a date range
  app.get('/daily/stats', { onRequest: [app.authenticate] }, async (request, reply) => {
    const query = parseQuery<{ start?: string; end?: string }>(request.query);
    const today = new Date().toISOString().slice(0, 10);
    const startDate = query.start ?? today;
    const endDate = query.end ?? today;

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'start/end must be YYYY-MM-DD');
    }

    const counts = await dailyTaskRepo.countByDateRangeAndUser(
      request.user.sub, startDate, endDate,
    );

    // Aggregate into summary object
    const stats = { pending: 0, completed: 0, skipped: 0, deferred: 0, total: 0, by_type: {} as Record<string, number> };
    for (const row of counts) {
      const n = Number(row.count);
      stats.total += n;
      if (row.status === 'pending' || row.status === 'in_progress') stats.pending += n;
      else if (row.status === 'completed') stats.completed += n;
      else if (row.status === 'skipped') stats.skipped += n;
      else if (row.status === 'deferred') stats.deferred += n;

      if (row.actionType) {
        stats.by_type[row.actionType] = (stats.by_type[row.actionType] ?? 0) + n;
      }
    }

    return ok(request, { stats, start_date: startDate, end_date: endDate });
  });

  // POST /daily/generate — trigger manual task generation
  app.post('/daily/generate', { onRequest: [app.authenticate] }, async (request) => {
    const body = parseBody<{ strategy_id?: string }>(request.body);
    const result = await runTaskGeneration(request.user.sub, container, {
      strategyId: body.strategy_id,
      traceId: request.traceId,
    });

    return ok(request, {
      tasks_created: result.tasksCreated,
      daily_tasks_created: result.dailyTasksCreated,
      strategy_ids: result.strategyIds,
      source: result.source,
    });
  });

  // POST /daily/generate-v2 — Contract v0.1 pipeline (Context → LLM Decompose → Validate → Score)
  const generateV2Schema = z.object({
    strategy_id: z.string().optional(),
    trigger: z.enum(GENERATION_TRIGGERS).optional().default('manual_recompute'),
    enable_llm: z.boolean().optional().default(true),
  });

  app.post('/daily/generate-v2', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, generateV2Schema, request, reply);
    if (!parsed.ok) return parsed.response;

    const result = await runTaskGenerationV2(request.user.sub, container, {
      strategyId: parsed.data.strategy_id,
      traceId: request.traceId,
      trigger: parsed.data.trigger,
      enableLLM: parsed.data.enable_llm,
    });

    return ok(request, {
      user_id: result.user_id,
      total_tasks_created: result.total_tasks_created,
      total_daily_tasks_created: result.total_daily_tasks_created,
      strategy_ids: result.strategy_ids,
      runs: result.runs.map(r => ({
        generation_run_id: r.generation_run_id,
        tactic_id: r.tactic_id,
        trigger: r.trigger,
        source: r.source,
        candidates_produced: r.candidates_produced,
        candidates_valid: r.candidates_valid,
        candidates_materialized: r.candidates_materialized,
        validation_result: r.validation_result,
        latency_ms: r.latency_ms,
      })),
    });
  });

  // POST /daily/batch — batch create tasks from chat proposals (S2: two-phase generation)
  app.post('/daily/batch', { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = parseBody<{
      proposals: Array<{
        title: string;
        description?: string;
        action_type?: string;
        target_asset?: string;
        target_quantity?: string;
        category?: string;
        due_date?: string;
        rationale?: string;
        tactic_id?: string;
      }>;
      strategy_id?: string;
    }>(request.body);

    if (!body.proposals || !Array.isArray(body.proposals) || body.proposals.length === 0) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'proposals array is required and must not be empty');
    }

    if (body.proposals.length > TASK_GENERATE_MAX_TOTAL) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Maximum ${TASK_GENERATE_MAX_TOTAL} proposals allowed per batch`);
    }

    const userId = request.user.sub;
    const today = new Date().toISOString().slice(0, 10);
    const validActionTypes = ['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research', 'alert'];
    const validCategories = ['must', 'should', 'optional'];

    // Resolve fallback tactic for proposals without tactic_id
    const fallbackTacticId = await findDefaultTacticId(userId, container);

    // Duplicate detection: load existing task titles for today
    const existingRows = await dailyTaskRepo.findByDateAndUser(userId, today, 200, 0);
    const existingTitles = new Set(existingRows.map((r) => String(r.task.title).toLowerCase().trim()));

    const created: Array<{ task_id: string; daily_task_id: string; title: string }> = [];
    const skippedDuplicates: string[] = [];

    for (const p of body.proposals) {
      if (!p.title?.trim()) continue;

      // Skip duplicates
      const normalizedTitle = p.title.trim().toLowerCase();
      if (existingTitles.has(normalizedTitle)) {
        skippedDuplicates.push(p.title.trim());
        continue;
      }

      // Resolve tactic_id: proposal > fallback
      const tacticId = p.tactic_id ?? fallbackTacticId;
      if (!tacticId) {
        // No valid tactic available — skip this proposal
        continue;
      }

      const actionType = validActionTypes.includes(p.action_type ?? '')
        ? (p.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research' | 'alert')
        : 'monitor';
      const category = validCategories.includes(p.category ?? '')
        ? (p.category as 'must' | 'should' | 'optional')
        : 'should';
      const scheduledDate = p.due_date && /^\d{4}-\d{2}-\d{2}$/.test(p.due_date) ? p.due_date : today;

      const task = await dailyTaskRepo.createTask({
        tacticId,
        title: p.title.trim().slice(0, TASK_TITLE_MAX_LENGTH),
        description: p.description?.trim().slice(0, TASK_DESCRIPTION_MAX_LENGTH),
        actionType,
        targetAsset: p.target_asset?.trim(),
        targetQuantity: p.target_quantity?.trim(),
        dueDate: scheduledDate,
      });

      const dt = await dailyTaskRepo.createDailyTask({
        taskId: task.id,
        scheduledDate,
        category,
      });

      created.push({ task_id: task.id, daily_task_id: dt.id, title: task.title });
      existingTitles.add(normalizedTitle); // Prevent intra-batch duplicates
    }

    if (created.length > 0) {
      await safePublish(eventBus, createDomainEvent({
        event_type: 'task.batch_created',
        trace_id: request.traceId,
        actor_id: userId,
        actor_type: 'user',
        source_module: 'task',
        payload: {
          tasks_created: created.length,
          strategy_id: body.strategy_id ?? null,
          source: 'chat-batch',
        },
      }), request.log);
    }

    return ok(request, {
      tasks_created: created.length,
      tasks: created,
      duplicates_skipped: skippedDuplicates.length,
      skipped_titles: skippedDuplicates,
    });
  });

  // POST /daily — create user-defined task (not tied to strategy)
  app.post('/daily', { onRequest: [app.authenticate] }, async (request, reply) => {
    const body = parseBody<{
      title?: string;
      description?: string;
      action_type?: string;
      target_asset?: string;
      target_quantity?: string;
      due_date?: string;
      category?: string;
      tactic_id?: string;
    }>(request.body);

    if (!body.title?.trim()) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'title is required');
    }

    const validActionTypes = ['buy', 'sell', 'hold', 'rebalance', 'monitor', 'research', 'alert'];
    const actionType = validActionTypes.includes(body.action_type ?? '')
      ? (body.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research' | 'alert')
      : 'monitor';

    const validCategories = ['must', 'should', 'optional'];
    const category = validCategories.includes(body.category ?? '')
      ? (body.category as 'must' | 'should' | 'optional')
      : 'should';

    const scheduledDate = body.due_date ?? new Date().toISOString().slice(0, 10);

    // Resolve tactic: use provided tactic_id or auto-assign from user's strategy
    const tacticId = body.tactic_id ?? await findDefaultTacticId(request.user.sub, container);
    if (!tacticId) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'No active strategy/tactic found. Create a strategy first.');
    }

    const task = await dailyTaskRepo.createTask({
      tacticId,
      title: body.title.trim(),
      description: body.description?.trim(),
      actionType,
      targetAsset: body.target_asset?.trim(),
      targetQuantity: body.target_quantity?.trim(),
      dueDate: scheduledDate,
    });

    const dailyTask = await dailyTaskRepo.createDailyTask({
      taskId: task.id,
      scheduledDate,
      category,
    });

    return ok(request, { task, daily_task: dailyTask });
  });
}
