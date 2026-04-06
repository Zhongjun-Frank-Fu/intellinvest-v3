# CC-05: AI Orchestration Flow

> **关联文档**: [Charter §10](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [M-08 AI Orchestration](../modules/module-ai-orchestration.md) · [M-01 Web Experience](../modules/module-web-experience.md) · [CC-10 Error Retry](cc-error-retry-idempotency.md) · [ADR-002 AI Platform Boundary](../adr/ADR-002-ai-platform-boundary.md) · [Alignment Analysis](../quality/MODULE_CC_ALIGNMENT_ANALYSIS.md) · [CC-11 Chat Intent Routing](cc-chat-intent-routing.md) · [CC-12 Chat Risk Evaluation](cc-chat-risk-evaluation.md) · [CC-13 Chat Structured Output](cc-chat-structured-output.md)
>
> **实现规格**: TECH_SPEC_v3.md §14（PromptSpec 注册、Provider Adapter 接口、SSE Streaming、Token Budget）

> 本文档定义 AI 请求的完整生命周期，从业务模块发起到 AI 输出返回的端到端流程。

---

## 1. 流程总览

```
Business Module                  AI Orchestrator                    LLM Provider
     │                                │                                 │
     │  AIRequest                     │                                 │
     │  { use_case, context,          │                                 │
     │    expected_schema,            │                                 │
     │    trace_meta }                │                                 │
     ├──────────────────────────────►│                                 │
     │                                │                                 │
     │                    ┌───────────┤                                 │
     │                    │ 1. Validate input schema                    │
     │                    ├───────────┤                                 │
     │                    │ 2. Resolve PromptSpec                       │
     │                    │    (by use_case + version)                  │
     │                    ├───────────┤                                 │
     │                    │ 3. Assemble prompt                          │
     │                    │    system + user + context + examples       │
     │                    ├───────────┤                                 │
     │                    │ 4. Select provider                          │
     │                    │    (model_preference + health)              │
     │                    └───────────┤                                 │
     │                                │                                 │
     │                                │  HTTP Request                   │
     │                                │  { model, messages,             │
     │                                │    temperature, max_tokens }    │
     │                                ├────────────────────────────────►│
     │                                │                                 │
     │                                │◄────────────────────────────────┤
     │                                │  HTTP Response                  │
     │                                │  { content, usage }             │
     │                                │                                 │
     │                    ┌───────────┤                                 │
     │                    │ 5. Parse JSON from response                 │
     │                    ├───────────┤                                 │
     │                    │ 6. Validate against output schema           │
     │                    ├───────────┤                                 │
     │                    │ 7. Record AIRun trace                       │
     │                    └───────────┤                                 │
     │                                │                                 │
     │  AIResponse<T>                 │                                 │
     │  { output, ai_run_id,          │                                 │
     │    usage, latency }            │                                 │
     │◄──────────────────────────────┤                                 │
     │                                │                                 │
```

---

## 2. 详细步骤

### Step 1: 输入校验

```
AIRequest 到达
    │
    ▼
校验 use_case 是否已注册
    │
    ├─ 否 → 返回 AIError (E5801: use_case not registered)
    │
    ▼
校验 context 是否符合 input schema
    │
    ├─ 否 → 返回 AIError (E2050: input schema validation failed)
    │
    ▼
通过 → 进入 Step 2
```

**AIRequest 结构**：

```typescript
interface AIRequest {
  use_case: string;              // e.g. "strategy.generate"
  context: Record<string, unknown>;  // typed per use_case
  expected_schema?: string;      // output schema ref (override)
  options?: {
    temperature?: number;
    max_tokens?: number;
    model_override?: string;     // 仅 admin/debug 可用
  };
  trace_meta: {
    trace_id: string;
    actor_id: string;
    source_module: string;
  };
}
```

### Step 2: Prompt 解析

```
从 Prompt Registry 加载 PromptSpec
    │
    ├─ use_case → prompt_id 映射
    │
    ▼
选择 prompt version
    │
    ├─ 指定 version → 使用指定版本
    ├─ 未指定 → 使用 latest active version
    │
    ├─ 版本不存在 → 回退到 latest active (E5805 warning)
    │
    ▼
读取 PromptSpec
    ├─ system.md  → system prompt 模板
    ├─ user.md    → user prompt 模板
    ├─ meta.json  → model, temperature, schema refs
    └─ examples/  → few-shot examples
```

**PromptSpec meta.json 结构**：

```jsonc
{
  "prompt_id": "strategy-generate",
  "version": "1.2.0",
  "use_case": "strategy.generate",
  "model_preference": ["claude-sonnet-4-6", "gpt-4o"],
  "temperature": 0.7,
  "max_tokens": 4000,
  "input_schema": "$ref: ai-request-strategy-generate.schema.json",
  "output_schema": "$ref: ai-response-strategy.schema.json",
  "changelog": [
    { "version": "1.2.0", "date": "2026-03-10", "change": "Added market context" }
  ]
}
```

### Step 3: Prompt 组装

```
组装完整 messages 数组：

messages = [
  { role: "system",    content: render(system.md, context) },
  ...examples.map(e => [
    { role: "user",    content: e.input },
    { role: "assistant", content: e.output }
  ]),
  { role: "user",      content: render(user.md, context) }
]
```

**模板渲染**：使用 Mustache 或简单占位符替换 `{{variable}}`，将 context 数据注入 prompt 模板。

### Step 4: Provider 选择

```
读取 model_preference 列表
    │
    ▼
按优先级检查 provider 健康状态
    │
    ├─ Provider A healthy → 选择 A
    ├─ Provider A unhealthy → 尝试 Provider B
    ├─ 所有 provider unhealthy → 返回 AIError (E4051)
    │
    ▼
创建 AIRun 记录 (status = running)
    │
    ▼
通过 Provider Adapter 发送请求
```

**Provider Adapter 接口**：

```typescript
interface AIProvider {
  id: string;
  name: string;
  send(request: ProviderRequest): Promise<ProviderResponse>;
  stream(request: ProviderRequest): AsyncIterable<ProviderChunk>;
  healthCheck(): Promise<boolean>;
}
```

### Step 5: JSON 解析

```
LLM 返回 raw text
    │
    ▼
尝试 JSON.parse
    │
    ├─ 成功 → 进入 Step 6
    │
    ├─ 失败 → 尝试 JSON 修复
    │           │
    │           ├─ 提取 ```json 块
    │           ├─ 修复常见问题（trailing comma, unquoted keys）
    │           │
    │           ├─ 修复成功 → 进入 Step 6
    │           └─ 修复失败 → 进入 Fallback Chain
    │
    ▼
Fallback Chain (见 §3)
```

### Step 6: 输出校验

```
解析后的 JSON object
    │
    ▼
使用 output schema 校验（JSON Schema Draft 2020-12）
    │
    ├─ 校验通过 → typed output
    │
    ├─ 校验失败 → 尝试 fallback schema
    │               │
    │               ├─ fallback 校验通过 → typed output (degraded)
    │               └─ fallback 校验失败 → 进入 Fallback Chain
    │
    ▼
进入 Step 7
```

### Step 7: AIRun 记录

```
写入 AIRun trace 记录：
    │
    ├─ run_id:           UUID v7
    ├─ use_case:         "strategy.generate"
    ├─ prompt_id:        "strategy-generate"
    ├─ prompt_version:   "1.2.0"
    ├─ provider_id:      "anthropic"
    ├─ model_id:         "claude-sonnet-4-6"
    ├─ input_tokens:     1250
    ├─ output_tokens:    890
    ├─ latency_ms:       3420
    ├─ status:           "success" | "fallback" | "failed"
    ├─ output_valid:     true | false
    ├─ fallback_used:    false | true
    ├─ error_code:       null | "E5802"
    ├─ trace_id:         (from trace_meta)
    ├─ actor_id:         (from trace_meta)
    └─ created_at:       ISO8601
    │
    ▼
发出事件 ai.run.completed 或 ai.run.failed
    │
    ▼
返回 AIResponse<T> 给调用方
```

---

## 3. Fallback Chain

```
主 Provider 调用失败
    │
    ├─1─ 重试（同一 provider，max 2 次）
    │     │
    │     ├─ 成功 → 正常返回
    │     └─ 失败 → 继续
    │
    ├─2─ 切换备选 provider
    │     │
    │     ├─ 成功 → 返回 (status = fallback)
    │     └─ 失败 → 继续
    │
    ├─3─ 降级输出（fallback schema）
    │     │
    │     ├─ 有 fallback schema 定义 → 返回 minimal 结构
    │     └─ 无 fallback schema → 继续
    │
    └─4─ 完全失败 → 返回 AIError
          │
          ├─ 记录 AIRun (status = failed)
          ├─ 发出 ai.run.failed 事件
          └─ 调用方自行处理
               ├─ Strategy: 返回错误，用户重试
               ├─ Reporting: 生成 rule-based 基础报告
               ├─ Market: 返回无 AI 解读的 raw snapshot
               └─ Chat: 返回 "服务暂时不可用" 消息
```

---

## 4. Streaming 流程

```
Business Module                  AI Orchestrator              LLM Provider
     │                                │                            │
     │  AIRequest (stream=true)       │                            │
     ├──────────────────────────────►│                            │
     │                                │                            │
     │                    Step 1-4 同上                             │
     │                                │                            │
     │                                │  stream request             │
     │                                ├───────────────────────────►│
     │                                │                            │
     │  ◄──── AIChunk ────────────── │ ◄──── SSE chunk ─────────  │
     │  ◄──── AIChunk ────────────── │ ◄──── SSE chunk ─────────  │
     │  ◄──── AIChunk ────────────── │ ◄──── SSE chunk ─────────  │
     │          ...                   │          ...                │
     │  ◄──── AIChunk (done) ─────── │ ◄──── [DONE] ────────────  │
     │                                │                            │
     │                    ┌───────────┤                            │
     │                    │ 拼接所有 chunks → 完整 JSON             │
     │                    │ Step 5-7（解析、校验、记录）            │
     │                    └───────────┤                            │
     │                                │                            │
     │  Stream 完成后发送验证结果      │                            │
     │  ◄──── AIStreamResult ──────  │                            │
     │  { valid, ai_run_id }         │                            │
     │                                │                            │
```

**流式校验说明**：

- 流式输出过程中，chunk 直接透传给调用方（用于实时显示）
- 流式完成后，拼接所有 chunk 进行整体 schema 校验
- 如校验失败，向调用方发送 `AIStreamResult { valid: false }` 通知

---

## 5. Use Case 注册表

| use_case                   | 输入上下文                              | 输出类型              | 调用模块          |
| -------------------------- | --------------------------------------- | --------------------- | ----------------- |
| `strategy.generate`        | UserGoal + UserProfile + MarketSnapshot + Position[] (holdings) | StrategyVersion | Strategy          |
| `strategy.revise`          | StrategyVersion + revision_request      | StrategyVersion       | Strategy          |
| `tactic.generate`          | StrategyVersion + MarketSnapshot        | Tactic[]              | Task              |
| `task.generate`            | Tactic + MarketSnapshot + Position[]    | Task[]                | Task              |
| `report.generate`          | Portfolio + TaskStats + MarketData + StrategyVersion | ReportContent | Reporting（仅 M-07 Phase 3 内部调用，非 Chat 路径；见 CC-07 §2.2 D-01 说明）    |
| `market.interpret`         | MarketSnapshot + NewsItem[]             | MarketInterpretation  | Market Intel.     |
| `market.sentiment`         | NewsItem[]                              | SentimentSnapshot     | Market Intel.     |
| `chat.respond`             | ChatContext (见 §8)                       | ChatResponse (见 §8) | Chat BFF route (apps/api)       |
| `community.review_content` | PublishedStrategy content               | ContentReviewResult   | Community         |

### ContentReviewResult Schema（CF-F4F3-05 统一定义，CC-09 §2.1 同步引用）

```typescript
interface ContentReviewResult {
  approved: boolean;                    // 审核是否通过（任一 block 级 risk_flag → false）
  risk_flags: ContentRiskFlag[];        // 风险标记列表（空 = 无风险）
  flagged_fields?: string[];            // 被标记的字段名（如 "title", "description", "investment_approach"）
  confidence: number;                   // AI 审核置信度 0-1（仅 review_method='ai' 时有意义）
  review_method: 'ai' | 'basic_only';  // 审核方式：AI 审核 或 仅基础规则（AI 超时 fallback）
  summary: string;                      // AI 审核摘要说明
}

interface ContentRiskFlag {
  type: 'misleading' | 'inappropriate' | 'spam' | 'pii_exposure' | 'financial_advice';
  severity: 'block' | 'warn';    // block = 阻止发布，warn = 允许但标记
  detail: string;                 // 具体说明（可作为 rejection_reason 展示给用户）
}
```

> **消费逻辑（CF-F4F3-05）**：
> - `approved = false`（含 block 级 risk_flag）→ 返回 `risk_flags[].detail` 作为不通过原因给前端
> - `approved = true` 且 `review_method = 'basic_only'` → 发布成功，后台异步补审（见 CC-09 §2.1 Step 3）
> - `confidence < 0.7` 且 `approved = true` → 仍允许发布，但标记 `under_review` 待人工复核
> - `severity = 'warn'` 的 risk_flag 不阻止发布，但记录到 AuditEvent 并在 MyPublishedStrategies 提示作者

---

## 6. 性能与成本约束

| 约束                               | 目标值                     |
| ---------------------------------- | -------------------------- |
| Orchestration 层自身开销           | < 50ms                     |
| 端到端延迟（含 provider）         | < 15s (p95)                |
| 端到端延迟（streaming first chunk）| < 2s (p95)                 |
| Provider 切换延迟                  | < 100ms                    |
| Token 用量统计延迟                 | 实时（per AIRun）          |
| 每日 token 预算                    | 可配置（per use_case）     |
| 月度成本上限                       | 可配置（全局）             |

---

## 7. 安全约束

| 约束                                       | 说明                           |
| ------------------------------------------ | ------------------------------ |
| API Key 存储                               | 环境变量，不写入代码或配置文件 |
| 用户 PII 不进入 prompt                     | context 中脱敏处理             |
| AI 输出不直接执行                          | 必须经过 schema 校验 + 业务校验 |
| AI 建议不自动执行交易                      | 必须经过 Approve 流程          |
| AIRun trace 中不存储完整 prompt（可选）    | 可配置是否存储 prompt 内容     |
| Provider API Key 不在 AIRun 中记录         | 永不持久化密钥                 |

---

## 8. Chat Context Assembly & Action Schema

> 本节定义 `chat.respond` use case 的上下文组装规范和 AI 输出中 action 的结构化格式。

### 8.1 Chat Context 结构

> **SSOT 声明（MOD-104）**：本节是 ChatContext **完整 schema** 的唯一权威定义。[CC-11 Chat Intent Routing](cc-chat-intent-routing.md) 定义意图分类逻辑（消费 ChatContext），[CC-17 User Memory RAG](cc-user-memory-rag.md) 定义记忆持久化与检索（提供 `user_memory_summary` 字段值）。两者均**不**独立定义 ChatContext schema。新增 ChatContext 字段统一在本节注册。

Chat BFF（apps/api 中的 BFF 路由）负责组装 context 后调用 AI Orchestration `generate` / `stream`。

```typescript
// chat.respond 的 context（传入 AIRequest.context）
interface ChatContext {
  // 对话历史（动态窗口，见下方上下文窗口策略）
  conversation_history: {
    role: 'user' | 'assistant';
    content: string;
    timestamp: string;
  }[];

  // 用户上下文
  user_profile: {
    display_name: string;
    experience_level: 'beginner' | 'intermediate' | 'expert';
    risk_tolerance: 'conservative' | 'moderate' | 'aggressive';
    investment_horizon: 'short' | 'medium' | 'long';
  };

  // 投资上下文（各项可选，查询失败则省略）
  active_strategy_summary?: string;     // 当前策略的文字摘要
  portfolio_summary?: string;           // 持仓文字摘要（总值、主要持仓）
  today_tasks_summary?: string;         // 今日任务文字摘要
  pending_approvals_count?: number;     // 待审批数
  market_summary?: string;              // 市场概况文字摘要

  // 市场数据新鲜度（D-02：对齐 M-06 §10.2 Chat 消费场景降级策略）
  market_stale?: boolean;               // true = 市场数据已过期（data_age > 4h）；BFF 根据 M-06 getLatestSnapshot 返回的 is_stale + data_age_minutes 判定
  market_data_age_minutes?: number;     // 市场数据年龄（分钟）；AI 可据此在回复中提示用户数据时效性

  // 报告上下文（QS-F2F3-06：使 AI 能回答报告相关问题）
  latest_report_summary?: string;       // 最新报告的文字摘要（类型、期间、关键结论、综合评分）

  // 社区上下文（CF-F4F3-01：使 AI 能回答社区相关问题）
  community_summary?: string;           // 用户社区活动摘要（已发布策略数、总被克隆数、平均评分）

  // 用户记忆（CC-17）
  user_memory_summary?: string;         // ≤150 tokens，MemoryService.retrieve() 生成的用户记忆摘要（情绪画像 + 行为画像）

  // 系统上下文
  current_date: string;                 // ISO date
}
```

**`chat.respond` PromptSpec 条件指令（QS-F2F3-03）：**

> `chat.respond` 的 system prompt 须包含以下条件指令，确保 AI 根据上下文状态调整回复行为：
>
> 1. **市场数据时效性**：当 `market_stale = true` 时，AI 在涉及市场数据的回复中 **必须** 附带提示：`"注意：当前市场数据更新于约 {market_data_age_minutes} 分钟前，可能不反映最新行情。"` 当 `market_stale` 未提供或为 `false` 时，正常引用市场数据，无需提示。
> 2. **报告上下文**：当 `latest_report_summary` 存在时，AI 可引用报告内容回答用户问题。当缺失时，AI 在被问及报告时建议用户前往报告页面：`"您可以前往报告页面查看详细分析报告。"`（对应 `navigate` action → `/reports/latest`）。
> 3. **社区上下文**（CF-F4F3-01）：当 `community_summary` 存在时，AI 可引用社区数据回答用户关于**个人已发布策略表现**的问题。当缺失时，AI 在被问及社区时建议用户前往社区页面：`"您可以前往策略工坊浏览和管理社区策略。"`（对应 `navigate` action → `/community`）。**社区全局数据边界**（QS-F4F3-03）：`community_summary` 仅包含用户个人社区活动数据（已发布策略数/克隆数/评分），**不含**全局排行榜或热门策略信息。当用户询问"社区热门策略"/"排行榜"等全局话题时，AI 应回复 `"排行榜和热门策略请前往策略工坊查看。"` 并附 `navigate` action → `/community`。v3 不在 ChatContext 引入全局排行数据（token 成本过高，排行榜 entry 可达数十条）。
> 4. **上下文缺失通用规则**：对于所有可选字段（见 §8.1.1 MVD 表），缺失时 AI 不主动提及该领域，仅在用户明确询问时告知数据暂时不可用。
> 5. **意图分类与域路由**（CC-11）：`chat.respond` 系统提示词须包含意图分类指令，将用户消息路由到 5 个业务域（D1-D5），详见 [CC-11 §4](cc-chat-intent-routing.md)。
> 6. **风险评估**（CC-12）：D1 域（策略/战术/任务）输出须附带 RiskEvaluation 风险评估区块，详见 [CC-12 §4](cc-chat-risk-evaluation.md)。
> 7. **结构化输出**（CC-13）：各域输出须遵循域特定 Markdown 结构化格式与按钮协议，详见 [CC-13](cc-chat-structured-output.md)。
> 8. **用户记忆**（CC-17）：当 `user_memory_summary` 存在时，AI 应参考用户记忆画像（情绪模式、行为偏好、风险偏差）个性化回复。当缺失时（新用户/冷启动），按默认用户画像处理，不主动提及记忆功能。有记忆时 conversation_history 动态调整为 4 轮（释放 ~150 tokens），详见 [CC-17 §6](cc-user-memory-rag.md)。

**上下文组装时序：**

```
用户发送消息
    │
    ▼
Chat BFF 接收
    │
    ├─ 读取 conversation_history（DB 直接查询）
    │
    ├─ 并行查询（Promise.allSettled，2s 超时）：
    │   ├─ M-02: getProfile → user_profile
    │   ├─ M-03: getActiveStrategies(user_id) → active_strategy_summary
    │   ├─ M-04: getDailyTasks(user_id, today) → today_tasks_summary
    │   ├─ M-05: listPortfolios(user_id) → 各 portfolio getPortfolioSummary → portfolio_summary
    │   ├─ M-05: countPendingApprovals(user_id) → pending_approvals_count
    │   ├─ M-06: getLatestSnapshot() → market_summary
    │   └─ M-10: getMyPublished(user_id) → community_summary  (CF-F4F3-06)
    │
    ├─ 组装 ChatContext（失败项省略）
    │
    ├─ 构建 AIRequest { use_case: "chat.respond", context: ChatContext }
    │
    └─ 调用 AI Orchestration stream() → SSE 透传给前端
```

> **多 Portfolio 聚合**（IA-04）：`getPortfolioSummary` 需要 `portfolio_id`。BFF 先调用 `listPortfolios(user_id)` 获取所有 active Portfolio，再逐个查询 `getPortfolioSummary(portfolio_id)`，最后在 BFF 内聚合为文字摘要填入 `portfolio_summary` 字段。与 Reporting Module 的多 Portfolio 聚合（CC-07 §3.1）同一模式。
>
> **会话约束**（见 M-01 §25.2）：`conversation_history` 从 `chat_messages` 表查询最近 5 轮（~10 条消息）。会话生命周期：30 天 TTL、200 条消息上限、单用户同时仅允许 1 个 streaming 请求（60s TTL，见 M-01 §25.2）。

#### 8.1.1 Chat Context MVD（最小可行数据集）

上下文数据源分为 **必需** 和 **可选** 两类。必需数据源缺失将导致 AI 回复质量显著下降，因此需要更积极的获取策略。

| # | 数据源 | ChatContext 字段 | 分类 | 超时 | 缺失时降级策略 |
|---|--------|-----------------|------|------|----------------|
| 1 | conversation_history | `conversation_history` | **必需** | N/A (本地 DB) | 空数组（首次对话，可接受） |
| 2 | user_profile | `user_profile` | **必需** | 2s | 使用默认 profile (moderate/medium)，AI 回复附加 "请完善个人资料以获得更精准建议" |
| 3 | active_strategy | `active_strategy_summary` | 可选 | 2s | 省略；AI 可在无策略上下文时回答 |
| 4 | today_tasks | `today_tasks_summary` | 可选 | 2s | 省略；AI 不主动提及任务 |
| 5 | portfolio_summary | `portfolio_summary` | 可选 | 3s | 省略；AI 在被问及持仓时提示 "无法获取当前持仓数据" |
| 6 | pending_approvals | `pending_approvals_count` | 可选 | 2s | 省略；默认 0 |
| 7 | market_summary | `market_summary` | 可选 | 2s | 省略；AI 在被问及市场时提示 "市场数据暂时不可用" |
| 8 | market_stale | `market_stale` | 可选 | 同 #7（同一查询） | `false`；仅当 #7 成功且 `data_age_minutes > 240` 时设为 `true`；#7 失败则省略（无数据则无 stale 概念） |
| 9 | market_data_age_minutes | `market_data_age_minutes` | 可选 | 同 #7 | 省略；仅当 #7 成功时从 `getLatestSnapshot` 返回值直传 |
| 10 | latest_report_summary | `latest_report_summary` | 可选 | 2s | 省略；AI 在被问及报告时提示 "无法获取报告数据，请前往报告页面查看" |
| 11 | community_summary | `community_summary` | 可选 | 2s | 省略；AI 在被问及社区时建议前往策略工坊（CF-F4F3-01） |

> **portfolio_summary 超时延长至 3s**：因为需要 `listPortfolios` → N × `getPortfolioSummary` 串行+并行链式调用（见上方 IA-04 说明），2s 对于多 Portfolio 用户过于紧张。此超时独立于其他数据源。
>
> **#8/#9 与 #7 共享查询（QS-F2F3-01）**：`market_stale` 和 `market_data_age_minutes` 不产生额外查询，从 #7 `getLatestSnapshot` 的返回值中提取。因此超时和失败处理与 #7 联动：#7 失败则 #8/#9 均省略。
>
> **#11 community_summary BFF 摘要逻辑（QS-F4F3-01）**：`getMyPublished(user_id)` 返回 `PublishedStrategy[]`（仅作者自己的发布，通常 < 10 条）。BFF 在本地聚合为文字摘要：`"已发布 {count} 个策略，总计被克隆 {sum_clone_count} 次，平均评分 {avg_rating_avg}"`. 查询性能受 M-10 §12 `browseStrategies < 200ms p95` 约束覆盖（`getMyPublished` 为 `browseStrategies` 按 author_id 过滤的子集，性能更优）。2s 超时充裕。
>
> **MVD 判定**：只要 `conversation_history` 可获取，即满足 MVD，AI 调用可继续。`user_profile` 缺失时使用默认值而非省略，确保 AI 至少有用户风格参考。

#### 8.1.2 对话上下文窗口策略

v3 初期采用 **固定 5 轮 + Token 预算感知** 的混合策略：

| 条件 | conversation_history 长度 | 说明 |
|------|--------------------------|------|
| 默认 | 最近 5 轮（~10 条消息） | 覆盖短期对话上下文 |
| 用户 token 已用 > 80% (soft limit) | 最近 3 轮（~6 条消息） | 减少 input tokens，延缓触及 hard limit |
| 投资上下文丰富（strategy + portfolio + tasks 均可用） | 最近 4 轮（~8 条消息） | 投资上下文已占用较多 tokens，适当缩减历史 |

> **设计决策**：v3 不实现复杂的 semantic compression 或 summarization。固定窗口足以覆盖绝大多数单轮问答和短期多轮交互场景。对话清除（DELETE /api/chat/history）即可重置上下文。M2+ 阶段可考虑会话摘要机制。
>
> **实现约束**：Chat BFF 在组装 `conversation_history` 时，先查询 token 使用率（M-08 `getRemainingBudget`），根据上表决定查询条数。此查询可缓存 1min（token 预算变化不频繁）。

### 8.2 ChatResponse Schema（AI 输出）

```typescript
// chat.respond 的 output schema
interface ChatResponse {
  message: string;            // AI 回复的文字内容（Markdown）
  actions?: ChatAction[];     // 可操作建议列表（0-3 个）
  suggested_prompts?: string[]; // AI 生成的后续问题建议（0-3 个），用于 Chat UI 快捷入口（见 M-01 §25.3.1）
}

interface ChatAction {
  action_type: 'task_modify' | 'trade_propose' | 'strategy_revise' | 'goal_create' | 'strategy_generate' | 'navigate';
  label: string;              // 按钮显示文字
  description: string;        // 操作说明
  requires_confirmation: boolean;
  severity: 'info' | 'warning' | 'critical';
  payload: TaskModifyPayload | TradePayload | RevisePayload | GoalCreatePayload | StrategyGeneratePayload | NavigatePayload;
}

// Payload 类型
interface TaskModifyPayload {
  daily_task_id: string;
  changes: Record<string, unknown>;
}

interface TradePayload {
  portfolio_id: string;         // 目标 Portfolio（用户仅 1 个时 BFF 可自动填充）
  symbol: string;
  side: 'buy' | 'sell';        // BFF 映射为 M-05 proposeExecution.intent_type
  quantity: number;
  reason: string;              // BFF 映射为 M-05 proposeExecution.rationale
}

interface RevisePayload {
  strategy_id: string;
  change_reason: string;        // 修订原因，BFF 映射为 M-03 reviseStrategy.change_reason
  user_adjustments?: Record<string, unknown>; // 可选的用户调整参数，BFF 直传
}

interface GoalCreatePayload {
  title: string;                // 目标标题
  description: string;          // 目标描述
  target_return?: number;       // 目标收益率
  investment_horizon: 'short' | 'medium' | 'long';
  risk_tolerance: 'conservative' | 'moderate' | 'aggressive';
  priority?: 'high' | 'medium' | 'low'; // AI 可选指定；BFF 缺省填 'medium'
}

interface StrategyGeneratePayload {
  goal_id: string;              // 目标 ID（用户确认创建目标后获得，或已有目标）
}

interface NavigatePayload {
  path: string;               // e.g. "/portfolio", "/reports/latest"
}
```

> **ChatAction Payload → Module Command 映射**（BFF 负责转换）：
>
> | Payload 字段 | 目标 Module Command | 映射规则 |
> |---|---|---|
> | `TradePayload.side` | `proposeExecution.intent_type` | `'buy'` → `'buy'`, `'sell'` → `'sell'`（1:1 映射，字段重命名） |
> | `TradePayload.reason` | `proposeExecution.rationale` | 字段重命名 |
> | `TradePayload.portfolio_id` | `proposeExecution.portfolio_id` | 直传；若用户仅 1 个 Portfolio 且 AI 未指定，BFF 自动填充 |
> | `TaskModifyPayload.{ daily_task_id, changes }` | `patchDailyPlan.{ operations: PatchOp[] }` | BFF 将 `changes` 对象展开为 `PatchOp[]` 数组（每个 key-value 转为一个 `{ op: "replace", path, value }` 操作） |
> | `RevisePayload.change_reason` | `reviseStrategy.change_reason` | 直传 |
> | `RevisePayload.user_adjustments` | `reviseStrategy.user_adjustments` | 直传（可选） |
> | `RevisePayload.strategy_id` | `reviseStrategy.strategy_id` | 直传 |
> | `GoalCreatePayload.*` | `createGoal.*` | 直传至 M-03 createGoal；`priority` 缺省时 BFF 填 `'medium'`；`requires_confirmation` 必须为 `true`（用户许可后才创建） |
> | `StrategyGeneratePayload.goal_id` | `generateStrategy.goal_id` | 直传至 M-03 generateStrategy |
>
> **社区操作排除说明（CF-F4F3-03）**：v3 不通过 ChatAction 触发 Community 写操作（publish / clone / review），原因：
> 1. **发布**需要用户填写 title / description / tags，涉及多字段输入，非 AI 可代决；
> 2. **克隆**需要用户选择 goal_id（目标 Goal 下不能有 active strategy），涉及用户主动选择与校验；
> 3. **评分/评价**是用户主观行为，AI 代为评分不合理。
>
> AI 可通过 `navigate` action 引导用户到 `/community` 或 `/community/:id` 页面完成操作。M4+ 可评估是否引入 `community_clone` action（AI 推荐策略 + 用户确认克隆到指定 goal）。

### 8.3 Streaming 中的 Action 传输

Chat 使用 SSE streaming，文字内容逐 chunk 发送，actions 在流结束时作为独立 event 发送：

```
event: chunk
data: {"type": "text", "content": "Your portfolio has grown..."}

event: chunk
data: {"type": "text", "content": "I suggest rebalancing."}

event: action
data: {"action_type": "trade_propose", "label": "Buy SPY x5", ...}

event: done
data: {"message_id": "...", "ai_run_id": "...", "valid": true}
```

> **校验规则**：stream 完成后拼接所有 text chunk 为 `message` + 收集所有 action event，整体校验 ChatResponse schema。校验失败时 `valid: false`，但已传输的文字内容仍然保留显示（降级处理）。

### 8.4 ChatAction 验证链

AI 输出的 ChatAction（特别是 `trade_propose`）可能包含不合理的参数。Chat BFF 在将 action 传给前端前，必须执行 **三层验证**：

```
AI 输出 ChatAction
    │
    ▼
Layer 1: Schema 验证（AI Orchestrator 负责）
    │  ├─ ChatResponse 整体 schema 校验
    │  ├─ action_type 枚举值合法性
    │  ├─ payload 类型与 action_type 匹配
    │  └─ 失败 → 丢弃该 action，保留 message
    │
    ▼
Layer 2: 引用完整性验证（Chat BFF 负责）
    │  ├─ trade_propose: portfolio_id 存在 → M-05 getPortfolio(id) 验证
    │  ├─ trade_propose: symbol 合法 → M-06 validateSymbol(symbol) 验证
    │  ├─ task_modify: daily_task_id 存在 → M-04 getDailyTask(id) 验证
    │  ├─ strategy_revise: strategy_id 存在且 status ≠ archived → M-03 getStrategy(id) 验证
    │  ├─ goal_create: 无需引用验证（创建新资源）
    │  ├─ strategy_generate: goal_id 存在且属于当前用户 → M-03 getGoal(id) 验证
    │  ├─ navigate: path 在允许的路由白名单内（见下方白名单定义）
    │  └─ 失败 → 丢弃该 action + 向前端发送 warning event
    │
    │  **navigate 路由白名单（D-06）：**
    │  ├─ `/dashboard`           — 仪表盘首页
    │  ├─ `/portfolio`           — 投资组合
    │  ├─ `/portfolio/smartdock` — SmartDock 审批列表
    │  ├─ `/strategies`          — 策略列表 / Strategy Workspace
    │  ├─ `/strategies/:id`      — 策略详情（:id 为动态参数，需额外验证 strategy_id 存在）
    │  ├─ `/tasks`               — 任务列表
    │  ├─ `/tasks/today`         — 今日任务
    │  ├─ `/reports`             — 报告列表
    │  ├─ `/reports/latest`      — 最新报告
    │  ├─ `/goals`               — 目标列表
    │  ├─ `/settings`            — 用户设置
    │  ├─ `/community`           — 社区（策略工坊）
    │  └─ `/community/:id`      — 社区策略详情（:id 为 published_strategy_id；CF-F4F3-02：无需验证 owner，社区内容对已认证用户公开，仅验证 published_strategy_id 存在且 status=active）
    │  注：路径匹配采用前缀 + 参数模式（如 `/strategies/:id`），
    │  BFF 对含动态参数的路径额外验证资源归属（owner = current_user），
    │  **例外**：`/community/:id` 为公开资源，验证 published_strategy_id 存在即可（CF-F4F3-02）。
    │  新增页面路由时须同步更新此白名单。
    │
    ▼
Layer 3: 业务合理性验证（Chat BFF 负责）
    │  ├─ trade_propose.quantity > 0 且 < 配置上限 (e.g., 10,000 股)
    │  ├─ trade_propose.side 与当前持仓逻辑一致
    │  │   （sell 时须持有该 symbol，BFF 查 M-05 getPositions）
    │  ├─ 单次 ChatResponse 中 trade_propose 不超过 3 个（防止 AI 过度建议）
    │  ├─ strategy_revise: change_reason 非空且长度 ≤ 500 字符
    │  ├─ goal_create: requires_confirmation 必须为 true（BFF 强制覆盖为 true）
    │  ├─ goal_create: investment_horizon + risk_tolerance + priority（如提供）枚举值合法
    │  ├─ strategy_generate: 目标 goal 当前无 active Strategy（否则提示用户先 pause/archive）
    │  │   （BFF 查 M-03 getActiveStrategies → 检查 goal_id 关联策略状态）
    │  └─ 失败 → 丢弃该 action + 日志记录 + warning event
    │
    ▼
通过所有验证 → BFF 分配 action_id → 传给前端
```

> **设计决策**：验证失败时 **丢弃 action 而非阻断整个响应**。用户仍收到 AI 的文字回复，只是不显示不合理的 ActionCard。BFF 应记录被丢弃的 action 详情到日志（用于 AI 输出质量分析）。

### 8.5 新增 ChatAction 类型扩展清单

当需要新增一种 ChatAction 类型时，需按以下清单逐步完成：

| Step | 修改位置 | 操作 | 说明 |
|------|---------|------|------|
| 1 | CC-05 §8.2 | 新增 `action_type` 枚举值 + Payload interface | 定义数据结构 |
| 2 | CC-05 §8.2 | 新增 Payload → Module Command 映射行 | 定义 BFF 转换规则 |
| 3 | CC-05 §8.4 | 在 Layer 2/3 添加新类型的验证规则 | 确保引用完整性 + 业务合理性 |
| 4 | M-01 §25.5 | 新增 action_type → 模块 API 映射行 | 前端确认后的调用目标 |
| 5 | M-01 §22.2 | 新增 Chat Action 场景行 | 定义 UI 交互模式 |
| 6 | M-08 §14 | 确认 streaming 错误处理覆盖新类型 | 确保降级行为正确 |
| 7 | `chat.respond` PromptSpec | 更新 output schema + system prompt | 告知 AI 可生成新类型 |
| 8 | QAR §QA-08-M | 确认 `chat.action.execution_rate` 指标覆盖新类型 | 可观测性 |
| 9 | Test cases | 新增 ChatAction 验证测试用例 | 覆盖 schema + 引用 + 业务验证 |
| 10 | GLOSSARY | 如有新术语则补充 | 术语一致性 |

> **扩展记录**：`goal_create` 和 `strategy_generate` 两种新类型已按 Step 1-5 完成设计文档更新（CC-05 §8.2/§8.4, M-01 §25.5/§22.2, CC-03 §4.2）。Step 6-10 属于实现阶段，需在开发时逐步完成。

---

## 9. Prompt Registry 规范（MOD-110）

> Prompt Registry 是 AI Orchestration 的核心依赖。本节将其从 M-08 隐式耦合中解耦为独立定义的子系统。

### 9.1 PromptSpec 生命周期

```
draft → active → deprecated → archived

draft:       开发中，仅测试环境可用
active:      生产可用，AI Orchestrator 默认选择 latest active
deprecated:  标记弃用，仍可使用但发出 warning 日志
archived:    不可使用，仅保留历史记录
```

### 9.2 PromptSpec 版本策略

| 规则 | 说明 |
|------|------|
| 向后兼容 | 修改 prompt 内容但 output schema 不变 → 新增 minor version（如 1.0 → 1.1） |
| 破坏性变更 | output schema 变更 → 新增 major version（如 1.x → 2.0），旧版标记 deprecated |
| 双版本并行 | 破坏性变更时，旧版保留 ≥ 1 个发布周期供回退 |
| 回退机制 | AI Orchestrator 在 PromptSpec 加载失败时自动回退到上一个 active 版本 |

### 9.3 存储与部署

| 层面 | 实现 |
|------|------|
| 存储 | 数据库 `prompt_specs` 表（M-08 canonical object） |
| 缓存 | L1 内存缓存（TTL: 5min），无需跨实例同步（最终一致可接受） |
| 部署 | 通过 seed migration 或管理 API 更新，无需代码部署 |
| 访问 | 仅 M-08 AI Orchestrator 直接读取；其他模块通过 `generate(use_case)` 间接使用 |

### 9.4 Prompt 变更治理

新增或修改 PromptSpec 须完成：

1. ✅ 更新 `prompt_specs` 表（via migration 或 admin API）
2. ✅ 运行 eval dataset 验证（M-08 §13 评估数据集）
3. ✅ eval 通过率 ≥ 阈值（standard: 80%, security: 100%）
4. ✅ 如 output schema 变更 → 更新 `packages/contracts/schemas/ai-output/` JSON Schema
5. ✅ 通知消费模块 owner review（via PR review）
