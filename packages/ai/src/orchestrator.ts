import { createHash } from 'node:crypto';
import type { ProviderRegistry } from './providers/registry.js';
import type { AIResponse, AIStreamChunk } from './providers/types.js';
import type { PromptRegistry } from './prompts/registry.js';
import { renderTemplate, type ProviderOverride } from './prompts/types.js';
import type { TokenTracker } from './budget/tracker.js';
import type { BudgetChecker } from './budget/checker.js';
import { estimateChainCost } from './budget/estimator.js';
import { getValidator } from '@intellinvest/contracts';

/** Default timeout for AI provider calls (30 seconds) */
const PROVIDER_TIMEOUT_MS = 30_000;

/** Default timeout for streaming (5 minutes — streams are long-running) */
const STREAM_TIMEOUT_MS = 300_000;

export interface ExecuteParams<TInput = Record<string, unknown>> {
  use_case: string;
  input: TInput;
  user_id: string;
  trace_id: string;
  options?: {
    temperature?: number;
    max_tokens?: number;
    model_override?: string;
    timeout_ms?: number;
  };
}

export interface ExecuteResult<TOutput = unknown> {
  output: TOutput;
  ai_run_id: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
  };
  latency_ms: number;
  provider_id: string;
  model_id: string;
  fallback_used: boolean;
  degraded: boolean;
}

export class AIOrchestrator {
  constructor(
    private providers: ProviderRegistry,
    private prompts: PromptRegistry,
    private tokenTracker: TokenTracker,
    private budgetChecker: BudgetChecker,
  ) {}

  async execute<TInput extends Record<string, unknown>, TOutput>(
    params: ExecuteParams<TInput>,
  ): Promise<ExecuteResult<TOutput>> {
    const spec = this.prompts.get(params.use_case);

    // 1. Token budget pre-check
    const estimated = estimateChainCost(spec, params.input);
    const budget = await this.budgetChecker.check(estimated, params.use_case);
    if (!budget.allowed) {
      throw new BudgetExceededError(budget.reason!, { ...budget });
    }

    // 2. Render base prompt
    const baseSystemPrompt = spec.system_prompt;
    const baseUserContent = renderTemplate(
      spec.user_template,
      params.input as Record<string, unknown>,
    );

    // 3. Call provider with fallback chain + timeout (T-006: per-provider overrides)
    const inputHash = hashInput(params.input);
    const start = Date.now();
    let response: AIResponse;
    let fallbackUsed = false;
    const errors: Array<{ provider: string; error: Error }> = [];
    const timeoutMs = params.options?.timeout_ms ?? PROVIDER_TIMEOUT_MS;

    const providersToTry = [
      this.providers.primary,
      ...this.providers.fallbacks,
    ];

    for (let i = 0; i < providersToTry.length; i++) {
      const provider = providersToTry[i]!;

      // T-006: Apply provider-specific overrides
      const override = spec.provider_overrides?.[provider.id];
      const systemPrompt = override?.system_prompt_suffix
        ? baseSystemPrompt + '\n' + override.system_prompt_suffix
        : baseSystemPrompt;
      const userContent = override?.user_template_suffix
        ? baseUserContent + '\n' + override.user_template_suffix
        : baseUserContent;

      const messages = [
        { role: 'system' as const, content: systemPrompt },
        { role: 'user' as const, content: userContent },
      ];

      const providerOptions = {
        model: params.options?.model_override ?? override?.model ?? spec.model,
        temperature: params.options?.temperature ?? override?.temperature ?? spec.temperature,
        max_tokens: params.options?.max_tokens ?? override?.max_tokens ?? spec.max_tokens,
      };

      try {
        response = await withTimeout(
          provider.send(messages, providerOptions),
          timeoutMs,
          `Provider ${provider.id} timed out after ${timeoutMs}ms`,
        );
        fallbackUsed = i > 0;
        break;
      } catch (err) {
        errors.push({ provider: provider.id, error: err as Error });
        continue;
      }
    }

    if (errors.length === providersToTry.length) {
      const summary = errors.map((e) => `${e.provider}: ${e.error.message}`).join('; ');
      // Bug fix (HIGH-11): previously only the LAST provider's error was attached as the
      // structured `cause` — but the FIRST provider is the primary one and usually the
      // root cause we care about (e.g., auth/quota/model issues on Anthropic before
      // falling back to OpenAI). Preserve the full chain via `allErrors` so debug tooling
      // can inspect every failure, while keeping `cause` as the primary (first) provider's
      // error for stack-trace continuity.
      const compoundError = new OrchestratorError(
        `All providers failed for ${params.use_case}: ${summary}`,
        errors[0]!.error,
      );
      (compoundError as OrchestratorError & { allErrors?: Array<{ provider: string; error: Error }> }).allErrors =
        errors.map((e) => ({ provider: e.provider, error: e.error }));
      throw compoundError;
    }

    const latencyMs = Date.now() - start;

    // 4. Parse output JSON
    let output: TOutput;
    let outputValid = true;
    try {
      output = parseJsonOutput<TOutput>(response!.content);
    } catch {
      throw new OrchestratorError(
        `Failed to parse AI output as JSON for ${params.use_case}`,
      );
    }

    // 5. Validate output against schema (if output_schema_ref is set)
    //    Schema validation is advisory (warn, don't throw).
    //    Downstream Zod validation in handlers enforces the actual data contract.
    if (spec.output_schema_ref && outputValid) {
      const schemaId = schemaRefToId(spec.output_schema_ref);
      try {
        const validate = getValidator(schemaId);
        if (!validate(output)) {
          outputValid = false;
          const validationErrors = validate.errors ?? [];
          // Bug fix (M39): structured log with trace_id/use_case so warnings can be
          // filtered/aggregated. Previous string-concat log was unsearchable.
          console.warn('[orchestrator] schema_validation_warning', {
            use_case: params.use_case,
            schema_id: schemaId,
            trace_id: params.trace_id,
            errors: validationErrors.map(e => `${e.instancePath} ${e.message}`).slice(0, 5),
          });
        }
      } catch (err) {
        // Schema not found or validator error — log so missing-schema setup bugs are visible
        console.warn('[orchestrator] schema_validator_lookup_failed', {
          use_case: params.use_case,
          schema_id: schemaId,
          trace_id: params.trace_id,
          err: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // 6. Record AIRun (non-fatal — don't lose the AI result if tracking fails)
    let aiRunId = 'unknown';
    try {
      aiRunId = await this.tokenTracker.record({
        use_case: params.use_case,
        input_tokens: response!.usage.input_tokens,
        output_tokens: response!.usage.output_tokens,
        provider_id: response!.provider,
        model_id: response!.model,
        latency_ms: latencyMs,
        trace_id: params.trace_id,
        prompt_id: spec.id,
        prompt_version: spec.version,
        input_hash: inputHash,
        output_valid: outputValid,
        fallback_used: fallbackUsed,
      });
    } catch {
      // Token tracking failure should not lose the AI result
    }

    return {
      output,
      ai_run_id: aiRunId,
      usage: response!.usage,
      latency_ms: latencyMs,
      provider_id: response!.provider,
      model_id: response!.model,
      fallback_used: fallbackUsed,
      degraded: false,
    };
  }

  async *stream(
    params: ExecuteParams,
  ): AsyncIterable<AIStreamChunk> {
    const spec = this.prompts.get(params.use_case);

    // Budget pre-check for streaming
    const estimated = estimateChainCost(spec, params.input);
    const budget = await this.budgetChecker.check(estimated, params.use_case);
    if (!budget.allowed) {
      throw new BudgetExceededError(budget.reason!, { ...budget });
    }

    const systemPrompt = spec.system_prompt;
    const userContent = renderTemplate(
      spec.user_template,
      params.input as Record<string, unknown>,
    );
    const messages = [
      { role: 'system' as const, content: systemPrompt },
      { role: 'user' as const, content: userContent },
    ];

    const providerOptions = {
      model: params.options?.model_override ?? spec.model,
      temperature: params.options?.temperature ?? spec.temperature,
      max_tokens: params.options?.max_tokens ?? spec.max_tokens,
    };

    let totalUsage: AIStreamChunk['usage'] | undefined;
    const streamTimeoutMs = params.options?.timeout_ms ?? STREAM_TIMEOUT_MS;
    const start = Date.now();

    // Wrap stream iteration with timeout
    const streamIterator = this.providers.primary.stream(messages, providerOptions);
    for await (const chunk of streamIterator) {
      // Check elapsed time for stream timeout
      if (Date.now() - start > streamTimeoutMs) {
        throw new OrchestratorError(
          `Stream timed out after ${streamTimeoutMs}ms for ${params.use_case}`,
        );
      }
      if (chunk.type === 'done' && chunk.usage) {
        totalUsage = chunk.usage;
      }
      yield chunk;
    }

    const latencyMs = Date.now() - start;

    // Record usage after stream completes (non-fatal)
    if (totalUsage) {
      try {
        await this.tokenTracker.record({
          use_case: params.use_case,
          input_tokens: totalUsage.input_tokens,
          output_tokens: totalUsage.output_tokens,
          provider_id: this.providers.primary.id,
          model_id: providerOptions.model ?? 'unknown',
          latency_ms: latencyMs,
          trace_id: params.trace_id,
          prompt_id: spec.id,
          prompt_version: spec.version,
          input_hash: hashInput(params.input),
          output_valid: true,
          fallback_used: false,
        });
      } catch {
        // Token tracking failure should not break the stream
      }
    }
  }
}

/**
 * Extract JSON from AI response content.
 * Handles: raw JSON, ```json fenced blocks, and LLM preamble text before JSON.
 */
function parseJsonOutput<T>(content: string): T {
  let cleaned = content.trim();

  // Try to extract JSON from markdown code fences (handles ```json ... ```)
  const fenceMatch = cleaned.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1]!.trim();
    return JSON.parse(cleaned) as T;
  }

  // Try raw parse first
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Fallback: find the first { or [ and parse from there
    const objectStart = cleaned.indexOf('{');
    const arrayStart = cleaned.indexOf('[');
    let start = -1;
    if (objectStart >= 0 && arrayStart >= 0) {
      start = Math.min(objectStart, arrayStart);
    } else if (objectStart >= 0) {
      start = objectStart;
    } else if (arrayStart >= 0) {
      start = arrayStart;
    }

    if (start > 0) {
      return JSON.parse(cleaned.slice(start)) as T;
    }

    // Re-throw original error
    return JSON.parse(cleaned) as T;
  }
}

/**
 * Convert output_schema_ref (e.g., "ai/chat-respond-response.schema.json")
 * to validator schema ID (e.g., "ai.chat-respond-response").
 */
function schemaRefToId(ref: string): string {
  return ref
    .replace(/\.schema\.json$/, '')
    .replace(/\//g, '.');
}

function hashInput(input: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(input))
    .digest('hex')
    .slice(0, 16);
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export class BudgetExceededError extends Error {
  constructor(
    public readonly reason: string,
    public readonly details: Record<string, unknown>,
  ) {
    super(`Token budget exceeded: ${reason}`);
    this.name = 'BudgetExceededError';
  }
}

export class OrchestratorError extends Error {
  constructor(message: string, public readonly cause?: Error) {
    super(message);
    this.name = 'OrchestratorError';
  }
}

export class OutputValidationError extends OrchestratorError {
  constructor(
    message: string,
    public readonly schemaId: string,
    public readonly validationErrors: unknown[],
  ) {
    super(message);
    this.name = 'OutputValidationError';
  }
}
