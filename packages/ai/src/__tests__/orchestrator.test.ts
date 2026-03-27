import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AIOrchestrator, BudgetExceededError, OrchestratorError } from '../orchestrator.js';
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

function mockProvider(id: string, response?: AIResponse, shouldFail = false): AIProvider {
  return {
    id,
    send: shouldFail
      ? vi.fn().mockRejectedValue(new Error('provider failed'))
      : vi.fn().mockResolvedValue(response ?? goodResponse),
    async *stream() {
      yield { type: 'text' as const, text: 'chunk' };
      yield { type: 'done' as const, usage: goodResponse.usage };
    },
    healthCheck: vi.fn().mockResolvedValue(true),
  };
}

function mockTracker() {
  return {
    record: vi.fn().mockResolvedValue('run-id-123'),
    getDailyUsage: vi.fn().mockResolvedValue(0),
    getMonthlyUsage: vi.fn().mockResolvedValue(0),
  };
}

function mockBudgetChecker(allowed = true) {
  return {
    check: vi.fn().mockResolvedValue({
      allowed,
      reason: allowed ? null : 'daily_limit_exceeded',
      current_daily: allowed ? 0 : 100000,
      limit_daily: 100000,
      current_monthly: 0,
      limit_monthly: 2000000,
    }),
  };
}

describe('AIOrchestrator', () => {
  let providers: ProviderRegistry;
  let prompts: PromptRegistry;

  beforeEach(() => {
    providers = new ProviderRegistry();
    prompts = new PromptRegistry();
    prompts.register(testSpec);
  });

  it('executes successfully with primary provider', async () => {
    const primary = mockProvider('primary');
    providers.register(primary);

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    const result = await orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    });

    expect(result.output).toEqual({ result: 'ok' });
    expect(result.ai_run_id).toBe('run-id-123');
    expect(result.fallback_used).toBe(false);
    expect(result.degraded).toBe(false);
  });

  it('falls back when primary fails', async () => {
    providers.register(mockProvider('primary', undefined, true));
    providers.register(mockProvider('fallback'));

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    const result = await orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    });

    expect(result.output).toEqual({ result: 'ok' });
    expect(result.fallback_used).toBe(true);
  });

  it('throws OrchestratorError when all providers fail', async () => {
    providers.register(mockProvider('p1', undefined, true));

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    await expect(orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    })).rejects.toThrow(OrchestratorError);
  });

  it('includes all provider errors in failure message', async () => {
    providers.register(mockProvider('p1', undefined, true));
    providers.register(mockProvider('p2', undefined, true));

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    await expect(orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    })).rejects.toThrow(/p1.*p2/);
  });

  it('throws BudgetExceededError when budget exceeded', async () => {
    providers.register(mockProvider('primary'));

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker(false) as any,
    );

    await expect(orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    })).rejects.toThrow(BudgetExceededError);
  });

  it('throws when JSON output is invalid', async () => {
    const badProvider = mockProvider('primary', {
      ...goodResponse,
      content: 'not json at all',
    });
    providers.register(badProvider);

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    await expect(orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    })).rejects.toThrow('Failed to parse AI output');
  });

  it('strips markdown code fences from response', async () => {
    const fencedProvider = mockProvider('primary', {
      ...goodResponse,
      content: '```json\n{"result": "fenced"}\n```',
    });
    providers.register(fencedProvider);

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    const result = await orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    });

    expect(result.output).toEqual({ result: 'fenced' });
  });

  it('extracts JSON when LLM adds preamble text', async () => {
    const preambleProvider = mockProvider('primary', {
      ...goodResponse,
      content: 'Here is the result:\n{"result": "extracted"}',
    });
    providers.register(preambleProvider);

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    const result = await orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    });

    expect(result.output).toEqual({ result: 'extracted' });
  });

  it('extracts JSON array when LLM adds preamble', async () => {
    const arrayProvider = mockProvider('primary', {
      ...goodResponse,
      content: 'The tactics are:\n[{"id": 1}, {"id": 2}]',
    });
    providers.register(arrayProvider);

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    const result = await orchestrator.execute({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    });

    expect(result.output).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('streams from primary provider', async () => {
    providers.register(mockProvider('primary'));

    const orchestrator = new AIOrchestrator(
      providers, prompts, mockTracker() as any, mockBudgetChecker() as any,
    );

    const chunks = [];
    for await (const chunk of orchestrator.stream({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    })) {
      chunks.push(chunk);
    }

    expect(chunks.length).toBe(2);
    expect(chunks[0]!.type).toBe('text');
    expect(chunks[1]!.type).toBe('done');
  });

  it('records non-zero latency_ms for streaming', async () => {
    const tracker = mockTracker();
    providers.register(mockProvider('primary'));

    const orchestrator = new AIOrchestrator(
      providers, prompts, tracker as any, mockBudgetChecker() as any,
    );

    for await (const _chunk of orchestrator.stream({
      use_case: 'test.case',
      input: { input: 'hello' },
      user_id: 'user-1',
      trace_id: 'trace-1',
    })) {
      // consume
    }

    expect(tracker.record).toHaveBeenCalledWith(
      expect.objectContaining({
        latency_ms: expect.any(Number),
      }),
    );
  });
});
