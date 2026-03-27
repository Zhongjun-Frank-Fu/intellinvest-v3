# ADR-008: AI 成本控制与 Token 预算

**状态**: Accepted
**日期**: 2026-03-13
**关联**: [ADR-002](ADR-002-ai-platform-boundary.md) §10, [M-08](../modules/module-ai-orchestration.md) §12, [CC-11](../cc/cc-chat-intent-routing.md) §11 OQ-11-02

> **实现规格**: TECH_SPEC_v3.md §14（Token Budget DI 注册、Pre-flight API、失败调用计费）

---

## 1. 上下文

M-08 AI Orchestration 管理 7 个 use case 的 LLM 调用，每次调用消耗不等量的 tokens（800 ~ 9,000）。无成本控制机制将导致：
- 个别用户大量调用导致月度账单失控
- 无法按用户分配 AI 资源
- 无法量化 AI 运营成本以评估商业可行性

M-08 §12 已定义 token 追踪基础设施（AIRun 记录字段、查询 SQL、Dashboard 数据源），但缺少正式的预算层级定义、限额执行流程和链式生成预检机制。

QAR Gap G-11-01 识别此为 🟡 中等风险。OQ-11-02 询问是否需要域级别 Token Budget。

---

## 2. 决策

采用**三层预算模型 + Soft/Hard 限额**方案。

### 2.1 预算层级

| 层级 | 范围 | v3 初始值 | 说明 |
|------|------|----------|------|
| **Global** | 全平台 / 月 | 50,000,000 tokens | 月度总预算上限（基于 ~500 用户估算） |
| **Per-User Daily** | 单用户 / 天 | 100,000 tokens | 每日 00:00 UTC 重置 |
| **Per-User Monthly** | 单用户 / 月 | 2,000,000 tokens | 每月 1 日 00:00 UTC 重置 |

### 2.2 限额执行

```
< 80% used     → ✅ 正常执行
80-100% (soft) → ✅ 执行 + X-Token-Usage 警告头
≥ 100% (hard)  → ❌ 拒绝 429 (E5804) + reset_at
```

### 2.3 v3 不引入域级别预算

OQ-11-02 的回答：v3 统一预算，不按 BusinessDomain（D1-D5）或 use_case 分配。理由：
- 用户行为模式未知（需数据积累后决策）
- 分域预算增加实现复杂度但收益不确定
- M2+ 基于实际消耗数据评估是否引入

**否决的替代方案**：
- **无限制**：成本风险不可控。否决。
- **Per-Session 预算**：粒度太细，一次策略生成链（~16K tokens）可能跨 session。否决。
- **Pay-per-Token**：需要付费系统，v3 暂不支持。M3+ 评估。

---

## 3. Per-Use-Case Token 消耗基准

| Use Case | Input | Output | Total | 说明 |
|----------|-------|--------|-------|------|
| `strategy.generate` | 2,000 | 3,000 | 5,000 | profile + market context |
| `tactic.generate` | 1,500 | 2,000 | 3,500 | per tactic |
| `task.generate` | 1,000 | 1,500 | 2,500 | per task batch |
| `report.generate` | 4,000 | 5,000 | 9,000 | 最大单次消耗 |
| `chat.respond` | 800 | 500 | 1,300 | 含 conversation_history |
| `community.review_content` | 600 | 200 | 800 | 最小消耗 |
| `market.interpret` | 2,000 | 1,500 | 3,500 | market data context |

### 3.1 链式生成成本

| 操作 | 组成 | 总 Tokens | 日容量（100K/天） |
|------|------|----------|-----------------|
| 完整策略链（3 tactics） | 1× strategy + 3× tactic + 1× task | ~16,000 | ~6 次 |
| 策略修订 | 1× strategy + 2× tactic | ~11,000 | ~9 次 |
| 纯对话 | N× chat.respond | 1,300/轮 | ~76 轮 |
| 日报生成 | 1× report | 9,000 | ~11 次 |

---

## 4. 限额执行流程

### 4.1 请求时检查

```
收到 AI 请求
  │
  ├─ 1. 查询 daily_total（SELECT SUM(total_tokens) WHERE user + today）
  │
  ├─ 2. 估算本次消耗（use_case baseline from §3）
  │
  ├─ 3. 判定
  │     ├─ daily_total + estimate < 80K → 正常执行
  │     ├─ daily_total + estimate < 100K → 执行 + 附 X-Token-Usage header
  │     └─ daily_total ≥ 100K → 拒绝 429 E5804
  │
  └─ 4. 月度检查（同上逻辑，阈值 2M）
```

### 4.2 边界情况：单次请求超出剩余额度

- 如果 `remaining ≥ use_case_baseline × 0.5` → 允许执行（宽容策略）
- 如果 `remaining < use_case_baseline × 0.5` → 拒绝
- 理由：避免"还剩 4,999 tokens 但 strategy.generate 需要 5,000"的死锁

### 4.3 响应头

```http
X-Token-Usage: 85000/100000
X-Token-Reset: 2026-03-14T00:00:00Z
```

### 4.4 错误响应（E5804）

```json
{
  "error": {
    "code": "E5804",
    "message": "Daily token budget exceeded",
    "details": {
      "daily_used": 100234,
      "daily_limit": 100000,
      "reset_at": "2026-03-14T00:00:00Z"
    }
  }
}
```

---

## 5. 链式生成预检（Pre-flight Check）

M-04 Task Module 在触发链式生成前调用预检 API：

```typescript
// M-08 Public Contract
estimateChainCost(params: {
  use_case: string;
  chain_steps: string[];  // e.g., ['strategy.generate', 'tactic.generate', 'tactic.generate', 'task.generate']
}): { estimated_tokens: number; sufficient: boolean; remaining: number }
```

- 如果 `sufficient: false`，Task Module 应向用户提示"剩余额度不足以完成完整策略生成"并提供选项：
  - 仅生成策略（不含 tactic/task）
  - 等待明日额度重置

---

## 6. 成本追踪与报表

### 6.1 AIRun 记录字段

```typescript
await tokenTracker.record({
  user_id,
  use_case,
  input_tokens,
  output_tokens,
  total_tokens,
  provider_id,
  model_id,
  cost_estimate_usd,  // input_tokens × input_rate + output_tokens × output_rate
  date: today()
});
```

### 6.2 Dashboard 指标

| 指标 | 计算 | 频率 |
|------|------|------|
| 日消耗总量 | SUM(total_tokens) GROUP BY date | 实时 |
| Use Case 分布 | SUM(total_tokens) GROUP BY use_case | 每日 |
| Provider 分布 | SUM(total_tokens) GROUP BY provider_id | 每日 |
| Top N 用户 | SUM(total_tokens) GROUP BY user_id ORDER DESC LIMIT 10 | 每日 |
| 月度成本估算 | SUM(cost_estimate_usd) × (days_in_month / elapsed_days) | 每日 |
| 限额触发率 | COUNT(E5804) / COUNT(all_requests) | 每日 |
| 平均每用户消耗 | AVG(daily_total per user) | 每日 |

### 6.3 失败调用 Token 计费规则

AI 调用可能在各阶段失败（Provider 超时、输出 schema 不合规、streaming 中断等）。失败调用的 token 计费规则如下：

| 失败阶段 | Input Tokens | Output Tokens | 计入预算 | 说明 |
|----------|-------------|---------------|---------|------|
| Provider 超时（无响应） | ✅ 计入 | ❌ 不计 | 是 | Provider 已消耗 input tokens |
| Provider 返回错误 | ✅ 计入 | ❌ 不计 | 是 | Provider 通常仍收费 |
| Streaming 中断（mid-stream） | ✅ 计入 | ✅ 已接收部分计入 | 是 | 仅计实际消耗 |
| Output schema 校验失败 | ✅ 计入 | ✅ 计入 | 是 | 完整调用已完成 |
| Fallback provider 成功 | ✅ 两次均计入 | ✅ 仅 fallback 计入 | 是 | Primary 的 input + fallback 的全部 |
| 请求前校验失败（E2xxx） | ❌ 不计 | ❌ 不计 | 否 | 未到达 Provider |
| Token 预算拒绝（E5804） | ❌ 不计 | ❌ 不计 | 否 | 未到达 Provider |

**核心原则**：
- **按实际消耗计量**：预算检查使用 AIRun 记录的 `input_tokens` + `output_tokens` 实际值，而非 §3 的基准估算值
- **Provider 收费即计入**：LLM Provider 对 input tokens 收费不论调用是否成功，系统预算与 Provider 计费口径一致
- **Fallback 累加**：Primary 失败 + Fallback 成功的场景，两次调用的 token 消耗均计入用户预算
- **E5804 预算检查**：`daily_used = SUM(AIRun.total_tokens WHERE date = today)`，包含所有状态（success / failed / cancelled）的 AIRun

### 6.4 Provider 定价参考（v3 初始）

| Provider | Model | Input Rate | Output Rate |
|----------|-------|------------|-------------|
| Anthropic | Claude Sonnet | $3/M tokens | $15/M tokens |
| Anthropic | Claude Haiku | $0.25/M tokens | $1.25/M tokens |
| OpenAI | GPT-4o | $2.5/M tokens | $10/M tokens |

定价表在 M-08 配置中维护，不硬编码。

---

## 7. 告警机制

| 条件 | 告警方式 | 接收者 |
|------|---------|--------|
| Global 月预算消耗 > 80% | Email + Slack（运维） | Ops Team |
| 单用户日消耗 > 90% | API Response Header | 该用户 |
| 单用户触发 Hard Limit | In-App 通知（CC-14） | 该用户 |
| 日均成本环比增长 > 50% | Email（运维） | Ops Team |

---

## 8. 后果

**正面**：
- 月度 AI 成本可预测（Global 预算上限 × Provider 费率）
- 用户公平性：每人等量日配额
- 链式预检避免额度不足导致的半成品策略
- Dashboard 提供完整成本可见性

**负面**：
- 重度用户可能感到限制（100K/天 ≈ 6 次完整策略链）
- 预算检查增加每次 AI 请求的延迟（~5ms 查询）
- Provider 定价变动需手动更新配置

---

## 9. 成本预测与敏感性分析

> **覆盖 QAR**: QA-11（成本效率）— 用户增长对 AI 成本的影响预测

### 9.1 基线成本估算（100 用户）

| Use Case | 日均调用/用户 | Token/次 | 日均 Token | 月估算 ($) |
|----------|--------------|----------|-----------|-----------|
| 策略生成 | 0.5 | ~8,000 | 400,000 | ~$12 |
| 战术/任务生成 | 1.0 | ~4,000 | 400,000 | ~$12 |
| 报告生成 | 0.3 | ~6,000 | 180,000 | ~$5.4 |
| 市场解读 | 1.0 | ~3,000 | 300,000 | ~$9 |
| Chat 对话 | 2.0 | ~2,000 | 400,000 | ~$12 |
| **合计** | | | **1,680,000** | **~$50.4** |

> 基于 Claude Sonnet $3/M input + $15/M output 混合费率 ~$1/100K tokens

### 9.2 增长敏感性分析

| 用户数 | 日均 Token | 月度 AI 成本 | 月度总成本（含 infra） | 人均成本 |
|--------|-----------|-------------|---------------------|---------|
| 100 | 1.68M | ~$50 | ~$80 | $0.80 |
| 500 | 8.4M | ~$252 | ~$300 | $0.60 |
| 1,000 | 16.8M | ~$504 | ~$560 | $0.56 |
| 5,000 | 84M | ~$2,520 | ~$2,700 | $0.54 |
| 10,000 | 168M | ~$5,040 | ~$5,400 | $0.54 |

### 9.3 成本优化触发条件

| 触发条件 | 优化措施 | 预期节省 |
|----------|---------|---------|
| 月度 AI > $200 | 启用 prompt 压缩（shorter system prompt） | ~20% |
| 月度 AI > $500 | 市场解读缓存延长 TTL（15min → 30min） | ~15% |
| 月度 AI > $1,000 | 引入 Haiku/小模型处理简单 use_case | ~40% |
| 月度 AI > $2,000 | 评估批量 API 折扣或切换 provider | ~30% |
| 人均成本 > $1.00 | 评估用户分级付费模型 | — |

### 9.4 Provider 定价变动风险

| 风险场景 | 成本影响 | 缓解措施 |
|----------|---------|---------|
| Claude 涨价 50% | 月度 +$25~$2,500 | 切换 fallback provider (GPT-4o) |
| GPT-4o 降价 30% | 可节省 ~30% | 调整 primary provider 优先级 |
| 新 provider 上线（更便宜） | — | Provider Adapter 模式支持快速接入 |

## 10. Open Questions

| OQ-ID | 问题 | 当前立场 | 预计评估时间 |
|---|------|------|------|
| OQ-08-01 | 是否需要引入用户分级（免费/付费）以提供不同 token 配额 | v3 统一配额；M3+ 评估付费模型 | M3+ |
| OQ-08-02 | Provider 定价变动时是否需要自动调整 Global 预算 | v3 手动调整；M2+ 评估自动化 | M2+ |
| OQ-08-03 | 并发请求在接近限额时如何处理（race condition） | v3 采用乐观检查（允许小额超支）；M2+ 评估 Redis atomic counter | M2+ |
