# FEAT-9: Chat→Task 连通 — Sub-Sprint Plan

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 1.0.0 |
| 创建 | 2026-03-20 |
| 最后更新 | 2026-03-20 |
| 预估总工时 | ~5d |
| 前置依赖 | FEAT-7 (Chat→Strategy) ✅, FEAT-8 (Chat→Goal) ✅, Sprint 6 (AI Orchestrator) ✅ |
| 工作流设计 | [FEAT9_WORKFLOW_DESIGN.md](FEAT9_WORKFLOW_DESIGN.md) |
| 技术规格 | [FEAT9_TECH_SPEC.md](FEAT9_TECH_SPEC.md) |

### 关联文档

| 文档 | 关联内容 |
|------|----------|
| [FEAT7_SPRINT_PLAN.md](FEAT7_SPRINT_PLAN.md) | Chat→Strategy 桥接（参考架构） |
| [FEAT8_TECH_SPEC.md](FEAT8_TECH_SPEC.md) | Chat→Goal 桥接（参考架构） |
| [CC-06 Strategy→Task](cc/cc-strategy-task-flow.md) | 策略→任务生命周期 |
| [M-04 Task](modules/module-task.md) | Task Module 契约 |

---

## 总览

### 目标

将 Chat 模块的对话式交互与 Task 系统的结构化操作连通。用户在 Chat 中说"今天有什么任务"可看到真实 DB 任务列表，"帮我生成任务"可触发 Tactic→Task 生成链路并写入 DB，"完成买入 AAPL"可直接在 Chat 中标记任务完成。

### 当前断裂

```
Chat: "今天有什么任务？" → task_plan card（AI 幻觉数据，非 DB 真实任务）→ 用户需手动去 Tasks 页面
Chat: "完成买入任务"     → 无法操作（Chat 不能写 Task 数据）→ 用户需手动去 Tasks 页面点 Complete
```

### 目标状态

```
Chat: "今天有什么任务？"
  → task-handler → DB query → task_today card + [完成] [跳过] action buttons

Chat: "帮我生成任务"
  → task-handler → match strategy → tactic.generate → task.generate → DB persist
  → task_generated card + [查看详情] button

Chat: "完成买入 AAPL"
  → task-handler → match daily task → complete() → task_completed card + 更新进度

Chat: "这周任务进展？"
  → task-handler → aggregate stats → task_summary card + 完成率图表
```

---

## Phase 1: 后端核心（~2.5d）

> **目标**：后端完整链路可用 — Chat 中可查看/生成/完成真实 DB 任务

### CT-1: 创建 `task-setup` PromptSpec (0.25d)

**文件**: `packages/ai/src/prompts/task-setup.ts`

**交付物**:
- PromptSpec `id: 'task-setup'`, `version: '1.0.0'`
- `use_case: 'task.setup'`
- `temperature: 0.1`, `max_tokens: 512`
- System prompt: sub-intent 分类 (today/generate/complete/summary) + 参数提取
- User template: `{{user_message}}` + `{{active_strategies}}` + `{{pending_tasks}}`
- Output schema ref: `ai/task-setup-response.schema.json`

**依赖**: none

**验收标准**:
```bash
pnpm --filter @intellinvest/ai typecheck
```

### CT-2: 创建 task-setup-response JSON Schema (0.25d)

**文件**: `packages/contracts/schemas/ai/task-setup-response.schema.json`

**交付物**:
- JSON Schema: `$id: "ai/task-setup-response.schema.json"`
- Required: `intent_subtype`, `confidence`
- `intent_subtype`: enum `["today", "generate", "complete", "summary"]`
- Optional: `strategy_name`, `task_identifier`, `action`, `note`, `time_range`, `date`
- `action`: enum `["complete", "skip"]`
- `time_range`: enum `["today", "this_week", "this_month"]`

**依赖**: none

**验收标准**:
```bash
pnpm --filter @intellinvest/contracts run validate:schemas
pnpm --filter @intellinvest/contracts run compile:validators
```

### CT-3: 注册到 PromptRegistry (0.1d)

**文件**: `packages/ai/src/prompts/defaults.ts`

**交付物**:
- `import { taskSetupSpec } from './task-setup.js'`
- `registry.register(taskSetupSpec)`

**依赖**: CT-1

**验收标准**:
```bash
pnpm --filter @intellinvest/ai typecheck
```

### CT-4: 扩展 DailyTaskRepository (0.25d)

**文件**: `packages/domain/src/repositories/daily-task.repository.ts`

**交付物**:
- `findPendingByDateAndUser(userId, date)` — 查询今日 pending 任务（for AI context）
- `countByDateRangeAndUser(userId, startDate, endDate)` — 按日期范围统计（by status + category）
- `findByDateRangeAndUser(userId, startDate, endDate, limit, offset)` — 按日期范围查询任务列表

**依赖**: none

**验收标准**:
```bash
pnpm --filter @intellinvest/domain typecheck
```

### CT-5: 扩展 StrategyRepository (0.1d)

**文件**: `packages/domain/src/repositories/strategy.repository.ts`

**交付物**:
- `findActiveByUserId(userId)` — 查询用户的 active 策略（for task generation context）

**依赖**: none

**验收标准**:
```bash
pnpm --filter @intellinvest/domain typecheck
```

### CT-6: 实现 task-handler.ts (1d)

**文件**: `apps/api/src/modules/chat/task-handler.ts`

**交付物**:
- `handleTaskCommand(request, reply, userMessage, chatOutput, container)` 主入口
- `handleTaskToday()` — 查询今日任务 + 构建 task_today card
- `handleTaskGenerate()` — 匹配策略 → 获取/生成 Tactics → 调用 task.generate → 写 DB → task_generated card
- `handleTaskComplete()` — 模糊匹配任务 → complete/skip → task_completed card
- `handleTaskSummary()` — 聚合统计 → task_summary card
- 辅助函数: `matchTask()`, `matchStrategy()`, `buildTaskTodayStats()`
- 使用 `safePublish()` 发出 `task.completed` / `task.skipped` 事件

**依赖**: CT-1, CT-2, CT-3, CT-4, CT-5

**验收标准**:
```bash
pnpm --filter @intellinvest/api typecheck
```

### CT-7: 增强 chat/routes.ts 命令分发 (0.25d)

**文件**: `apps/api/src/modules/chat/routes.ts`

**改动**:
- Import `handleTaskCommand` from `./task-handler.js`
- 在 Goal dispatch 之后新增 Task dispatch:
  ```typescript
  if (intent?.category === 'command' && intent.target_module === 'task') {
    extractMemoriesAsync(parsed.data.message, responseText, request.user.sub, request.traceId);
    if (parsed.data._setup_state) { output._setup_state = parsed.data._setup_state; }
    return handleTaskCommand(request, reply, parsed.data.message, output, container);
  }
  ```

**依赖**: CT-6

**验收标准**:
- 命令分发正确路由
- 非 task 命令请求不受影响

### CT-8: 增强 chat-respond Prompt 命令检测 (0.25d)

**文件**: `packages/ai/src/prompts/chat-respond.ts`

**改动**:
- 在 `## Command Detection (Goal Management)` 之后新增 `## Command Detection (Task Management)` 章节
- Intent 格式: `{ "category": "command", "target_module": "task", "target_command": null }`
- 触发词定义（中英文 × 4 个 sub-intent）
- 排除规则: "什么是任务管理" → education, 不触发 command

**依赖**: none

**验收标准**:
```
输入: "今天有什么任务" → intent.category = "command", intent.target_module = "task"
输入: "什么是每日任务" → intent.category ≠ "command" (education)
```

### CT-9: 集成测试 (0.5d)

**文件**: `apps/api/src/__tests__/chat-task.test.ts`

**测试用例**:

| # | 用例 | 预期 |
|---|------|------|
| T1 | 查看今日任务 (有任务) | 200 + task_today card + stats |
| T2 | 查看今日任务 (无任务) | 200 + 引导文本 |
| T3 | 生成任务 (有 active strategy + tactics) | 200 + task_generated card + DB 有记录 |
| T4 | 生成任务 (无 active strategy) | 200 + 引导文本 ("请先创建策略") |
| T5 | 完成任务 (匹配成功) | 200 + task_completed card + DB status=completed |
| T6 | 完成任务 (无匹配) | 200 + 候选列表或"未找到" |
| T7 | 任务统计 | 200 + task_summary card + stats |
| T8 | AI 失败 → 优雅降级 | 500 + error message |

**依赖**: CT-1~8 全部完成

**验收标准**:
```bash
pnpm --filter @intellinvest/api test -- --filter chat-task
```

---

## Phase 2: 前端卡片（~1.5d）

> **目标**：用户在 Chat 界面看到真实任务列表，可通过按钮完成/跳过任务

### CT-10: `task_today` 卡片渲染 (0.5d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `case 'task_today':` 在 `renderCardData()` switch 中
- 卡片内容:
  - 日期标题 + 统计概览 (总数/已完成/待处理)
  - 任务列表: 每行含 action_type 图标 + title + category pill + 操作按钮
  - 完成率进度条
  - 空状态: "今天没有任务" + CTA
- Action buttons: `[完成]` `[跳过]` 每行内联，`data-action-type="complete_task"` / `"skip_task"`, `data-task-id="dt_xxx"`
- 遵循设计 token: `--color-surface`, `--color-border`

**依赖**: none (可与 Phase 1 并行)

**验收标准**:
- 渲染正确 HTML
- Action buttons 带正确 data attributes
- 无 XSS: 所有用户数据通过 `escapeHtml`

### CT-11: `task_generated` + `task_completed` + `task_summary` 卡片渲染 (0.5d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `case 'task_generated':` — 新建任务列表 + 策略关联 + 日期范围
- `case 'task_completed':` — ✓ 标记 + 更新后统计条
- `case 'task_summary':` — 完成率进度条 + 分类统计表格 + action_type 分布
- 所有卡片遵循 card 设计规范 (`rounded-xl border bg-surface p-5`)

**依赖**: none (可与 Phase 1 并行)

**验收标准**:
- 所有 4 种 card_type 注册并可渲染
- ARIA: `role="region"`, 适当 `aria-label`

### CT-12: ChatPanel action 执行逻辑 (0.25d)

**文件**: `apps/web/src/pages/chat.astro`

**改动**:
- 事件委托新增 handler:
  - `complete_task` → `PATCH /v3/tasks/daily/${taskId}/complete` + toast + 更新 card UI
  - `skip_task` → `PATCH /v3/tasks/daily/${taskId}/skip` + toast + 更新 card UI
  - `generate_tasks_for_strategy` → 发送 Chat 消息 "帮${strategyName}生成任务"
- Loading state: 按钮点击后显示 spinner

**依赖**: CT-10, CT-11

**验收标准**:
- 点击完成 → API 调用 → Toast → 按钮变为 ✓
- 点击跳过 → API 调用 → Toast → 按钮变为 ⏭️

### CT-13: Intent 检测更新 (0.25d)

**文件**: `apps/web/src/lib/chat-intents.ts`

**改动**:
- 更新 `generate-tasks` intent 检测（已存在，确保覆盖所有触发词）
- 增加 `task-complete` 和 `task-summary` 关键词（可选，合并为 `generate-tasks`）
- 更新 `INTENT_TO_CARD_TYPE`: `'generate-tasks': 'task_today'`
- 更新 `FOLLOW_UP_MAP['generate-tasks']`:
  ```
  ['完成最高优先级的任务', '帮我生成新的任务', '这周任务进展怎么样']
  ```
- 更新 `ACTION_MAP['generate-tasks']` 按钮
- 从 `TEXT_ONLY_INTENTS` 中移除 `'generate-tasks'`（如果存在）

**依赖**: none

**验收标准**:
- `detectIntent("今天做什么")` → `"generate-tasks"`
- `detectIntent("完成买入 AAPL")` → `"generate-tasks"`

### CT-14: Demo 模式模板 (0.25d)

**文件**: `apps/web/src/pages/chat.astro`

**改动**:
- 更新 `_chatTemplates['generate-tasks']` 为 `task_today` card 模板
- 含模拟任务数据 + 🏷️ Demo badge
- 保持与后端 card_data 格式一致

**依赖**: CT-10

**验收标准**:
- Demo 模式下发送 "今天做什么" → 展示 task_today 卡片

---

## Phase 3: 集成优化（~1d）

> **目标**：跨模块联动 + 边缘情况处理

### CT-15: FEAT-7 联动 — "生成任务" action button (0.25d)

**文件**: `apps/web/src/pages/chat.astro`

**改动**:
- Strategy result card 的 `generate_tasks` action button 点击时:
  - 自动发送 Chat 消息: "帮策略「${strategyName}」生成执行任务"
  - 触发 task command 流程

**依赖**: CT-6, CT-12

**验收标准**:
- 在 Strategy card 点击 "生成任务" → Chat 发送消息 → task_generated card 出现

### CT-16: 自动 Tactic 生成 (0.5d)

**文件**: `apps/api/src/modules/chat/task-handler.ts`

**改动**:
- 在 `handleTaskGenerate()` 中，如果策略有 StrategyVersion 但无 Tactics:
  1. 调用 `tactic.generate` AI 生成 Tactics
  2. 写入 `tactics` 表
  3. 然后继续调用 `task.generate`
- 进度反馈: 返回 card 时标注 `auto_generated_tactics: true`

**依赖**: CT-6

**验收标准**:
- 无 Tactics 的策略 → 自动生成 Tactics → 再生成 Tasks → DB 有记录

### CT-17: 常量提取 + 文档 (0.25d)

**文件**: `packages/config/src/constants.ts` + `packages/config/src/index.ts`

**交付物**:
- `TASK_SETUP_TIMEOUT_MS = 8_000`
- `TASK_GENERATE_MAX_PER_TACTIC = 10`
- `TASK_SUMMARY_DEFAULT_RANGE = 'this_week'`
- `TASK_MATCH_SCORE_THRESHOLD = 0.5`
- 在 index.ts 中 re-export

**依赖**: CT-6

**验收标准**:
```bash
pnpm typecheck
```

---

## 验收标准总览

### Phase 1 Gate

| 检查项 | 命令 |
|--------|------|
| 类型检查 | `pnpm typecheck` |
| Schema 校验 | `pnpm --filter @intellinvest/contracts run validate:schemas` |
| 集成测试 | `pnpm --filter @intellinvest/api test -- --filter chat-task` |
| 全部测试 | `pnpm test` (包括 FEAT-7/8 回归) |

### Phase 2 Gate

| 检查项 | 验证方式 |
|--------|---------|
| 卡片渲染 | Preview server + 手动测试 4 种 card_type |
| Action 执行 | 点击完成/跳过 → API 调用成功 → Toast |
| 无 XSS | 所有用户数据通过 escapeHtml |
| A11y | ARIA roles + keyboard navigation |

### Phase 3 Gate

| 检查项 | 验证方式 |
|--------|---------|
| FEAT-7 联动 | Strategy card → 生成任务 → task_generated card |
| 自动 Tactics | 无 Tactics 策略 → 自动生成 → 任务生成成功 |
| 回归 | FEAT-7 + FEAT-8 全部测试通过 |

---

## 风险与缓解

| 风险 | 影响 | 概率 | 缓解 |
|------|------|------|------|
| task.setup 参数提取不准 | 任务匹配失败 | 中 | Prompt 含详细映射 + 降级为列表选择 |
| Token 消耗高（generate 含 tactic + task） | 超 budget | 中 | BudgetChecker 限制 + tactic 按需生成 |
| 任务匹配歧义（多个任务含 AAPL） | 错误完成 | 中 | 返回候选列表让用户选择，不自动完成 |
| 无 Tactics 时自动生成耗时 | 用户等待过长 | 低 | 显示进度提示 + 限制 max_tokens |
| 并发完成同一任务 | 重复更新 | 低 | 先查 status，已完成则返回 "已经完成过了" |
| chat.respond 误判 task command | 查询变命令 | 低 | 排除规则 + "什么是" 类问题不触发 |

---

## 交付时间线

```
Day 1:  CT-1 + CT-2 + CT-3 + CT-8 + CT-4 + CT-5  (PromptSpec + Schema + Prompt 增强 + Repo 扩展)
Day 2:  CT-6                                        (Task handler — 核心逻辑)
Day 3:  CT-7 + CT-9                                 (Routes dispatch + 集成测试)
Day 4:  CT-10 + CT-11 + CT-13 + CT-14              (前端卡片 + Intent + Demo)
Day 5:  CT-12 + CT-15 + CT-16 + CT-17              (Action 执行 + 联动 + 优化)
Day 6*: Buffer                                       * 50% utilized — 边缘情况修复
```
