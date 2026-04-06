# FEAT-8: Chat→Goal 连通 — Sub-Sprint Plan

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 1.0.0 |
| 创建 | 2026-03-20 |
| 最后更新 | 2026-03-20 |
| 预估总工时 | ~5d |
| 前置依赖 | FEAT-7 (Chat→Strategy) ✅, Sprint 5 (Strategy CRUD) ✅, Sprint 6 (AI Orchestrator) ✅ |
| 设计文档 | （本 Sprint Plan 即设计文档） |
| Tech Spec | [FEAT8_TECH_SPEC.md](FEAT8_TECH_SPEC.md)（待建） |

### 关联文档

| 文档 | 关联内容 |
|------|----------|
| [SPRINT_PLAN.md](../infrastructure/SPRINT_PLAN.md) | FEAT-8 主条目 |
| [FEAT7_SPRINT_PLAN.md](FEAT7_SPRINT_PLAN.md) | FEAT-7 建立的 Chat→Module 命令桥接模式 |
| [M-03 Strategy](modules/module-strategy.md) | Goals 归属于 Strategy Module |
| [M-08 AI Orchestration](modules/module-ai-orchestration.md) | PromptSpec 注册 |
| [CC-11 Intent Routing](cc/cc-chat-intent-routing.md) | 意图分类与域路由 |

---

## 总览

### 目标

将 Chat 模块的 `goal-setting` 意图从"导航到 /goals 页面"升级为"在 Chat 内完成 Goal 全生命周期管理"——创建、查看列表、查看进度、编辑/标记完成，全部在对话流中完成，无需跳转页面。

### 当前断裂

```
Chat: "帮我设个退休目标" → 文本回复"Let's define your investment goal..."
                         → [Go to Goals] 按钮（仅导航跳转）
                         → 用户离开 Chat，去 /goals 页面手动操作

问题:
1. goal-setting 是 TEXT_ONLY_INTENTS — 无卡片、无结构化数据
2. Chat 无法直接创建 Goal（仅 FEAT-7 在策略生成时作为副产品创建）
3. Chat 无法查看已有 Goals 列表
4. Chat 无法展示 Goal 进度（已存/目标/完成度）
5. Chat 无法编辑 Goal 属性或标记为完成
```

### 目标状态

```
Chat: "帮我设个退休目标，50万，5年内"
     → goal.setup (NL→结构化参数提取, temperature=0.1)
     → [ready?]
         Yes → auto-create Goal → goal_created 卡片 + [生成策略] [查看详情]
         No  → goal_setup_form 卡片 + clarification question → 多轮累加

Chat: "我有哪些目标？"
     → goal.list (查询 DB) → goal_list 卡片（表格/列表）+ [查看详情] [生成策略]

Chat: "我的退休目标进展怎么样？"
     → goal.progress (查询 DB + 策略关联) → goal_progress 卡片（进度条/里程碑）

Chat: "把退休目标改成60万"
     → goal.update (修改 DB) → goal_updated 卡片 + 确认
```

---

## Phase 1: 基础连通 — Goal 创建（~2d）

> **目标**：在 Chat 内通过自然语言创建 Goal，写入 DB，返回结构化卡片

### GC-1: 创建 `goal-setup` PromptSpec (0.25d)

**文件**: `packages/ai/src/prompts/goal-setup.ts`

**交付物**:
- PromptSpec `id: 'goal-setup'`, `version: '1.0.0'`
- `use_case: 'goal.setup'`
- `temperature: 0.1`, `max_tokens: 512`
- System prompt: NL→结构化目标参数提取（5 个字段 + 中英文映射）
- 参数定义:
  | # | Field | Type | Required | Default |
  |---|-------|------|----------|---------|
  | 1 | title | string | YES | - |
  | 2 | target_amount | string | no | null |
  | 3 | target_date | string (YYYY-MM-DD) | no | null |
  | 4 | description | string | no | null |
  | 5 | priority | integer (1-5) | no | 3 |
- Readiness rule: `ready = true WHEN title is present`（Goal 只要有标题就可创建，其他字段可后续补充）
- User template: `{{user_message}}` + `{{existing_goals}}` (防重复)
- Output schema ref: `ai/goal-setup-response.schema.json`

**验收标准**:
```bash
pnpm --filter @intellinvest/ai typecheck
```

### GC-2: 创建 goal-setup-response JSON Schema (0.25d)

**文件**: `packages/contracts/schemas/ai/goal-setup-response.schema.json`

**交付物**:
- `$id: "ai/goal-setup-response.schema.json"`
- Required: `ready`, `parameters`, `missing`, `confidence`, `intent_subtype`
- `parameters` 对象含 5 个可空字段（title, target_amount, target_date, description, priority）
- `intent_subtype` enum: `"create"` | `"list"` | `"progress"` | `"update"`（用于子意图分类）
- `existing_goal_match`: 可选字段，匹配到已有 Goal 名称时填充

**验收标准**:
```bash
pnpm --filter @intellinvest/contracts run validate:schemas
pnpm --filter @intellinvest/contracts run compile:validators
```

### GC-3: 注册到 PromptRegistry (0.1d)

**文件**: `packages/ai/src/prompts/registry.ts`

**交付物**:
- `registry.set('goal.setup', goalSetupSpec)`
- Orchestrator 可通过 `use_case: 'goal.setup'` 调用

**依赖**: GC-1

**验收标准**:
```typescript
orchestrator.execute({ use_case: 'goal.setup', ... }) // 不抛错
```

### GC-4: 实现 goal-handler.ts (0.5d)

**文件**: `apps/api/src/modules/chat/goal-handler.ts`

**交付物**:
- `handleGoalCommand(request, reply, userMessage, chatOutput, container)` 主函数
- 子意图路由:
  ```
  intent_subtype === 'create' → handleGoalCreate()
  intent_subtype === 'list'   → handleGoalList()
  intent_subtype === 'progress' → handleGoalProgress()
  intent_subtype === 'update' → handleGoalUpdate()
  ```
- **handleGoalCreate()** (Phase 1 核心):
  1. 调用 `goal.setup` PromptSpec 提取参数
  2. 检查 `ready` — 不足则返回 `goal_setup_form` 卡片
  3. 检查重复: 查 DB 是否已有同名 Goal
  4. 创建 Goal: `goalRepo.create()`
  5. `safePublish('goal.created', { source: 'chat' })`
  6. 返回 `goal_created` 卡片 + action buttons
- **handleGoalList()** (Phase 1):
  1. 查询 `goalRepo.findByUserId()`
  2. 返回 `goal_list` 卡片（表格化展示）
- `handleGoalProgress()` 和 `handleGoalUpdate()` 标记为 Phase 2

**依赖**: GC-1, GC-2, GC-3

**验收标准**:
```bash
pnpm --filter @intellinvest/api typecheck
```

### GC-5: 增强 chat-respond Prompt 命令检测 (0.25d)

**文件**: `packages/ai/src/prompts/chat-respond.ts`

**改动**:
- 在 `## Command Detection` 章节新增 Goal 命令检测:
  ```
  ## Command Detection (Goal Management)

  When the user wants to CREATE, VIEW, TRACK, or MODIFY investment goals:

  intent.category = "command"
  intent.target_module = "goal"
  intent.target_command = "manage"

  Create triggers: 设个目标, 创建目标, set a goal, new goal, 我想存钱, save for, 买房目标
  List triggers: 我的目标, 有哪些目标, show goals, list goals, my goals
  Progress triggers: 目标进展, 进度, 完成了多少, on track, progress
  Update triggers: 修改目标, 更新目标, change goal, 把目标改成, mark as done

  Exclusion: "set a goal for strategy" → strategy (not goal)
  Exclusion: "on track for retirement?" with portfolio context → portfolio-review
  ```

**验收标准**:
```
输入: "帮我创建一个退休目标" → intent.category = "command", target_module = "goal"
输入: "分析一下我的退休目标策略" → intent ≠ goal command
```

### GC-6: 增强 chat/routes.ts 命令分发 (0.25d)

**文件**: `apps/api/src/modules/chat/routes.ts`

**改动**:
- 在 FEAT-7 的命令分发后新增 Goal 分支:
  ```typescript
  if (intent?.category === 'command' && intent.target_module === 'goal') {
    return handleGoalCommand(request, reply, parsed.data.message, output, container);
  }
  ```
- Import `handleGoalCommand` from `./goal-handler.js`

**依赖**: GC-4

**验收标准**:
- Goal 命令正确路由到 handler
- Strategy 命令、普通 chat 不受影响（回归）

### GC-7: 集成测试 (0.5d)

**文件**: `apps/api/src/__tests__/chat-goal.test.ts`

**测试用例**:

| # | 用例 | 预期 |
|---|------|------|
| T1 | 单轮创建: "帮我设个退休目标，50万" | 200 + goal_created card + goal_id |
| T2 | 参数不足: "设个目标" (无标题) | 200 + goal_setup_form card + missing=[title] |
| T3 | 重复检测: 已有"退休基金"Goal → 再创建 | 200 + 提示已有同名 + 确认是否仍要创建 |
| T4 | 查看列表: "我有哪些目标？" | 200 + goal_list card + goals array |
| T5 | 空列表: 新用户无 Goals → 列表 | 200 + 提示无目标 + 建议创建 |
| T6 | 非命令: "分析一下苹果" → 不触发 | 200 + 普通 chat response |

**依赖**: GC-1~6 全部完成

**验收标准**:
```bash
pnpm --filter @intellinvest/api test -- --filter chat-goal
```

---

## Phase 2: 前端卡片 + 进度追踪（~1.5d）

> **目标**：用户在 Chat 界面看到 Goal 卡片（创建结果、列表、进度），可通过按钮执行操作

### GC-8: `goal_setup_form` 卡片渲染 (0.25d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `renderGoalSetupForm(data)` 函数，注册到 `renderCardData` switch
- 卡片内容:
  - 已收集参数展示（filled pill 样式，复用 FEAT-7 `strategy_setup_form` 设计语言）
  - 缺失参数高亮提示
  - "还需要: XXX" 提示文字
- 精简版: Goal 只有 5 个字段（比 Strategy 的 9 个少），表单更紧凑

**验收标准**:
- HTML 渲染正确
- 无 XSS
- 遵循设计 token

### GC-9: `goal_created` 卡片渲染 (0.25d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `renderGoalCreated(data)` 函数
- 卡片内容:
  - ✅ 成功标识 + Goal 标题
  - 目标金额（格式化: ¥500,000）
  - 目标日期 + 距今天数
  - 优先级 pill（P1-P5 颜色编码）
  - Action Bar: [生成策略] [查看详情] [编辑目标]
    - `data-action-type="generate_strategy_for_goal"` + `data-goal-id`
    - `data-action-type="navigate"` + `data-href="/goals"`
    - `data-action-type="edit_goal"` + `data-goal-id`（Phase 3）

**验收标准**:
- 所有数据字段正确渲染
- Action buttons 带正确的 `data-` 属性
- ARIA: `role="region"`, `aria-label="Goal Created"`

### GC-10: `goal_list` 卡片渲染 (0.5d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `renderGoalList(data)` 函数
- 卡片内容:
  - 标题: "你的投资目标 (N 个)"
  - 表格视图:
    | 目标 | 金额 | 截止日期 | 状态 | 策略数 |
    |------|------|----------|------|--------|
    | 退休基金 | ¥500,000 | 2031-03-20 | 🟢 Active | 2 |
    | 应急储备 | ¥100,000 | 2027-01-01 | 🟡 Active | 0 |
  - 每行可点击（`data-action-type="goal_detail"` + `data-goal-id`）
  - 底部统计: "N 个活跃目标 · 总目标金额 ¥X · N 个已关联策略"
  - 空列表: "还没有设定投资目标。试试说 '帮我设个退休目标'"

**验收标准**:
- 正确处理 0/1/N 个 Goals
- 金额格式化正确（千分位）
- 状态颜色编码正确

### GC-11: `goal_progress` 卡片渲染 (0.5d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `renderGoalProgress(data)` 函数
- 卡片内容:
  - Goal 标题 + 状态 badge
  - 进度条: 当前金额 / 目标金额 (XX%)
    - 颜色: < 30% → 红色, 30-70% → 黄色, > 70% → 绿色
  - 关键指标 grid (2×2):
    - 目标金额 / 当前进度 / 剩余天数 / 月均需投入
  - 关联策略列表（如有）:
    - "📈 退休基金策略 v2 — Active · 65% 股票/30% 债券/5% 现金"
  - Action Bar: [调整目标] [生成策略] [标记完成]

**依赖**: GC-4 的 `handleGoalProgress()` 后端实现

**验收标准**:
- 进度条颜色阶梯正确
- 月均需投入计算正确 = (target - current) / 剩余月数
- 无关联策略时不显示策略区块

### GC-12: chat.astro + ChatPanel.tsx action 执行 (0.25d)

**文件**: `apps/web/src/pages/chat.astro` + `apps/web/src/islands/ChatPanel.tsx`

**改动**:
- 在事件委托 handler 中新增 Goal 相关 action:
  ```typescript
  case 'generate_strategy_for_goal':
    // 发送消息 "为 Goal {title} 生成策略"，触发 FEAT-7 的策略生成流程
    // 注入 _setup_state = { existing_goal_name: goalTitle }
    break;
  case 'goal_detail':
    // 发送消息 "查看 Goal {goalId} 的进度"
    break;
  case 'mark_goal_achieved':
    await api.goals.update(goalId, { status: 'achieved' });
    btn.textContent = '✓ 已完成';
    window.showToast?.('目标已标记为完成！', 'success');
    break;
  ```
- ChatPanel.tsx 同步实现（backup path）

**依赖**: GC-9, GC-10, GC-11

**验收标准**:
- "生成策略" 按钮触发策略生成流程（复用 FEAT-7）
- "标记完成" 按钮调用 API 并更新 UI

---

## Phase 3: 多轮 + Goal 编辑 + 优化（~1.5d）

> **目标**：支持多轮对话创建 Goal、编辑已有 Goal、子意图智能路由

### GC-13: 多轮状态累加 (0.5d)

**文件**: `apps/api/src/modules/chat/goal-handler.ts`

**改动**:
- 从请求 body 读取 `_setup_state`（前一轮累积参数）
- 合并策略: 新提取参数覆盖旧值，null 保留旧值
- 传递 `_setup_state` 回前端以便下一轮回传
- 复用 FEAT-7 的 `mergeSetupState()` 模式

**验收标准**:
- 第 1 轮: "设个目标" → form (missing: title)
- 第 2 轮: "退休基金，50万" → 合并 → ready=true → 创建 Goal

### GC-14: Goal 编辑/更新 handler (0.5d)

**文件**: `apps/api/src/modules/chat/goal-handler.ts`

**改动**:
- 实现 `handleGoalUpdate()`:
  1. AI 提取 update 意图 + 目标 Goal 名称 + 修改字段
  2. 模糊匹配现有 Goal
  3. 调用 `goalRepo.update()` 修改字段
  4. 返回 `goal_updated` 卡片（展示修改前→修改后对比）
- 实现 `handleGoalProgress()`:
  1. 模糊匹配目标 Goal
  2. 查询关联 Strategies（通过 `strategies.goalId`）
  3. 组装进度数据（当前暂为计算字段，真实数据 Part D 后接入）
  4. 返回 `goal_progress` 卡片

**依赖**: GC-4

**验收标准**:
- "把退休目标金额改成60万" → 匹配"退休基金" Goal → update target_amount → goal_updated card
- "退休目标进展如何" → 匹配"退休基金" Goal → goal_progress card

### GC-15: `goal_updated` 卡片渲染 (0.25d)

**文件**: `apps/web/src/lib/chat-cards.ts`

**交付物**:
- `renderGoalUpdated(data)` 函数
- 卡片内容:
  - Goal 标题 + "已更新" badge
  - 变更对比表:
    | 字段 | 修改前 | 修改后 |
    |------|--------|--------|
    | 目标金额 | ¥500,000 | ¥600,000 |
  - Action Bar: [查看进度] [生成策略]

### GC-16: Intent 检测增强 (0.25d)

**文件**: `apps/web/src/lib/chat-intents.ts`

**改动**:
- 将 `goal-setting` 从 `TEXT_ONLY_INTENTS` 移除
- 在 `INTENT_TO_CARD_TYPE` 中注册: `'goal-setting': 'goal_dynamic'`（表示由后端决定具体卡片类型）
- 增强 `detectIntent()` 的 goal 分支，细化子意图检测:
  ```typescript
  // Goal sub-intents (all route to 'goal-setting', backend disambiguates)
  // "我的目标" / "show my goals" → goal-setting (list subtype)
  // "目标进展" / "goal progress" → goal-setting (progress subtype)
  // "修改目标" / "change goal" → goal-setting (update subtype)
  // Default: "设个目标" → goal-setting (create subtype)
  ```
- 更新 `_chatActionsByIntent['goal-setting']` 为动态（由后端 `suggested_actions` 覆盖）
- 更新 `FOLLOW_UP_MAP['goal-setting']`:
  ```typescript
  ['查看所有目标', '为这个目标生成策略', '修改目标金额', '目标进展如何']
  ```

**验收标准**:
- `detectIntent("我有哪些目标？")` → `"goal-setting"`
- `detectIntent("退休目标进展怎么样？")` → `"goal-setting"` (非 portfolio-review, 因为有"目标"关键词且无 portfolio 上下文)
- `detectIntent("分析苹果")` → `"analyze-stock"` (不误触发)

### GC-17: 补充集成测试 (0.25d)

**文件**: `apps/api/src/__tests__/chat-goal.test.ts`

**新增用例**:

| # | 用例 | 预期 |
|---|------|------|
| T7 | 多轮创建: 第1轮参数不足 → 第2轮补充 → 创建 | 200 + goal_created card |
| T8 | 编辑目标: "把退休目标改成60万" | 200 + goal_updated card |
| T9 | 查看进度: "退休目标进展怎么样" | 200 + goal_progress card |
| T10 | 标记完成: update status='achieved' | 200 + 确认 |

**依赖**: GC-13, GC-14

**验收标准**:
```bash
pnpm --filter @intellinvest/api test -- --filter chat-goal
```

---

## 验收标准总览

### Phase 1 Gate

| 检查项 | 命令 |
|--------|------|
| 类型检查 | `pnpm typecheck` |
| Schema 校验 | `pnpm --filter @intellinvest/contracts run validate:schemas` |
| 集成测试 | `pnpm --filter @intellinvest/api test -- --filter chat-goal` |
| 全量测试 | `pnpm test` |
| 回归: FEAT-7 | `pnpm --filter @intellinvest/api test -- --filter chat-strategy` |

### Phase 2 Gate

| 检查项 | 验证方式 |
|--------|---------|
| 卡片渲染 | Preview server + 手动发送 Goal 命令 |
| Action 执行 | 点击按钮 → API 调用成功 → Toast |
| 空列表 | 新用户查看 Goals → 友好提示 |
| 无 XSS | 卡片内容通过 escapeHtml / textContent |
| A11y | ARIA roles + keyboard navigation on action buttons |

### Phase 3 Gate

| 检查项 | 验证方式 |
|--------|---------|
| 多轮累加 | 2 轮对话 → 参数正确合并 → Goal 创建 |
| Goal 编辑 | 修改金额/日期 → DB 更新 → 对比卡片 |
| 进度展示 | 查看进度 → 进度条 + 关联策略 |
| Intent 不冲突 | goal-setting 与 portfolio-review/generate-strategy 正确区分 |

---

## 风险与缓解

| 风险 | 影响 | 概率 | 缓解 |
|------|------|------|------|
| Goal 子意图歧义: "查看退休目标" 是 list 还是 progress? | 返回错误卡片类型 | 中 | AI 子意图分类 + 关键词前置规则（"进展/进度/on track" → progress; 其他 → list/detail） |
| goal-setting 与 portfolio-review 抢 Intent | "退休目标进展"误路由到 portfolio-review | 高 | `detectIntent()` 中已有 priority 规则; 添加更精确的 goal 关键词前置检查 |
| Goal 名称模糊匹配误命中 | "退休" 匹配到 "退休基金" 和 "退休旅行" | 中 | 多匹配时返回确认卡片让用户选择 |
| 进度数据不真实 | Part D (真实 API) 未接入前，进度是假数据 | 高 | 在卡片上标注 "模拟数据" badge; 设计时预留真实数据接口 |
| Token 消耗 | goal.setup + chat.respond = 额外 ~2000 tokens | 低 | goal.setup 用 512 max_tokens (比 strategy 的 1024 小)，总增量可控 |
| 与 FEAT-7 state 冲突 | _setup_state 同时被 Goal 和 Strategy 使用 | 中 | state 中增加 `_setup_type: 'goal' \| 'strategy'` 前缀区分 |

---

## 交付时间线

```
Day 1:  GC-1 + GC-2 + GC-3 + GC-5      (PromptSpec + Schema + Registry + Prompt 增强)
Day 2:  GC-4 + GC-6 + GC-7              (Handler + Routes + 测试)
Day 3:  GC-8 + GC-9 + GC-10             (前端卡片: form + created + list)
Day 4:  GC-11 + GC-12 + GC-16           (进度卡片 + Action 执行 + Intent 增强)
Day 5*: GC-13 + GC-14 + GC-15 + GC-17   (多轮 + 编辑 + updated 卡片 + 补充测试)
                                          * Day 5 = ~1d 实际 + 0.5d buffer
```

---

## 与 FEAT-7 的复用关系

| 模式 | FEAT-7 (Strategy) | FEAT-8 (Goal) | 复用方式 |
|------|-------------------|---------------|----------|
| PromptSpec 参数提取 | strategy-setup (9 字段) | goal-setup (5 字段) | 同模式，simpler schema |
| JSON Schema 校验 | strategy-setup-response | goal-setup-response | 同 AJV 编译流程 |
| chat-respond Command Detection | `target_module=strategy` | `target_module=goal` | 扩展同一 section |
| 命令分发 (routes.ts) | `handleStrategyGeneration()` | `handleGoalCommand()` | 同 if-else 链 |
| 前端卡片 | strategy_setup_form/result | goal_setup_form/created | 同设计语言 |
| Action 事件委托 | data-action-type + delegation | 同机制 | 扩展 switch case |
| 多轮 _setup_state | strategy 参数累加 | goal 参数累加 | 同机制 + type 前缀 |
| 集成测试 | chat-strategy.test.ts | chat-goal.test.ts | 同 test helper 框架 |

> **设计决策**: FEAT-8 复用 FEAT-7 确立的所有模式（PromptSpec→handler→card→action 管线），只是操作对象从 Strategy 换成 Goal，并新增了 list/progress/update 子意图。这确保了两个 FEAT 的代码风格一致，维护成本最低。
