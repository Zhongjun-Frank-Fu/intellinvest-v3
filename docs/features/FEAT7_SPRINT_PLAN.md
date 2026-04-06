# FEAT-7: Chat→Strategy 连通 — Sub-Sprint Plan

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 1.0.0 |
| 创建 | 2026-03-20 |
| 最后更新 | 2026-03-20 |
| 预估总工时 | ~4.5d |
| 前置依赖 | Sprint 5 (Strategy CRUD) ✅, Sprint 6 (AI Orchestrator) ✅, FEAT-1 (Rich Cards) ✅, FEAT-4 (Intent Engine) ✅ |
| 设计文档 | [STRATEGY_CHAT_WORKFLOW.md](STRATEGY_CHAT_WORKFLOW.md) |
| CC Spec | [CC-20 Chat→Strategy Command Bridge](cc/cc-chat-strategy-command.md) |
| Tech Spec | [FEAT7_TECH_SPEC.md](FEAT7_TECH_SPEC.md) |

### 关联文档

| 文档 | 关联内容 |
|------|----------|
| [SPRINT_PLAN.md](../infrastructure/SPRINT_PLAN.md) | FEAT-7 主条目（CS-1~14） |
| [IMPLEMENTATION_STATUS.md](../project/IMPLEMENTATION_STATUS.md) | Section J + M9 里程碑 |
| [M-03 Strategy](modules/module-strategy.md) | Strategy Module 契约 |
| [M-08 AI Orchestration](modules/module-ai-orchestration.md) | PromptSpec 注册 |
| [CC-05 AI Flow](cc/cc-ai-orchestration-flow.md) | AI 请求生命周期 |
| [CC-06 Strategy→Task](cc/cc-strategy-task-flow.md) | 策略→任务生命周期 |
| [CC-11 Intent Routing](cc/cc-chat-intent-routing.md) | 意图分类与域路由 |
| [CC-13 Structured Output](cc/cc-chat-structured-output.md) | Chat 结构化输出协议 |

---

## 总览

### 目标

将 Chat 模块的对话式交互与 Strategy Hub 的结构化操作连通，让用户在 Chat 中说"帮我生成一个策略"后，系统自动提取参数、创建 Goal、调用 `strategy.generate`、写入 DB，并返回可操作的卡片（激活/生成任务/查看详情）。

### 当前断裂

```
Chat: "帮我生成策略" → strategy_report card（展示数据，无 DB 写入）→ 用户需手动去 Strategy 页面
```

### 目标状态

```
Chat: "帮我生成策略" → strategy.setup (参数提取) → auto-create Goal → strategy.generate → DB 写入
     → strategy_setup_result card + [激活策略] [生成任务] [查看详情] action buttons
```

---

## Phase 1: 基础连通（~2d）

> **目标**：后端完整链路可用 — Chat 内发消息可生成真实 Strategy DB 记录

### CS-1: 创建 `strategy-setup` PromptSpec (0.25d)

**文件**: `packages/ai/src/prompts/strategy-setup.ts`

**交付物**:
- PromptSpec `id: 'strategy-setup'`, `version: '1.0.0'`
- `use_case: 'strategy.setup'`
- `temperature: 0.1`, `max_tokens: 1024`
- System prompt: NL→结构化参数提取规则（9 个字段 + 中英文映射）
- User template: `{{user_message}}` + `{{conversation_context}}` + `{{existing_goals}}`
- Output schema ref: `ai/strategy-setup-response.schema.json`

**验收标准**:
```bash
# PromptSpec 类型检查通过
pnpm --filter @intellinvest/ai typecheck
```

### CS-2: 创建 strategy-setup-response JSON Schema (0.25d)

**文件**: `packages/contracts/schemas/ai/strategy-setup-response.schema.json`

**交付物**:
- 第 50 个 JSON Schema（现有 49 个）
- `$id: "ai/strategy-setup-response.schema.json"`
- Required: `ready`, `parameters`, `missing`, `confidence`
- `parameters` 对象含 9 个可空字段
- `risk_tolerance` / `investment_horizon` / `experience_level` 使用 enum

**验收标准**:
```bash
# Schema 校验通过
pnpm --filter @intellinvest/contracts run validate:schemas
# AJV 编译通过
pnpm --filter @intellinvest/contracts run compile:validators
```

### CS-3: 注册到 PromptRegistry (0.1d)

**文件**: `packages/ai/src/prompts/registry.ts`

**交付物**:
- `registry.set('strategy.setup', strategySetupSpec)`
- Orchestrator 可通过 `use_case: 'strategy.setup'` 调用

**验收标准**:
```typescript
// container.ts 中无需改动 — registry 自动注册
orchestrator.execute({ use_case: 'strategy.setup', ... }) // 不抛错
```

### CS-4: 实现 strategy-handler.ts (0.5d)

**文件**: `apps/api/src/modules/chat/strategy-handler.ts`

**交付物**:
- `handleStrategyGeneration(request, reply, userMessage, chatOutput, container)` 函数
- 5 步流程:
  1. 调用 `strategy.setup` 提取参数
  2. 检查 `ready` — 不足则返回 `strategy_setup_form` 卡片
  3. 解析或创建 Goal（existing_goal_name 匹配 / 新建）
  4. 调用 `strategy.generate` 生成策略 + 创建 Strategy + StrategyVersion
  5. 返回 `strategy_setup_result` 卡片 + action buttons
- `buildFormFields()` 辅助函数（7 个表单字段定义）
- `buildStrategyResponseText()` 辅助函数（策略摘要文本）
- 使用 `safePublish()` 发出 `strategy.created` 事件（source: 'chat'）

**依赖**: CS-1, CS-2, CS-3

**验收标准**:
```bash
pnpm --filter @intellinvest/api typecheck
```

### CS-5: 增强 chat/routes.ts 命令分发 (0.25d)

**文件**: `apps/api/src/modules/chat/routes.ts`

**改动**:
- 在 `POST /v3/chat` handler 中，`chat.respond` 返回后检测:
  ```typescript
  if (intent?.category === 'command' && intent.target_module === 'strategy' && intent.target_command === 'generate') {
    return handleStrategyGeneration(request, reply, parsed.data.message, output, container);
  }
  ```
- Import `handleStrategyGeneration` from `./strategy-handler.js`

**依赖**: CS-4

**验收标准**:
- 命令分发正确路由
- 非 command 请求不受影响（回归测试）

### CS-6: 增强 chat-respond Prompt 命令检测 (0.25d)

**文件**: `packages/ai/src/prompts/chat-respond.ts`

**改动**:
- 在 system_prompt 中新增 `## Command Detection` 章节
- 定义策略生成触发词（中英文）
- 定义 intent 输出格式: `intent.category = "command"`, `intent.target_module`, `intent.target_command`
- 定义排除规则（分析/优化/查看 ≠ 生成）

**验收标准**:
```
输入: "帮我为退休基金创建一个策略" → intent.category = "command"
输入: "分析一下我的策略" → intent.category ≠ "command"
```

### CS-7: 集成测试 (0.5d)

**文件**: `apps/api/src/__tests__/chat-strategy.test.ts`

**测试用例**:

| # | 用例 | 预期 |
|---|------|------|
| T1 | 单轮完成: 足够参数 → 生成策略 | 200 + strategy_setup_result card + strategy_id |
| T2 | 参数不足: 无 goal_title → 返回表单 | 200 + strategy_setup_form card + missing 列表 |
| T3 | 已有 Goal: 匹配名称 → 使用现有 Goal | 200 + card.data.goal_id = existing goal |
| T4 | 非命令消息: "分析市场" → 不触发 handler | 200 + 普通 chat response |
| T5 | AI 失败 → 优雅降级 | 500/200 + error message |

**依赖**: CS-1~6 全部完成

**验收标准**:
```bash
pnpm --filter @intellinvest/api test -- --filter chat-strategy
```

---

## Phase 2: 前端卡片（~1.5d）

> **目标**：用户在 Chat 界面看到参数收集表单和策略结果卡片，可通过按钮执行操作

### CS-8: `strategy_setup_form` 卡片渲染 (0.5d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `renderStrategySetupForm(data)` 函数，注册到 `_chatTemplates`
- 卡片内容:
  - 已收集参数展示（filled pill 样式）
  - 缺失参数高亮提示（empty pill 样式 + 边框闪烁）
  - 缺失列表文字提示
  - confidence 进度条（可选）
- 遵循设计 token: `--color-surface`, `--color-border`, `--color-primary`

**验收标准**:
- 渲染正确的 HTML
- 响应式：在 Chat 宽度（~600px）内正常展示
- 无 XSS：所有用户数据使用 `textContent` 或 escapeHtml

### CS-9: `strategy_setup_result` 卡片渲染 (0.5d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `renderStrategySetupResult(data)` 函数，注册到 `_chatTemplates`
- 卡片内容:
  - 策略名称 + Goal 关联
  - 资产配置简化条形图（CSS-only, 无 SVG）
  - 风险参数摘要（3 个 pill: risk/horizon/experience）
  - Rationale 文本（truncate 3 行 + expand）
  - Action Bar: 3 个按钮（激活 / 生成任务 / 查看详情）
- 遵循设计 token + card 样式 (`rounded-xl border bg-surface p-5`)

**验收标准**:
- 所有数据字段正确渲染
- Action buttons 带 `data-action-type` 属性供 ChatPanel 绑定
- ARIA: `role="region"`, `aria-label="Strategy Generation Result"`

### CS-10: ChatPanel action 执行逻辑 (0.25d)

**文件**: `apps/web/src/islands/ChatPanel.tsx`

**改动**:
- 新增 `executeAction(action)` 函数:
  - `activate_strategy` → `api.strategies.activate(strategy_id)` + toast
  - `generate_tasks` → `api.strategies.generateTasks(strategy_id)` + toast + progress
  - `navigate` → `window.location.href = href`
- 事件委托: 在消息容器上监听 `[data-action-type]` 按钮点击
- Loading state: 按钮点击后显示 spinner，完成后替换为 checkmark

**依赖**: CS-8, CS-9

**验收标准**:
- 点击激活按钮 → API 调用成功 → Toast 通知
- 点击生成任务 → 显示 progress → 完成后 Toast
- 点击查看详情 → 跳转 /strategies

### CS-11: Intent 检测中文关键词扩展 (0.25d)

**文件**: `apps/web/src/lib/chat-intents.ts`

**改动**:
- `detectIntent()` 的 `generate-strategy` 分支增加关键词:
  ```
  '生成策略', '创建策略', '制定策略', '做一个策略', '投资策略',
  '帮我规划', '投资计划', '制定计划', '资产配置'
  ```
- `FOLLOW_UP_MAP['generate-strategy']` 更新为:
  ```
  ["帮我激活这个策略", "生成每日执行任务", "调整风险参数", "对比其他策略方案"]
  ```
- `ACTION_MAP['generate-strategy']` 标记为动态（由后端 `suggested_actions` 覆盖）

**验收标准**:
- `detectIntent("帮我创建一个投资策略")` → `"generate-strategy"`
- `detectIntent("分析苹果的基本面")` → `"analyze-stock"` (不误触发)

---

## Phase 3: 多轮 + 优化（~1d）

> **目标**：支持多轮对话参数累加，现有 Goal 匹配，Chat 内进度展示

### CS-12: 会话状态累加 (0.5d)

**文件**: `apps/api/src/modules/chat/strategy-handler.ts`

**改动**:
- 从请求 body 读取 `_setup_state`（前一轮累积参数）
- 合并策略: 新提取参数覆盖旧值，null 保留旧值
  ```typescript
  const mergedParams = { ...previousState, ...newExtraction };
  // null 不覆盖已有值
  for (const [k, v] of Object.entries(mergedParams)) {
    if (v === null && previousState[k]) mergedParams[k] = previousState[k];
  }
  ```
- 传递 `_setup_state` 回前端以便下一轮回传
- 前端 ChatPanel: 发送消息时附带上一条 AI 回复的 `_setup_state`

**验收标准**:
- 第 1 轮: "生成策略" → form (missing: goal_title, risk_tolerance)
- 第 2 轮: "退休基金，中等风险" → 合并 → ready=true → 生成策略

### CS-13: 从现有 Goal 生成 (0.25d)

**文件**: `apps/api/src/modules/chat/strategy-handler.ts`

**改动**:
- 当 `setup.parameters.existing_goal_name` 非空时:
  1. 在用户 Goals 中模糊搜索（`includes` 不区分大小写）
  2. 匹配到 → 使用现有 Goal 的 `goal_id`
  3. 未匹配 → 以 goal_title 创建新 Goal
- 已有 Goal 的 `target_amount`/`target_date` 自动注入 profile

**验收标准**:
- "给我的 Emergency Fund 生成策略" → 匹配现有 Goal → strategy.goal_id = 已有 ID
- "给我的不存在目标生成策略" → 新建 Goal

### CS-14: GenerationProgress 嵌入 Chat (0.25d)

**文件**: `apps/web/src/islands/ChatPanel.tsx`

**改动**:
- 当用户点击"生成每日任务"action button 时:
  - 在消息区域追加一个 `GenerationProgress` 组件（或简化版）
  - 显示阶段进度: "生成战术..." → "生成任务..." → "完成"
  - 完成后自动收起为一行摘要

**依赖**: CS-10 (action 执行基础)

**验收标准**:
- 点击"生成任务" → 进度条出现 → 完成后显示 "已生成 N 个任务"

---

## 验收标准总览

### Phase 1 Gate

| 检查项 | 命令 |
|--------|------|
| 类型检查 | `pnpm typecheck` |
| Schema 校验 | `pnpm --filter @intellinvest/contracts run validate:schemas` |
| 集成测试 | `pnpm --filter @intellinvest/api test -- --filter chat-strategy` |
| 所有测试 | `pnpm test` |

### Phase 2 Gate

| 检查项 | 验证方式 |
|--------|---------|
| 卡片渲染 | Preview server + 手动发送策略生成消息 |
| Action 执行 | 点击按钮 → API 调用成功 → Toast |
| 无 XSS | 卡片内容通过 escapeHtml / textContent |
| A11y | ARIA roles + keyboard navigation on action buttons |

### Phase 3 Gate

| 检查项 | 验证方式 |
|--------|---------|
| 多轮累加 | 2 轮对话 → 参数正确合并 → 策略生成 |
| Goal 匹配 | 已有 Goal 名称 → 正确匹配 |
| 进度展示 | 点击生成任务 → 进度条 → 完成摘要 |

---

## 风险与缓解

| 风险 | 影响 | 缓解 |
|------|------|------|
| strategy.setup 参数提取不准确 | 金额/日期解析错误 | Prompt 含详细映射规则 + AJV schema 校验 |
| Token 消耗过高（4-5 AI 调用） | 超出 per-request budget | BudgetChecker 限制 + 任务生成按需触发 |
| 多轮状态丢失 | 参数累加失败 | 前端 `_setup_state` 回传机制 |
| 并发重复创建 Goal/Strategy | 数据冗余 | 创建前 countByGoalId 检查 + 幂等设计 |
| chat.respond 误判 command intent | 查询被当成命令执行 | 双重检测（后端 prompt + 前端 detectIntent）+ 排除规则 |

---

## 交付时间线

```
Day 1:  CS-1 + CS-2 + CS-3 + CS-6  (PromptSpec + Schema + Registry + Prompt 增强)
Day 2:  CS-4 + CS-5 + CS-7          (Handler + Routes + 测试)
Day 3:  CS-8 + CS-9                  (前端卡片)
Day 4:  CS-10 + CS-11               (Action 执行 + Intent 扩展)
Day 5*: CS-12 + CS-13 + CS-14       (多轮 + 优化)
                                      * Day 5 = 0.5d buffer
```
