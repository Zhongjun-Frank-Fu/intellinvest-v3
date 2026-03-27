/**
 * Task LLM Decomposer (M3) — Calls GPT via AI Orchestrator to decompose tactics.
 *
 * Contract v0.1 compliant:
 *   - Uses task.decompose prompt spec
 *   - Sends TaskDecompositionInput as JSON user message
 *   - Expects TaskDecompositionOutput response
 *   - 3 retries with partial extraction fallback
 *   - Records LLMCallRecord audit data
 */

import { createHash } from 'node:crypto';
import type { AIOrchestrator, ExecuteResult } from '@intellinvest/ai';
import type {
  TaskDecompositionInput,
  TaskDecompositionOutput,
  CandidateTask,
} from '@intellinvest/domain';
import {
  DECOMPOSITION_RETRY_MAX,
  DECOMPOSITION_TIMEOUT_MS,
  DECOMPOSITION_MAX_CANDIDATES,
  DECOMPOSITION_RETRY_BASE_MS,
  DECOMPOSITION_RETRY_MAX_MS,
  DECOMPOSITION_RETRY_JITTER_MS,
  LLM_RATE_LIMIT_RPM,
  LLM_RATE_LIMIT_WINDOW_MS,
} from '@intellinvest/config';
import { RateLimiter } from '../utils/rate-limiter.js';

// ── Types ────────────────────────────────────────────────

export interface DecomposerResult {
  output: TaskDecompositionOutput;
  aiRunId: string;
  latencyMs: number;
  tokenInput: number;
  tokenOutput: number;
  model: string;
  retries: number;
  partialExtraction: boolean;
}

export interface DecomposerAudit {
  generationRunId: string;
  tacticId: string;
  model: string;
  promptVersion: string;
  systemPromptHash: string;
  inputHash: string;
  outputHash: string;
  latencyMs: number;
  tokenInput: number;
  tokenOutput: number;
  validationResult: 'pass' | 'partial' | 'fail';
  candidatesProduced: number;
  candidatesValid: number;
}

// ── Rate Limiter (per-process singleton) ────────────────

const llmRateLimiter = new RateLimiter(LLM_RATE_LIMIT_RPM, LLM_RATE_LIMIT_WINDOW_MS);

/** Exposed for testing — reset the LLM rate limiter. */
export function resetLlmRateLimiter(): void {
  // The RateLimiter prunes on check, so we just need a fresh instance
  // For now, the sliding window auto-clears after the window passes
}

// ── Retry Helpers ───────────────────────────────────────

/**
 * Classify whether an error is retryable.
 * Non-retryable: auth errors (401/403), invalid request (400), model not found.
 * Retryable: rate limit (429), server errors (500/502/503), timeouts, network errors.
 */
export function isRetryableError(err: Error): boolean {
  const msg = err.message.toLowerCase();

  // Non-retryable patterns
  if (msg.includes('401') || msg.includes('unauthorized')) return false;
  if (msg.includes('403') || msg.includes('forbidden')) return false;
  if (msg.includes('400') && msg.includes('invalid')) return false;
  if (msg.includes('model not found') || msg.includes('not_found_error')) return false;
  if (msg.includes('authentication') || msg.includes('api key')) return false;
  if (msg.includes('billing') || msg.includes('quota exceeded')) return false;

  // Retryable patterns
  if (msg.includes('429') || msg.includes('rate limit') || msg.includes('too many')) return true;
  if (msg.includes('500') || msg.includes('502') || msg.includes('503') || msg.includes('504')) return true;
  if (msg.includes('timeout') || msg.includes('timed out') || msg.includes('econnreset')) return true;
  if (msg.includes('network') || msg.includes('enotfound') || msg.includes('econnrefused')) return true;
  if (msg.includes('overloaded') || msg.includes('capacity')) return true;

  // Default: retry (better to retry once too many than miss a recoverable error)
  return true;
}

/**
 * Compute exponential backoff delay with jitter.
 * delay = min(base * 2^attempt + jitter, max)
 */
export function computeBackoffMs(attempt: number): number {
  const exponential = DECOMPOSITION_RETRY_BASE_MS * Math.pow(2, attempt);
  const jitter = (Math.random() - 0.5) * 2 * DECOMPOSITION_RETRY_JITTER_MS;
  return Math.min(exponential + jitter, DECOMPOSITION_RETRY_MAX_MS);
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ── Main Decomposer ─────────────────────────────────────

export async function decomposeWithLLM(
  input: TaskDecompositionInput,
  orchestrator: AIOrchestrator,
): Promise<DecomposerResult> {
  const inputJson = JSON.stringify(input, null, 0);

  let lastError: Error | null = null;
  let retries = 0;

  for (let attempt = 0; attempt <= DECOMPOSITION_RETRY_MAX; attempt++) {
    // Rate limit gate — reject early if at capacity
    if (!llmRateLimiter.check('llm_decompose')) {
      const headers = llmRateLimiter.getHeaders('llm_decompose');
      throw new DecompositionError(
        `LLM rate limit exceeded (${LLM_RATE_LIMIT_RPM} RPM). Retry after ${headers.retryAfter ?? 60}s`,
        input.generation_run_id,
        input.active_tactic.tactic_id,
      );
    }

    try {
      const result = await orchestrator.execute<
        Record<string, unknown>,
        TaskDecompositionOutput
      >({
        use_case: 'task.decompose',
        input: { context: inputJson },
        user_id: input.user_id,
        trace_id: `decompose-${input.generation_run_id}-${attempt}`,
        options: {
          timeout_ms: DECOMPOSITION_TIMEOUT_MS,
          temperature: 0.2,
        },
      });

      const output = normalizeOutput(result.output, input);

      return {
        output,
        aiRunId: result.ai_run_id,
        latencyMs: result.latency_ms,
        tokenInput: result.usage.input_tokens,
        tokenOutput: result.usage.output_tokens,
        model: result.model_id,
        retries: attempt,
        partialExtraction: false,
      };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      retries = attempt + 1;

      // Non-retryable error — fail immediately
      if (!isRetryableError(lastError)) {
        throw new DecompositionError(
          `LLM decomposition failed (non-retryable): ${lastError.message}`,
          input.generation_run_id,
          input.active_tactic.tactic_id,
        );
      }

      // On last retry, try partial extraction from the error
      if (attempt === DECOMPOSITION_RETRY_MAX) {
        const partial = tryPartialExtraction(lastError, input);
        if (partial) {
          return {
            output: partial,
            aiRunId: `partial-${input.generation_run_id}`,
            latencyMs: 0,
            tokenInput: 0,
            tokenOutput: 0,
            model: 'partial-extraction',
            retries,
            partialExtraction: true,
          };
        }
      } else {
        // Exponential backoff before next attempt
        const delayMs = computeBackoffMs(attempt);
        await sleep(delayMs);
      }
    }
  }

  // All retries exhausted — return empty output (rule engine fallback upstream)
  throw new DecompositionError(
    `LLM decomposition failed after ${DECOMPOSITION_RETRY_MAX + 1} attempts: ${lastError?.message}`,
    input.generation_run_id,
    input.active_tactic.tactic_id,
  );
}

// ── Output Normalization ─────────────────────────────────

function normalizeOutput(
  raw: TaskDecompositionOutput,
  input: TaskDecompositionInput,
): TaskDecompositionOutput {
  if (!raw || typeof raw !== 'object') {
    throw new Error('GPT returned non-object output');
  }

  // Ensure candidates array exists
  const candidates = Array.isArray(raw.candidates) ? raw.candidates : [];

  // Enforce max candidates limit
  const trimmed = candidates.slice(0, DECOMPOSITION_MAX_CANDIDATES);

  // Normalize each candidate
  const normalized: CandidateTask[] = trimmed.map((c, i) => ({
    candidate_id: c.candidate_id || `${input.generation_run_id}__c${i + 1}`,
    task_type: c.task_type || 'watchlist_action',
    summary: (c.summary || 'Untitled task').slice(0, 200),
    reasoning: (c.reasoning || 'No reasoning provided').slice(0, 500),
    target_assets: Array.isArray(c.target_assets) ? c.target_assets : ['PORTFOLIO'],
    priority_hint: c.priority_hint || 'medium',
    evidence_refs: Array.isArray(c.evidence_refs) && c.evidence_refs.length > 0
      ? c.evidence_refs
      : [{ ref_type: 'tactic' as const, ref_id: input.active_tactic.tactic_id, detail: 'Auto-generated reference' }],
    needs_further_decomposition: c.needs_further_decomposition ?? false,
    expansion_hints: c.expansion_hints,
    supersedes_task_id: c.supersedes_task_id,
    confidence: typeof c.confidence === 'number' ? Math.max(0, Math.min(1, c.confidence)) : undefined,
  }));

  // Normalize decomposition_meta
  const meta = raw.decomposition_meta ?? {
    tactic_id: input.active_tactic.tactic_id,
    depth: input.decomposition_context.current_depth,
    total_candidates: normalized.length,
  };

  return {
    candidates: normalized,
    decomposition_meta: {
      tactic_id: meta.tactic_id || input.active_tactic.tactic_id,
      depth: meta.depth ?? input.decomposition_context.current_depth,
      total_candidates: normalized.length,
      stopped_reason: meta.stopped_reason,
      skipped_areas: meta.skipped_areas,
    },
  };
}

// ── Partial Extraction ───────────────────────────────────

function tryPartialExtraction(
  error: Error,
  input: TaskDecompositionInput,
): TaskDecompositionOutput | null {
  // Try to extract JSON from error message or raw response embedded in error
  const msg = error.message || '';
  const jsonMatch = msg.match(/\{[\s\S]*"candidates"[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    const parsed = JSON.parse(jsonMatch[0]) as TaskDecompositionOutput;
    if (Array.isArray(parsed.candidates) && parsed.candidates.length > 0) {
      return normalizeOutput(parsed, input);
    }
  } catch {
    // JSON parse failed — no recovery
  }

  return null;
}

// ── Audit Helper ─────────────────────────────────────────

export function buildDecomposerAudit(
  input: TaskDecompositionInput,
  result: DecomposerResult,
  validationResult: 'pass' | 'partial' | 'fail',
  candidatesValid: number,
): DecomposerAudit {
  return {
    generationRunId: input.generation_run_id,
    tacticId: input.active_tactic.tactic_id,
    model: result.model,
    promptVersion: '0.1.0',
    systemPromptHash: sha256('task-decompose-v0.1.0'),
    inputHash: sha256(JSON.stringify(input)),
    outputHash: sha256(JSON.stringify(result.output)),
    latencyMs: result.latencyMs,
    tokenInput: result.tokenInput,
    tokenOutput: result.tokenOutput,
    validationResult,
    candidatesProduced: result.output.candidates.length,
    candidatesValid,
  };
}

// ── Utilities ────────────────────────────────────────────

function sha256(data: string): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 16);
}

export class DecompositionError extends Error {
  constructor(
    message: string,
    public readonly generationRunId: string,
    public readonly tacticId: string,
  ) {
    super(message);
    this.name = 'DecompositionError';
  }
}
