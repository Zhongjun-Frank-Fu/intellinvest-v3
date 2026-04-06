# FEAT-9: Chat→Task 连通 — Tech Spec

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 1.0.0 |
| 创建 | 2026-03-20 |
| 最后更新 | 2026-03-20 |
| 关联 | [Workflow Design](FEAT9_WORKFLOW_DESIGN.md) · [Sprint Plan](FEAT9_SPRINT_PLAN.md) · [CLAUDE.md](../CLAUDE.md) |

---

## 1. Overview

让用户在 Chat 中直接管理投资执行任务：查看今日任务、生成新任务、完成/跳过任务、查看进度统计。跟随 FEAT-7 (Chat→Strategy) 和 FEAT-8 (Chat→Goal) 建立的命令桥接架构模式。

---

## 2. New Files

| # | 文件 | 包 | 用途 | Sprint Task |
|---|------|------|------|-------------|
| N1 | `packages/ai/src/prompts/task-setup.ts` | @intellinvest/ai | Task sub-intent 分类 + 参数提取 PromptSpec | CT-1 |
| N2 | `packages/contracts/schemas/ai/task-setup-response.schema.json` | @intellinvest/contracts | AI 输出 Schema | CT-2 |
| N3 | `apps/api/src/modules/chat/task-handler.ts` | @intellinvest/api | Chat→Task 桥接 handler | CT-6 |
| N4 | `apps/api/src/__tests__/chat-task.test.ts` | @intellinvest/api | 集成测试 | CT-9 |

## 3. Modified Files

| # | 文件 | 改动范围 | Sprint Task |
|---|------|----------|-------------|
| M1 | `packages/ai/src/prompts/defaults.ts` | 注册 taskSetupSpec | CT-3 |
| M2 | `packages/domain/src/repositories/daily-task.repository.ts` | 新增 3 方法 | CT-4 |
| M3 | `packages/domain/src/repositories/strategy.repository.ts` | 新增 findActiveByUserId | CT-5 |
| M4 | `apps/api/src/modules/chat/routes.ts` | Task command dispatch | CT-7 |
| M5 | `packages/ai/src/prompts/chat-respond.ts` | Task command detection 章节 | CT-8 |
| M6 | `apps/web/src/lib/chat-cards.ts` | 4 种 card renderer | CT-10, CT-11 |
| M7 | `apps/web/src/pages/chat.astro` | Action handlers + demo template | CT-12, CT-14, CT-15 |
| M8 | `apps/web/src/lib/chat-intents.ts` | Intent mapping 更新 | CT-13 |
| M9 | `packages/config/src/constants.ts` | 新常量 | CT-17 |
| M10 | `packages/config/src/index.ts` | Re-export 新常量 | CT-17 |

---

## 4. Data Structures

### 4.1 TaskSetupResult (AI Output)

```typescript
// Source: packages/ai/src/prompts/task-setup.ts (PromptSpec output)
// Used by: apps/api/src/modules/chat/task-handler.ts

interface TaskSetupResult {
  intent_subtype: 'today' | 'generate' | 'complete' | 'summary';
  strategy_name: string | null;      // For "generate": which strategy to use
  task_identifier: string | null;    // For "complete": task title/asset fragment
  action: 'complete' | 'skip';      // For "complete": operation type
  note: string | null;               // For "complete": completion note
  time_range: 'today' | 'this_week' | 'this_month';  // For "summary"
  date: string | null;               // YYYY-MM-DD, default: today
  confidence: number;                // 0.0–1.0
}
```

### 4.2 Task Card Data Types

```typescript
// Source: apps/api/src/modules/chat/task-handler.ts
// Used by: apps/web/src/lib/chat-cards.ts

/** task_today card data */
interface TaskTodayData {
  date: string;                       // YYYY-MM-DD
  tasks: Array<{
    daily_task_id: string;
    title: string;
    action_type: string;              // buy/sell/hold/rebalance/monitor/research/alert
    target_asset: string | null;
    target_quantity: string | null;
    category: 'must' | 'should' | 'optional';
    status: string;                   // pending/in_progress/completed/skipped/deferred
    strategy_name: string | null;     // Resolved from JOIN chain
    rationale: string | null;         // From parent task description
  }>;
  stats: {
    total: number;
    completed: number;
    pending: number;
    skipped: number;
    completion_pct: number;           // 0–100
  };
}

/** task_generated card data */
interface TaskGeneratedData {
  strategy_name: string;
  strategy_id: string;
  tasks_created: number;
  tasks: Array<{
    daily_task_id: string;
    title: string;
    action_type: string;
    target_asset: string | null;
    category: 'must' | 'should' | 'optional';
    due_date: string;
    rationale: string | null;
  }>;
  date_range: string;                 // "YYYY-MM-DD ~ YYYY-MM-DD"
  auto_generated_tactics: boolean;    // true if tactics were created as part of this flow
}

/** task_completed card data */
interface TaskCompletedData {
  daily_task_id: string;
  title: string;
  action: 'completed' | 'skipped';
  note: string | null;
  updated_stats: {
    total: number;
    completed: number;
    pending: number;
    completion_pct: number;
  };
}

/** task_summary card data */
interface TaskSummaryData {
  period: 'today' | 'this_week' | 'this_month';
  date_range: string;                 // "YYYY-MM-DD ~ YYYY-MM-DD"
  overall: {
    total: number;
    completed: number;
    skipped: number;
    pending: number;
    completion_pct: number;
  };
  by_category: Record<string, {       // must/should/optional
    total: number;
    completed: number;
    completion_pct: number;
  }>;
  by_action_type: Record<string, number>;  // buy: 6, monitor: 5, ...
}
```

### 4.3 JSON Schema: task-setup-response

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://intellinvest.dev/schemas/ai/task-setup-response.schema.json",
  "title": "Task Setup Response",
  "description": "任务管理 sub-intent 分类 + 参数提取 — use_case: task.setup",
  "type": "object",
  "properties": {
    "intent_subtype": {
      "type": "string",
      "enum": ["today", "generate", "complete", "summary"]
    },
    "strategy_name": {
      "type": ["string", "null"],
      "description": "策略名称（用于 generate sub-intent）"
    },
    "task_identifier": {
      "type": ["string", "null"],
      "description": "任务标识片段（用于 complete sub-intent）"
    },
    "action": {
      "type": "string",
      "enum": ["complete", "skip"],
      "default": "complete"
    },
    "note": {
      "type": ["string", "null"],
      "maxLength": 500
    },
    "time_range": {
      "type": "string",
      "enum": ["today", "this_week", "this_month"],
      "default": "today"
    },
    "date": {
      "type": ["string", "null"],
      "format": "date"
    },
    "confidence": {
      "type": "number",
      "minimum": 0,
      "maximum": 1
    }
  },
  "required": ["intent_subtype", "confidence"],
  "additionalProperties": false
}
```

---

## 5. API Contracts

### 5.1 Command Dispatch (Modified Endpoint)

#### POST /v3/chat

**改动**: 在 Goal dispatch 之后新增 Task dispatch block。

```typescript
// After Goal dispatch (L165-175 of routes.ts)
if (
  intent?.category === 'command' &&
  intent.target_module === 'task'
) {
  extractMemoriesAsync(parsed.data.message, responseText, request.user.sub, request.traceId);
  if (parsed.data._setup_state) {
    output._setup_state = parsed.data._setup_state;
  }
  return handleTaskCommand(request, reply, parsed.data.message, output, container);
}
```

**Response formats** (all wrapped in standard `ok()` envelope):

##### Sub-intent: today

```json
{
  "ok": true,
  "data": {
    "response_text": "今天有 5 个投资任务待完成：",
    "intent": { "category": "command", "target_module": "task", "target_command": null, "confidence": 1.0 },
    "suggested_actions": [
      { "action_type": "navigate", "label": "查看所有任务", "href": "/tasks" }
    ],
    "requires_confirmation": false,
    "card_data": {
      "card_type": "task_today",
      "title": "今日任务",
      "data": { "date": "2026-03-20", "tasks": [...], "stats": {...} }
    },
    "emotion": "neutral",
    "ai_run_id": "...",
    "usage": {...}
  }
}
```

##### Sub-intent: generate

```json
{
  "ok": true,
  "data": {
    "response_text": "已为策略「退休稳健策略」生成 5 个执行任务：",
    "intent": { "category": "command", "target_module": "task", "target_command": null, "confidence": 1.0 },
    "card_data": {
      "card_type": "task_generated",
      "title": "任务已生成",
      "data": { "strategy_name": "...", "tasks_created": 5, "tasks": [...], ... }
    }
  }
}
```

##### Sub-intent: complete

```json
{
  "ok": true,
  "data": {
    "response_text": "已完成「买入 AAPL 50 股」任务 ✓",
    "card_data": {
      "card_type": "task_completed",
      "title": "任务已完成",
      "data": { "daily_task_id": "...", "title": "...", "action": "completed", "updated_stats": {...} }
    }
  }
}
```

##### Sub-intent: summary

```json
{
  "ok": true,
  "data": {
    "response_text": "本周任务完成率 67%：",
    "card_data": {
      "card_type": "task_summary",
      "title": "本周任务进度",
      "data": { "period": "this_week", "overall": {...}, "by_category": {...}, "by_action_type": {...} }
    }
  }
}
```

### 5.2 Existing Endpoints Used (No Changes)

| Endpoint | Used By | For |
|----------|---------|-----|
| `PATCH /v3/tasks/daily/:id/complete` | chat.astro action handler | Complete from card button |
| `PATCH /v3/tasks/daily/:id/skip` | chat.astro action handler | Skip from card button |

---

## 6. Internal Function Signatures

### 6.1 task-handler.ts

```typescript
// File: apps/api/src/modules/chat/task-handler.ts
// Sprint Task: CT-6

import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';

/**
 * Main entry point: Chat→Task bridge.
 * Called from chat/routes.ts when intent.category = "command"
 * and intent.target_module = "task".
 */
export async function handleTaskCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
): Promise<unknown>;

// ─── Internal sub-handlers ───

/**
 * Query today's daily tasks from DB.
 * Falls back to empty state with guidance if no tasks exist.
 */
async function handleTaskToday(
  userId: string,
  date: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown>;

/**
 * Generate tasks for a strategy.
 * Flow: match strategy → find tactics (or generate) → AI task.generate → persist → card
 */
async function handleTaskGenerate(
  setup: TaskSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown>;

/**
 * Complete or skip a daily task.
 * Fuzzy-matches task by identifier against today's pending tasks.
 */
async function handleTaskComplete(
  setup: TaskSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown>;

/**
 * Aggregate task completion statistics for a date range.
 */
async function handleTaskSummary(
  setup: TaskSetupResult,
  userId: string,
  container: Container,
  request: FastifyRequest,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
): Promise<unknown>;

// ─── Helpers ───

/**
 * Fuzzy-match a task identifier against a list of daily tasks.
 * Matches on: title (partial), target_asset (exact), action_type.
 * Returns matched tasks sorted by relevance score.
 */
function matchTasks(
  identifier: string,
  tasks: Array<{ dailyTask: Record<string, unknown>; task: Record<string, unknown> }>,
): Array<{ item: typeof tasks[0]; score: number }>;

/**
 * Fuzzy-match a strategy name against user's active strategies.
 */
function matchStrategy(
  name: string | null,
  strategies: Array<Record<string, unknown>>,
): Record<string, unknown> | null;

/**
 * Build task stats from a list of daily tasks.
 */
function buildTaskStats(
  tasks: Array<{ dailyTask: Record<string, unknown> }>,
): { total: number; completed: number; pending: number; skipped: number; completion_pct: number };

/**
 * Compute date range for a given time_range value.
 */
function getDateRange(
  timeRange: 'today' | 'this_week' | 'this_month',
): { startDate: string; endDate: string };

/**
 * Map action_type to Material Symbols icon name.
 */
function actionTypeIcon(actionType: string): string;
```

### 6.2 DailyTaskRepository Extensions

```typescript
// File: packages/domain/src/repositories/daily-task.repository.ts
// Sprint Task: CT-4

/**
 * Find pending daily tasks for a user on a specific date.
 * Used for AI context injection (tells AI what tasks exist today).
 */
async findPendingByDateAndUser(
  userId: string,
  date: string,
): Promise<Array<{ dailyTask: typeof dailyTasks.$inferSelect; task: typeof tasks.$inferSelect }>>;

/**
 * Aggregate task counts by status and category for a date range.
 * Used by task_summary card.
 *
 * JOIN chain: daily_tasks → tasks → tactics → strategy_versions → strategies (for userId)
 */
async countByDateRangeAndUser(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<Array<{ status: string; category: string; action_type: string; count: number }>>;

/**
 * Find daily tasks with full task details for a date range.
 * Used by task_summary for detailed breakdown.
 */
async findByDateRangeAndUser(
  userId: string,
  startDate: string,
  endDate: string,
  limit: number,
  offset: number,
): Promise<Array<{ dailyTask: typeof dailyTasks.$inferSelect; task: typeof tasks.$inferSelect }>>;
```

### 6.3 StrategyRepository Extension

```typescript
// File: packages/domain/src/repositories/strategy.repository.ts
// Sprint Task: CT-5

/**
 * Find active strategies for a user.
 * Used to provide AI context for task generation strategy matching.
 */
async findActiveByUserId(userId: string): Promise<Array<typeof strategies.$inferSelect>>;
```

---

## 7. AI / Prompt Engineering

### 7.1 task-setup PromptSpec

```typescript
// File: packages/ai/src/prompts/task-setup.ts
// Sprint Task: CT-1

export const taskSetupSpec: PromptSpec = {
  id: 'task-setup',
  version: '1.0.0',
  use_case: 'task.setup',
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 512,
  temperature: 0.1,
  output_schema_ref: 'ai/task-setup-response.schema.json',

  system_prompt: `You are IntelliInvest's task management assistant.
Classify user intent and extract parameters for task operations.

## Sub-Intent Classification

Determine which task operation the user wants:
- "today": View today's tasks. Keywords: 今天有什么任务, 今天做什么, 今日待办, today's tasks, what should I do today, daily tasks, my tasks, what to do
- "generate": Generate new tasks from a strategy. Keywords: 生成任务, 创建任务, 任务计划, generate tasks, create tasks, make a task plan
- "complete": Mark a task as done or skip it. Keywords: 完成, 做完了, 标记完成, done, mark complete, finished, skip, 跳过, 今天不做
- "summary": View task completion statistics. Keywords: 任务进展, 任务进度, 完成率, 统计, task progress, completion rate, weekly review, how am I doing with tasks

If ambiguous between today and summary, prefer "today".
If ambiguous between generate and today, check for creation verbs (生成/create/generate).

## Parameters to Extract

| Field | Used By | Type | Default |
|-------|---------|------|---------|
| intent_subtype | all | enum | required |
| strategy_name | generate | string or null | null (use latest active) |
| task_identifier | complete | string or null | null |
| action | complete | "complete" or "skip" | "complete" |
| note | complete | string or null | null |
| time_range | today/summary | "today"/"this_week"/"this_month" | "today" for today, "this_week" for summary |
| date | today | YYYY-MM-DD or null | null (means today) |

## Task Matching for "complete"

Extract enough info to identify the task:
- Title fragment: "买入 AAPL" → task_identifier: "买入 AAPL"
- Asset name: "AAPL 的任务" → task_identifier: "AAPL"
- Category: "最重要的任务" → task_identifier: "must" (category-based)
- If user says "skip" or "跳过" or "今天不做" → action: "skip"
- If user provides a reason, extract as note

## Output Format

Respond ONLY with raw JSON. No markdown, no code fences.`,

  user_template: `Classify intent and extract parameters:

Message: {{user_message}}
User's active strategies: {{active_strategies}}
Today's pending tasks: {{pending_tasks}}

Output JSON with: intent_subtype, strategy_name, task_identifier, action, note, time_range, date, confidence.`,
};
```

### 7.2 chat-respond.ts Addition

```
## Command Detection (Task Management)

When the user wants to VIEW, GENERATE, COMPLETE, or CHECK PROGRESS of investment tasks, set:
  "intent": { "category": "command", "target_module": "task", "target_command": null, "confidence": 0.9 }

Trigger keywords (Chinese — Today): "今天有什么任务", "今天做什么", "今日待办", "有什么要做的"
Trigger keywords (English — Today): "today's tasks", "what should I do today", "daily tasks", "what to do today"
Trigger keywords (Chinese — Generate): "生成任务", "帮我生成执行任务", "给XX策略生成任务"
Trigger keywords (English — Generate): "generate tasks", "create tasks for", "make a task plan"
Trigger keywords (Chinese — Complete): "完成XX任务", "做完了", "标记完成", "跳过XX"
Trigger keywords (English — Complete): "mark task done", "complete task", "skip task", "done with"
Trigger keywords (Chinese — Summary): "任务进展", "完成率", "这周任务", "任务统计"
Trigger keywords (English — Summary): "task progress", "completion rate", "weekly task review"

When task command is detected, provide brief acknowledgment. Set card_data to null.

DO NOT trigger task command for:
  "什么是每日任务" / "what is a daily task" → education
  "任务管理怎么用" / "how does task management work" → education
```

### 7.3 Token Budget

| 场景 | 调用链 | ~Input | ~Output | ~Total |
|------|--------|--------|---------|--------|
| 查看今日任务 | emotion + respond + task.setup | ~2500 | ~500 | ~3000 |
| 生成任务（有 Tactics） | emotion + respond + task.setup + task.generate × N | ~4000 | ~2000 | ~6000 |
| 生成任务（无 Tactics） | + tactic.generate | ~6000 | ~3000 | ~9000 |
| 完成任务 | emotion + respond + task.setup | ~2500 | ~300 | ~2800 |
| 任务统计 | emotion + respond + task.setup | ~2500 | ~400 | ~2900 |

---

## 8. Frontend Rendering

### 8.1 Card: task_today

**注册位置**: `apps/web/src/lib/chat-cards.ts` → `renderCardData()` switch
**Sprint Task**: CT-10

**Input Data**:

| Field | Type | Rendered As |
|-------|------|-------------|
| date | string | Header date badge |
| tasks | array | Task list with action buttons |
| stats | object | Progress bar + counts |

**HTML Structure (pseudo)**:
```html
<div class="rounded-xl border border-border bg-surface p-5" role="region" aria-label="Today's Tasks">
  <!-- Header -->
  <div class="flex items-center justify-between mb-4">
    <h3 class="font-semibold text-text">今日任务</h3>
    <span class="text-xs px-2 py-1 rounded bg-surface-alt text-text-muted">2026-03-20</span>
  </div>

  <!-- Progress bar -->
  <div class="mb-4">
    <div class="flex justify-between text-xs text-text-muted mb-1">
      <span>完成进度</span>
      <span>2/5 (40%)</span>
    </div>
    <div class="h-2 rounded-full bg-border">
      <div class="h-2 rounded-full bg-accent" style="width: 40%"></div>
    </div>
  </div>

  <!-- Task list -->
  <div class="space-y-2">
    <!-- Per task row -->
    <div class="flex items-center gap-3 p-3 rounded-lg bg-surface-alt">
      <span class="material-symbols-outlined text-sm">{icon}</span>
      <div class="flex-1 min-w-0">
        <div class="text-sm font-medium text-text truncate">{title}</div>
        <div class="text-xs text-text-muted">{strategy_name}</div>
      </div>
      <span class="text-xs px-2 py-0.5 rounded-full {category-color}">{category}</span>
      <button data-action-type="complete_task" data-task-id="{id}"
              class="p-1.5 rounded-md hover:bg-accent/10 text-accent">
        <span class="material-symbols-outlined text-sm">check_circle</span>
      </button>
      <button data-action-type="skip_task" data-task-id="{id}"
              class="p-1.5 rounded-md hover:bg-warning/10 text-text-muted">
        <span class="material-symbols-outlined text-sm">skip_next</span>
      </button>
    </div>
  </div>
</div>
```

**Category colors**:
- `must` → `bg-red-500/10 text-red-400`
- `should` → `bg-amber-500/10 text-amber-400`
- `optional` → `bg-slate-500/10 text-slate-400`

**Action Type Icons**:
- `buy` → `shopping_cart`
- `sell` → `sell`
- `hold` → `front_hand`
- `rebalance` → `balance`
- `monitor` → `monitoring`
- `research` → `search`
- `alert` → `notifications`

### 8.2 Card: task_generated

**Sprint Task**: CT-11

```html
<div class="rounded-xl border border-border bg-surface p-5" role="region" aria-label="Tasks Generated">
  <div class="flex items-center gap-2 mb-3">
    <span class="material-symbols-outlined text-accent">task_alt</span>
    <h3 class="font-semibold text-text">任务已生成</h3>
  </div>
  <div class="text-xs text-text-muted mb-3">
    策略: {strategy_name} · {date_range} · 共 {tasks_created} 个任务
  </div>
  <!-- Compact task list (no action buttons — just view) -->
  <div class="space-y-1.5">
    {tasks.map → <div class="flex items-center gap-2 text-sm">
      <span class="w-1.5 h-1.5 rounded-full {category-dot}"></span>
      <span class="text-text">{title}</span>
      <span class="text-text-muted text-xs ml-auto">{due_date}</span>
    </div>}
  </div>
  <div class="mt-4 flex gap-2" data-card-actions>
    <button data-action-type="navigate" data-href="/tasks"
            class="rounded-lg bg-primary px-3 py-1.5 text-xs text-white">查看所有任务</button>
  </div>
</div>
```

### 8.3 Card: task_completed

**Sprint Task**: CT-11

```html
<div class="rounded-xl border border-accent/30 bg-accent/5 p-5" role="region" aria-label="Task Completed">
  <div class="flex items-center gap-2 mb-2">
    <span class="material-symbols-outlined text-accent">check_circle</span>
    <h3 class="font-semibold text-text">{action === 'completed' ? '任务已完成' : '任务已跳过'}</h3>
  </div>
  <div class="text-sm text-text mb-3">{title}</div>
  {note ? <div class="text-xs text-text-muted mb-3">备注: {note}</div> : ''}
  <!-- Updated progress bar -->
  <div class="flex justify-between text-xs text-text-muted mb-1">
    <span>今日进度</span>
    <span>{completed}/{total} ({completion_pct}%)</span>
  </div>
  <div class="h-2 rounded-full bg-border">
    <div class="h-2 rounded-full bg-accent" style="width: {completion_pct}%"></div>
  </div>
</div>
```

### 8.4 Card: task_summary

**Sprint Task**: CT-11

```html
<div class="rounded-xl border border-border bg-surface p-5" role="region" aria-label="Task Summary">
  <h3 class="font-semibold text-text mb-1">{title}</h3>
  <div class="text-xs text-text-muted mb-4">{date_range}</div>

  <!-- Overall stats -->
  <div class="grid grid-cols-4 gap-3 mb-4">
    <div class="text-center">
      <div class="text-lg font-bold text-text">{total}</div>
      <div class="text-xs text-text-muted">总计</div>
    </div>
    <div class="text-center">
      <div class="text-lg font-bold text-accent">{completed}</div>
      <div class="text-xs text-text-muted">已完成</div>
    </div>
    <div class="text-center">
      <div class="text-lg font-bold text-warning">{skipped}</div>
      <div class="text-xs text-text-muted">跳过</div>
    </div>
    <div class="text-center">
      <div class="text-lg font-bold text-text-muted">{pending}</div>
      <div class="text-xs text-text-muted">待处理</div>
    </div>
  </div>

  <!-- Progress bar (overall) -->
  <div class="h-3 rounded-full bg-border mb-4 flex overflow-hidden">
    <div class="bg-accent" style="width: {completed_pct}%"></div>
    <div class="bg-warning" style="width: {skipped_pct}%"></div>
  </div>

  <!-- By category breakdown -->
  <div class="space-y-2">
    {by_category → <div class="flex items-center justify-between text-xs">
      <span class="px-2 py-0.5 rounded-full {cat-color}">{category}</span>
      <span class="text-text-muted">{completed}/{total} ({completion_pct}%)</span>
    </div>}
  </div>
</div>
```

### 8.5 Event Handler Additions (chat.astro)

| Event | Trigger Element | API Endpoint | Result |
|-------|----------------|-------------|--------|
| click | `[data-action-type="complete_task"]` | `PATCH /v3/tasks/daily/${taskId}/complete` | Toast + grey out row |
| click | `[data-action-type="skip_task"]` | `PATCH /v3/tasks/daily/${taskId}/skip` | Toast + grey out row |
| click | `[data-action-type="generate_tasks_for_strategy"]` | Chat message | Append message to input |

---

## 9. Test Strategy

### 9.1 Integration Tests

| # | 测试用例 | 输入 | 预期 | Sprint Task |
|---|----------|------|------|-------------|
| T1 | 查看今日任务 (有任务) | AI mock → today + 已有 daily_tasks | 200 + task_today card + stats | CT-9 |
| T2 | 查看今日任务 (无任务, 有策略) | AI mock → today + 无 tasks | 200 + 引导文本 "帮您生成任务" | CT-9 |
| T3 | 查看今日任务 (无任务, 无策略) | AI mock → today + 无 strategy | 200 + 引导文本 "请先创建策略" | CT-9 |
| T4 | 生成任务 (happy path) | AI mock → generate + 有 tactics | 200 + task_generated + DB 有 daily_tasks | CT-9 |
| T5 | 生成任务 (无 active strategy) | AI mock → generate + 无 strategy | 200 + 引导文本 | CT-9 |
| T6 | 完成任务 (匹配成功) | AI mock → complete + identifier 匹配 | 200 + task_completed + DB status=completed | CT-9 |
| T7 | 完成任务 (多个匹配) | AI mock → complete + 模糊匹配多个 | 200 + 候选列表 | CT-9 |
| T8 | 跳过任务 | AI mock → complete + action=skip | 200 + task_completed (action=skipped) | CT-9 |
| T9 | 任务统计 | AI mock → summary + 日期范围 | 200 + task_summary card | CT-9 |
| T10 | AI 失败 | orchestrator.execute throws | 500 + AI_ERROR | CT-9 |
| T11 | 非 task command 不触发 | AI mock → query intent | 200 + 普通 chat response | CT-9 |

### 9.2 Test Setup

```typescript
// Fixtures:
// - User with goal → strategy (active, status='active') → strategy_version → tactic → task → daily_task
// - AI orchestrator mock returning deterministic TaskSetupResult
// - Multiple daily_tasks for matching/stats tests

// Test helper: createTaskFixture(container, userId) → { strategy, tactic, task, dailyTask }
```

---

## 10. Constants

| 常量名 | 值 | 用途 | 文件 |
|--------|-----|------|------|
| `TASK_SETUP_TIMEOUT_MS` | `8_000` | task.setup AI 调用超时 | constants.ts |
| `TASK_GENERATE_MAX_PER_TACTIC` | `10` | 单个 tactic 最多生成任务数 | constants.ts |
| `TASK_SUMMARY_DEFAULT_RANGE` | `'this_week'` | summary 默认时间范围 | constants.ts |
| `TASK_MATCH_SCORE_THRESHOLD` | `0.5` | 任务模糊匹配最低分数 | constants.ts |

---

## 11. Dependency Graph

```
CT-1 ──┐
CT-2 ──┤
CT-3 ──┤──→ CT-6 ──→ CT-7 ──→ CT-9
CT-4 ──┤
CT-5 ──┘

CT-8 ─────────────────────────→ CT-9

CT-10 ──┐
CT-11 ──┤──→ CT-12
CT-13 ──┘
CT-14 ─────→ (depends on CT-10)

CT-6 ──→ CT-15 (FEAT-7 联动)
CT-6 ──→ CT-16 (auto tactic generation)
CT-6 ──→ CT-17 (constants)
```
