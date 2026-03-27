/**
 * AI Task Queue — Interface + in-memory implementation (T-005).
 *
 * Decouples AI request submission from execution.
 * In dev: processes tasks immediately in-process.
 * In production with Redis: could be backed by BullMQ (future).
 */

import type { AiTaskRunRepository } from '@intellinvest/domain/repositories';
import type { AIOrchestrator, ExecuteParams, ExecuteResult } from '@intellinvest/ai';
import type { Telemetry } from './telemetry.js';
import { SpanStatusCode } from './telemetry.js';

export interface IAiTaskQueue {
  /**
   * Enqueue an AI task for async execution.
   * Returns the task_run ID immediately.
   */
  enqueue(params: EnqueueParams): Promise<string>;
}

export interface EnqueueParams {
  userId: string;
  useCase: string;
  input: Record<string, unknown>;
  traceId: string;
  options?: ExecuteParams['options'];
}

/**
 * In-memory AI task queue — processes tasks immediately in the same process.
 * Suitable for single-instance deployments and development.
 *
 * Tasks are persisted to ai_task_runs table for status tracking
 * regardless of queue backend.
 */
export class InMemoryAiTaskQueue implements IAiTaskQueue {
  private aiCallsTotal;
  private aiTokensTotal;
  private aiCallDuration;

  constructor(
    private repo: AiTaskRunRepository,
    private orchestrator: AIOrchestrator | undefined,
    private telemetry?: Telemetry,
  ) {
    // Pre-create meters (no-ops when telemetry is undefined or disabled)
    const meter = telemetry?.meter;
    this.aiCallsTotal = meter?.createCounter('ai.calls.total') ?? { add() {} };
    this.aiTokensTotal = meter?.createCounter('ai.tokens.total') ?? { add() {} };
    this.aiCallDuration = meter?.createHistogram('ai.call.duration_ms') ?? { record() {} };
  }

  async enqueue(params: EnqueueParams): Promise<string> {
    // 1. Persist task run record
    const run = await this.repo.create({
      userId: params.userId,
      useCase: params.useCase,
      input: JSON.stringify(params.input),
      traceId: params.traceId,
    });

    // 2. Fire-and-forget execution (don't await)
    this.processTask(run.id, params).catch((err) => {
      // If markRunning or an unexpected error occurs before the inner try/catch,
      // the task would be stuck in 'pending'. Mark it failed and log.
      console.warn('[AiTaskQueue] non-critical: task processing failed unexpectedly', { taskId: run.id, err });
      this.repo.markFailed(run.id, err instanceof Error ? err.message : String(err)).catch(() => {
        // Last-resort: even markFailed failed — nothing more we can do
        console.error('[AiTaskQueue] failed to mark task as failed', { taskId: run.id });
      });
    });

    return run.id;
  }

  private async processTask(taskId: string, params: EnqueueParams): Promise<void> {
    if (!this.orchestrator) {
      await this.repo.markFailed(taskId, 'AI orchestrator not configured');
      return;
    }

    await this.repo.markRunning(taskId);

    const span = this.telemetry?.tracer.startSpan('ai.orchestrator.execute', {
      'ai.use_case': params.useCase,
      'ai.task_id': taskId,
    });
    const startTime = performance.now();

    try {
      const result = await this.orchestrator.execute({
        use_case: params.useCase,
        input: params.input,
        user_id: params.userId,
        trace_id: params.traceId,
        options: params.options,
      });

      const latencyMs = Math.round(performance.now() - startTime);

      // Record span attributes
      span?.setAttribute('ai.provider', result.provider_id);
      span?.setAttribute('ai.model', result.model_id);
      span?.setAttribute('ai.tokens', result.usage.total_tokens);
      span?.setAttribute('ai.latency_ms', latencyMs);
      span?.setStatus({ code: SpanStatusCode.OK });

      // Record metrics
      const attrs = { 'ai.use_case': params.useCase, 'ai.provider': result.provider_id };
      this.aiCallsTotal.add(1, attrs);
      this.aiTokensTotal.add(result.usage.total_tokens, attrs);
      this.aiCallDuration.record(latencyMs, attrs);

      await this.repo.markCompleted(
        taskId,
        JSON.stringify(result.output),
        result.ai_run_id,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      span?.setStatus({ code: SpanStatusCode.ERROR, message });
      this.aiCallsTotal.add(1, { 'ai.use_case': params.useCase, 'ai.status': 'error' });
      await this.repo.markFailed(taskId, message);
    } finally {
      span?.end();
    }
  }
}
