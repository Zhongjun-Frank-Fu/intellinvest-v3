/**
 * Vercel AI SDK Adapter — Bridges existing PromptSpec + Provider system to Vercel AI SDK.
 *
 * v0.13: Provides streamText(), streamObject(), generateText() via Vercel AI SDK.
 * Integrates with existing orchestrator via the same AIStreamChunk interface.
 */
import { streamText, generateText } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import type { PromptSpec } from '../prompts/types.js';
import { renderTemplate } from '../prompts/types.js';
import type { AIStreamChunk } from './types.js';

// ─── Model Registry ──────────────────────────────────────────────────────────

let _openai: ReturnType<typeof createOpenAI> | null = null;
let _anthropic: ReturnType<typeof createAnthropic> | null = null;

export function initVercelProviders(openaiKey?: string, anthropicKey?: string): void {
  if (openaiKey) _openai = createOpenAI({ apiKey: openaiKey });
  if (anthropicKey) _anthropic = createAnthropic({ apiKey: anthropicKey });
}

function getModel(modelId: string) {
  if (modelId.startsWith('claude') || modelId.includes('anthropic')) {
    if (!_anthropic) throw new Error('Anthropic provider not initialized');
    return _anthropic(modelId);
  }
  if (!_openai) throw new Error('OpenAI provider not initialized');
  return _openai(modelId.startsWith('gpt') ? modelId : 'gpt-4o');
}

// ─── Stream Text ─────────────────────────────────────────────────────────────

export async function* vercelStreamText(
  spec: PromptSpec,
  input: Record<string, unknown>,
  options?: { modelOverride?: string; timeoutMs?: number },
): AsyncIterable<AIStreamChunk> {
  const model = getModel(options?.modelOverride ?? spec.model);
  const userContent = renderTemplate(spec.user_template, input);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Vercel AI SDK v6 type flexibility
  const result = streamText({
    model: model as any,
    system: spec.system_prompt,
    prompt: userContent,
    maxTokens: spec.max_tokens,
    temperature: spec.temperature,
    abortSignal: options?.timeoutMs ? AbortSignal.timeout(options.timeoutMs) : undefined,
  } as any);

  for await (const chunk of result.textStream) {
    yield { type: 'text', text: chunk };
  }

  const usage = await result.usage as unknown as Record<string, number>;
  yield {
    type: 'done',
    usage: {
      input_tokens: usage.promptTokens ?? usage.inputTokens ?? 0,
      output_tokens: usage.completionTokens ?? usage.outputTokens ?? 0,
      total_tokens: usage.totalTokens ?? 0,
    },
  };
}

// ─── Generate Text (non-streaming) ───────────────────────────────────────────

export async function vercelGenerateText(
  spec: PromptSpec,
  input: Record<string, unknown>,
  options?: { modelOverride?: string },
): Promise<{ text: string; usage: { input_tokens: number; output_tokens: number; total_tokens: number } }> {
  const model = getModel(options?.modelOverride ?? spec.model);
  const userContent = renderTemplate(spec.user_template, input);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await generateText({
    model: model as any,
    system: spec.system_prompt,
    prompt: userContent,
    maxTokens: spec.max_tokens,
    temperature: spec.temperature,
  } as any);

  const usage = result.usage as unknown as Record<string, number>;
  return {
    text: result.text,
    usage: {
      input_tokens: usage.promptTokens ?? usage.inputTokens ?? 0,
      output_tokens: usage.completionTokens ?? usage.outputTokens ?? 0,
      total_tokens: usage.totalTokens ?? 0,
    },
  };
}

// ─── Stream Object (incremental structured JSON) ─────────────────────────────
// Note: streamObject requires a Zod schema which creates a circular dependency
// with the ai package. Exposed as a factory function to be called from the API layer.

export { streamText, generateText } from 'ai';
export { createOpenAI } from '@ai-sdk/openai';
export { createAnthropic } from '@ai-sdk/anthropic';
