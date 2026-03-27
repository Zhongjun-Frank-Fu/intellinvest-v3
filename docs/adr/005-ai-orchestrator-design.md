# ADR-005: AI Orchestrator with Provider Fallback and Budget Control

- **Status**: Accepted
- **Date**: 2025-02-10
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 uses LLMs for multiple features: strategy generation, chat assistance, report creation, task decomposition, and market sentiment analysis. These AI capabilities:

- Cost money per token (usage-based pricing)
- Have variable latency (1-30+ seconds)
- May fail or degrade (rate limits, outages)
- Need different models/parameters per use case
- Must be auditable for compliance

We need a centralized layer that manages provider selection, cost control, prompt versioning, and observability for all AI interactions.

## Decision Drivers

- **Cost control**: Must enforce per-user daily/monthly token budgets to prevent runaway costs
- **Reliability**: Provider outages should not take down AI features entirely
- **Auditability**: Every AI call must be recorded with input, output, tokens used, and latency
- **Prompt management**: System and user prompts must be versioned and configurable without code changes
- **Flexibility**: Different use cases may need different models, temperatures, and max tokens

## Considered Options

1. **Custom AIOrchestrator** — Central class managing the full lifecycle
2. **Vercel AI SDK only** — Use `ai` package directly in each route handler
3. **LangChain** — Full orchestration framework with chains, agents, memory
4. **Direct SDK calls** — Each module calls Anthropic/OpenAI SDK directly

## Decision

Build a **custom `AIOrchestrator` class** in `@intellinvest/ai` that encapsulates the full AI call lifecycle:

### Execution Pipeline

```
1. Budget Pre-check     → BudgetChecker.check(estimated, use_case)
2. Prompt Rendering     → PromptRegistry.get(use_case) → renderTemplate()
3. Provider Selection   → ProviderRegistry.primary → fallbacks[]
4. Execution + Timeout  → provider.send(messages, options) with withTimeout()
5. Output Parsing       → parseJsonOutput() (handles markdown fences, preamble)
6. Schema Validation    → AJV validator (advisory, non-blocking)
7. Token Tracking       → TokenTracker.record() (non-fatal)
8. Return Result        → { output, ai_run_id, usage, latency_ms, provider_id, ... }
```

### Provider Registry

```typescript
class ProviderRegistry {
  primary: AIProvider;      // First registered provider
  fallbacks: AIProvider[];  // Remaining providers in registration order

  register(provider: AIProvider): void;
}
```

Current providers:
- `AnthropicProvider` — Uses `@anthropic-ai/sdk` + `@ai-sdk/anthropic`
- `OpenAIProvider` — Uses `openai` + `@ai-sdk/openai`

### Prompt Registry

YAML-based prompt specifications:

```yaml
id: strategy-generate
version: 1
use_case: strategy-generate
model: claude-sonnet-4-20250514
temperature: 0.7
max_tokens: 4096
system_prompt: |
  You are an investment strategy advisor...
user_template: |
  Goal: {{goal_title}}
  Risk tolerance: {{risk_level}}
  ...
output_schema_ref: ai/strategy-generate-response.schema.json
```

### Budget System

```typescript
// Budget limits from environment
AI_BUDGET_DAILY_TOKENS=100000     // 100k tokens/day per user
AI_BUDGET_MONTHLY_TOKENS=2000000  // 2M tokens/month per user

// Pre-check before execution
const budget = await budgetChecker.check(estimatedTokens, useCase);
if (!budget.allowed) throw new BudgetExceededError(budget.reason);
```

### Streaming Support

```typescript
async *stream(params: ExecuteParams): AsyncIterable<AIStreamChunk> {
  // Budget pre-check → render prompt → stream from primary provider
  // Token tracking after stream completes
}
```

## Consequences

### Positive

- **Single control point**: All AI calls go through one class — easy to add logging, metrics, circuit breakers
- **Cost safety**: Budget pre-check prevents unbounded spending; per-user granularity
- **Provider resilience**: Automatic fallback chain (Anthropic → OpenAI)
- **Full auditability**: `ai_runs` table records every call with input hash, output, tokens, latency
- **Prompt versioning**: YAML specs can be updated without code changes; version tracked per call

### Negative

- **30s synchronous timeout**: Non-streaming calls block the request thread for up to 30 seconds
- **Same prompt for all providers**: Fallback uses identical prompt, but different models may parse/respond differently
- **No retry logic**: Failed provider call immediately moves to next provider; no exponential backoff
- **No queueing**: All AI requests hit LLM APIs immediately; no admission control

### Risks

- **LLM API latency spikes** — Users experience 30s hangs on strategy generation
  - Mitigation (planned, T-005): Async task queue with BullMQ; return `task_id` + 202 Accepted
- **Provider fallback prompt mismatch** — OpenAI may not respond well to Anthropic-optimized prompts
  - Mitigation (planned, T-006): Provider-specific prompt overrides in YAML specs
- **Budget checker accuracy** — Token estimation before execution is approximate
  - Mitigation: Budget is advisory pre-check; actual usage tracked post-execution; overshoot logged

## Related

- Implementation: `packages/ai/src/orchestrator.ts`
- Providers: `packages/ai/src/providers/`
- Prompts: `packages/ai/src/prompts/`
- Budget: `packages/ai/src/budget/`
- Container wiring: `apps/api/src/container.ts:152-176`
- Env: `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `AI_BUDGET_DAILY_TOKENS`, `AI_BUDGET_MONTHLY_TOKENS`
- Planned changes: T-005 (Async queue), T-006 (Provider prompt adaptation)
