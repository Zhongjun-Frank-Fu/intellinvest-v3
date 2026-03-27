---
name: ai-cost-report
description: Summarize AI token usage and estimated costs from the ai_usage tracking table by provider and use_case
disable-model-invocation: true
---

# AI Cost Report — AI 用量与成本报告

查询 ai_usage 表，汇总各 Provider 和 use_case 的 token 消耗与预估费用。

## Integrated Tooling

- **Context7 MCP** (`@upstash/context7-mcp`) — Fetch latest AI provider pricing docs (OpenAI, Anthropic) to keep the cost-per-token table accurate.
- **Playwright MCP** (`@playwright/mcp`) — Capture dashboard screenshots of cost charts or usage graphs for visual embedding in reports.

## 参数

- `period`: 报告周期 — `today`（默认）、`week`、`month`、`all`
- `--by`: 分组维度 — `provider`（默认）、`use_case`、`user`

## 执行步骤

### 1. 读取 Token 追踪配置

读取以下文件了解预算配置：
- `packages/ai/src/budget/checker.ts` — 每日/每月限额
- `packages/ai/src/budget/tracker.ts` — 记录结构
- `packages/config/src/constants.ts` — AI 相关常量

### 2. 查询用量数据

读取 `packages/domain/src/schema/` 中 `ai_usage` 或 `ai_runs` 表定义，确定字段结构。

构建查询：
```sql
SELECT
  provider_id,
  model_id,
  use_case,
  COUNT(*) as call_count,
  SUM(input_tokens) as total_input_tokens,
  SUM(output_tokens) as total_output_tokens,
  SUM(input_tokens + output_tokens) as total_tokens,
  AVG(latency_ms) as avg_latency_ms,
  MIN(created_at) as first_call,
  MAX(created_at) as last_call
FROM ai_runs
WHERE created_at >= {period_start}
GROUP BY provider_id, model_id, use_case
ORDER BY total_tokens DESC;
```

### 3. 估算费用

按模型计算预估费用（美元）：

| 模型 | 输入价格 ($/1M tokens) | 输出价格 ($/1M tokens) |
|------|------------------------|------------------------|
| claude-sonnet-4-20250514 | 3.00 | 15.00 |
| claude-haiku-3-20240307 | 0.25 | 1.25 |
| gpt-4o | 2.50 | 10.00 |
| gpt-4o-mini | 0.15 | 0.60 |

### 4. 预算使用率

对比当前用量与 BudgetChecker 中的限额：
- 日限额使用百分比
- 月限额使用百分比
- 按当前速率的预计月底用量

### 5. 输出报告

```markdown
## AI Usage & Cost Report

**周期**: {period}
**生成时间**: {timestamp}

### 用量汇总

| Provider | Model | Use Case | 调用次数 | 输入 Tokens | 输出 Tokens | 总 Tokens | 预估费用 |
|----------|-------|----------|---------|------------|------------|----------|---------|

### 预算状态

| 限额类型 | 限额 | 已用 | 使用率 | 预计月底 |
|----------|------|------|--------|---------|
| 日限额 | {daily_limit} | {daily_used} | {pct}% | — |
| 月限额 | {monthly_limit} | {monthly_used} | {pct}% | {projected} |

### 延迟统计

| Use Case | 平均延迟 | P95 延迟 | 最大延迟 |
|----------|---------|---------|---------|

### 建议
- {cost_optimization_suggestions}
```

## 使用示例

```
/ai-cost-report
/ai-cost-report week --by use_case
/ai-cost-report month --by provider
```
