# Chat→Goal 管理 — 工作流设计

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 日期 | 2026-03-20 |
| 作者 | AI Architect |
| 关联 | [FEAT8_SPRINT_PLAN](FEAT8_SPRINT_PLAN.md) · [FEAT8_TECH_SPEC](FEAT8_TECH_SPEC.md) · [FEAT7 Workflow](STRATEGY_CHAT_WORKFLOW.md) · M-03 (Strategy/Goals) · M-06 (Chat) |

---

## 1. 问题分析：当前的断裂

```
当前状态:

Chat 模块                              Goals (Strategy Module 子功能)
┌──────────────────────┐              ┌──────────────────────┐
│ POST /v3/chat        │              │ POST /v3/strategies  │
│   → detectIntent()   │              │   /goals             │
│   → "goal-setting"   │    ✗ 断裂    │   → goalRepo.create  │
│   → TEXT_ONLY 回复    │ ──────────── │   → 写入 DB          │
│   → [Go to Goals] 导 │              │                      │
│     航按钮 (离开Chat) │              │ GET /v3/strategies   │
│                      │              │   /goals             │
│ FEAT-7 副产品:       │              │   → goalRepo.find    │
│   strategy-handler   │              │                      │
│   可创建 Goal        │    ▲ 仅限    │                      │
│   (仅作为策略生成的  │    策略生成  │                      │
│    前置步骤)         │              │                      │
└──────────────────────┘              └──────────────────────┘

问题:
1. goal-setting 在 TEXT_ONLY_INTENTS — 无结构化卡片、无 DB 操作
2. 唯一的 Chat→Goal 桥是 FEAT-7 strategy-handler 中的 Goal 自动创建（副产品，非主功能）
3. Chat 无法直接 CRUD Goal — 创建/查看列表/查看进度/编辑/标记完成
4. 用户说"帮我设个退休目标" → 只收到文字 + 导航按钮 → 被迫离开 Chat → /goals 页面手动操作
5. 无法在 Chat 中追踪目标进度或查看关联策略
```

---

## 2. 目标架构

```
目标状态:

Chat 模块                                         Goals (Strategy Module)
┌───────────────────────────────┐                ┌──────────────────────┐
│ POST /v3/chat                 │                │ POST /v3/strategies  │
│   ↓                           │                │   /goals             │
│ intent = goal-setting         │   内部调用      │   → goalRepo.create  │
│   ↓                           ├───────────────→│   → goalRepo.update  │
│ AI 子意图分类:                 │                │   → goalRepo.find    │
│   create / list / progress /  │                │                      │
│   update                      │   内部调用      │ GET /v3/strategies   │
│   ↓                           ├───────────────→│   /goals             │
│ goal-handler.ts 路由到子函数  │                │   → goalRepo.find    │
│   ↓                           │                │   → strategyRepo.find│
│ [create]: 参数提取 → 创建 Goal│                └──────────────────────┘
│   → goal_created 卡片         │
│   + [生成策略] [查看详情]      │
│                               │
│ [list]: 查询 Goals            │
│   → goal_list 卡片            │
│   + [查看进度] [生成策略]      │
│                               │
│ [progress]: 查询 Goal + 策略  │
│   → goal_progress 卡片        │
│   + [调整目标] [标记完成]      │
│                               │
│ [update]: 修改 Goal 属性      │
│   → goal_updated 卡片         │
│   + 修改前→修改后对比          │
└───────────────────────────────┘
```

---

## 3. 对话流设计

### 3.1 Happy Path — 创建 Goal（单轮完成）

```
用户: "帮我设个退休目标，50万，5年内"

AI 提取参数 (goal.setup PromptSpec):
  intent_subtype   = "create"
  title            = "退休"
  target_amount    = "500000"
  target_date      = "2031-03-20"
  description      = null
  priority         = 3

AI 判断: ready=true (title 非空)

AI 内部执行:
  1. 检查重复 → 无同名 Goal
  2. goalRepo.create({ userId, title: "退休", targetAmount: "500000", targetDate: "2031-03-20" })
  3. safePublish('goal.created', { goal_id, source: 'chat' })

AI 回复:
  response_text: "已为您创建投资目标「退休」，目标金额 ¥500,000，预计在 2031 年 3 月前完成。"
  card_data: {
    card_type: "goal_created",
    title: "目标已创建",
    data: {
      goal_id: "goal_xxx",
      title: "退休",
      target_amount: "500000",
      target_date: "2031-03-20",
      priority: 3,
      status: "active",
      days_remaining: 1826
    }
  }
  suggested_actions: [
    { action_type: "generate_strategy_for_goal", label: "生成策略", parameters: { goal_id, goal_title: "退休" } },
    { action_type: "navigate", label: "查看详情", parameters: { href: "/goals" } }
  ]
  _setup_state: null  (创建完成，清空状态)
```

### 3.2 Multi-Turn Path — 创建 Goal（信息不足）

```
用户: "帮我设个投资目标"

AI 提取: intent_subtype="create", title=null → ready=false, missing=["title"]

AI 回复:
  response_text: "好的！请告诉我这个投资目标的名称，比如「退休基金」、「买房首付」、「子女教育」等。"
  card_data: {
    card_type: "goal_setup_form",
    title: "设定投资目标",
    data: {
      fields: [
        { key: "title", label: "Goal Title", label_zh: "目标名称", value: null, required: true, type: "text" },
        { key: "target_amount", label: "Target Amount", label_zh: "目标金额", value: null, required: false, type: "currency" },
        { key: "target_date", label: "Target Date", label_zh: "目标日期", value: null, required: false, type: "date" },
        { key: "description", label: "Description", label_zh: "描述", value: null, required: false, type: "text" },
        { key: "priority", label: "Priority", label_zh: "优先级", value: null, required: false, type: "select",
          options: [{ value: "1", label: "最高" }, ..., { value: "5", label: "最低" }] }
      ],
      collected: {},
      missing: ["title"]
    }
  }
  _setup_state: { _setup_type: "goal", parameters: { title: null, ... } }
  follow_ups: ["退休基金，50万", "子女教育，30万", "应急储备，10万"]

用户: "退休基金，50万，5年后"

AI 提取:
  title = "退休基金"
  target_amount = "500000"
  target_date = "2031-03-20"

AI 合并 _setup_state → ready=true → 执行创建
```

### 3.3 查看列表

```
用户: "我有哪些投资目标？"

AI 检测: intent_subtype = "list"
内部执行: goalRepo.findByUserId(userId, 50, 0)

AI 回复:
  response_text: "您目前有 3 个活跃投资目标："
  card_data: {
    card_type: "goal_list",
    title: "你的投资目标",
    data: {
      goals: [
        { goal_id: "g1", title: "退休基金", target_amount: "500000", target_date: "2031-03-20",
          status: "active", priority: 2, strategy_count: 1 },
        { goal_id: "g2", title: "买房首付", target_amount: "300000", target_date: "2028-06-01",
          status: "active", priority: 1, strategy_count: 0 },
        { goal_id: "g3", title: "应急储备", target_amount: "100000", target_date: null,
          status: "active", priority: 3, strategy_count: 0 }
      ],
      summary: { total: 3, total_target: "900000", with_strategies: 1 }
    }
  }
  suggested_actions: [
    { action_type: "goal_detail", label: "查看进度", parameters: { goal_id: "g1", goal_title: "退休基金" } }
  ]
```

### 3.4 查看进度

```
用户: "退休目标进展怎么样？"

AI 检测: intent_subtype = "progress", target = "退休" → 模糊匹配 "退休基金"
内部执行:
  1. goal = goalRepo.findById(matched_goal_id)
  2. strategies = strategyRepo.findByGoalId(goal.id)
  3. 计算进度指标

AI 回复:
  response_text: "「退休基金」目标进展如下："
  card_data: {
    card_type: "goal_progress",
    title: "退休基金 — 目标进度",
    data: {
      goal_id: "g1",
      title: "退休基金",
      target_amount: "500000",
      current_amount: "125000",     // 模拟数据 (Part D 后接真实)
      progress_pct: 25,
      target_date: "2031-03-20",
      days_remaining: 1826,
      monthly_required: "6849",     // (500000-125000) / (1826/30)
      status: "active",
      strategies: [
        { strategy_id: "s1", name: "退休基金策略 v1", status: "active",
          allocation_summary: "65% 股票 / 30% 债券 / 5% 现金" }
      ]
    }
  }
  suggested_actions: [
    { action_type: "edit_goal", label: "调整目标", parameters: { goal_id: "g1" } },
    { action_type: "generate_strategy_for_goal", label: "生成新策略", parameters: { goal_id: "g1", goal_title: "退休基金" } },
    { action_type: "mark_goal_achieved", label: "标记完成", parameters: { goal_id: "g1" } }
  ]
```

### 3.5 编辑 Goal

```
用户: "把退休目标的金额改成60万"

AI 提取: intent_subtype = "update", target = "退休" → 匹配 "退休基金"
         update_fields: { target_amount: "600000" }

内部执行:
  1. 匹配 Goal → "退休基金"
  2. goalRepo.update(goal_id, userId, { targetAmount: "600000" })
  3. safePublish('goal.updated', { goal_id, fields: ['target_amount'] })

AI 回复:
  response_text: "已将「退休基金」的目标金额从 ¥500,000 更新为 ¥600,000。"
  card_data: {
    card_type: "goal_updated",
    title: "目标已更新",
    data: {
      goal_id: "g1",
      title: "退休基金",
      changes: [
        { field: "target_amount", label: "目标金额", old_value: "500000", new_value: "600000" }
      ]
    }
  }
```

### 3.6 错误路径

| 场景 | 触发 | 系统响应 |
|------|------|---------|
| AI 提取失败 | goal.setup 返回 invalid JSON | 友好降级: "抱歉，我没能理解您的目标信息，请再描述一次" |
| Goal 不存在 | "删除我的XXX目标" → 无匹配 | "没有找到名为「XXX」的目标。您目前的目标有: A, B, C" |
| 多个匹配 | "退休" 匹配到 "退休基金" 和 "退休旅行" | 返回选择卡片: "找到多个匹配目标，请选择: 1. 退休基金 2. 退休旅行" |
| Rate limit | 连续多次 AI 调用 | 429 + 提示等待 |
| 重复创建 | "设个退休基金目标" 但已存在 | 提示: "您已有名为「退休基金」的目标。要查看进度还是创建新目标？" |

### 3.7 边界情况

| Case | 输入 | 预期行为 |
|------|------|---------|
| goal-setting vs portfolio-review 冲突 | "我的退休目标进展怎么样？" | goal-setting (有 "目标" + "进展", 优先 goal) |
| goal-setting vs generate-strategy 冲突 | "给退休基金生成策略" | generate-strategy (有 "策略" + "生成", strategy 优先) |
| 混合语言 | "Set a 退休基金 goal for $500K" | 正确提取: title="退休基金", amount="500000" |
| 无量化目标 | "我想为退休做准备" | 创建 Goal (title="退休准备"), target_amount=null |
| 标记完成 vs 放弃 | "这个目标不要了" | status → "abandoned" (非 "achieved") |

---

## 4. 数据流

### 4.1 完整管线图

```
[用户消息]
    │
    ▼
[chat.respond PromptSpec] ── packages/ai/src/prompts/chat-respond.ts
    │ intent = { category: "command", target_module: "goal", target_command: "manage" }
    ▼
[Command Router] ── apps/api/src/modules/chat/routes.ts (L150+)
    │ if target_module === "goal" → handleGoalCommand()
    ▼
[Goal Handler] ── apps/api/src/modules/chat/goal-handler.ts
    │
    ├─[create]──→ [goal.setup PromptSpec] ── packages/ai/src/prompts/goal-setup.ts
    │                │ { ready, parameters, missing, intent_subtype, confidence }
    │                ▼
    │             [ready?]
    │               Yes → goalRepo.create() → safePublish('goal.created')
    │                     → goal_created 卡片
    │               No  → goal_setup_form 卡片 + _setup_state
    │
    ├─[list]────→ goalRepo.findByUserId()
    │             → strategyRepo.countByGoalId() (per goal)
    │             → goal_list 卡片
    │
    ├─[progress]→ goalRepo.findById(matched_id)
    │             → strategyRepo.findByGoalId()
    │             → 计算进度指标
    │             → goal_progress 卡片
    │
    └─[update]──→ goal.setup PromptSpec (提取 update_fields)
                  → goalRepo.update()
                  → safePublish('goal.updated')
                  → goal_updated 卡片
```

### 4.2 层间数据契约

| From → To | 数据结构 | 关键字段 |
|-----------|---------|---------|
| chat.respond → Router | `intent: { category, target_module, target_command }` | `target_module = "goal"` |
| Router → goal-handler | `(request, reply, userMessage, chatOutput, container)` | 同 FEAT-7 签名 |
| goal-handler → goal.setup AI | `{ user_message, existing_goals }` | PromptSpec 模板变量 |
| goal.setup AI → goal-handler | `{ ready, parameters, missing, intent_subtype, confidence }` | AJV 校验 |
| goal-handler → Frontend | `{ response_text, card_data, suggested_actions, _setup_state }` | API 标准信封 |
| Frontend → goal-handler (action) | `{ action_type, goal_id, ... }` | data-action-type 属性 |

### 4.3 状态流

```
Turn 1: 用户发送 Goal 相关消息
  → chat.respond 检测 intent.target_module = "goal"
  → 路由到 goal-handler
  → goal.setup AI 提取参数
  → 如果 ready=false:
      API response 包含 _setup_state = { _setup_type: "goal", parameters: {...} }
      → 前端存储到 window.__chatSetupState

Turn 2: 用户补充信息
  → 前端发送请求附带 _setup_state
  → goal-handler 读取 _setup_state._setup_type === "goal"
  → 合并参数: mergeSetupState(previous, current)
  → 如果 ready=true: 执行创建 + _setup_state = null (清空)
  → 如果 ready=false: 返回更新后的 _setup_state

关键: _setup_state 中增加 _setup_type 字段区分 Goal 和 Strategy 的多轮状态
```

---

## 5. PromptSpec 设计

### 5.1 新增: goal.setup

```
PromptSpec: goal.setup

目的: 从自然语言中提取投资目标参数 + 子意图分类
模型: claude-sonnet-4-6-20250514
Temperature: 0.1 (结构化提取需要确定性)
Max Tokens: 512 (Goal 参数比 Strategy 少, 不需要 1024)

System Prompt 核心章节:
  1. Role: IntelliInvest 目标设置助手
  2. 子意图分类规则 (create/list/progress/update)
  3. 参数定义 (5 字段: title, target_amount, target_date, description, priority)
  4. 金额解析规则 (万/K/M, strip ¥/$)
  5. 日期解析规则 (相对日期 → YYYY-MM-DD)
  6. Readiness: ready = title 非空
  7. 已有 Goal 名称匹配规则
  8. Output: raw JSON only

Input Variables:
  {{user_message}} — 当前用户输入
  {{existing_goals}} — 用户已有 Goals 列表 (防重复)

Output Schema: ai/goal-setup-response.schema.json
```

### 5.2 修改: chat.respond

```
Modified: chat.respond

文件: packages/ai/src/prompts/chat-respond.ts
章节: ## Command Detection
新增内容:

  ## Command Detection (Goal Management)

  When the user wants to CREATE, VIEW, TRACK, or MODIFY investment goals:

  intent = {
    category: "command",
    target_module: "goal",
    target_command: "manage"
  }

  Create: 设个目标, 创建目标, set a goal, new goal, save for, 存钱买X, 买房目标, 教育基金
  List: 我的目标, 有哪些目标, show goals, list goals, my goals, 目标列表
  Progress: 目标进展, 进度, 完成了多少, on track, goal progress
  Update: 修改目标, 更新目标, change goal, 把目标改成, mark as done, 标记完成

  Exclusion: "generate/create strategy for goal" → strategy (not goal)
  Exclusion: "on track for retirement?" with portfolio context → portfolio-review

理由: 让 chat.respond 的 AI 在回复的同时输出结构化 intent，routes.ts 据此路由到 goal-handler
```

### 5.3 Token 预算

| 场景 | 调用链 | ~Input | ~Output | ~Total |
|------|--------|--------|---------|--------|
| 创建 (单轮) | emotion → chat.respond → goal.setup → goalRepo.create | ~3500 | ~800 | ~4300 |
| 创建 (多轮 2 轮) | + 额外 chat.respond + goal.setup | ~5500 | ~1200 | ~6700 |
| 查看列表 | emotion → chat.respond → goalRepo.find (无 AI 调用) | ~2000 | ~500 | ~2500 |
| 查看进度 | emotion → chat.respond → goalRepo.find + strategyRepo.find | ~2000 | ~500 | ~2500 |
| 编辑 | emotion → chat.respond → goal.setup → goalRepo.update | ~3500 | ~800 | ~4300 |

> 注: 查看列表和进度不需要 goal.setup AI 调用 — 直接 DB 查询即可。只有创建和编辑需要 AI 参数提取。

---

## 6. Action & Event 设计

### 6.1 用户 Actions

| Action | 触发元素 | API 调用 | 成功结果 | 失败结果 |
|--------|---------|---------|---------|---------|
| generate_strategy_for_goal | 卡片按钮 | 发送 Chat 消息 "为 {title} 生成策略" + _setup_state | 触发 FEAT-7 策略生成流 | Chat error 消息 |
| goal_detail | 卡片行点击 | 发送 Chat 消息 "查看 {title} 进度" | goal_progress 卡片 | - |
| mark_goal_achieved | 卡片按钮 | PATCH /v3/strategies/goals/{id} `{ status: "achieved" }` | Toast + 按钮变 ✓ | Toast + 重试 |
| edit_goal | 卡片按钮 | 发送 Chat 消息 "修改 {title}" | goal_updated 卡片 | - |
| navigate | 卡片按钮 | client-side window.location.href | 页面跳转 | - |

### 6.2 Domain Events

| Event | Published By | Consumed By | Payload |
|-------|-------------|-------------|---------|
| goal.created | goal-handler | Activity log | `{ goal_id, title, source: 'chat', user_id }` |
| goal.updated | goal-handler | Activity log | `{ goal_id, fields: string[], source: 'chat' }` |

> 注: goal.created 事件已存在于 FEAT-7 的 strategy-handler 中。FEAT-8 复用同一事件签名。

---

## 7. 开放问题

| # | 问题 | 影响 | 建议 |
|---|------|------|------|
| Q1 | `current_amount` (当前进度金额) 在 Part D 接入前从哪来？ | goal_progress 卡片数据不真实 | 暂用模拟值 (target × random%); 卡片加 "模拟数据" badge; Part D 后替换 |
| Q2 | 是否需要 Goal 删除功能？ | 未设计 delete 流程 | Phase 1 不做; 用 `status: "abandoned"` 代替删除; 后续按需添加 |
| Q3 | Goal 编辑需要确认吗？ | 如果用户说"把目标改成50万"误操作了怎么办？ | 先直接执行, 返回对比卡片 + "撤销" action; 后续可加确认流程 |
| Q4 | `_setup_state` 冲突: 如果用户在 Goal 多轮中途说了 Strategy 消息？ | 状态被错误覆盖 | `_setup_type` 字段区分; 类型切换时自动清空旧 state + 提示 |
