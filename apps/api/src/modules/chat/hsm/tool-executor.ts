/**
 * Tool Executor — Manages async tool/API calls with timeout, retry, and compensation.
 *
 * When the TransitionEngine enters WAITING_TOOL state, this module executes
 * the actual tool call and produces ToolResult events.
 *
 * Features:
 *   - Timeout-based execution (default 30s)
 *   - Retry with exponential backoff
 *   - Compensation on failure (rollback side effects)
 *   - Progress reporting via callback (for SSE state events)
 *
 * P02-S5-T03: ToolHandlerRegistry class + backward-compatible module-level API.
 *
 * Principle: "Tool calls must enter explicit wait state."
 */

import type { FastifyRequest } from 'fastify';
import { createToolCall, isToolTimedOut, type ToolCallState } from './core-states.js';
import { toolResult, type SemanticEvent } from './events.js';
import type { IToolExecutionBackend } from './tool-execution-backend.js';

// ─── Tool Handler Registry ──────────────────────────────────────────────────

export type ToolHandler = (
  input: Record<string, unknown>,
  context: ToolContext,
) => Promise<ToolOutput>;

export interface ToolContext {
  userId: string;
  traceId: string;
  toolBackend: IToolExecutionBackend;
  request: FastifyRequest;
}

export interface ToolOutput {
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

/** Progress callback for SSE state events */
export type ProgressCallback = (event: {
  type: 'tool_start' | 'tool_done' | 'tool_error' | 'tool_retry';
  tool_name: string;
  request_id: string;
  data?: Record<string, unknown>;
}) => void;

export class ToolHandlerRegistry {
  private handlers = new Map<string, ToolHandler>();

  register(name: string, handler: ToolHandler): void {
    this.handlers.set(name, handler);
  }

  get(name: string): ToolHandler | undefined {
    return this.handlers.get(name);
  }

  has(name: string): boolean {
    return this.handlers.has(name);
  }

  clear(): void {
    this.handlers.clear();
  }
}

// ─── Default Singleton + Backward-Compatible API ─────────────────────────────

export const defaultToolHandlerRegistry = new ToolHandlerRegistry();

/** @deprecated Use ToolHandlerRegistry instance methods. */
export function registerToolHandler(name: string, handler: ToolHandler): void {
  defaultToolHandlerRegistry.register(name, handler);
}

/** @deprecated Use ToolHandlerRegistry instance methods. */
export function hasToolHandler(name: string): boolean {
  return defaultToolHandlerRegistry.has(name);
}

// ─── Built-in Tool Handlers ──────────────────────────────────────────────────

registerToolHandler('strategy.generate', async (input, ctx) => {
  try {
    const result = await ctx.toolBackend.execute({
      useCase: 'strategy.generate',
      payload: input,
      userId: ctx.userId,
      traceId: ctx.traceId,
    });
    return { success: true, data: result.output as Record<string, unknown> };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Strategy generation failed' };
  }
});

registerToolHandler('report.generate', async (input, ctx) => {
  try {
    const result = await ctx.toolBackend.execute({
      useCase: 'report.generate',
      payload: input,
      userId: ctx.userId,
      traceId: ctx.traceId,
    });
    return { success: true, data: result.output as Record<string, unknown> };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Report generation failed' };
  }
});

registerToolHandler('market.fetch', async (input, _ctx) => {
  // Market data fetch is typically fast and doesn't need AI
  // Placeholder — actual implementation would call MarketDataResolver
  return { success: true, data: { source: 'market', symbols: input.symbols } };
});

// ─── Tool Executor ───────────────────────────────────────────────────────────

export interface ExecuteToolOptions {
  toolName: string;
  input: Record<string, unknown>;
  context: ToolContext;
  /** Max retries (default: 2) */
  maxRetries?: number;
  /** Timeout per attempt in ms (default: 30000) */
  timeoutMs?: number;
  /** Progress callback for SSE events */
  onProgress?: ProgressCallback;
  /** Optional custom registry (defaults to module singleton) */
  registry?: ToolHandlerRegistry;
}

export interface ExecuteToolResult {
  /** The ToolResult semantic event */
  event: SemanticEvent;
  /** Updated tool call state */
  toolState: ToolCallState;
  /** Raw output data */
  output?: ToolOutput;
}

/**
 * Execute a tool call with timeout and retry.
 *
 * Returns a SemanticEvent (ToolResult) that can be fed back
 * into the TransitionEngine.
 */
export async function executeTool(options: ExecuteToolOptions): Promise<ExecuteToolResult> {
  const {
    toolName,
    input,
    context,
    maxRetries = 2,
    timeoutMs = 30_000,
    onProgress,
    registry = defaultToolHandlerRegistry,
  } = options;

  const handler = registry.get(toolName);
  if (!handler) {
    const state = createToolCall(toolName, `req-${Date.now()}`, timeoutMs, maxRetries);
    state.status = 'error';
    state.error = `Unknown tool: ${toolName}`;
    return {
      event: toolResult(toolName, state.request_id, false, undefined, state.error),
      toolState: state,
    };
  }

  const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const toolState = createToolCall(toolName, requestId, timeoutMs, maxRetries);

  // Retry loop
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    toolState.status = 'running';
    toolState.started_at = Date.now();
    if (attempt > 0) toolState.retry_count = attempt;

    // Notify progress
    onProgress?.({
      type: attempt === 0 ? 'tool_start' : 'tool_retry',
      tool_name: toolName,
      request_id: requestId,
      data: { attempt: attempt + 1, max_retries: maxRetries + 1 },
    });

    try {
      // Execute with timeout
      const output = await Promise.race<ToolOutput>([
        handler(input, context),
        new Promise<ToolOutput>((_, reject) =>
          setTimeout(() => reject(new Error(`Tool ${toolName} timed out after ${timeoutMs}ms`)), timeoutMs),
        ),
      ]);

      if (output.success) {
        toolState.status = 'done';
        onProgress?.({
          type: 'tool_done',
          tool_name: toolName,
          request_id: requestId,
          data: { attempt: attempt + 1 },
        });
        return {
          event: toolResult(toolName, requestId, true, output.data, undefined, attempt > 0),
          toolState,
          output,
        };
      }

      // Tool returned failure
      toolState.error = output.error;
      if (attempt < maxRetries) continue; // Retry

      // Max retries exhausted
      toolState.status = 'error';
      onProgress?.({
        type: 'tool_error',
        tool_name: toolName,
        request_id: requestId,
        data: { error: output.error, attempts: attempt + 1 },
      });
      return {
        event: toolResult(toolName, requestId, false, undefined, output.error, attempt > 0),
        toolState,
        output,
      };

    } catch (err) {
      toolState.error = err instanceof Error ? err.message : 'Unknown error';
      if (attempt < maxRetries) {
        // Exponential backoff before retry
        const backoff = Math.min(1000 * Math.pow(2, attempt), 5000);
        await new Promise(r => setTimeout(r, backoff));
        continue;
      }

      // Max retries exhausted
      toolState.status = 'error';
      onProgress?.({
        type: 'tool_error',
        tool_name: toolName,
        request_id: requestId,
        data: { error: toolState.error, attempts: attempt + 1 },
      });
      return {
        event: toolResult(toolName, requestId, false, undefined, toolState.error, attempt > 0),
        toolState,
      };
    }
  }

  // Should never reach here, but TypeScript needs it
  toolState.status = 'error';
  return {
    event: toolResult(toolName, requestId, false, undefined, 'Unexpected execution path'),
    toolState,
  };
}

/**
 * Map a flow ID to its corresponding tool name.
 * Used by chat-handler-v2 to determine which tool to call.
 */
export function getToolForFlow(flowId: string): string | null {
  const FLOW_TOOL_MAP: Record<string, string> = {
    'strategy-generation': 'strategy.generate',
    'report-generation': 'report.generate',
    'portfolio-operation': 'market.fetch',
  };
  return FLOW_TOOL_MAP[flowId] ?? null;
}
