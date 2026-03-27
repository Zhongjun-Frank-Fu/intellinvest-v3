# FEAT-9: Chat→Task 连通 — Workflow Design

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 1.0.0 |
| 创建 | 2026-03-20 |
| 最后更新 | 2026-03-20 |
| 关联 | [FEAT-7 Chat→Strategy](FEAT7_SPRINT_PLAN.md) · [FEAT-8 Chat→Goal](FEAT8_TECH_SPEC.md) · [CLAUDE.md](../CLAUDE.md) |

---

## 1. 问题分析

### 1.1 当前断裂

```
Chat: "今天有什么任务？"  → task_plan card（AI 凭空生成的示例数据，非 DB 真实任务）
Chat: "帮我生成执行任务"  → task_plan card（展示数据，不触发实际 task.generate 链路）
Chat: "完成买入 AAPL 的任务" → 无法操作，需去 Tasks 页面手动点击 complete
```

### 1.2 核心缺口

| 缺口 | 影响 |
|------|------|
| Chat 无法读取真实 daily_tasks 数据 | 用户在 Chat 中看到的任务列表是 AI 幻觉 |
| Chat 无法触发 task.generate 链路 | "帮我生成任务" 只产出展示卡片，不写 DB |
| Chat 无法完成/跳过任务 | 用户必须离开 Chat 去 Tasks 页面操作 |
| 无任务进度概览 | 用户无法快速了解今天/本周任务执行情况 |

### 1.3 数据流依赖

```
Strategy → StrategyVersion → Tactic → Task → DailyTask
                                       ↑              ↑
                                  task.generate    scheduled
                                   (AI call)       by date
```

Task 生成的前置条件：用户必须有至少一个 Strategy（含 Tactic）。无 Strategy 时应引导至 Goal/Strategy 创建流程。

---

## 2. 目标架构

### 2.1 目标状态

```
Chat: "今天有什么任务？"
  → task-handler.ts → dailyTaskRepo.findByDateAndUser(today)
  → task_today card（真实 DB 数据 + 完成率 + action buttons）

Chat: "帮我的退休策略生成任务"
  → task-handler.ts → match strategy → tactic.generate → task.generate → dailyTask 创建
  → task_generated card（新建任务列表 + "查看详情" button）

Chat: "完成买入 AAPL 的任务"
  → task-handler.ts → match daily task → dailyTaskRepo.complete()
  → task_completed card（✓ 标记 + 更新进度条）

Chat: "这周任务进展怎么样？"
  → task-handler.ts → aggregate stats for date range
  → task_summary card（完成率环形图 + 分类统计）
```

### 2.2 命令分发流

```
用户消息
  ↓
chat.respond (AI — intent detection)
  ↓
intent.category = "command"
intent.target_module = "task"
intent.target_command = null  ← task-handler 自行分类 sub-intent
  ↓
routes.ts → handleTaskCommand()
  ↓
task.setup (AI — sub-intent 分类 + 参数提取)
  ↓
┌───────────┬────────────┬────────────┬──────────────┐
│  today    │  generate  │  complete  │   summary    │
│ 查看今日  │ 生成任务   │ 完成任务   │ 进度统计     │
│ DB 查询   │ AI chain   │ DB 更新    │ DB 聚合      │
└───────────┴────────────┴────────────┴──────────────┘
  ↓             ↓              ↓              ↓
task_today   task_generated  task_completed  task_summary
  card          card           card            card
```

---

## 3. Sub-Intent 定义

### 3.1 today — 查看今日任务

**触发词**:
- CN: "今天有什么任务", "今天做什么", "今日待办", "今天的任务", "有什么要做的"
- EN: "what should I do today", "today's tasks", "my tasks", "daily tasks", "what to do"

**流程**:
1. `dailyTaskRepo.findByDateAndUser(userId, today, 20, 0)` 查询今日任务
2. 无任务 → 检查是否有活跃 Strategy → 引导生成任务 or 引导创建 Strategy
3. 有任务 → 构建 `task_today` card，含 action buttons (complete/skip)

**输出卡片**: `task_today`
```json
{
  "card_type": "task_today",
  "title": "今日任务",
  "data": {
    "date": "2026-03-20",
    "tasks": [
      {
        "daily_task_id": "dt_xxx",
        "title": "买入 AAPL 50 股",
        "action_type": "buy",
        "target_asset": "AAPL",
        "target_quantity": "50",
        "category": "must",
        "status": "pending",
        "strategy_name": "退休稳健策略",
        "rationale": "基于当前价格低于支撑位，符合定投计划"
      }
    ],
    "stats": {
      "total": 5,
      "completed": 2,
      "pending": 3,
      "completion_pct": 40
    }
  }
}
```

### 3.2 generate — 生成执行任务

**触发词**:
- CN: "生成任务", "帮我生成执行任务", "给XX策略生成任务", "任务计划"
- EN: "generate tasks", "create tasks", "make a task plan", "generate daily tasks"

**流程**:
1. 从消息中提取策略名称 (AI extraction)
2. 如果指定了策略名称 → `strategyRepo` 模糊匹配
3. 如果没有指定 → 使用最新的 active strategy
4. 如果没有 active strategy → 返回引导卡片 ("您还没有活跃策略")
5. 查找策略的最新 StrategyVersion → 获取 Tactics
6. 如果没有 Tactics → 调用 `tactic.generate` 先生成战术
7. 对每个 Tactic 调用 `task.generate` 生成任务
8. 写入 `tasks` + `daily_tasks` 表
9. 返回 `task_generated` card

**输出卡片**: `task_generated`
```json
{
  "card_type": "task_generated",
  "title": "任务已生成",
  "data": {
    "strategy_name": "退休稳健策略",
    "strategy_id": "str_xxx",
    "tasks_created": 5,
    "tasks": [
      {
        "daily_task_id": "dt_xxx",
        "title": "买入 VOO 10 股",
        "action_type": "buy",
        "target_asset": "VOO",
        "category": "must",
        "due_date": "2026-03-20",
        "rationale": "月度定投执行"
      }
    ],
    "date_range": "2026-03-20 ~ 2026-03-26"
  }
}
```

### 3.3 complete — 完成/跳过任务

**触发词**:
- CN: "完成XX任务", "标记完成", "做完了", "跳过XX", "今天不做XX"
- EN: "mark done", "complete task", "done with", "skip task", "skip today"

**流程**:
1. AI 从消息中提取: task 标识 (title/asset/action_type) + 操作 (complete/skip) + 备注
2. 查询今日 pending 任务，模糊匹配
3. 匹配到唯一任务 → 执行 complete/skip
4. 匹配到多个 → 返回澄清列表让用户选择
5. 未匹配 → "没有找到匹配的任务" + 显示今日任务列表
6. 返回 `task_completed` card

**输出卡片**: `task_completed`
```json
{
  "card_type": "task_completed",
  "title": "任务已完成",
  "data": {
    "daily_task_id": "dt_xxx",
    "title": "买入 AAPL 50 股",
    "action": "completed",
    "note": null,
    "updated_stats": {
      "total": 5,
      "completed": 3,
      "pending": 2,
      "completion_pct": 60
    }
  }
}
```

### 3.4 summary — 任务进度统计

**触发词**:
- CN: "任务进展", "任务完成率", "这周完成了多少", "任务统计"
- EN: "task progress", "task summary", "weekly review", "completion rate"

**流程**:
1. AI 从消息中提取时间范围 (today/this_week/this_month)，默认 this_week
2. 按日期范围聚合 daily_tasks 统计
3. 按 category (must/should/optional) 和 status 分组
4. 返回 `task_summary` card

**输出卡片**: `task_summary`
```json
{
  "card_type": "task_summary",
  "title": "本周任务进度",
  "data": {
    "period": "this_week",
    "date_range": "2026-03-16 ~ 2026-03-20",
    "overall": {
      "total": 15,
      "completed": 10,
      "skipped": 2,
      "pending": 3,
      "completion_pct": 67
    },
    "by_category": {
      "must": { "total": 5, "completed": 5, "completion_pct": 100 },
      "should": { "total": 7, "completed": 4, "completion_pct": 57 },
      "optional": { "total": 3, "completed": 1, "completion_pct": 33 }
    },
    "by_action_type": {
      "buy": 6,
      "monitor": 5,
      "research": 4
    }
  }
}
```

---

## 4. PromptSpec 定义

### 4.1 task.setup — Sub-Intent 分类 + 参数提取

```typescript
{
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
- "today": View today's tasks. Keywords: 今天/today/daily/待办/what to do
- "generate": Generate new tasks from strategy. Keywords: 生成任务/generate tasks/create tasks
- "complete": Mark a task as done or skip. Keywords: 完成/做完了/done/mark complete/skip/跳过
- "summary": Task completion statistics. Keywords: 进展/进度/统计/summary/progress/completion rate

## Parameters to Extract
| Field | Used By | Type |
|-------|---------|------|
| intent_subtype | all | "today" | "generate" | "complete" | "summary" |
| strategy_name | generate | string or null (name of strategy to generate tasks for) |
| task_identifier | complete | string or null (task title, asset, or description fragment) |
| action | complete | "complete" or "skip" (default: "complete") |
| note | complete | string or null (completion/skip note) |
| time_range | today/summary | "today" | "this_week" | "this_month" (default: "today" for today, "this_week" for summary) |
| date | today | YYYY-MM-DD or null (default: today) |

Output ONLY raw JSON.`,

  user_template: `Classify intent and extract parameters:

Message: {{user_message}}
User's active strategies: {{active_strategies}}
Today's pending tasks: {{pending_tasks}}

Output JSON with: intent_subtype, strategy_name, task_identifier, action, note, time_range, date, confidence.`
}
```

---

## 5. 新增 Repository 方法

### 5.1 DailyTaskRepository 新增

```typescript
/** Count daily tasks by status for a user within a date range */
async countByDateRangeAndUser(
  userId: string,
  startDate: string,
  endDate: string,
): Promise<{ status: string; category: string; count: number }[]>

/** Find pending daily tasks for today (for AI context injection) */
async findPendingByDateAndUser(
  userId: string,
  date: string,
): Promise<Array<{ dailyTask: DailyTask; task: Task }>>
```

### 5.2 StrategyRepository 新增

```typescript
/** Find active strategies for a user (for task generation context) */
async findActiveByUserId(userId: string): Promise<Strategy[]>
```

---

## 6. 前端卡片

### 6.1 卡片类型注册

| card_type | 渲染函数 | 触发 sub-intent |
|-----------|----------|----------------|
| `task_today` | `renderTaskToday()` | today |
| `task_generated` | `renderTaskGenerated()` | generate |
| `task_completed` | `renderTaskCompleted()` | complete |
| `task_summary` | `renderTaskSummary()` | summary |

### 6.2 Action Buttons

| Button | data-action-type | API Call | 卡片 |
|--------|-----------------|----------|------|
| 完成 | `complete_task` | PATCH /v3/tasks/daily/:id/complete | task_today |
| 跳过 | `skip_task` | PATCH /v3/tasks/daily/:id/skip | task_today |
| 查看所有任务 | `navigate` | → /tasks | task_today, task_generated |
| 为此策略生成任务 | `generate_tasks_for_strategy` | Chat msg | task_today (empty state) |

### 6.3 Demo 模式

`chat-intents.ts` 的 `_chatTemplates['generate-tasks']` 需要更新为使用 `task_today` 卡片模板（含模拟数据 + 🏷️ Demo badge），而非当前的 AI 生成的 `task_plan` 卡片。

---

## 7. 与已有系统的交互

### 7.1 与 FEAT-7 (Chat→Strategy) 的联动

Strategy handler 的 `suggested_actions` 已包含 `{ action_type: 'generate_tasks', label: '生成任务', strategy_id }` 按钮。FEAT-9 需要在 chat.astro 中实现此按钮的事件处理，将其转为 Chat 消息触发 task generate 流程。

### 7.2 与 FEAT-8 (Chat→Goal) 的联动

Goal progress card 显示关联策略列表。FEAT-9 可扩展 goal progress card 添加 "生成任务" action，直接为该目标的策略生成执行任务。

### 7.3 与现有 Task Routes 的复用

Task handler 的 complete/skip 操作直接调用现有 `dailyTaskRepo.complete()` / `dailyTaskRepo.skip()`，不重复实现。事件发布使用相同的 `task.completed` / `task.skipped` 事件。

---

## 8. Token 预算

| 场景 | 调用链 | ~Input Tokens | ~Output Tokens | ~Total |
|------|--------|---------------|----------------|--------|
| 查看今日任务 | emotion → respond → task.setup → DB query | ~3000 | ~500 | ~3500 |
| 生成任务（有 Tactics） | emotion → respond → task.setup → task.generate × N | ~5000 | ~2000 | ~7000 |
| 生成任务（无 Tactics） | + tactic.generate | ~7000 | ~3000 | ~10000 |
| 完成任务 | emotion → respond → task.setup → DB update | ~3000 | ~300 | ~3300 |
| 任务统计 | emotion → respond → task.setup → DB aggregate | ~3000 | ~400 | ~3400 |

---

## 9. 错误处理

| 场景 | 处理 |
|------|------|
| 无活跃策略，请求生成任务 | 返回引导文本 + "创建策略" action button |
| 策略无 Tactics | 自动调用 `tactic.generate` 先生成 Tactics |
| 完成任务时匹配到多个 | 返回候选列表让用户选择 |
| 完成任务时未匹配 | 返回今日任务列表 |
| AI task.setup 超时 | 降级为 DB-only 查询（list today's tasks） |
| task.generate AI 调用失败 | 返回 500 + error message |
