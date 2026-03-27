# ADR-008: AI Token Usage Tracking and Budget Enforcement

- **Status**: Accepted
- **Date**: 2025-03-01
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 makes frequent LLM API calls for strategy generation, chat, reports, task decomposition, and market analysis. Without cost controls:

- A single user could exhaust the entire API budget in minutes
- There's no visibility into which features consume the most tokens
- Runaway AI loops (e.g., recursive task decomposition) could generate unbounded costs
- No data exists for optimizing prompts or choosing cost-effective models

## Decision Drivers

- **Cost safety**: Must prevent individual users from consuming disproportionate resources
- **Observability**: Must track per-user, per-use-case token consumption
- **Non-blocking**: Token tracking failures must not lose AI results
- **Granularity**: Must support different budget tiers in the future

## Decision

Implement a three-component token management system within `@intellinvest/ai`:

### Component 1: Token Tracker

```typescript
class TokenTracker {
  async record(params: {
    use_case: string;
    input_tokens: number;
    output_tokens: number;
    provider_id: string;
    model_id: string;
    latency_ms: number;
    trace_id: string;
    prompt_id: string;
    prompt_version: number;
    input_hash: string;       // SHA-256 of input (for deduplication analysis)
    output_valid: boolean;    // Schema validation result
    fallback_used: boolean;
  }): Promise<string>;        // Returns ai_run_id
}
```

Records to `ai_runs` table with full context for analytics.

### Component 2: Budget Checker

```typescript
class BudgetChecker {
  async check(estimatedTokens: number, useCase: string): Promise<{
    allowed: boolean;
    reason?: string;
    daily_used: number;
    daily_limit: number;
    monthly_used: number;
    monthly_limit: number;
  }>;
}
```

Configuration via environment:
```
AI_BUDGET_DAILY_TOKENS=100000      # 100k tokens/day per user
AI_BUDGET_MONTHLY_TOKENS=2000000   # 2M tokens/month per user
```

### Component 3: Cost Estimator

```typescript
function estimateChainCost(spec: PromptSpec, input: unknown): number;
```

Pre-estimates token usage based on prompt spec and input size before calling the LLM.

### HTTP Header Exposure

The `token-usage` plugin adds rate limit and budget info to response headers:

```
X-AI-RateLimit-Limit: 20
X-AI-RateLimit-Remaining: 15
X-AI-RateLimit-Reset: 1711234567
X-AI-Budget-Daily-Used: 45000
X-AI-Budget-Daily-Limit: 100000
```

### Integration in Orchestrator

```typescript
// orchestrator.ts — execute() method
// Step 1: Pre-check budget
const budget = await this.budgetChecker.check(estimated, use_case);
if (!budget.allowed) throw new BudgetExceededError(budget.reason);

// Steps 2-5: Execute AI call...

// Step 6: Record usage (non-fatal)
try {
  aiRunId = await this.tokenTracker.record({ ... });
} catch {
  // Token tracking failure should not lose the AI result
}
```

### Database Schema

```sql
CREATE TABLE ai_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  use_case TEXT NOT NULL,
  input TEXT,             -- Serialized input
  output TEXT,            -- Serialized output
  model_id TEXT,
  provider_id TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  total_tokens INTEGER,
  latency_ms INTEGER,
  trace_id TEXT,
  prompt_id TEXT,
  prompt_version INTEGER,
  input_hash TEXT,
  output_valid INTEGER,
  fallback_used INTEGER,
  created_at TEXT DEFAULT (datetime('now'))
);
```

## Consequences

### Positive

- **Cost protection**: Per-user daily/monthly budgets prevent runaway spending
- **Full audit trail**: Every AI call recorded with input, output, tokens, latency, model
- **Analytics foundation**: Data enables prompt optimization, model comparison, cost forecasting
- **Non-blocking tracking**: Recording failures don't break AI functionality
- **Client visibility**: HTTP headers let frontend show budget status to users

### Negative

- **Pre-estimation inaccuracy**: Token estimates before execution are approximate (based on character count heuristics)
- **No real-time aggregation**: Budget checker queries DB on each call; may become slow at high volume
- **Single-tier budgets**: Current implementation has one budget per user; no premium/free tier differentiation

### Risks

- **Budget check latency** — DB query per AI call adds overhead
  - Mitigation: Budget queries are simple aggregates; add Redis caching if latency exceeds 10ms
- **Budget overshoot** — Pre-check estimates may undercount; actual usage exceeds budget
  - Mitigation: Overshoot is logged; post-execution usage is always tracked accurately; hard cutoff at 110% of budget

## Related

- Implementation: `packages/ai/src/budget/`
- Tracker: `packages/ai/src/budget/tracker.ts`
- Checker: `packages/ai/src/budget/checker.ts`
- Estimator: `packages/ai/src/budget/estimator.ts`
- Orchestrator integration: `packages/ai/src/orchestrator.ts:58-63, 153-172`
- HTTP plugin: `apps/api/src/plugins/token-usage.ts`
- Env: `AI_BUDGET_DAILY_TOKENS`, `AI_BUDGET_MONTHLY_TOKENS`, `AI_RATE_LIMIT_MAX`, `AI_RATE_LIMIT_WINDOW_MS`
