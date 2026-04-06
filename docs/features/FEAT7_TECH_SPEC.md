# FEAT-7: Chat→Strategy 连通 — Tech Spec

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 1.0.0 |
| 日期 | 2026-03-20 |
| 关联 | [FEAT7_SPRINT_PLAN](FEAT7_SPRINT_PLAN.md) · [STRATEGY_CHAT_WORKFLOW](STRATEGY_CHAT_WORKFLOW.md) · [CC-20](../cc/cc-chat-strategy-command.md) · [TECH_SPEC_v3 §14](../project/TECH_SPEC_v3.md) · [CLAUDE.md](../CLAUDE.md) |

---

## 1. 概述

本文档定义 FEAT-7（Chat→Strategy 连通）的技术实现细节，包括新增文件、修改文件、数据结构、API 契约、AI Prompt 工程和前端渲染逻辑。

---

## 2. 新增文件

| 文件 | 包 | 用途 |
|------|-----|------|
| `packages/ai/src/prompts/strategy-setup.ts` | @intellinvest/ai | PromptSpec: NL→结构化参数 |
| `packages/contracts/schemas/ai/strategy-setup-response.schema.json` | @intellinvest/contracts | AJV 输出校验 |
| `apps/api/src/modules/chat/strategy-handler.ts` | apps/api | 策略生成 handler |
| `apps/api/src/__tests__/chat-strategy.test.ts` | apps/api | 集成测试 |

## 3. 修改文件

| 文件 | 改动范围 |
|------|----------|
| `packages/ai/src/prompts/registry.ts` | 新增 `strategy.setup` 注册 |
| `packages/ai/src/prompts/chat-respond.ts` | system_prompt 新增 Command Detection 章节 |
| `apps/api/src/modules/chat/routes.ts` | POST /v3/chat 新增命令分发分支 |
| `apps/web/src/lib/chat-cards.ts` | 新增 2 个卡片渲染器 |
| `apps/web/src/islands/ChatPanel.tsx` | action 执行 + _setup_state 回传 + progress |
| `apps/web/src/lib/chat-intents.ts` | generate-strategy 中文关键词扩展 |

---

## 4. PromptSpec: strategy-setup

### 4.1 规格

```typescript
// packages/ai/src/prompts/strategy-setup.ts
import type { PromptSpec } from '../types.js';

export const strategySetupSpec: PromptSpec = {
  id: 'strategy-setup',
  version: '1.0.0',
  use_case: 'strategy.setup',
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 1024,
  temperature: 0.1,
  output_schema_ref: 'ai/strategy-setup-response.schema.json',

  system_prompt: `You are IntelliInvest's strategy setup assistant.
Your job is to extract structured investment parameters from natural language.

## Parameters (9 fields)

| # | Field | Type | Required | Default |
|---|-------|------|----------|---------|
| 1 | goal_title | string | YES | - |
| 2 | target_amount | string | no | null |
| 3 | target_date | string (YYYY-MM-DD) | no | null |
| 4 | risk_tolerance | enum | YES | - |
| 5 | investment_horizon | enum | no | "medium" |
| 6 | monthly_budget | string | no | null |
| 7 | experience_level | enum | no | "intermediate" |
| 8 | preferred_assets | string[] | no | null |
| 9 | existing_goal_name | string | no | null |

## Enum Mappings

risk_tolerance:
  保守/conservative/low risk/稳健 → "conservative"
  中等/moderate/balanced/中风险 → "moderate"
  激进/aggressive/high risk/高风险 → "aggressive"

investment_horizon:
  <2年/short term → "short"
  2-7年/medium term → "medium"
  >7年/long term → "long"

experience_level:
  新手/beginner → "beginner"
  有经验/intermediate → "intermediate"
  资深/advanced → "advanced"

## Amount Parsing

Chinese: 万=10000, 百万=1000000, 亿=100000000
English: K=1000, M=1000000
Currency: strip $ ¥ symbols, output raw number string

## Date Parsing

"5年后" = today + 5 years → YYYY-MM-DD
"明年底" = next year Dec 31
"2030" = "2030-01-01"
Relative dates calculated from today.

## Readiness Rules

ready = true WHEN goal_title AND risk_tolerance are both present
confidence: 0.5 (minimum) → 1.0 (all 9 fields present)
clarification_question: concise, in user's language (Chinese/English)

## Output Format

Raw JSON only. No markdown. No explanation.`,

  user_template: `Extract strategy parameters from:

Message: {{user_message}}
Previous context: {{conversation_context}}
User's existing goals: {{existing_goals}}

Output the extraction result as JSON.`,
};
```

### 4.2 设计决策

| 决策 | 选择 | 理由 |
|------|------|------|
| temperature | 0.1 | 结构化提取需要确定性输出 |
| max_tokens | 1024 | JSON 输出不需要长响应 |
| 独立 PromptSpec | 是 | 不混入 chat.respond（已 ~4K tokens system prompt） |
| model | claude-sonnet-4-6 | 平衡速度和准确性（参数提取不需要 Opus） |

---

## 5. JSON Schema

```jsonc
// packages/contracts/schemas/ai/strategy-setup-response.schema.json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "ai/strategy-setup-response.schema.json",
  "title": "StrategySetupResponse",
  "description": "AI output for strategy parameter extraction from natural language",
  "type": "object",
  "required": ["ready", "parameters", "missing", "confidence"],
  "additionalProperties": false,
  "properties": {
    "ready": {
      "type": "boolean",
      "description": "True when minimum required parameters (goal_title + risk_tolerance) are present"
    },
    "parameters": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "goal_title":         { "type": ["string", "null"] },
        "target_amount":      { "type": ["string", "null"], "description": "Raw numeric string" },
        "target_date":        { "type": ["string", "null"], "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
        "risk_tolerance":     { "enum": ["conservative", "moderate", "aggressive", null] },
        "investment_horizon": { "enum": ["short", "medium", "long", null] },
        "monthly_budget":     { "type": ["string", "null"] },
        "experience_level":   { "enum": ["beginner", "intermediate", "advanced", null] },
        "preferred_assets":   {
          "type": ["array", "null"],
          "items": { "type": "string" }
        },
        "existing_goal_name": { "type": ["string", "null"] }
      }
    },
    "missing": {
      "type": "array",
      "items": { "type": "string" },
      "description": "List of parameter keys that are missing or null"
    },
    "clarification_question": {
      "type": ["string", "null"],
      "description": "Question to ask user for missing parameters, in their language"
    },
    "confidence": {
      "type": "number",
      "minimum": 0,
      "maximum": 1,
      "description": "Extraction confidence: 0.5=minimum ready, 1.0=all fields present"
    }
  }
}
```

---

## 6. 后端: strategy-handler.ts

### 6.1 模块结构

```
apps/api/src/modules/chat/
├── routes.ts               # 现有 — 新增命令分发
├── strategy-handler.ts     # 新增 — Chat→Strategy 桥接
└── sanitize-context.ts     # 现有 — 输入净化
```

### 6.2 函数签名

```typescript
// strategy-handler.ts — 导出函数
export async function handleStrategyGeneration(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
): Promise<void>;
```

### 6.3 流程伪代码

```
handleStrategyGeneration(request, reply, msg, chatOutput, container):
  userId = request.user.sub

  // 1. 加载上下文
  existingGoals = await goalRepo.findByUserId(userId, 10, 0)
  previousState = chatOutput._setup_state ?? null  // 多轮累加

  // 2. 参数提取 (AI call: strategy.setup)
  setupResult = await orchestrator.execute({
    use_case: 'strategy.setup',
    input: { user_message, conversation_context, existing_goals }
  })
  setup = setupResult.output  // { ready, parameters, missing, ... }

  // 3. 多轮合并
  if (previousState) {
    mergedParams = merge(previousState, setup.parameters)
    setup.parameters = mergedParams
    // 重新评估 ready
    setup.ready = !!(mergedParams.goal_title && mergedParams.risk_tolerance)
  }

  // 4a. 不足 → 返回表单卡片
  if (!setup.ready) {
    return ok(request, {
      card_data: { card_type: 'strategy_setup_form', data: { fields, collected, missing } },
      _setup_state: setup.parameters
    })
  }

  // 4b. 足够 → 执行
  goalId = resolveOrCreateGoal(setup.parameters, existingGoals, userId)

  // 5. 策略生成 (AI call: strategy.generate)
  strategyResult = await orchestrator.execute({
    use_case: 'strategy.generate',
    input: { goal, profile, market, holdings }
  })

  // 6. 持久化
  strategy = await strategyRepo.create({ userId, goalId, name })
  version = await strategyRepo.createVersion({ strategyId, ... })
  safePublish(eventBus, 'strategy.created', { strategy_id, source: 'chat' })

  // 7. 返回结果卡片
  return ok(request, {
    card_data: { card_type: 'strategy_setup_result', data: { strategy_id, ... } },
    suggested_actions: [activate, generateTasks, navigate]
  })
```

### 6.4 错误处理

| 错误 | 来源 | 处理 |
|------|------|------|
| AI 参数提取失败 | orchestrator.execute | 返回友好提示 + 建议重新描述 |
| AI 策略生成失败 | orchestrator.execute | 返回 E5301 + card_type: 'error' |
| Goal 创建失败 | goalRepo.create | 返回 E3001 + 建议手动创建 |
| AJV schema 校验失败 | setup output validation | 重试一次 → 返回表单卡片 |
| BudgetChecker 超限 | checkAiRateLimit | 返回 429 + 今日 AI 额度用完 |

### 6.5 DI 依赖

```typescript
// 从 container 解构（无需修改 container.ts）
const {
  orchestrator,    // AI Orchestrator — 已有
  goalRepo,        // GoalRepository — 已有
  strategyRepo,    // StrategyRepository — 已有
  eventBus,        // EventBus — 已有
} = container;
```

---

## 7. 后端: chat/routes.ts 命令分发

### 7.1 分发逻辑

```typescript
// apps/api/src/modules/chat/routes.ts
// 在 POST /v3/chat handler 中，chat.respond 返回后追加:

import { handleStrategyGeneration } from './strategy-handler.js';

// ... existing chat.respond execution ...

const output = result.output as Record<string, unknown>;
const intent = output.intent as {
  category: string;
  target_module?: string;
  target_command?: string;
} | null;

// Command dispatch — 策略生成
if (
  intent?.category === 'command' &&
  intent.target_module === 'strategy' &&
  intent.target_command === 'generate'
) {
  return handleStrategyGeneration(request, reply, parsed.data.message, output, container);
}

// ... existing response logic continues for non-command intents ...
```

### 7.2 扩展性设计

命令分发采用 `if/else` 链而非注册表模式，原因：
- v3 仅 1 个 command（strategy.generate），注册表过度设计
- 未来 command 增多时可重构为 `commandHandlers.get(key)`

---

## 8. 后端: chat-respond Prompt 增强

### 8.1 新增 system_prompt 章节

```
## Command Detection

When the user wants to CREATE or GENERATE a new strategy (not view/analyze/modify existing):
- Set intent.category = "command"
- Set intent.target_module = "strategy"
- Set intent.target_command = "generate"

Trigger keywords (Chinese):
  "生成策略", "创建策略", "帮我做一个策略", "制定投资计划", "帮我规划投资",
  "给我的XX目标生成策略", "做一个策略", "资产配置方案"

Trigger keywords (English):
  "generate strategy", "create strategy", "build a portfolio",
  "make me a plan", "investment plan", "create a plan"

DO NOT trigger for (these are queries or modifications, not creation):
  "分析我的策略" → intent.category = "query"
  "优化策略" / "调整策略" → intent = strategy-refine
  "策略表现如何" → intent.category = "query"
  "回测" → intent.category = "query"

When command is detected, still generate a brief response_text acknowledging the request
(e.g., "好的，我来帮您生成投资策略..."). The backend will handle the actual execution.
```

### 8.2 Prompt 版本升级

```
// chat-respond PromptSpec
id: 'chat-respond'
version: '1.2.0' → '1.3.0'  // Command Detection 追加
```

---

## 9. 前端: 新卡片类型

### 9.1 strategy_setup_form

```typescript
// apps/web/src/lib/chat-cards.ts

interface StrategySetupFormData {
  fields: Array<{
    key: string;
    label: string;
    value: string | null;
    required: boolean;
    type: 'text' | 'currency' | 'date' | 'select';
    options?: Array<{ value: string; label: string }>;
  }>;
  collected: Record<string, unknown>;
  missing: string[];
}

function renderStrategySetupForm(data: StrategySetupFormData): string {
  // Header: "Strategy Setup" + confidence indicator
  // Body: Grid of parameter pills
  //   - Filled: bg-primary/10 text-primary border-primary/30
  //   - Missing: bg-surface border-dashed border-border text-text-muted
  // Footer: Missing parameters hint text
  // No form inputs — user types in Chat to supplement
}
```

**渲染结构**:
```html
<div class="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
  <div class="flex items-center gap-2 mb-4">
    <span class="material-symbols-outlined text-[var(--color-primary)]">tune</span>
    <h3 class="font-semibold text-[var(--color-text)]">Strategy Setup</h3>
  </div>
  <div class="grid grid-cols-2 gap-3">
    <!-- filled pill -->
    <div class="rounded-lg bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/30 px-3 py-2">
      <div class="text-xs text-[var(--color-text-muted)]">风险偏好</div>
      <div class="text-sm font-medium text-[var(--color-primary)]">中等</div>
    </div>
    <!-- missing pill -->
    <div class="rounded-lg border border-dashed border-[var(--color-border)] px-3 py-2">
      <div class="text-xs text-[var(--color-text-muted)]">投资目标</div>
      <div class="text-sm text-[var(--color-text-muted)]">待补充</div>
    </div>
  </div>
  <p class="mt-3 text-xs text-[var(--color-text-muted)]">
    还需要: 投资目标。请在下方输入补充信息。
  </p>
</div>
```

### 9.2 strategy_setup_result

```typescript
interface StrategySetupResultData {
  strategy_id: string;
  goal_id: string;
  goal_title: string;
  methodology: string;
  asset_allocation: {
    allocations: Array<{ asset_class: string; target_pct: number }>;
  };
  risk_parameters: Record<string, unknown>;
  constraints: Record<string, unknown> | null;
  rationale: string;
  profile: {
    risk_tolerance: string;
    investment_horizon: string;
    experience_level: string;
  };
}

function renderStrategySetupResult(data: StrategySetupResultData): string {
  // Header: Strategy name + Goal badge
  // Asset Allocation: Horizontal bar chart (CSS-only)
  // Profile Pills: risk/horizon/experience
  // Rationale: Truncated text (3 lines + "show more")
  // Action Bar: 3 buttons with data-action-type attributes
}
```

**渲染结构**:
```html
<div class="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
     role="region" aria-label="Strategy Generation Result">
  <!-- Header -->
  <div class="flex items-center gap-2 mb-3">
    <span class="material-symbols-outlined text-[var(--color-accent)]">auto_awesome</span>
    <h3 class="font-semibold text-[var(--color-text)]">{strategy_name}</h3>
    <span class="ml-auto text-xs px-2 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
      {goal_title}
    </span>
  </div>

  <!-- Asset Allocation Bar -->
  <div class="mb-3">
    <div class="text-xs text-[var(--color-text-muted)] mb-1">资产配置</div>
    <div class="flex h-6 rounded-lg overflow-hidden">
      <!-- Each allocation segment with width=target_pct% -->
      <div style="width: 60%" class="bg-[var(--chart-1)]" title="US Equities 60%"></div>
      <div style="width: 25%" class="bg-[var(--chart-2)]" title="Bonds 25%"></div>
      <div style="width: 15%" class="bg-[var(--chart-3)]" title="International 15%"></div>
    </div>
    <div class="flex gap-3 mt-1 text-xs text-[var(--color-text-muted)]">
      <!-- Legend dots -->
    </div>
  </div>

  <!-- Profile Pills -->
  <div class="flex gap-2 mb-3">
    <span class="text-xs px-2 py-1 rounded-full border border-[var(--color-border)]">
      🎯 {risk_tolerance}
    </span>
    <span class="text-xs px-2 py-1 rounded-full border border-[var(--color-border)]">
      📅 {investment_horizon}
    </span>
  </div>

  <!-- Rationale -->
  <p class="text-sm text-[var(--color-text-muted)] line-clamp-3 mb-4">{rationale}</p>

  <!-- Action Bar -->
  <div class="flex gap-2 pt-3 border-t border-[var(--color-border)]">
    <button data-action-type="activate_strategy"
            data-strategy-id="{strategy_id}"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-sm font-medium text-white
                   hover:opacity-90 min-h-[44px]">
      激活策略
    </button>
    <button data-action-type="generate_tasks"
            data-strategy-id="{strategy_id}"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text)]
                   hover:bg-[var(--color-surface-alt)] min-h-[44px]">
      生成任务
    </button>
    <button data-action-type="navigate"
            data-href="/strategies"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm text-[var(--color-text)]
                   hover:bg-[var(--color-surface-alt)] min-h-[44px]">
      查看详情
    </button>
  </div>
</div>
```

### 9.3 XSS 防护

所有用户数据（goal_title, rationale, asset_class 名称）必须通过 `escapeHtml()` 处理：

```typescript
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
```

---

## 10. 前端: ChatPanel action 执行

### 10.1 事件委托

```typescript
// ChatPanel.tsx — 在消息容器上绑定
messagesRef.current?.addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest('[data-action-type]') as HTMLElement | null;
  if (!btn) return;

  const actionType = btn.dataset.actionType;
  const strategyId = btn.dataset.strategyId;
  const href = btn.dataset.href;

  btn.disabled = true;
  btn.innerHTML = '<span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current"></span>';

  try {
    switch (actionType) {
      case 'activate_strategy':
        await api.strategies.activate(strategyId!);
        showToast('策略已激活！', 'success');
        btn.textContent = '✓ 已激活';
        break;
      case 'generate_tasks':
        const result = await api.strategies.generateTasks(strategyId!);
        showToast(`已生成 ${result.tasks_generated} 个任务`, 'success');
        btn.textContent = `✓ ${result.tasks_generated} 个任务`;
        break;
      case 'navigate':
        window.location.href = href!;
        break;
    }
  } catch (err) {
    btn.disabled = false;
    btn.textContent = '重试';
    showToast('操作失败，请重试', 'error');
  }
});
```

### 10.2 _setup_state 回传

```typescript
// ChatPanel.tsx — 发送消息时
async function handleSend(message: string) {
  // 查找最近一条含 _setup_state 的 AI 消息
  const lastSetupState = messages
    .filter(m => m.role === 'assistant' && m._setup_state)
    .at(-1)?._setup_state;

  const body = {
    message,
    conversation_id: conversationId,
    ...(lastSetupState ? { _setup_state: lastSetupState } : {}),
  };

  const response = await api.chat.send(body);
  // ...
}
```

---

## 11. AI 调用链路

### 11.1 正常流（单轮 ready=true）

```
POST /v3/chat
  ├─ [AI-1] chat.emotion     ~300 tokens    (已有)
  ├─ [AI-2] chat.respond      ~2000 tokens   (已有, v1.3 新增 command detection)
  │    └─ intent = { category: "command", target_module: "strategy", target_command: "generate" }
  │
  ├─ [命令分发] → handleStrategyGeneration()
  │
  ├─ [AI-NEW] strategy.setup  ~800 tokens    (新增)
  │    └─ output = { ready: true, parameters: {...}, confidence: 0.85 }
  │
  ├─ [DB] goalRepo.create() → goal_id
  │
  ├─ [AI-3] strategy.generate ~3000 tokens   (已有, 复用)
  │    └─ output = { name, methodology, asset_allocation, risk_parameters, rationale }
  │
  ├─ [DB] strategyRepo.create() + createVersion()
  ├─ [Event] strategy.created { source: 'chat' }
  │
  └─ [AI-8] memory.extract    ~500 tokens    (已有, 异步)

Total: ~6600 tokens (single round)
```

### 11.2 多轮流（2 轮）

```
Round 1: emotion(300) + respond(2000) + setup(800) = ~3100 tokens → not ready
Round 2: emotion(300) + respond(2000) + setup(800) + generate(3000) = ~6100 tokens
Total: ~9200 tokens
```

### 11.3 含任务生成

```
用户点击 "生成任务" action:
POST /strategies/:id/generate-tasks
  ├─ [AI-4] tactic.generate  ~2500 tokens
  └─ [AI-5] task.generate    ~2000 tokens

Additional: ~4500 tokens
Grand total: ~11100 tokens
```

---

## 12. Token 预算影响

| 场景 | Token 消耗 | BudgetChecker use_case |
|------|-----------|----------------------|
| 参数提取（每轮） | ~800 | `strategy.setup` (新增) |
| 策略生成 | ~3000 | `strategy.generate` (已有) |
| 单次完整流 | ~6600 | 含 emotion + respond + setup + generate |
| 含任务生成 | ~11100 | + tactic.generate + task.generate |

**BudgetChecker 配置建议**:
```typescript
// packages/config/src/constants.ts — 新增
export const AI_BUDGET_STRATEGY_SETUP = {
  max_tokens_per_call: 1024,
  use_case: 'strategy.setup',
  budget_category: 'chat',  // 归入 chat 日预算
};
```

---

## 13. 测试策略

### 13.1 单元测试

| 测试 | 文件 | 覆盖 |
|------|------|------|
| buildFormFields() | strategy-handler.test.ts | 7 字段定义正确 |
| buildStrategyResponseText() | strategy-handler.test.ts | 摘要格式 |
| 参数合并逻辑 | strategy-handler.test.ts | null 不覆盖已有值 |

### 13.2 集成测试

| 用例 | Mock | 预期 |
|------|------|------|
| 单轮完成 | orchestrator → { ready: true } | 200 + strategy_setup_result |
| 参数不足 | orchestrator → { ready: false } | 200 + strategy_setup_form |
| 已有 Goal 匹配 | goalRepo.findByUserId → [goal] | card.data.goal_id = existing |
| 非命令消息 | chat.respond → no command intent | 200 + 普通 response |
| AI 失败 | orchestrator → throw | 200 + error card |

### 13.3 测试基础设施

```typescript
// apps/api/src/__tests__/chat-strategy.test.ts
import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

describe('Chat→Strategy Integration', () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    app = await createFullTestApp();
    const auth = await registerAndLogin(app);
    token = auth.token;
  });

  it('should generate strategy from single-turn chat', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v3/chat',
      headers: { Authorization: `Bearer ${token}` },
      payload: { message: '帮我为退休基金创建策略，目标50万，中等风险' },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.data.card_data.card_type).toBe('strategy_setup_result');
    expect(body.data.card_data.data.strategy_id).toBeTruthy();
  });
});
```

---

## 14. 安全考虑

| 风险 | 缓解 |
|------|------|
| Prompt injection via user_message → strategy.setup | 输入净化（CC-11 §11）+ 分隔标记 + AJV schema 校验输出 |
| XSS via card rendering | escapeHtml() 所有用户数据 + textContent |
| Open redirect via navigate action | href 白名单校验: 仅允许 `/strategies`, `/goals`, `/tasks` |
| 重复创建 Goal/Strategy | countByGoalId 前置检查 + trace_id 幂等性 |
| 未授权操作 | verifyOwnership() 在 Goal/Strategy 创建前检查 user_id |

---

## 15. 性能约束

| 指标 | SLO | 说明 |
|------|-----|------|
| 参数提取延迟 | < 3s p95 | strategy.setup 单次 AI 调用 |
| 完整生成延迟 | < 20s p95 | emotion + respond + setup + generate 串联 |
| 前端卡片渲染 | < 50ms | 纯 HTML 模板，无重渲染 |
| Action 执行（激活） | < 500ms | 单 DB 操作 |
| Action 执行（生成任务） | < 15s | 含 2 次 AI 调用 |
