# FEAT-11: Goals 全功能工作流设计 (设计笔记)

> **⚠️ DEPRECATED**: 本文档为中文设计笔记，已被 [FEAT-12_GOALS_IMPLEMENTATION_PLAN.md](FEAT-12_GOALS_IMPLEMENTATION_PLAN.md) 取代。保留作为参考。

| Field | Value |
|-------|-------|
| Status | Deprecated (see FEAT-12) |
| Date | 2026-03-21 |
| Author | AI UX Architect |
| Design Principles | Laziest User · Chat-First · Single Source of Truth |
| Related | [FEAT-8 Workflow](FEAT8_WORKFLOW.md) · [FEAT-7 Strategy](STRATEGY_CHAT_WORKFLOW.md) |

---

## 0. 问题诊断

### 0.1 当前断裂状态

```
                        ┌──── 断裂点 ────┐
Chat (FEAT-8)           │                │  Goals Page
┌────────────────────┐  │                │  ┌────────────────────┐
│ ✅ AI 参数提取     │  │   ✗ 不同步     │  │ ❌ 纯 DOM 操作     │
│ ✅ 多轮对话收集   │  │                │  │ ❌ 无 API 调用     │
│ ✅ 4 个 sub-intent │  │   数据各走各的  │  │ ❌ 创建不持久化    │
│ ✅ 5 种卡片类型    │  │                │  │ ❌ mock 数据硬编码  │
│ ✅ DB 持久化       │  │                │  │ ❌ 无 Chat 联动     │
│ ✅ 事件发布        │  │                │  │ ✅ 表单 UI 完成     │
└────────────────────┘  └────────────────┘  └────────────────────┘

API Layer:
  ✅ POST /v3/strategies/goals     — 创建目标 (已实现)
  ✅ GET  /v3/strategies/goals      — 目标列表+分页 (已实现)
  ❌ GET  /v3/strategies/goals/:id  — 单个目标详情 (缺)
  ❌ PATCH /v3/strategies/goals/:id — 更新目标 (缺)
  ❌ DELETE /v3/strategies/goals/:id — 弃置目标 (缺)
```

### 0.2 核心矛盾

| 矛盾 | 现状 | 后果 |
|------|------|------|
| **两套数据源** | Chat 写 DB，Goals 页写 DOM | 用户 Chat 创建的目标在 Goals 页看不到 |
| **两套创建路径** | Chat 走 AI handler，Goals 页走 inline JS | 逻辑重复，状态不一致 |
| **无 READ 同步** | GoalManager 用 mock 数据 | 页面永远显示假数据 |
| **无 WRITE 回路** | Goals 页的编辑/删除是空操作 | 用户以为保存了实际没保存 |

---

## 1. 目标架构

### 1.1 设计原则

| 原则 | 含义 | 在 Goals 中的体现 |
|------|------|------------------|
| **最懒用户** | 最少步骤完成目标 | Chat 输入一句话即可创建完整目标 |
| **Chat 优先** | Chat 是主要创建/修改入口 | Goals 页只做「查看+触发」，写操作委派给 Chat |
| **单一事实源** | 数据库是唯一真相 | Goals 页从 API 读数据，Chat 通过 API 写数据 |
| **零状态友好** | 空页面即引导 | 空状态引导用户开始对话 |

### 1.2 目标架构图

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Single Source of Truth                       │
│                     SQLite: user_goals table                        │
│                                                                     │
│  ┌─────────────────────┐        ┌─────────────────────────────┐    │
│  │  REST API            │        │  Chat API                    │    │
│  │  GET  /goals         │        │  POST /v3/chat               │    │
│  │  GET  /goals/:id     │        │    → goal.setup PromptSpec   │    │
│  │  PATCH /goals/:id    │        │    → handleGoalCommand()     │    │
│  └──────────┬──────────┘        └──────────────┬──────────────┘    │
│             │ READ                              │ WRITE             │
│             │                                   │                   │
│  ┌──────────▼──────────┐        ┌──────────────▼──────────────┐    │
│  │  Goals Page          │        │  Chat Page                   │    │
│  │  (GoalManager island)│───────→│  (AI-powered CRUD)           │    │
│  │  只读展示 + CTA      │ 跳转   │  创建/修改/查看/标记完成     │    │
│  └─────────────────────┘        └─────────────────────────────┘    │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐    │
│  │  Goal → Strategy Pipeline                                    │    │
│  │  Goal 创建后 → "为此目标生成策略" → Chat 接力                 │    │
│  │  Chat 自动使用 goal_id → Strategy 绑定到 Goal                 │    │
│  └─────────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. 用户旅程（按角色）

### 2.1 全新用户 — 首次创建目标

**最短路径：2 步（Chat 一句话创建）**

```
用户: "帮我设一个退休基金, 目标50万, 2045年到期"

系统内部:
  1. detectIntent() → 'goal-setting'
  2. POST /v3/chat → handleGoalCommand()
  3. goal.setup AI → ready=true, parameters={title:"退休基金", target_amount:"500000", target_date:"2045-01-01"}
  4. goalRepo.create() → goal record in DB
  5. publish('goal.created')

系统回复:
  response_text: "已为你创建投资目标「退休基金」！目标金额 ¥500,000，截止日期 2045-01-01。"
  card_data: {
    card_type: "goal_created",
    data: { title: "退休基金", target_amount: "500000", target_date: "2045-01-01", goal_id: "goal-xxx" }
  }
  suggested_actions: [
    { action_type: "generate_strategy_for_goal", label: "为此目标生成策略", goal_id: "goal-xxx" },
    { action_type: "navigate", label: "查看所有目标", href: "/goals" }
  ]
  follow_ups: ["为退休基金生成策略", "再设一个教育储蓄目标", "查看我的目标列表"]
```

**替代路径：Goals 页引导（3 步）**

```
Step 1: 用户访问 /goals → 看到空状态:
        "设定投资目标，让 AI 为你规划策略"
        [在 Chat 中创建目标] ← 主 CTA

Step 2: 点击 CTA → 跳转 /chat?intent=set-goal
        Chat 显示引导:
        "你好！让我帮你设定一个投资目标。你的目标是什么？
         比如退休储蓄、买房首付、教育基金..."

Step 3: 用户输入 → 同上述 Chat 流程
```

### 2.2 补充参数 — 多轮收集

```
用户: "我想存钱买房"

系统:
  AI 提取 → ready=false, parameters={title:"买房首付"}, missing=["target_amount"]

回复:
  response_text: "好的，买房首付目标！你的目标金额大约是多少？"
  card_data: {
    card_type: "goal_setup_form",
    data: {
      title: "买房首付",          ← 已填 ✅
      target_amount: null,         ← 缺失 ⚠️
      target_date: null,           ← 可选
      description: null,           ← 可选
      priority: null               ← 可选
    }
  }
  follow_ups: ["50万", "100万", "3年后到期"]

用户: "80万，3年后"

系统:
  mergeGoalSetupState() → 合并上轮参数
  AI 提取 → ready=true, parameters={title:"买房首付", target_amount:"800000", target_date:"2029-03-21"}
  → 创建目标 → goal_created 卡片
```

### 2.3 查看目标列表

**从 Chat:**
```
用户: "我的目标有哪些"

系统:
  handleGoalList() → goalRepo.findByUserId()

回复:
  card_type: "goal_list"
  data: { goals: [...], summary: { total: 3, total_target: "610000", with_strategies: 2 } }
```

**从 Goals 页:**
```
Step 1: 用户访问 /goals
Step 2: GoalManager 调用 GET /v3/strategies/goals
Step 3: 渲染目标卡片列表，每张卡片显示:
        - 标题 + 状态徽章
        - 目标金额 + 截止日期
        - 进度条 (当前金额 / 目标金额)
        - 关联策略数量
        - 操作: [在 Chat 中编辑] [生成策略]
```

### 2.4 修改目标

**Chat-First 方式（推荐）:**
```
用户: "把退休基金的金额改成60万"

系统:
  handleGoalUpdate() → fuzzy match "退休基金"
  → goalRepo.update(id, { targetAmount: "600000" })
  → publish('goal.updated')

回复:
  card_type: "goal_updated"
  data: { title: "退休基金", changes: { target_amount: { from: "500000", to: "600000" } } }
```

**Goals 页触发（跳转到 Chat）:**
```
Step 1: 用户在 Goals 页点击目标卡片的 [编辑] 按钮
Step 2: 跳转到 /chat?intent=goal-update&goal=退休基金
Step 3: Chat 预填引导: "你想修改「退休基金」的哪些内容？"
Step 4: 用户输入修改内容 → 同 Chat 流程
```

### 2.5 目标 → 策略生成管线

```
用户在 goal_created 卡片上点击 [为此目标生成策略]

系统:
  1. Chat 发送: "给我的「退休基金」目标生成策略"
  2. detectIntent() → 'generate-strategy'
  3. handleStrategyCommand() → strategy.setup AI
  4. AI 自动引用 goal_id → 策略绑定到目标
  5. 策略创建完成 → strategy_setup_result 卡片
  6. Goals 页刷新 → 该目标下显示新策略

整条管线: Goal Created → Strategy Generated → Tactics Created → Tasks Scheduled
用户操作: 1 次按钮点击 (或 1 句话)
```

### 2.6 标记目标完成/放弃

```
用户: "退休基金目标已经完成了"

系统:
  handleGoalUpdate() → match "退休基金"
  → goalRepo.update(id, { status: "achieved" })
  → publish('goal.updated')

回复:
  card_type: "goal_updated"
  data: { title: "退休基金", changes: { status: { from: "active", to: "achieved" } } }
  celebration: true  ← 触发庆祝动效 🎉
```

---

## 3. 页面级交互设计

### 3.1 Goals 空状态（IS_NEW_USER = true）

```
┌─────────────────────────────────────────────────────┐
│                                                     │
│              🚩                                      │
│    Define what you're investing toward              │
│                                                     │
│    Goals give your AI advisor direction.             │
│    Tell it your target — retirement, house,          │
│    education — and it'll build strategies.           │
│                                                     │
│    ┌─────────────────────────────────────┐          │
│    │  💬 在 Chat 中创建目标              │  ← 主 CTA │
│    └─────────────────────────────────────┘          │
│                                                     │
│    或者输入试试:                                     │
│    ┌────────┐ ┌────────┐ ┌────────────┐            │
│    │ 退休   │ │ 买房   │ │ 教育储蓄   │  ← chips   │
│    └────────┘ └────────┘ └────────────┘            │
│                                                     │
└─────────────────────────────────────────────────────┘
```

**交互逻辑:**
- 主 CTA: 跳转 `/chat?intent=set-goal&from=goals`
- Chips: 跳转 `/chat?intent=set-goal&topic=retirement` (预填主题)
- 不再有本地表单——所有创建走 Chat

### 3.2 Goals 有数据状态

```
┌─────────────────────────────────────────────────────────────┐
│  Investment Goals                    [💬 创建新目标]        │
│  AI-powered goals aligned with your strategy               │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─ Goal Card ────────────────────────────────────────┐    │
│  │  🚩 退休基金                        Active ●       │    │
│  │  Build a diversified retirement portfolio...        │    │
│  │                                                     │    │
│  │  ¥500,000 target  ·  2045-01-01  ·  P1             │    │
│  │  ████████████░░░░░░░░░░░  48%                      │    │
│  │  ¥240,000 / ¥500,000                               │    │
│  │                                                     │    │
│  │  Strategies: Growth & Dividend v2, Conservative v1  │    │
│  │                                                     │    │
│  │  [✨ 生成策略]  [✏️ 编辑]  [📊 查看进度]           │    │
│  └─────────────────────────────────────────────────────┘    │
│                                                             │
│  ┌─ Goal Card ────────────────────────────────────────┐    │
│  │  🚩 应急储备金                      Active ●       │    │
│  │  6 months of living expenses...                     │    │
│  │  ¥30,000 target  ·  2026-12-31  ·  P2              │    │
│  │  ████████████████████░░░  85%                      │    │
│  │  [✨ 生成策略]  [✏️ 编辑]  [📊 查看进度]           │    │
│  └─────────────────────────────────────────────────────┘    │
│                                                             │
│  ┌─ AI Insight ───────────────────────────────────────┐    │
│  │  ✨ 你的退休基金目标每月需要存 ¥2,160 才能按时达成  │    │
│  │     [和 AI 聊聊怎么优化]                            │    │
│  └─────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
```

**操作映射:**

| 按钮 | 行为 | 技术实现 |
|------|------|---------|
| [💬 创建新目标] | 跳转 Chat | `window.location = '/chat?intent=set-goal&from=goals'` |
| [✨ 生成策略] | 跳转 Chat 并触发策略生成 | `window.location = '/chat?intent=generate-strategy&goal={title}&goal_id={id}'` |
| [✏️ 编辑] | 跳转 Chat 并预填编辑 | `window.location = '/chat?intent=goal-update&goal={title}'` |
| [📊 查看进度] | 跳转 Chat 查看进度 | `window.location = '/chat?intent=goal-progress&goal={title}'` |

### 3.3 Dashboard 集成

```
Getting Started 第 3 步:
  Label: "Set your first investment goal"
  CTA: "Start" → /chat?intent=set-goal&from=dashboard

Quick Actions:
  "Set a Goal" → /chat?intent=set-goal&from=dashboard

Helpful Tip:
  "Start with a goal — try saying '帮我设一个退休基金'"
  → /chat?prompt=帮我设一个退休基金
```

---

## 4. 数据流架构

### 4.1 完整管线

```
[Goals Page / Dashboard / Chat]
         │
         │ 用户触发
         ▼
[/chat?intent=set-goal]     [GET /v3/strategies/goals]
         │                           │
    用户消息                    GoalManager fetch
         │                           │
         ▼                           ▼
[detectIntent()]             [API Response]
  → 'goal-setting'                   │
         │                           ▼
         ▼                    [GoalManager renders
[POST /v3/chat]                real goal cards]
         │
         ▼
[intent.category='command'
 intent.target_module='goal']
         │
         ▼
[handleGoalCommand()]
         │
         ├── create → goalRepo.create() → goal_created card
         ├── list   → goalRepo.findByUserId() → goal_list card
         ├── progress → goalRepo + strategyRepo → goal_progress card
         └── update → goalRepo.update() → goal_updated card
         │
         ▼
[Domain Events: goal.created / goal.updated]
```

### 4.2 API 契约补全

#### 新增: GET /v3/strategies/goals/:id

```
Auth: Required
Response (200):
{
  "ok": true,
  "data": {
    "goal": {
      "id": "goal-xxx",
      "user_id": "user-xxx",
      "title": "退休基金",
      "description": "...",
      "target_amount": "500000",
      "target_date": "2045-01-01",
      "priority": 1,
      "status": "active",
      "created_at": "...",
      "updated_at": "..."
    },
    "strategies": [
      { "id": "strat-xxx", "name": "Growth & Dividend v2", "status": "active" }
    ],
    "progress": {
      "current_amount": "240000",
      "percentage": 48,
      "monthly_required": "2160"
    }
  }
}

Error Responses:
  404 NOT_FOUND — 目标不存在
  403 FORBIDDEN — 不是自己的目标
```

#### 新增: PATCH /v3/strategies/goals/:id

```
Auth: Required
Body:
{
  "title": "退休基金 v2",       // 可选
  "target_amount": "600000",     // 可选
  "target_date": "2046-01-01",   // 可选
  "description": "...",          // 可选
  "priority": 2,                 // 可选
  "status": "achieved"           // 可选: active | achieved | abandoned
}

Response (200):
{
  "ok": true,
  "data": { "goal": { ... updated goal ... } }
}

Error Responses:
  400 VALIDATION_ERROR — 字段校验失败
  404 NOT_FOUND — 目标不存在
  403 FORBIDDEN — 不是自己的目标
```

---

## 5. 前端改造方案

### 5.1 Goals 页面 — 架构变更

| 组件 | 现状 | 目标 |
|------|------|------|
| `goals.astro` IS_NEW_USER 分支 | 复杂 inline JS 表单（纯 DOM） | 简化为空状态 + Chat CTA |
| `goals.astro` 非新用户分支 | `<GoalManager demo={true} />` | `<GoalManager />` (真实 API) |
| `GoalManager.tsx` | Mock 数据 + 本地表单 | Fetch API + Chat-redirect 操作 |
| 表单创建逻辑 | 160 行 inline JS | 删除，改为 Chat 跳转 |

### 5.2 GoalManager 重构设计

```tsx
// GoalManager.tsx — 重构后

interface GoalManagerProps {
  apiBase?: string;        // 默认 '/v3/strategies'
}

// States: loading → loaded → error
// Fetches: GET /v3/strategies/goals

// 渲染:
// 1. Header: "Investment Goals" + [💬 创建新目标] button
// 2. Goal cards: 从 API 数据渲染
// 3. Each card:
//    - Title + status badge + priority
//    - Target amount + date
//    - Progress bar (来自 API)
//    - Linked strategies count
//    - Actions: [生成策略] [编辑] [查看进度] → 全部跳转 Chat
// 4. AI Insight card (if goals exist)
// 5. Empty state (if no goals)
```

### 5.3 goals.astro 简化方案

```
删除:
  - 160 行 inline JS 表单逻辑
  - 4 个 goal type 按钮
  - Risk tolerance 选择器
  - goal-name/amount/timeline 输入框
  - submit-goal 处理器
  - add-another-goal 处理器

保留:
  - ProdLayout wrapper
  - IS_NEW_USER 条件分支

新 IS_NEW_USER 分支:
  <EmptyState
    icon="flag"
    title="设定投资目标，让 AI 为你规划策略"
    description="告诉 AI 你的目标——退休、买房、教育——它会自动生成策略。"
    ctaText="💬 在 Chat 中创建目标"
    ctaHref="/chat?intent=set-goal&from=goals"
  />
  + Suggestion chips 跳转 Chat

非新用户分支:
  <GoalManager client:load />  ← 无 demo prop = 真实 API
```

---

## 6. Chat → Goals 联动增强

### 6.1 Chat 端增强

#### 新增 URL intent: `set-goal`

```typescript
// chat.astro contextPrompts 新增:
'set-goal': `帮我设定一个新的投资目标${chatGoal ? `，类型是"${chatGoal}"` : ''}`,
'goal-update': `我想修改"${chatGoal ?? ''}"目标的内容`,
'goal-progress': `查看"${chatGoal ?? ''}"目标的进度`,
```

#### Card Action 扩展

| action_type | 来源卡片 | 行为 |
|-------------|---------|------|
| `generate_strategy_for_goal` | goal_created, goal_progress | ✅ 已实现 |
| `mark_goal_achieved` | goal_progress, goal_list | ✅ 已实现 |
| `view_goals` | goal_created, goal_updated | 跳转 /goals |
| `edit_goal` | goal_list | 发送 "修改{title}" |
| `check_goal_progress` | goal_list | 发送 "查看{title}进度" |

### 6.2 Intent 检测增强

```typescript
// 新增 goal-setting URL 路由关键词
// 当前: chatIntent === 'set-goal' → 无映射
// 需要: contextPrompts['set-goal'] → 触发 goal-setting intent
```

---

## 7. 风险与成本分析

### 7.1 质量属性成本矩阵

| 质量属性 | 影响 | 优化策略 | 成本 |
|---------|------|---------|------|
| **性能** | GoalManager 每次挂载都 fetch API | TTL 缓存 (5min) + stale-while-revalidate | 低 |
| **一致性** | Chat 创建后 Goals 页未更新 | 方案 A: 刷新提示; 方案 B: EventBus 通知 → 选 A (成本最低) | 低 |
| **可用性** | 依赖 Chat API 健康 | Goals 页是只读，Chat 不可用时仍能查看历史 | 无 |
| **安全性** | 新增 2 个 REST 端点 | ownership 校验 (verifyOwnership) | 低 |
| **可维护性** | 删除 160 行死代码 | 净减少代码量 | 负成本 |
| **AI 成本** | 每次 goal 操作 ~500 tokens | 已有 AI rate limiter，不增加调用 | 无 |

### 7.2 风险矩阵

| 风险 | 影响 | 概率 | 缓解 |
|------|------|------|------|
| Chat API 不可用时无法创建目标 | 高 | 低 | Goals 页显示 "Chat 不可用" 提示 + 重试 |
| 用户不理解 "去 Chat 创建" 的模式 | 中 | 中 | 空状态 + chips 给出具体示例文案 |
| 多标签页数据不同步 | 低 | 中 | Goals 页每次 mount 重新 fetch |
| 目标删除导致孤立策略 | 高 | 低 | 弃置 (abandoned) 而非删除；策略保留 |

---

## 8. 实施阶段

### Phase 1: Backend 补全 (~0.75d)

| ID | 任务 | 文件 | 预估 |
|----|------|------|------|
| GL-1 | 添加 GET /goals/:id 端点 | `strategy/routes.ts` | 0.25d |
| GL-2 | 添加 PATCH /goals/:id 端点 | `strategy/routes.ts` | 0.25d |
| GL-3 | 添加 update-goal JSON schema | `contracts/schemas/` | 0.1d |
| GL-4 | 补全集成测试 | `__tests__/strategy.test.ts` | 0.15d |

### Phase 2: Frontend 改造 (~1.5d)

| ID | 任务 | 文件 | 预估 |
|----|------|------|------|
| GL-5 | 重构 GoalManager island (API fetch + 真实渲染) | `islands/GoalManager.tsx` | 0.75d |
| GL-6 | 简化 goals.astro (删除 inline JS, 改用 EmptyState + GoalManager) | `pages/goals.astro` | 0.25d |
| GL-7 | Chat contextPrompts 添加 set-goal/goal-update/goal-progress | `pages/chat.astro` | 0.1d |
| GL-8 | Chat card actions 补全 (edit_goal, check_goal_progress, view_goals) | `pages/chat.astro` | 0.15d |
| GL-9 | Dashboard CTA 更新为 Chat 跳转 | `pages/dashboard.astro` | 0.1d |
| GL-10 | 视觉验证 + 动画确认 | 全局 | 0.15d |

### Phase 3: 集成验证 (~0.5d)

| ID | 任务 | 文件 | 预估 |
|----|------|------|------|
| GL-11 | E2E 场景: Chat 创建目标 → Goals 页显示 | 手动验证 | 0.15d |
| GL-12 | E2E 场景: Goals 页 CTA → Chat 创建 → 策略生成 | 手动验证 | 0.15d |
| GL-13 | Cross-validation 审计 (视觉↔代码) | skill 驱动 | 0.2d |

### 总计: ~2.75d

### Timeline

```
Day 1:  GL-1 + GL-2 + GL-3 + GL-4  (Backend 补全)
Day 2:  GL-5 + GL-6                  (GoalManager 重构 + goals.astro 简化)
Day 3:  GL-7 + GL-8 + GL-9 + GL-10  (Chat 联动 + Dashboard + 视觉验证)
Day 3*: GL-11 + GL-12 + GL-13       (集成验证 + cross-validation)
```

---

## 9. 验收标准

### 功能验收

| # | 场景 | 验证方法 |
|---|------|---------|
| 1 | Chat 一句话创建目标 → DB 持久化 | `POST /v3/chat` + `GET /v3/strategies/goals` |
| 2 | Goals 页显示 API 真实数据 | GoalManager fetch 验证 |
| 3 | Goals 页空状态 CTA → Chat | URL 跳转 + intent 触发 |
| 4 | Goal created card [生成策略] → 策略创建 | Chat 端到端 |
| 5 | Chat 修改目标 → DB 更新 → Goals 页刷新 | PATCH + GET 验证 |
| 6 | Chat 标记完成 → 状态变更 | update status='achieved' |
| 7 | Dashboard Getting Started → Chat → Goal | 引导流完整 |

### 视觉验收

| # | 检查项 | 标准 |
|---|--------|------|
| 1 | Goals 空状态使用 EmptyState 组件 | 一致设计语言 |
| 2 | GoalManager 卡片使用 design tokens | card-interactive + page-enter |
| 3 | 进度条使用 accent 色 | var(--color-accent) |
| 4 | 操作按钮使用 btn-press + btn-glow | 交互反馈 |
| 5 | Chat 卡片 action 按钮全部可点击 | 无死按钮 |

### 代码质量

| # | 检查项 | 命令 |
|---|--------|------|
| 1 | 类型检查通过 | `pnpm typecheck` |
| 2 | 测试通过 | `pnpm test` |
| 3 | 构建成功 | `pnpm build` |
| 4 | 无 inline JS 表单代码 | grep 验证已删除 |
| 5 | Goals 页净减少 100+ 行 | diff 验证 |

---

## 10. 未来扩展（不在本期范围）

| 方向 | 说明 | 依赖 |
|------|------|------|
| 真实进度追踪 | 基于 portfolio API 计算实际进度 | Part D (API 接入) |
| 目标提醒通知 | 接近截止日期/偏离轨道时推送 | 通知系统 |
| 目标分享到社区 | 公开目标 + 关注他人进度 | Community 模块 |
| 目标模板库 | 预设退休/教育/买房模板一键创建 | AI 模板系统 |
