# FEAT-8: Chat→Goal 连通 — Tech Spec

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 1.0.0 |
| 日期 | 2026-03-20 |
| 关联 | [FEAT8_SPRINT_PLAN](FEAT8_SPRINT_PLAN.md) · [FEAT8_WORKFLOW](FEAT8_WORKFLOW.md) · [CLAUDE.md](../CLAUDE.md) · [FEAT7_TECH_SPEC](FEAT7_TECH_SPEC.md) |

---

## 1. 概述

本文档定义 FEAT-8（Chat→Goal 连通）的技术实现细节。FEAT-8 让用户在 Chat 中完成 Goal 全生命周期管理（创建/列表/进度/编辑），复用 FEAT-7 建立的 PromptSpec→handler→card→action 管线模式。

---

## 2. 新增文件

| # | 文件 | 包 | 用途 | Sprint Task |
|---|------|-----|------|-------------|
| N1 | `packages/ai/src/prompts/goal-setup.ts` | @intellinvest/ai | PromptSpec: NL→Goal 参数提取 + 子意图分类 | GC-1 |
| N2 | `packages/contracts/schemas/ai/goal-setup-response.schema.json` | @intellinvest/contracts | AJV 输出校验 | GC-2 |
| N3 | `apps/api/src/modules/chat/goal-handler.ts` | apps/api | Goal 命令 handler (create/list/progress/update) | GC-4 |
| N4 | `apps/api/src/__tests__/chat-goal.test.ts` | apps/api | 集成测试 | GC-7, GC-17 |

## 3. 修改文件

| # | 文件 | 改动范围 | Sprint Task |
|---|------|----------|-------------|
| M1 | `packages/ai/src/prompts/registry.ts` | 新增 `goal.setup` 注册 | GC-3 |
| M2 | `packages/ai/src/prompts/chat-respond.ts` | system_prompt 新增 Goal Command Detection | GC-5 |
| M3 | `apps/api/src/modules/chat/routes.ts` | POST /v3/chat 新增 Goal 命令分发 | GC-6 |
| M4 | `apps/web/src/lib/chat-cards.ts` | 新增 5 个卡片渲染器 + 移除 goal-setting 从 TEXT_ONLY | GC-8~11, GC-15, GC-16 |
| M5 | `apps/web/src/pages/chat.astro` | 事件委托新增 Goal action cases | GC-12 |
| M6 | `apps/web/src/islands/ChatPanel.tsx` | 事件委托新增 Goal action cases (backup) | GC-12 |
| M7 | `apps/web/src/lib/chat-intents.ts` | goal-setting 从 TEXT_ONLY 移除, follow-up 更新 | GC-16 |

---

## 4. 数据结构

### 4.1 GoalSetupParameters (新增)

```typescript
// Source: apps/api/src/modules/chat/goal-handler.ts
// Used by: goal-handler.ts (internal), goal.setup PromptSpec (output)

/** Parameter structure extracted by goal.setup PromptSpec */
interface GoalSetupParameters {
  title: string | null;              // 目标名称 (required for readiness)
  target_amount: string | null;      // 目标金额, raw number string
  target_date: string | null;        // YYYY-MM-DD format
  description: string | null;        // 目标描述
  priority: number | null;           // 1-5, default 3
}
```

### 4.2 GoalSetupResult (新增)

```typescript
// Source: apps/api/src/modules/chat/goal-handler.ts
// Used by: goal-handler.ts

/** AI output after processing goal.setup PromptSpec */
interface GoalSetupResult {
  ready: boolean;                                // true when title is non-null
  parameters: GoalSetupParameters;
  missing: string[];                             // parameter keys still null
  intent_subtype: 'create' | 'list' | 'progress' | 'update';
  clarification_question: string | null;         // in user's language
  confidence: number;                            // 0.5–1.0
  existing_goal_match: string | null;            // matched existing goal name
  update_fields?: Record<string, unknown>;       // fields to update (for "update" subtype)
}
```

### 4.3 GoalFormField (新增)

```typescript
// Source: apps/api/src/modules/chat/goal-handler.ts
// Used by: goal_setup_form card data

/** Form field definition for goal_setup_form card */
interface GoalFormField {
  key: string;
  label: string;
  label_zh: string;
  value: unknown;
  required: boolean;
  type: 'text' | 'currency' | 'date' | 'select';
  options?: Array<{ value: string; label: string }>;
}
```

### 4.4 Goal Card Data Shapes

```typescript
// ── goal_created card ──
interface GoalCreatedCardData {
  goal_id: string;
  title: string;
  target_amount: string | null;
  target_date: string | null;
  priority: number;
  status: 'active';
  days_remaining: number | null;     // null if no target_date
}

// ── goal_list card ──
interface GoalListCardData {
  goals: Array<{
    goal_id: string;
    title: string;
    target_amount: string | null;
    target_date: string | null;
    status: 'active' | 'achieved' | 'abandoned';
    priority: number;
    strategy_count: number;
  }>;
  summary: {
    total: number;
    total_target: string;            // sum of all target_amounts
    with_strategies: number;         // goals that have ≥1 strategy
  };
}

// ── goal_progress card ──
interface GoalProgressCardData {
  goal_id: string;
  title: string;
  target_amount: string | null;
  current_amount: string;            // simulated until Part D
  progress_pct: number;              // 0–100
  target_date: string | null;
  days_remaining: number | null;
  monthly_required: string | null;   // (target-current) / remaining_months
  status: 'active' | 'achieved' | 'abandoned';
  strategies: Array<{
    strategy_id: string;
    name: string;
    status: string;
    allocation_summary: string;      // e.g., "65% 股票 / 30% 债券 / 5% 现金"
  }>;
}

// ── goal_updated card ──
interface GoalUpdatedCardData {
  goal_id: string;
  title: string;
  changes: Array<{
    field: string;
    label: string;                   // display label (Chinese)
    old_value: string;
    new_value: string;
  }>;
}
```

### 4.5 JSON Schema: goal-setup-response

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "ai/goal-setup-response.schema.json",
  "title": "GoalSetupResponse",
  "description": "AI output for goal parameter extraction + sub-intent classification. Used by goal.setup PromptSpec.",
  "type": "object",
  "required": ["ready", "parameters", "missing", "intent_subtype", "confidence"],
  "additionalProperties": false,
  "properties": {
    "ready": {
      "type": "boolean",
      "description": "True when title is non-null (minimum required parameter for Goal creation)"
    },
    "parameters": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "title": {
          "type": ["string", "null"],
          "description": "Goal name, e.g., 'Retirement Fund', '退休基金'"
        },
        "target_amount": {
          "type": ["string", "null"],
          "description": "Raw numeric string after unit conversion, e.g., '500000'"
        },
        "target_date": {
          "type": ["string", "null"],
          "pattern": "^\\d{4}-\\d{2}-\\d{2}$",
          "description": "Target date in YYYY-MM-DD format"
        },
        "description": {
          "type": ["string", "null"],
          "description": "Optional goal description"
        },
        "priority": {
          "type": ["integer", "null"],
          "minimum": 1,
          "maximum": 5,
          "description": "Goal priority (1=highest, 5=lowest)"
        }
      }
    },
    "missing": {
      "type": "array",
      "items": { "type": "string" },
      "description": "Parameter key names that are still null"
    },
    "intent_subtype": {
      "type": "string",
      "enum": ["create", "list", "progress", "update"],
      "description": "Sub-intent classification: what the user wants to do with goals"
    },
    "clarification_question": {
      "type": ["string", "null"],
      "description": "Follow-up question in user's language. Null when ready=true."
    },
    "confidence": {
      "type": "number",
      "minimum": 0,
      "maximum": 1,
      "description": "Extraction confidence"
    },
    "existing_goal_match": {
      "type": ["string", "null"],
      "description": "Name of existing goal if user references one"
    },
    "update_fields": {
      "type": ["object", "null"],
      "description": "Fields to update when intent_subtype='update'",
      "additionalProperties": true
    }
  }
}
```

### 4.6 Database Changes

无 — `user_goals` 表已有所有必要字段。无 schema migration。

---

## 5. API 契约

### 5.1 修改: POST /v3/chat

**Sprint Task**: GC-6

现有行为不变。新增 Goal 命令分发分支:

```typescript
// routes.ts L163+ (after FEAT-7 strategy dispatch)

// ─── Command dispatch: Chat→Goal bridge (FEAT-8) ───
if (
  intent?.category === 'command' &&
  intent.target_module === 'goal'
) {
  extractMemoriesAsync(parsed.data.message, responseText, request.user.sub, request.traceId);
  if (parsed.data._setup_state) {
    output._setup_state = parsed.data._setup_state;
  }
  return handleGoalCommand(request, reply, parsed.data.message, output, container);
}
```

**Response 格式**（Goal 命令时）:

```json
{
  "ok": true,
  "data": {
    "response_text": "已为您创建投资目标「退休基金」...",
    "intent": { "category": "command", "target_module": "goal", "target_command": "manage" },
    "card_data": {
      "card_type": "goal_created",
      "title": "目标已创建",
      "data": { "goal_id": "...", "title": "退休基金", ... }
    },
    "suggested_actions": [
      { "action_type": "generate_strategy_for_goal", "label": "生成策略", "parameters": { "goal_id": "..." } }
    ],
    "_setup_state": null,
    "ai_run_id": "...",
    "usage": { ... }
  }
}
```

### 5.2 现有: PATCH /v3/strategies/goals/:id (已存在但需确认)

**用途**: GC-12 的 `mark_goal_achieved` action 按钮直接调用

需要确认 GoalRepository.update() 支持 `status` 字段更新。

```typescript
// api-client.ts — 需要新增
api.goals.update = (id: string, data: UpdateGoalDTO) =>
  request<{ goal: UserGoal }>(`/strategies/goals/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
```

> 注: 如果 PATCH /v3/strategies/goals/:id 端点不存在，需在 GC-4 中新建。

### 5.3 内部函数签名

```typescript
// File: apps/api/src/modules/chat/goal-handler.ts
// Sprint Task: GC-4

/**
 * Main Goal command handler. Routes to sub-handlers based on AI-detected sub-intent.
 *
 * Called from chat/routes.ts when intent.category = "command" and
 * intent.target_module = "goal".
 */
export async function handleGoalCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
): Promise<unknown> {
  // Step 1: Load user's existing goals for context
  // Step 2: Call goal.setup PromptSpec → GoalSetupResult
  // Step 3: Merge multi-turn _setup_state (if present)
  // Step 4: Route to sub-handler based on intent_subtype
  //   create   → handleGoalCreate(setup, existingGoals, ...)
  //   list     → handleGoalList(existingGoals, ...)
  //   progress → handleGoalProgress(setup, existingGoals, ...)
  //   update   → handleGoalUpdate(setup, existingGoals, ...)
}

/**
 * Create a new Goal from extracted parameters.
 * Returns goal_created card on success, goal_setup_form card if not ready.
 */
async function handleGoalCreate(
  setup: GoalSetupResult,
  existingGoals: UserGoal[],
  userId: string,
  container: Container,
  request: FastifyRequest,
): Promise<unknown> {
  // Step 1: Check readiness (title non-null)
  // Step 2: Check for duplicate goal names
  // Step 3: goalRepo.create()
  // Step 4: safePublish('goal.created')
  // Step 5: Return goal_created card + actions
}

/**
 * List all user goals with strategy counts.
 * No AI call needed — direct DB query.
 */
async function handleGoalList(
  existingGoals: UserGoal[],
  container: Container,
  request: FastifyRequest,
): Promise<unknown> {
  // Step 1: For each goal, count associated strategies
  // Step 2: Compute summary (total target, strategies count)
  // Step 3: Return goal_list card
}

/**
 * Show progress for a specific goal (matched by name).
 * Queries associated strategies for allocation info.
 */
async function handleGoalProgress(
  setup: GoalSetupResult,
  existingGoals: UserGoal[],
  container: Container,
  request: FastifyRequest,
): Promise<unknown> {
  // Step 1: Match goal by existing_goal_match or title
  // Step 2: Find associated strategies
  // Step 3: Compute progress metrics (simulated until Part D)
  // Step 4: Return goal_progress card
}

/**
 * Update a goal's fields (amount, date, priority, status).
 */
async function handleGoalUpdate(
  setup: GoalSetupResult,
  existingGoals: UserGoal[],
  container: Container,
  request: FastifyRequest,
): Promise<unknown> {
  // Step 1: Match goal by existing_goal_match
  // Step 2: Extract update_fields from setup result
  // Step 3: goalRepo.update()
  // Step 4: safePublish('goal.updated')
  // Step 5: Return goal_updated card with before/after diff
}

/**
 * Build the 5 form field definitions for the goal_setup_form card.
 */
function buildGoalFormFields(params: GoalSetupParameters): GoalFormField[] {
  // Returns: title (required), target_amount, target_date, description, priority
}

/**
 * Merge multi-turn setup state: non-null current overwrites, null preserves previous.
 * Identical pattern to FEAT-7's mergeSetupState().
 */
function mergeGoalSetupState(
  previous: Partial<GoalSetupParameters>,
  current: GoalSetupParameters,
): GoalSetupParameters {
  // Same merge logic as strategy-handler.ts
}
```

---

## 6. AI / Prompt Engineering

### 6.1 PromptSpec: goal-setup

```typescript
// File: packages/ai/src/prompts/goal-setup.ts

import type { PromptSpec } from './types.js';

export const goalSetupSpec: PromptSpec = {
  id: 'goal-setup',
  version: '1.0.0',
  use_case: 'goal.setup',
  system_prompt: `You are IntelliInvest's goal setup assistant.
Your job is to: (1) classify what the user wants to do with goals, and (2) extract structured goal parameters.

## Sub-Intent Classification

Determine which goal operation the user wants:
- "create": User wants to create a NEW goal. Keywords: 设个目标, 创建, set a goal, new goal, save for, 买房
- "list": User wants to see all their goals. Keywords: 我的目标, 有哪些, show goals, list, 列表
- "progress": User wants to check a specific goal's progress. Keywords: 进展, 进度, on track, 完成了多少
- "update": User wants to change an existing goal. Keywords: 修改, 更新, change, 改成, mark as done, 标记完成

If ambiguous, default to "create".

## Parameters to Extract (5 fields, only for create/update)

| # | Field | Type | Required | Default |
|---|-------|------|----------|---------|
| 1 | title | string | YES (for create) | null |
| 2 | target_amount | string (raw number) | no | null |
| 3 | target_date | string (YYYY-MM-DD) | no | null |
| 4 | description | string | no | null |
| 5 | priority | integer (1-5) | no | 3 |

## Amount Parsing Rules

Chinese units: 万=10000, 百万=1000000, 亿=100000000
English units: K=1000, M=1000000
Strip currency symbols ($ ¥ €). Output as raw number string.
Examples: "50万" → "500000", "$100K" → "100000"

## Date Parsing Rules

Calculate relative dates from today (2026-03-20).
"5年后" = "2031-03-20"
"明年底" = "2027-12-31"
"2030" = "2030-01-01"
Always output YYYY-MM-DD.

## Existing Goal Matching

If the user references a goal that matches an existing one, set existing_goal_match.
For "list" and "progress" intents, try to match the referenced goal name.
For "update", MUST match an existing goal (set existing_goal_match).
For "create", check for duplicates but still allow creation.

## Update Detection

For intent_subtype="update", also extract update_fields:
- "把金额改成60万" → update_fields: { target_amount: "600000" }
- "标记退休目标完成" → update_fields: { status: "achieved" }
- "把优先级改成最高" → update_fields: { priority: 1 }

## Readiness Rules (for "create" only)

ready = true WHEN title is non-null.
confidence: 0.5 (only title) → +0.1 per additional field → max 1.0
missing = array of null parameter key names
clarification_question = concise question in user's language for missing title. Null when ready.

## Output Format

Raw JSON only. No markdown. No code fences.`,

  user_template: `Classify intent and extract goal parameters from:

Message: {{user_message}}
User's existing goals: {{existing_goals}}

Output as JSON with: ready, parameters, missing, intent_subtype, clarification_question, confidence, existing_goal_match, update_fields.`,

  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 512,
  temperature: 0.1,
  output_schema_ref: 'ai/goal-setup-response.schema.json',
};
```

### 6.2 修改: chat-respond Command Detection

```
// 在 chat-respond.ts system_prompt 的 ## Command Detection 章节末尾追加:

## Command Detection (Goal Management)

When the user wants to CREATE, VIEW, TRACK, or MODIFY their investment goals, set:

intent = {
  "category": "command",
  "target_module": "goal",
  "target_command": "manage"
}

Goal triggers (Chinese):
  设个目标, 创建目标, 新目标, 我的目标, 目标列表, 目标进展, 修改目标,
  存钱买X, 买房目标, 退休目标, 应急目标, 教育基金目标,
  有哪些目标, 目标完成了多少, 把目标改成, 标记目标完成

Goal triggers (English):
  set a goal, create goal, new goal, my goals, list goals, goal progress,
  update goal, change goal, save for X, retirement goal, emergency fund goal,
  how are my goals, mark goal done

EXCLUSION — do NOT classify as goal command:
  - "generate/create strategy for [goal]" → strategy command (target_module=strategy)
  - "[goal] progress" WITH portfolio context → portfolio-review (not goal)
  - "analyze my goal's strategy" → conversation (not goal command)
```

### 6.3 Token 预算

| 场景 | 调用链 | ~Input | ~Output | ~Total |
|------|--------|--------|---------|--------|
| 创建 (单轮) | emotion(500) + respond(2000) + goal.setup(1000) | 3500 | 800 | 4300 |
| 创建 (2 轮) | × 2 respond + × 2 goal.setup | 5500 | 1200 | 6700 |
| 列表查询 | emotion(500) + respond(2000) + DB only | 2500 | 500 | 3000 |
| 进度查询 | emotion(500) + respond(2000) + DB only | 2500 | 500 | 3000 |
| 编辑 | emotion(500) + respond(2000) + goal.setup(1000) | 3500 | 800 | 4300 |

---

## 7. 前端渲染

### 7.1 Card: goal_setup_form

**注册在**: `apps/web/src/lib/chat-cards.ts` | **Sprint Task**: GC-8

**Input Data**:

| Field | Type | Rendered As |
|-------|------|-------------|
| fields | GoalFormField[] | Pill grid (filled=green, empty=gray, required=bordered) |
| collected | Record | 已收集参数标签 |
| missing | string[] | 缺失字段高亮 + "还需要:" 文字 |

**HTML 结构**:

```html
<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5"
     role="region" aria-label="Goal Setup Form">
  <div class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-3 flex items-center gap-2">
    <span class="material-symbols-outlined text-sm">flag</span>
    设定投资目标
  </div>
  <!-- Parameter pills grid (reuse FEAT-7 strategy_setup_form layout) -->
  <div class="flex flex-wrap gap-2 mb-3">
    <!-- filled pill: bg-primary/10 text-primary -->
    <!-- empty pill: bg-surface-inset text-text-muted border-dashed -->
    <!-- required empty: border-warning animate-pulse-subtle -->
  </div>
  <!-- Missing fields hint -->
  <p class="text-[10px] text-[var(--color-text-muted)]">
    <span class="text-[var(--color-warning)]">*</span> 还需要: 目标名称。请在下方输入。
  </p>
</div>
```

**Design Tokens**: `--color-surface`, `--color-border`, `--color-primary`, `--color-warning`, `--color-surface-inset`

### 7.2 Card: goal_created

**注册在**: `apps/web/src/lib/chat-cards.ts` | **Sprint Task**: GC-9

**Input Data**:

| Field | Type | Rendered As |
|-------|------|-------------|
| title | string | H4 heading with ✅ badge |
| target_amount | string \| null | Formatted currency (¥500,000) |
| target_date | string \| null | Date + "距今 N 天" |
| priority | number | P1-P5 color pill |
| days_remaining | number \| null | Metric box |

**HTML 结构**:

```html
<div class="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm p-5"
     role="region" aria-label="Goal Created">
  <div class="flex items-center gap-2 mb-3">
    <span class="material-symbols-outlined text-[var(--color-accent)]">check_circle</span>
    <h4 class="font-semibold text-[var(--color-heading)]">{title}</h4>
    <span class="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)]">已创建</span>
  </div>
  <!-- Metrics grid 2x2 -->
  <div class="grid grid-cols-2 gap-2 mb-3">
    <div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center">
      <div class="text-[10px] text-[var(--color-text-muted)] uppercase">目标金额</div>
      <div class="text-lg font-bold mt-1">¥{formatted_amount}</div>
    </div>
    <!-- target_date, days_remaining, priority -->
  </div>
  <!-- Action bar (embedded, like strategy_setup_result) -->
  <div data-card-actions class="flex gap-2 mt-3">
    <button data-action-type="generate_strategy_for_goal" data-goal-id="{id}" data-goal-title="{title}"
            class="rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-white">
      生成策略
    </button>
    <button data-action-type="navigate" data-href="/goals"
            class="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs text-[var(--color-text)]">
      查看详情
    </button>
  </div>
</div>
```

### 7.3 Card: goal_list

**注册在**: `apps/web/src/lib/chat-cards.ts` | **Sprint Task**: GC-10

**Input Data**:

| Field | Type | Rendered As |
|-------|------|-------------|
| goals | array | Table rows |
| summary | object | Footer statistics |

**HTML 结构**:

```html
<div class="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm overflow-hidden"
     role="region" aria-label="Goal List">
  <div class="p-4 pb-2">
    <div class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">flag</span>
      你的投资目标 ({count} 个)
    </div>
  </div>
  <table class="w-full text-sm">
    <thead>
      <tr class="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
        <th class="px-4 py-2 text-left">目标</th>
        <th class="px-3 py-2 text-right">金额</th>
        <th class="px-3 py-2 text-right">截止日期</th>
        <th class="px-3 py-2 text-center">状态</th>
        <th class="px-3 py-2 text-right">策略</th>
      </tr>
    </thead>
    <tbody>
      <!-- Per goal row, clickable with data-action-type="goal_detail" -->
    </tbody>
  </table>
  <div class="px-4 py-2 text-[10px] text-[var(--color-text-muted)] border-t border-[var(--color-border)]">
    {total} 个活跃目标 · 总目标金额 ¥{total_target} · {with_strategies} 个已关联策略
  </div>
</div>
```

### 7.4 Card: goal_progress

**注册在**: `apps/web/src/lib/chat-cards.ts` | **Sprint Task**: GC-11

**Input Data**:

| Field | Type | Rendered As |
|-------|------|-------------|
| title | string | Heading |
| progress_pct | number | Progress bar (color-coded) |
| target_amount / current_amount | string | Metric boxes |
| monthly_required | string | Metric box |
| strategies | array | Strategy pills |

**Progress bar 颜色**:
- `progress_pct < 30` → `bg-[var(--color-danger)]`
- `30 ≤ progress_pct < 70` → `bg-[var(--color-warning)]`
- `progress_pct ≥ 70` → `bg-[var(--color-accent)]`

**Action Buttons**:

| Button | data-action-type | data-* | API Call |
|--------|-----------------|--------|---------|
| 调整目标 | edit_goal | goal-id | Chat message: "修改 {title}" |
| 生成策略 | generate_strategy_for_goal | goal-id, goal-title | Chat message + _setup_state |
| 标记完成 | mark_goal_achieved | goal-id | PATCH /v3/strategies/goals/:id |

### 7.5 Card: goal_updated

**注册在**: `apps/web/src/lib/chat-cards.ts` | **Sprint Task**: GC-15

**Input Data**:

| Field | Type | Rendered As |
|-------|------|-------------|
| title | string | Heading + "已更新" badge |
| changes | array | Before→After comparison table |

**HTML 结构**: Table with old_value (strikethrough, red) → new_value (green).

### 7.6 事件委托新增

```typescript
// chat.astro L2114+ (在 existing switch 中新增 cases)
// ChatPanel.tsx useEffect handler 中同步新增

case 'generate_strategy_for_goal': {
  // Compose a strategy generation message with goal context
  const goalId = btn.dataset.goalId;
  const goalTitle = btn.dataset.goalTitle;
  // Inject into chat input and send, with _setup_state for existing goal
  const input = document.querySelector<HTMLInputElement>('[data-chat-input]');
  if (input) {
    input.value = `为「${goalTitle}」生成投资策略`;
    // Set window.__chatSetupState with existing_goal_name
    (window as any).__chatSetupState = { existing_goal_name: goalTitle };
    input.form?.requestSubmit();
  }
  break;
}

case 'goal_detail': {
  const goalTitle = btn.dataset.goalTitle ?? btn.closest('tr')?.querySelector('[data-goal-title]')?.textContent;
  const input = document.querySelector<HTMLInputElement>('[data-chat-input]');
  if (input && goalTitle) {
    input.value = `${goalTitle}进展如何`;
    input.form?.requestSubmit();
  }
  break;
}

case 'mark_goal_achieved': {
  const goalId = btn.dataset.goalId;
  if (goalId) {
    const apiBase = document.querySelector('meta[name="api-base-url"]')?.getAttribute('content') ?? 'http://localhost:3001';
    await fetch(`${apiBase}/v3/strategies/goals/${goalId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status: 'achieved' }),
    });
    btn.textContent = '✓ 已完成';
    btn.classList.add('opacity-70');
    btn.disabled = true;
    window.showToast?.('目标已标记为完成！', 'success');
  }
  break;
}

case 'edit_goal': {
  const goalTitle = btn.dataset.goalTitle;
  const input = document.querySelector<HTMLInputElement>('[data-chat-input]');
  if (input && goalTitle) {
    input.value = `修改「${goalTitle}」目标`;
    input.form?.requestSubmit();
  }
  break;
}
```

### 7.7 State Management

| State Key | Storage | Set When | Read When | Clear When |
|-----------|---------|----------|-----------|------------|
| `__chatSetupState` | `window` global | Goal API response has `_setup_state` | Next chat request sends it in body | `_setup_state === null` in response |
| `_setup_type` | Inside `_setup_state` object | Goal handler sets `"goal"` | Goal handler checks before merge | State cleared |

**冲突处理**: 如果 `_setup_state._setup_type === "goal"` 但当前消息触发了 Strategy 命令，丢弃旧 state 并提示 "目标设定已中断，开始生成策略"。

---

## 8. 测试策略

### 8.1 集成测试

```
| # | 用例 | 输入消息 | 预期 | Sprint Task |
|---|------|---------|------|-------------|
| T1 | 单轮创建 | "帮我设个退休目标，50万" | 200 + goal_created card | GC-7 |
| T2 | 参数不足 | "设个目标" | 200 + goal_setup_form card + missing=["title"] | GC-7 |
| T3 | 重复检测 | 已有"退休基金" → "创建退休基金目标" | 200 + 提示已有同名 | GC-7 |
| T4 | 查看列表 | "我有哪些目标？" | 200 + goal_list card | GC-7 |
| T5 | 空列表 | 新用户 → "我有哪些目标" | 200 + 空提示 | GC-7 |
| T6 | 非命令 | "分析苹果" | 200 + 普通 chat response | GC-7 |
| T7 | 多轮创建 | R1: "设个目标" → R2: "退休基金50万" | 200 + goal_created card | GC-17 |
| T8 | 编辑目标 | "把退休目标改成60万" | 200 + goal_updated card | GC-17 |
| T9 | 查看进度 | "退休目标进展怎么样" | 200 + goal_progress card | GC-17 |
| T10 | 标记完成 | update status='achieved' | 200 + 确认 | GC-17 |
```

### 8.2 测试 Setup

```typescript
// apps/api/src/__tests__/chat-goal.test.ts

import { createFullTestApp, registerAndLogin } from './helpers/test-app.js';

// Fixtures:
// 1. Authenticated user with JWT
// 2. Pre-created goals: "退休基金" (active, 500000), "应急储备" (active, 100000)
// 3. AI orchestrator mock → deterministic goal.setup output
// 4. Rate limiter with high test threshold

describe('Chat→Goal integration (FEAT-8)', () => {
  let app, token, userId;

  beforeAll(async () => {
    app = await createFullTestApp();
    const auth = await registerAndLogin(app);
    token = auth.token;
    userId = auth.userId;

    // Pre-create goals for matching tests
    await app.inject({
      method: 'POST',
      url: '/v3/strategies/goals',
      headers: { authorization: `Bearer ${token}` },
      payload: { title: '退休基金', target_amount: '500000', target_date: '2031-03-20' },
    });
  });

  it('T1: single-turn create with full params', async () => { /* ... */ });
  it('T2: create with missing title returns form', async () => { /* ... */ });
  // ...
});
```

### 8.3 FEAT-7 回归

所有 `chat-strategy.test.ts` 测试必须在 FEAT-8 改动后仍通过:

```bash
pnpm --filter @intellinvest/api test -- --filter chat-strategy
pnpm --filter @intellinvest/api test -- --filter chat-goal
```

---

## 9. Hardwired Data Registry

> **Last audited**: 2026-03-20
>
> 以下表格列出 FEAT-8 中所有 hardcoded 的数据项。每项标注了所在位置、替换时机和优先级。
> 待相关基础设施就绪（i18n、Part D 真实 API、config 集中管理）后应逐项替换。

### 9.1 模拟数据 (Simulation) — Part D 替换

| 文件 | 行号 | 数据 | 说明 | 替换时机 |
|------|------|------|------|---------|
| `goal-handler.ts` | L467 | `Math.round(target * (0.15 + Math.random() * 0.35))` | 模拟当前进度，随机 15%-50% 区间 | Part D: 接入 Portfolio API 获取真实持仓价值 |
| `goal-handler.ts` | L498 | `is_simulated: true` | 前端模拟数据 badge 标记 | Part D: 改为 `false` 或移除 |
| `chat.astro` | goal-setting template | "Retirement Fund" + 4 field mock | Demo 模式下的静态 Goal Setup 卡片 | API 接入后由后端 goal-handler 返回真实 card_data |

### 9.2 AI 模型参数 (Config) — 统一管理

| 文件 | 行号 | 数据 | 当前值 | 说明 |
|------|------|------|--------|------|
| `goal-setup.ts` | L84 | `model` | `'claude-sonnet-4-6-20250514'` | 与 chat-respond.ts 使用相同模型 |
| `goal-setup.ts` | L85 | `max_tokens` | `512` | 参数提取输出较短，512 足够 |
| `goal-setup.ts` | L86 | `temperature` | `0.1` | 低温度保证结构化输出稳定性 |
| `chat-respond.ts` | L139 | `model` | `'claude-sonnet-4-6-20250514'` | 对话回复 |
| `chat-respond.ts` | L140 | `max_tokens` | `4096` | 回复含 card_data JSON，需要更多 tokens |
| `chat-respond.ts` | L141 | `temperature` | `0.5` | 较高温度保证回复自然度 |

> **注**: 所有 PromptSpec 的 model/tokens/temperature 遵循 `packages/ai/src/prompts/types.ts` 接口定义。
> 未来可通过 env 变量 (`AI_MODEL_DEFAULT`) 或 registry 配置覆盖。当前 hardcode 是设计决策（不同 use_case 需要不同参数）。

### 9.3 默认值 (Defaults) — 提取到 constants

| 文件 | 行号 | 数据 | 当前值 | 应提取到 |
|------|------|------|--------|---------|
| `goal-handler.ts` | L332, L380 | 默认优先级 | `3` (中) | `packages/config/src/constants.ts` → `GOAL_DEFAULT_PRIORITY` |
| `goal-handler.ts` | L177 | 目标加载上限 | `50` | `packages/config/src/constants.ts` → `GOAL_MAX_LOAD_LIMIT` |
| `goal-handler.ts` | L134 | 天数计算因子 | `1000 * 60 * 60 * 24` | `packages/config/src/constants.ts` → `MS_PER_DAY` |
| `goal-handler.ts` | L470 | 月均天数 | `30` | `packages/config/src/constants.ts` → `DAYS_PER_MONTH_APPROX` |
| `routes.ts` | L48 | 情绪检测超时 | `5_000` ms | `packages/config/src/constants.ts` → `EMOTION_DETECT_TIMEOUT_MS` |
| `routes.ts` | L62 | 记忆加载条数 | `10` | `packages/config/src/constants.ts` → `MEMORY_RECENT_LIMIT` |
| `routes.ts` | L103 | 记忆置信度阈值 | `0.7` | `packages/config/src/constants.ts` → `MEMORY_MIN_CONFIDENCE` |

### 9.4 UI 标签 (Labels) — i18n 替换

| 文件 | 数据类型 | 数量 | 当前状态 | 替换时机 |
|------|---------|------|---------|---------|
| `goal-handler.ts` | 中文 response_text / card titles | ~15 处 | 硬编码中文（`'目标已创建'`、`'请告诉我...'` 等） | i18n 系统就绪后，用 `t('goal.created.title')` 替换 |
| `goal-handler.ts` L52-96 | 优先级标签 | 5 个 | `'最高 (P1)'` ~ `'最低 (P5)'` | i18n |
| `chat-cards.ts` | 卡片内中文标签 | ~10 处 | `'待补充'`、`'模拟数据'`、`'暂无目标'` 等 | i18n |
| `chat-intents.ts` | follow-up suggestions | 3 条 | `'查看我的目标'`、`'目标进展怎么样'`、`'为此目标生成策略'` | i18n |
| `chat-intents.ts` | action button labels | 2 个 | `'View Goals'`、`'Create Goal'` | i18n |
| `chat.astro` | goal-setting 模板 | 全部 | 英文 "Goal Setup" + 中文 "待补充" 混用 | i18n 统一 |

### 9.5 货币符号 — 国际化

| 文件 | 行号 | 符号 | 说明 |
|------|------|------|------|
| `goal-handler.ts` | L124 | `¥` | `formatAmount()` 使用固定人民币符号 |
| `chat-cards.ts` | goal_created, goal_list, goal_progress | `¥` | 卡片渲染中的金额前缀 |

> **替换方案**: 从用户 profile 读取 `preferred_currency`，通过 `Intl.NumberFormat` 格式化。
> 或在 `packages/config/src/constants.ts` 添加 `DEFAULT_CURRENCY_SYMBOL = '¥'` 作为过渡。

### 9.6 关键词列表 — 重复位置

| 关键词集 | 位置 1 (前端检测) | 位置 2 (AI prompt) | 一致性 |
|---------|------------------|-------------------|--------|
| Goal create 关键词 | `chat-intents.ts` L78-79 | `chat-respond.ts` L31-32 + `goal-setup.ts` L13 | ⚠️ 三处维护 |
| Goal list 关键词 | `chat-intents.ts` L78 | `chat-respond.ts` L35-36 + `goal-setup.ts` L15 | ⚠️ 三处维护 |
| Goal progress 关键词 | `chat-intents.ts` L76 | `chat-respond.ts` L37-38 + `goal-setup.ts` L16 | ⚠️ 三处维护 |
| Goal update 关键词 | `chat-intents.ts` L80 | `chat-respond.ts` L39-40 + `goal-setup.ts` L17 | ⚠️ 三处维护 |

> **注**: 前端 `detectIntent()` 用于 demo 模式 fallback 路由；AI prompt 关键词由 LLM 使用做 intent classification。
> 两者功能不同（确定性 regex vs 概率性 LLM），但关键词应保持大致一致。
> 未来可抽取为 `packages/config/src/goal-keywords.ts` 共享。

### 9.7 置信度常量

| 文件 | 上下文 | 值 | 含义 |
|------|--------|------|------|
| `goal-handler.ts` | create 成功响应 | `1.0` | 完全确信 |
| `goal-handler.ts` | form 卡片响应 | `0.9` | 高确信但未完成 |
| `goal-handler.ts` | list/progress 响应 | `1.0` | 完全确信 |
| `goal-handler.ts` | 无匹配 fallback | `0.7`~`0.8` | 中确信 |
| `goal-setup.ts` prompt | 提取置信度公式 | `0.5 base + 0.1/field` | 5 字段渐进式 |

> 这些值是 FEAT-7 建立的模式延续，当前 acceptable。
