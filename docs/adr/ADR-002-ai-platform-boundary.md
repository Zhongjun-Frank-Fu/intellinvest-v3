# ADR-002: AI Platform Boundary

| 字段     | 值                              |
| -------- | ------------------------------- |
| 状态     | Proposed                        |
| 日期     | 2026-03-11                      |
| 决策人   | Tech Lead / AI Lead             |
| 关联     | PROJECT_CHARTER_v3.md §10       |

---

## 1. 背景

v2 的 AI 集成存在三个核心问题：

1. **Provider 未抽象** — 业务代码直接调用 OpenAI SDK，更换 provider 需改动大量业务逻辑
2. **Prompt I/O 未结构化** — prompt 散落在代码各处，输入输出没有统一 JSON schema
3. **不可追溯** — AI 调用缺乏 trace、版本化、评估机制

v3 必须将 AI 从"散落的 SDK 调用"升级为"独立的平台能力"。

---

## 2. 决策

将 AI 能力封装为独立的 **AI Orchestration Module**（代码位于 `packages/ai`），包含以下子系统：

### 2.1 架构分层

```
┌─────────────────────────────────────────────────┐
│              Business Modules                    │
│  (Strategy / Task / Report / Chat / Market)      │
│                                                  │
│  只调用 AI Orchestrator 的 typed interface       │
│  不直接依赖任何 LLM SDK                          │
└──────────────────────┬──────────────────────────┘
                       │ AIRequest envelope
                       ▼
┌─────────────────────────────────────────────────┐
│            AI Orchestration Module               │
│                                                  │
│  ┌──────────────┐  ┌─────────────────────────┐  │
│  │ Prompt       │  │ Schema                  │  │
│  │ Registry     │  │ Validator / Parser      │  │
│  │              │  │                         │  │
│  │ - versioned  │  │ - request validation    │  │
│  │ - named      │  │ - response validation   │  │
│  │ - testable   │  │ - fallback handling     │  │
│  │ - rollback   │  │ - typed parser          │  │
│  └──────┬───────┘  └────────────┬────────────┘  │
│         │                       │                │
│  ┌──────▼───────────────────────▼────────────┐  │
│  │           Orchestrator Core               │  │
│  │                                           │  │
│  │  - use case routing                       │  │
│  │  - context assembly                       │  │
│  │  - retry / circuit breaker                │  │
│  │  - streaming support                      │  │
│  │  - trace recording (AIRun)                │  │
│  └──────────────────┬────────────────────────┘  │
│                     │                            │
│  ┌──────────────────▼────────────────────────┐  │
│  │         Provider Adapter Layer            │  │
│  │                                           │  │
│  │  ┌──────────┐ ┌──────────┐ ┌───────────┐ │  │
│  │  │ OpenAI   │ │ Anthropic│ │ Future    │ │  │
│  │  │ Adapter  │ │ Adapter  │ │ Adapter   │ │  │
│  │  └──────────┘ └──────────┘ └───────────┘ │  │
│  └───────────────────────────────────────────┘  │
└─────────────────────────────────────────────────┘
```

### 2.2 核心组件

| 组件                 | 职责                                                     | 位置                   |
| -------------------- | -------------------------------------------------------- | ---------------------- |
| **Prompt Registry**  | 集中管理所有 prompt 模板，版本化、命名化                 | packages/ai/prompts/   |
| **Schema Registry**  | 定义所有 AI I/O 的 JSON Schema                           | packages/contracts/ai/ |
| **Provider Adapter** | 将特定 LLM API 适配为统一接口                            | packages/ai/providers/ |
| **Orchestrator**     | 接收 typed request → 选择 prompt → 调用 provider → 校验响应 → 返回 typed result | packages/ai/core/      |
| **Trace Recorder**   | 记录每次 AI 调用的完整信息（AIRun entity）               | packages/ai/trace/     |
| **Evaluator**        | prompt 质量评估钩子（开发/CI 时运行）                    | packages/ai/eval/      |

---

## 3. Prompt Registry 设计

### 3.1 Prompt 定义格式

每个 prompt 以 TypeScript 文件形式定义，导出 `PromptSpec` 对象：

> **实现说明（v0.2）**: 原设计建议 `.md` + `meta.json` 分离存储，但实际实现采用单一 `.ts` 文件形式。
> 理由：(1) TypeScript 提供类型安全和编译期检查；(2) 模板变量直接嵌入，避免运行时文件加载；(3) PromptRegistry 支持版本追踪和回滚。
> 未来可考虑迁移到 DB-backed PromptVersion（M-12 Admin 模块已支持）。

```
packages/ai/src/prompts/
├── types.ts                # PromptSpec 接口定义
├── registry.ts             # 版本感知的 PromptRegistry
├── chat-respond.ts         # id: 'chat-respond', version: '1.3.0'
├── strategy-generate.ts    # id: 'strategy-generate', version: '1.1.0'
├── strategy-evaluate.ts    # id: 'strategy-evaluate', version: '1.0.0'
├── goal-setup.ts           # id: 'goal-setup', version: '1.0.0'
├── task-generate.ts        # id: 'task-generate', version: '1.0.0'
├── report-generate.ts      # id: 'report-generate', version: '1.0.0'
└── ... (17+ prompt specs)
```

### 3.2 meta.json 结构

```jsonc
{
  "prompt_id": "strategy-generate",
  "version": "1.2.0",
  "use_case": "strategy.generate",
  "description": "Generate investment strategy from user goal and market context",
  "model_preference": ["claude-sonnet-4-6", "gpt-4o"],
  "temperature": 0.3,
  "max_tokens": 4000,
  "input_schema": "$ref:strategy-generate-request.schema.json",
  "output_schema": "$ref:strategy-generate-response.schema.json",
  "fallback_schema": "$ref:strategy-generate-fallback.schema.json",
  "created_at": "2026-03-11",
  "changelog": [
    { "version": "1.2.0", "date": "2026-03-11", "change": "Added market regime context" },
    { "version": "1.1.0", "date": "2026-03-01", "change": "Added risk constraints" },
    { "version": "1.0.0", "date": "2026-02-15", "change": "Initial version" }
  ]
}
```

---

## 4. AI I/O Contract

### 4.1 Request Envelope（业务模块 → AI Orchestrator）

```typescript
interface AIRequest {
  use_case: string;                 // e.g. "strategy.generate"
  user_context: UserContextSlice;   // 用户偏好、风险等级
  portfolio_context?: PortfolioContextSlice;
  market_context?: MarketContextSlice;
  constraints?: Record<string, unknown>;
  expected_schema: string;          // 期望的输出 schema 引用
  trace_meta: {
    trace_id: string;               // 请求级别的唯一追踪 ID
    parent_span_id?: string;        // 上游操作的 span ID
  };
}
```

### 4.2 Response Envelope（AI Orchestrator → 业务模块）

```typescript
interface AIResponse<T> {
  output: T;                        // typed per use case
  rationale_summary: string;        // AI 的简要推理说明
  warnings: string[];               // 风险提示
  confidence: number;               // 0-1 置信度
  recommended_actions: Action[];    // 建议的后续动作
  schema_version: string;
  trace_meta: {
    trace_id: string;
    model_id: string;               // 实际使用的模型
    prompt_version: string;         // 实际使用的 prompt 版本
    latency_ms: number;
    token_usage: { input: number; output: number };
  };
}
```

### 4.3 Error Envelope

```typescript
interface AIError {
  error_code: string;               // E5xxx
  error_message: string;
  use_case: string;
  fallback_used: boolean;           // 是否已使用 fallback
  fallback_output?: unknown;        // fallback 输出（如果有）
  trace_meta: TraceMeta;
}
```

---

## 5. Provider Adapter 接口

```typescript
interface AIProvider {
  readonly providerId: string;      // "openai" | "anthropic" | ...

  generate(params: ProviderRequest): Promise<ProviderResponse>;

  stream(params: ProviderRequest): AsyncIterable<ProviderChunk>;

  isAvailable(): Promise<boolean>;
}
```

新增 provider 只需实现此接口并在配置中注册，**不需要修改任何业务模块代码**。

---

## 6. Validation & Fallback 流程

```
AIRequest
  │
  ▼
┌──────────────────┐     ❌ invalid
│ Validate request │────────────> Return AIError (E2xxx)
│ against schema   │
└────────┬─────────┘
         │ ✅ valid
         ▼
┌──────────────────┐     ❌ provider error
│ Call provider    │────────────> Retry (max 2) ──> Fallback provider ──> AIError (E4xxx)
│ via adapter      │
└────────┬─────────┘
         │ raw response
         ▼
┌──────────────────┐     ❌ parse failure
│ Parse JSON       │────────────> Attempt repair ──> Fallback schema ──> AIError (E5xxx)
└────────┬─────────┘
         │ parsed JSON
         ▼
┌──────────────────┐     ❌ schema mismatch
│ Validate against │────────────> Fallback schema ──> AIError (E5xxx)
│ output schema    │
└────────┬─────────┘
         │ ✅ valid
         ▼
┌──────────────────┐
│ Record AIRun     │
│ (trace data)     │
└────────┬─────────┘
         │
         ▼
  Return AIResponse<T>
```

---

## 7. Trace & Observability

每次 AI 调用产生一条 `AIRun` 记录：

| 字段             | 类型     | 说明                       |
| ---------------- | -------- | -------------------------- |
| run_id           | UUID     | 本次运行唯一 ID            |
| trace_id         | UUID     | 请求链路追踪 ID            |
| use_case         | string   | AI use case 名称           |
| prompt_id        | string   | 使用的 prompt ID           |
| prompt_version   | string   | 使用的 prompt 版本         |
| provider_id      | string   | 使用的 provider            |
| model_id         | string   | 使用的模型                 |
| input_hash       | string   | 输入内容的 hash（不存原文）|
| output_valid     | boolean  | 输出是否通过 schema 校验   |
| fallback_used    | boolean  | 是否使用了 fallback        |
| latency_ms       | number   | 总延迟                     |
| token_input      | number   | 输入 token 数              |
| token_output     | number   | 输出 token 数              |
| error            | string?  | 错误信息（如果有）         |
| created_at       | ISO8601  | 时间戳                     |

---

## 8. 考虑过的替代方案

### 8.1 继续直接调用 SDK

- **排除理由**：provider 绑定、prompt 散落、无 schema 校验、不可追溯

### 8.2 使用 LangChain / LlamaIndex

- **排除理由**：抽象层过重，依赖链过长；我们只需要轻量级编排，不需要复杂 chain / agent / RAG 框架

### 8.3 使用 AI Gateway SaaS（如 Portkey, Helicone）

- **排除理由**：增加外部依赖；对 prompt registry 和 schema validation 的控制力不够；可作为 observability 补充但不应成为核心依赖

---

## 9. 迁移路径（v2 → v3）

| 步骤 | 动作                                       |
| ---- | ------------------------------------------ |
| 1    | 将 v2 所有 prompt 文本提取到 Prompt Registry |
| 2    | 为每个 AI use case 定义 input/output schema |
| 3    | 实现 OpenAI provider adapter               |
| 4    | 替换业务代码中的直接 SDK 调用为 Orchestrator 调用 |
| 5    | 添加 AIRun trace 记录                      |
| 6    | 实现 fallback 链路                         |
| 7    | 添加 prompt 评估钩子（CI 阶段）           |

---

## 10. 业务模块 AI 独立性（MOD-207）

业务模块必须与特定 AI 模型行为解耦，确保 provider/model 切换不影响业务逻辑：

| 规则 | 说明 | 违规示例 |
|------|------|---------|
| **不依赖模型特定格式** | 业务模块消费 typed `AIResponse<T>`，不解析 raw model output | `response.choices[0].message.content`（OpenAI 特定） |
| **不依赖模型能力假设** | 业务逻辑不假设模型能处理特定 token 长度或语言 | `if (model === 'gpt-4') { maxContext = 128k }` |
| **Schema 驱动 fallback** | 模型输出不符合 schema 时，使用 fallback schema 而非模型特定修复 | `if (provider === 'anthropic') { fixJsonBlock(...) }` |
| **Prompt 不含 provider 指令** | system prompt 不包含 "You are ChatGPT" 等 provider 特定指令 | prompt 中引用特定模型名称 |
| **Token 计算抽象** | Token 计数通过 M-08 统一接口获取，不直接调用 `tiktoken` | 业务模块直接依赖 `tiktoken` |

**验证方式**：
- CI 检查：`apps/api/modules/` 中不得 import `openai`、`@anthropic-ai/sdk` 等 provider SDK
- Eval 验证：每个 use_case 的 eval dataset 应在至少 2 个 provider 上通过（见 M-08 §13）

---

## 11. 后续 ADR

- ADR-006: Prompt 评估与质量保障机制
- ADR-007: AI 流式响应（streaming）架构
- ADR-008: AI 成本控制与 token 预算
