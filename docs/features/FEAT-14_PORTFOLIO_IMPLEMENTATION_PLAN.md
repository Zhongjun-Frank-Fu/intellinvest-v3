# FEAT-14 v2: Portfolio Completion — 架构更新计划

| Field | Value |
|-------|-------|
| Status | Active |
| Date | 2026-03-21 |
| Author | UX Architect |
| Supersedes | FEAT-14_PORTFOLIO_WORKFLOW.md (outdated) |
| Prerequisites | FEAT-7 (Chat→Strategy), FEAT-11 (Goals CRUD) |

---

## 0. 审计结论：已完成 vs 缺失

### ✅ 已完成（无需改动）

| 层 | 已完成内容 |
|----|-----------|
| **DB Schema** | portfolios 表 (initial_cash, linked_strategy_id, linked_goal_id, status), positions 表 (全字段) |
| **API Routes** | 完整 CRUD: create/update/delete portfolio, add/edit/remove position, link/unlink strategy, sync |
| **API Client** | api.portfolio.* 全部方法已注册 (list, get, create, update, delete, addPosition, removePosition, linkStrategy, unlinkStrategy) |
| **Chat Handler** | portfolio-handler.ts: 7 sub-intent (create, add_position, remove_position, review, optimize, link_strategy, delete) |
| **PromptSpecs** | portfolio.setup (参数提取), portfolio.review (分析), portfolio.optimize (优化建议) |
| **Island CRUD** | PortfolioManager.tsx: create, delete, addPosition, removePosition — localStorage 单一事实源 |
| **Constants** | MAX_PORTFOLIOS_PER_USER=3, PORTFOLIO_DEFAULT_CASH='100000', PORTFOLIO_CASH_SYMBOL='CASH' |
| **Domain Events** | portfolio.created/deleted/position_added/position_removed/linked/unlinked |

### ❌ 缺失功能（本次交付）

| # | 功能 | 当前状态 | 用户影响 |
|---|------|---------|---------|
| F1 | **Link Strategy UI** | API 有，island 无按钮 | 用户只能通过 Chat 链接策略 |
| F2 | **Generate Strategy from Portfolio** | 无 | 无法从持仓直接生成优化策略 |
| F3 | **Review Portfolio → Chat** | API review 端点存在，UI 无入口 | 无法一键获取 AI 简报 |
| F4 | **Edit Cash** | 只能通过买卖间接调整 | 无法直接充值/提取现金 |
| F5 | **Setup 流程优化** | 创建后只有空 CASH | 无法在创建时预设资产 |
| F6 | **Delete 确认 + 自动解链** | API cascade 有，UI 无确认 | 误删风险 |
| F7 | **Create 时 Link Strategy** | 无 | 创建后需额外步骤链接 |
| F8 | **Portfolio List 卡片增强** | 只显示名称+金额 | 缺少策略链接状态、持仓预览 |

---

## 1. 用户体验设计

### 1.1 核心原则

```
双通道体验 = UI 通道 + Chat 通道
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

UI 通道（PortfolioManager island）:
  结构化操作 → 表单驱动 → 即时反馈
  适合：创建、编辑、浏览、删除

Chat 通道（portfolio-handler + intents）:
  自然语言 → AI 驱动 → 深度分析
  适合：Review、Optimize、Strategy 生成

原则：
  1. 任何操作 UI 能做的，Chat 也能做（反之亦然）
  2. UI 是"快捷路径"，Chat 是"深度路径"
  3. UI→Chat 跳转携带 context（intent + portfolio ID）
  4. Chat→UI 结果可执行（action buttons → API calls）
```

### 1.2 用户工作流（Happy Path）

```
新用户首次访问 /portfolio
  │
  ├→ 选择 "Paper Trading"
  │   │
  │   ├→ [UI] 创建 Portfolio（名称 + 初始金额 + 可选链接策略）
  │   │   │
  │   │   ├→ 立即进入 Detail View
  │   │   ├→ 添加持仓（手动 + 通过 Chat 批量）
  │   │   └→ 查看分配、P&L、权重
  │   │
  │   ├→ [UI] 操作栏（Detail View 内）
  │   │   ├→ "Link Strategy" → 弹出策略选择器
  │   │   ├→ "Generate Strategy" → 跳转 Chat with intent
  │   │   ├→ "AI Review" → 跳转 Chat with intent + portfolio data
  │   │   ├→ "Edit Cash" → inline 输入框
  │   │   └→ "Delete" → 确认对话框 → 自动解链
  │   │
  │   └→ [Chat] 自然语言操作
  │       ├→ "帮我分析一下 Growth Portfolio" → portfolio.review
  │       ├→ "根据这个组合生成一个策略" → strategy-handler with portfolio context
  │       ├→ "买 50 股 NVDA" → portfolio.add_position
  │       └→ "优化我的配置" → portfolio.optimize
  │
  └→ 选择 "Connect Brokerage"（占位，未来实现）
```

### 1.3 View 架构

```
PortfolioManager Views:
━━━━━━━━━━━━━━━━━━━━━━

┌─────────────────────────────────────────────────┐
│ LIST VIEW                                       │
│ ┌─────────────────────────────────────────────┐ │
│ │ Portfolio Card                   $100,000  │ │
│ │ paper · USD · 5 positions                  │ │
│ │ 🔗 Growth Strategy              ▎▎▎▎░░░░  │ │ ← 策略链接状态 + mini 分配条
│ │ [Enter Portfolio]                           │ │
│ └─────────────────────────────────────────────┘ │
│ ┌─────────────────────────────────────────────┐ │
│ │ Portfolio Card 2                 $50,000   │ │
│ │ paper · USD · 0 positions                  │ │
│ │ No strategy linked               Empty     │ │
│ │ [Enter Portfolio]                           │ │
│ └─────────────────────────────────────────────┘ │
│ [+ New Portfolio]  (max 3)                      │
└─────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────┐
│ CREATE VIEW                                     │
│                                                 │
│ Portfolio Name: [________________]              │
│ Initial Cash:   [100000] Currency: [USD ▾]      │
│                                                 │
│ Link to Strategy (optional):                    │
│ ┌─ [Growth Strategy    ] ─┐  ← dropdown 已有策略│
│ └─ or skip ───────────────┘                     │
│                                                 │
│ [Cancel]  [Create Portfolio]                    │
└─────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────┐
│ DETAIL VIEW                                     │
│                                                 │
│ ← My Portfolio          [⚙ Actions ▾] [🗑]     │ ← Actions dropdown
│ paper · USD                                     │
│ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌─────┐ │
│ │ Total Val│ │ Cash     │ │ Return   │ │ Pos │ │
│ │ $100,000 │ │ $82,500  │ │ +0.00%   │ │  1  │ │
│ └──────────┘ └──────────┘ └──────────┘ └─────┘ │
│                                                 │
│ 🔗 Linked: Growth Strategy  [Unlink]            │ ← 或 [Link Strategy]
│                                                 │
│ HOLDINGS                         [+ Add Position│
│ ┌─────────────────────────────────────────────┐ │
│ │ AAPL  Stock  100  $17,500  $17,500  17.5%  │ │
│ │                              [Sell]         │ │
│ └─────────────────────────────────────────────┘ │
│                                                 │
│ ───── AI Actions ──────────────────────────── │
│ [📊 AI Review]  [🎯 Generate Strategy]         │ ← Chat 跳转按钮
│ [💰 Adjust Cash]                               │
└─────────────────────────────────────────────────┘
```

---

## 2. 改动清单（按优先级排序）

### Phase 1: Island 核心功能补全 (~1.5d)

所有改动在 `PortfolioManager.tsx` 内完成，不涉及 API 改动。

#### F6: Delete 确认对话框
**改动**: 在 `handleDelete` 前增加确认步骤
- 新增 state: `deleteConfirmId: string | null`
- 显示内联确认条（不用 modal，保持轻量）
- 提示自动解链影响："This will unlink any associated strategy"
- 确认后执行删除

**影响文件**: `PortfolioManager.tsx` (15行)

#### F4: Edit Cash（充值/提取）
**改动**: Detail View 增加 Cash 调整功能
- 新增 state: `showEditCash: boolean`, `editCashAmount: string`
- 在 Cash stat 卡片旁加 edit 图标
- 点击展开 inline 输入框（充值/提取选择 + 金额）
- offline: 直接修改 CASH position 的 quantity
- online: 调用 `api.portfolio.updatePosition` (CASH position)

**影响文件**: `PortfolioManager.tsx` (40行)

#### F8: List View 卡片增强
**改动**: 每个 portfolio 卡片显示更多上下文
- 显示持仓数量 + mini 分配条（前3大持仓占比）
- 显示策略链接状态（linked/unlinked）
- 添加 quick action 图标行（Enter, Link, Delete）

**影响文件**: `PortfolioManager.tsx` (30行)

#### F1: Link Strategy UI
**改动**: Detail View 增加策略链接/解链功能
- 新增 state: `showLinkStrategy: boolean`, `strategies: []`
- 点击 "Link Strategy" → 加载用户策略列表
- offline: localStorage 中存储 linkedStrategyId (仅标记)
- online: 调用 `api.portfolio.linkStrategy(id, strategyId)`
- 解链: 调用 `api.portfolio.unlinkStrategy(id)`

**影响文件**: `PortfolioManager.tsx` (60行), `api-client.ts` (0行, 已有)

### Phase 2: Chat 跳转 + AI Actions (~0.5d)

#### F3: Review Portfolio → Chat
**改动**: Detail View 增加 "AI Review" 按钮
- 点击跳转 `/chat?intent=portfolio-review&portfolio_id={id}&from=portfolio`
- Chat 页面读取 query params，自动发送 review 请求

**影响文件**: `PortfolioManager.tsx` (10行)

#### F2: Generate Strategy from Portfolio
**改动**: Detail View 增加 "Generate Strategy" 按钮
- 点击跳转 `/chat?intent=generate-strategy&portfolio_id={id}&holdings={summary}&from=portfolio`
- Chat strategy-handler 已支持 `holdings_summary` 参数
- 生成后自动 link to portfolio (通过 Chat handler)

**影响文件**: `PortfolioManager.tsx` (10行)

### Phase 3: Create 流程优化 (~0.5d)

#### F7: Create 时 Link Strategy
**改动**: Create View 增加可选的策略选择
- 下拉菜单列出用户已有策略
- 选中后，创建完成立即调用 linkStrategy
- 或 "Skip" 跳过

**影响文件**: `PortfolioManager.tsx` (25行)

#### F5: Setup 流程 — 创建后引导
**改动**: 创建成功后不直接回 list，而是进入 Detail View + 显示引导
- 引导提示: "Add your first holdings or let AI set up your portfolio"
- 两个 CTA: [+ Add Position] [🤖 Setup via Chat]
- Chat link: `/chat?intent=portfolio-setup&portfolio_id={id}`

**影响文件**: `PortfolioManager.tsx` (15行)

---

## 3. 架构约束与决策

### 3.1 不改动的文件

| 文件 | 理由 |
|------|------|
| `portfolio/routes.ts` | API 已完整，无需新端点 |
| `portfolio-handler.ts` | Chat handler 7 sub-intent 足够 |
| `schema/portfolios.ts` | 表结构已完备 |
| `api-client.ts` | 所有方法已注册 |
| `chat-intents.ts` | intent 检测已覆盖 |
| `portfolio.astro` | 页面框架已就位 |

### 3.2 只改动 1 个文件

```
所有功能变更集中在:
  apps/web/src/islands/PortfolioManager.tsx

原因:
  1. API 层已完成 — 不需要新端点
  2. Chat 层已完成 — 不需要新 handler
  3. 页面布局已就位 — 不需要改 .astro
  4. 数据库已完备 — 不需要 migration

  岛模式的核心优势:
  React island 是自包含的 UI 单元
  所有交互逻辑在组件内闭环
```

### 3.3 Offline vs Online 行为矩阵

| 功能 | Offline (demo/emptyDemo) | Online (API) |
|------|-------------------------|-------------|
| Create Portfolio | ✅ localStorage | ✅ POST /portfolios |
| Delete Portfolio | ✅ localStorage + confirm | ✅ DELETE /portfolios/:id |
| Add Position | ✅ localStorage + cash deduct | ✅ POST /:id/positions |
| Remove Position | ✅ localStorage + cash refund | ✅ DELETE /:id/positions/:pid |
| Edit Cash | ✅ localStorage 直接改 CASH | ✅ PATCH /:id/positions/:pid |
| Link Strategy | ⚠️ localStorage 标记 (UI only) | ✅ POST /:id/link-strategy |
| Unlink Strategy | ⚠️ localStorage 标记 (UI only) | ✅ DELETE /:id/unlink-strategy |
| AI Review | 跳转 Chat (demo 模式) | 跳转 Chat (API 模式) |
| Generate Strategy | 跳转 Chat (demo 模式) | 跳转 Chat (API 模式) |

### 3.4 Anti-patterns 防范

| 风险 | 防范措施 |
|------|---------|
| 用户在 demo 模式 Link Strategy | 只显示 "Linked" 标记，不实际执行 AI 评估 |
| 创建超过 3 个 portfolio | UI 隐藏创建按钮 + API 返回 400 |
| 删除已链接 portfolio | 确认框明确提示解链影响 |
| 误删后无法恢复 | offline 模式暂不支持 undo（localStorage 无历史） |
| Chat 跳转丢失上下文 | URL params 携带 portfolio_id + intent |

---

## 4. Token 消耗分析

### 现有 AI 调用（不增加新调用）

| 场景 | 调用链 | ~Tokens |
|------|--------|---------|
| Chat Review | portfolio.setup → portfolio.review | ~2000 |
| Chat Optimize | portfolio.setup → portfolio.optimize | ~2000 |
| Generate Strategy (via Chat) | strategy.setup → strategy.generate | ~5000 |
| Link Strategy (via Chat) | portfolio.setup | ~800 |

### 本次改动的 Token 影响

```
新增 AI Token 消耗: 0

原因: 所有 AI 功能通过 Chat 通道调用
      UI 仅提供跳转入口（URL with intent）
      不在 island 内发起独立 AI 请求

这是 "AI Chat 优先" 架构的核心收益:
  UI 负责结构化 CRUD → 0 token
  Chat 负责 AI 分析 → 按需 token
  两者通过 intent URL 桥接
```

---

## 5. 实现顺序

```
Day 1 (上午):
  F6 Delete 确认对话框          ~15 行
  F4 Edit Cash                 ~40 行
  F8 List 卡片增强              ~30 行

Day 1 (下午):
  F1 Link Strategy UI          ~60 行

Day 2 (上午):
  F3 AI Review 按钮             ~10 行
  F2 Generate Strategy 按钮     ~10 行
  F7 Create 时 Link Strategy    ~25 行
  F5 创建后引导                  ~15 行

Day 2 (下午):
  集成测试 + 视觉验证

总改动量: ~205 行 (PortfolioManager.tsx)
涉及文件: 1 个
新 API 端点: 0 个
新 PromptSpec: 0 个
新 DB migration: 0 个
```

---

## 6. 验收标准

### UI 通道验收

| # | 场景 | 验证方法 |
|---|------|---------|
| 1 | 创建 portfolio + 选择链接策略 | Paper Trading → Create → 选择策略 → 验证 linkedStrategyId |
| 2 | 删除 portfolio 显示确认 | 点击 Delete → 确认框出现 → 提示解链 → 确认删除 |
| 3 | 充值/提取现金 | Detail → Edit Cash → 输入金额 → CASH position 更新 |
| 4 | Link/Unlink Strategy | Detail → Link → 选择策略 → 显示 "Linked" badge → Unlink |
| 5 | AI Review 跳转 | Detail → AI Review → 跳转 /chat?intent=portfolio-review |
| 6 | Generate Strategy 跳转 | Detail → Generate Strategy → 跳转 /chat?intent=generate-strategy |
| 7 | List 卡片显示策略状态 | 有链接策略的卡片显示 "🔗 Strategy Name" |
| 8 | 最多 3 个 portfolio | 第 3 个创建后隐藏 New Portfolio 按钮 |

### Chat 通道验收（已完成，无需改动）

| # | 场景 | 状态 |
|---|------|------|
| 1 | "创建一个 portfolio" | ✅ portfolio-handler create |
| 2 | "买 100 股 AAPL" | ✅ portfolio-handler add_position |
| 3 | "卖掉 NVDA" | ✅ portfolio-handler remove_position |
| 4 | "分析我的投资组合" | ✅ portfolio-handler review |
| 5 | "优化我的配置" | ✅ portfolio-handler optimize |
| 6 | "链接 Growth Strategy" | ✅ portfolio-handler link_strategy |
| 7 | "删除 portfolio" | ✅ portfolio-handler delete |

### 数据一致性验收

| # | 场景 | 验证 |
|---|------|------|
| 1 | localStorage 持久化 | 导航离开再返回，数据完好 |
| 2 | Cash 会计正确性 | 买入扣除 + 卖出退还 + 直接编辑 = 总额一致 |
| 3 | 删除 cascade | 删除 portfolio → positions 全部清除 → strategy link 解除 |
