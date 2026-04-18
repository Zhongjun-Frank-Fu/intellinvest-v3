/**
 * AIOrchestrator Resilience Regression Tests
 *
 * Pins HIGH-11 + related provider-fallback behavior so they don't regress:
 * - When ALL providers fail, the thrown OrchestratorError must:
 *   * have `cause` set to the FIRST provider's error (not the last) — the primary
 *     provider is usually the root cause we care about for debugging.
 *   * carry an `allErrors` array containing every provider's failure, in order.
 * - Single-provider failure path remains unchanged (no allErrors needed).
 * - Successful fallback (primary fails, secondary succeeds) still works.
 */

import { describe, it, expect, vi } from 'vitest';
import { AIOrchestrator, OrchestratorError } from '../orchestrator.js';
import { ProviderRegistry } from '../providers/registry.js';
import { PromptRegistry } from '../prompts/registry.js';
import type { AIProvider, AIResponse } from '../providers/types.js';
import type { PromptSpec } from '../prompts/types.js';

const testSpec: PromptSpec = {
  id: 'test-spec',
  version: '1.0.0',
  use_case: 'test.case',
  system_prompt: 'You are a test assistant.',
  user_template: 'Process: {{input}}',
  model: 'test-model',
  max_tokens: 100,
  temperature: 0.5,
};

const goodResponse: AIResponse = {
  content: '{"result": "ok"}',
  usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
  model: 'test-model',
  provider: 'mock',
};

function failingProvider(id: string, errMessage: string): AIProvider {
  return {
    id,
    send: vi.fn().mockRejectedValue(new Error(errMessage)),
    async *stream() { /* unused */ },
    healthCheck: vi.fn().mockResolvedValue(true),
  };
}

function workingProvider(id: string): AIProvider {
  return {
    id,
    send: vi.fn().mockResolvedValue({ ...goodResponse, provider: id }),
    async *stream() { yield { type: 'done' as const, usage: goodResponse.usage }; },
    healthCheck: vi.fn().mockResolvedValue(true),
  };
}

function mockTracker() {
  return {
    record: vi.fn().mockResolvedValue('run-id-test'),
    getDailyUsage: vi.fn().mockResolvedValue(0),
    getMonthlyUsage: vi.fn().mockResolvedValue(0),
  };
}

function mockBudgetChecker() {
  return {
    check: vi.fn().mockResolvedValue({
      allowed: true,
      reason: null,
      current_daily: 0, limit_daily: 100000,
      current_monthly: 0, limit_monthly: 2000000,
    }),
  };
}

function makeOrchestrator(providers: AIProvider[]) {
  const registry = new ProviderRegistry();
  for (const p of providers) registry.register(p);
  const prompts = new PromptRegistry();
  prompts.register(testSpec);
  return new AIOrchestrator(registry, prompts, mockTracker() as any, mockBudgetChecker() as any);
}

describe('AIOrchestrator resilience (HIGH-11)', () => {
  it('all providers fail → throws OrchestratorError with cause = FIRST provider error', async () => {
    const primary = failingProvider('anthropic', 'primary auth failed');
    const fallback = failingProvider('openai', 'fallback rate limited');
    const orch = makeOrchestrator([primary, fallback]);

    let caught: OrchestratorError | null = null;
    try {
      await orch.execute({
        use_case: 'test.case',
        input: { input: 'hi' },
        user_id: 'u1',
        trace_id: 't1',
      });
    } catch (e) {
      caught = e as OrchestratorError;
    }
    expect(caught).toBeInstanceOf(OrchestratorError);
    // `cause` must be the PRIMARY provider's error, not the last one tried
    expect(caught!.cause?.message).toBe('primary auth failed');
  });

  it('all providers fail → error carries allErrors array in registration order', async () => {
    const p1 = failingProvider('anthropic', 'err-1');
    const p2 = failingProvider('openai', 'err-2');
    const p3 = failingProvider('mock', 'err-3');
    const orch = makeOrchestrator([p1, p2, p3]);

    let caught: (OrchestratorError & { allErrors?: Array<{ provider: string; error: Error }> }) | null = null;
    try {
      await orch.execute({
        use_case: 'test.case',
        input: { input: 'hi' },
        user_id: 'u1',
        trace_id: 't1',
      });
    } catch (e) {
      caught = e as (OrchestratorError & { allErrors?: Array<{ provider: string; error: Error }> });
    }
    expect(caught?.allErrors).toBeDefined();
    expect(caught!.allErrors!.length).toBe(3);
    expect(caught!.allErrors!.map(x => x.provider)).toEqual(['anthropic', 'openai', 'mock']);
    expect(caught!.allErrors!.map(x => x.error.message)).toEqual(['err-1', 'err-2', 'err-3']);
  });

  it('error message summary lists every failed provider', async () => {
    const p1 = failingProvider('anthropic', 'auth-fail');
    const p2 = failingProvider('openai', 'quota-fail');
    const orch = makeOrchestrator([p1, p2]);

    let msg = '';
    try {
      await orch.execute({
        use_case: 'test.case', input: { input: 'hi' },
        user_id: 'u1', trace_id: 't1',
      });
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toContain('anthropic: auth-fail');
    expect(msg).toContain('openai: quota-fail');
  });

  it('primary fails + fallback succeeds → returns fallback result, no error', async () => {
    const primary = failingProvider('anthropic', 'down');
    const fallback = workingProvider('openai');
    const orch = makeOrchestrator([primary, fallback]);

    const result = await orch.execute({
      use_case: 'test.case', input: { input: 'hi' },
      user_id: 'u1', trace_id: 't1',
    });
    expect((result.output as { result: string }).result).toBe('ok');
    expect(result.fallback_used).toBe(true);
  });

  it('single provider that fails → still produces allErrors with one entry', async () => {
    const only = failingProvider('anthropic', 'lonely');
    const orch = makeOrchestrator([only]);

    let caught: (OrchestratorError & { allErrors?: Array<unknown> }) | null = null;
    try {
      await orch.execute({
        use_case: 'test.case', input: { input: 'hi' },
        user_id: 'u1', trace_id: 't1',
      });
    } catch (e) {
      caught = e as (OrchestratorError & { allErrors?: Array<{ provider: string; error: Error }> });
    }
    expect(caught?.allErrors).toBeDefined();
    expect(caught!.allErrors!.length).toBe(1);
    expect(caught!.cause?.message).toBe('lonely');
  });
});
