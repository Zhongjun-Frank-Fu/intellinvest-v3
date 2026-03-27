# FEAT-14: Paper Trading Portfolio — Workflow Design

| Field | Value |
|-------|-------|
| Status | Draft |
| Date | 2026-03-21 |
| Author | AI Architect |
| Related | FEAT-7 (Chat→Strategy), FEAT-8 (Goals), FEAT-13 (Strategy CRUD) |

---

## 1. Problem Analysis: Current Gap

### 1.1 Current State Mapping

| Module | Current Capability | Gap |
|--------|-------------------|-----|
| Portfolio API | READ-only: list, get, positions, sync | No CREATE/UPDATE/DELETE; no paper trading setup |
| Portfolio Schema | `portfolios` + `positions` tables exist; `portfolio_type: 'paper'` enum exists | No `initial_cash` column; no strategy↔portfolio link; no portfolio↔goal link |
| Portfolio Frontend | Static mock-data page with charts/table | Not wired to API; no CRUD UI; no setup flow |
| Strategy Module | Full CRUD + AI generate/refine | No portfolio link field; tactics/tasks unaware of portfolio data |
| Chat Module | Dispatches to goal/strategy/task/report handlers | No portfolio handler; `portfolio-review` intent returns static card |
| Goals Module | Full CRUD via Chat + REST | No portfolio↔goal link |

### 1.2 Current State Diagram

```
Portfolio Module (READ-only)               Strategy Module (Full CRUD)
┌─────────────────────────┐               ┌───────────────────────────┐
│ GET  /portfolios        │               │ POST /strategies          │
│ GET  /portfolios/:id    │    ✗ No link  │ PATCH /strategies/:id     │
│ GET  /:id/positions     │ ───────────── │ POST  /:id/refine         │
│ POST /:id/sync          │               │ POST  /:id/generate-tasks │
│                         │               │ (no portfolio awareness)  │
│ No CREATE               │               └───────────────────────────┘
│ No UPDATE               │
│ No DELETE               │               Chat Module
│ No paper trading setup  │               ┌───────────────────────────┐
│ No strategy link        │    ✗ No link  │ goal-handler.ts           │
│ No goal link            │ ───────────── │ strategy-handler.ts       │
└─────────────────────────┘               │ task-handler.ts           │
                                          │ report-handler.ts         │
Frontend (Static Mock)                    │ (no portfolio-handler.ts) │
┌─────────────────────────┐               └───────────────────────────┘
│ demov1.1-portfolio.astro│
│ - hardcoded mockStats   │
│ - no API calls          │
│ - empty state says      │
│   "Connect Brokerage"   │
│   (irrelevant for demo) │
└─────────────────────────┘

Problems:
1. Cannot create a paper trading portfolio
2. Cannot add/remove positions or adjust cash
3. Portfolio has no link to strategy or goal — isolated island
4. Chat cannot manage portfolios or generate portfolio-based strategy
5. Frontend is static mock, not interactive
```

### 1.3 Target State Diagram

```
Portfolio Module (Full CRUD + Paper Trading)
┌──────────────────────────────────────────────┐
│ POST   /portfolios           (create)        │
│ PATCH  /portfolios/:id       (update meta)   │
│ DELETE /portfolios/:id       (delete+unlink) │
│ POST   /portfolios/:id/positions  (add)      │
│ PATCH  /portfolios/:id/positions/:pid (edit) │
│ DELETE /portfolios/:id/positions/:pid (rm)   │
│ POST   /portfolios/:id/link-strategy  (link) │
│ DELETE /portfolios/:id/link-strategy  (unlink│
│ POST   /portfolios/:id/review (→ AI chat)    │
│ GET    /portfolios            (list)  ✓ exist│
│ GET    /portfolios/:id        (detail) ✓ exist│
│ GET    /:id/positions         (list)  ✓ exist│
│                                              │
│ New columns:                                 │
│   portfolios.initial_cash (TEXT)             │
│   portfolios.linked_strategy_id (TEXT, FK?)  │
│   portfolios.linked_goal_id (TEXT, FK?)      │
└─────────────┬─────────────────┬──────────────┘
              │                 │
    link/unlink bi-dir    AI review
              │                 │
              ▼                 ▼
Strategy Module                Chat Module
┌──────────────────┐    ┌─────────────────────────┐
│ Strategies now    │    │ + portfolio-handler.ts   │
│ aware of linked   │    │   sub-intents:           │
│ portfolio data    │    │   - create (setup paper) │
│                   │    │   - review (→ briefing)  │
│ AI refine/generate│    │   - optimize (→ strat)   │
│ can receive       │    │   - link (→ strategy)    │
│ portfolio context │    │                          │
└──────────────────┘    └─────────────────────────┘
```

---

## 2. UX Design Principles (Paper Trading Focus)

### 2.1 核心 UX 哲学

Paper Trading 是用户进入 IntelliInvest 的**第一个真实交互**。设计原则：

1. **零摩擦启动** — 创建 paper portfolio 只需一个名字 + 初始金额（默认 $100,000），一步完成
2. **AI Chat 优先** — 每个操作都可以通过 Chat 完成，Portfolio 页面是 Chat 的可视化补充
3. **防愚蠢设计** — 不允许出现负数金额、删除最后一个 position 后自动回到 cash、不允许买入超过可用 cash 的股票
4. **双通道体验** — Chat 路径和 UI 路径完成同一操作，数据实时同步
5. **最多 3 个 portfolios** — 限制复杂度，避免管理负担

### 2.2 用户旅程（Demo 阶段）

```
新用户                                                    有组合用户
  │                                                          │
  ▼                                                          ▼
[Portfolio 页面空状态]                               [Portfolio 列表视图]
  │                                                    │     │      │
  ├─→ CTA: "Create Paper Portfolio"                    │     │      │
  │   → 弹出 Setup Modal (名称 + 初始金额)             │     │      │
  │   → 创建成功 → 进入 Portfolio Detail              │     │      │
  │                                                    │     │      │
  ├─→ CTA: "Ask AI to Set Up"                         │     │      │
  │   → 跳转到 Chat, 预填 prompt                      │     │      │
  │   → Chat 引导创建 portfolio + 推荐初始配置         │     │      │
  │                                                    │     │      │
  ▼                                                    ▼     ▼      ▼
[Portfolio Detail 视图]                              [Detail] [Edit] [Delete]
  │
  ├─→ 编辑: 增减资产 / 调整 cash
  ├─→ Link to Strategy: 选择已有 strategy 或 AI 生成
  ├─→ Review: AI 生成投资简报 (→ Chat)
  └─→ Delete: 确认删除 + 自动解除所有链接
```

---

## 3. Schema Changes

### 3.1 Modified: `portfolios` table

新增 3 个列（向后兼容，全部可为 NULL）：

| Column | Type | Default | Purpose |
|--------|------|---------|---------|
| `initial_cash` | TEXT | '100000' | Paper portfolio 的初始现金余额 |
| `linked_strategy_id` | TEXT (FK → strategies.id) | NULL | 单向软链接到 strategy |
| `linked_goal_id` | TEXT (FK → user_goals.id) | NULL | 单向软链接到 goal |

**为什么用软链接而非关联表？**
- 需求明确是 1:1（一个 portfolio 对应一个 strategy）
- "一方取消另一方自动取消" = 简单 NULL 赋值
- 关联表在只有两个 FK 的情况下是过度工程

### 3.2 Migration SQL

```sql
ALTER TABLE portfolios ADD COLUMN initial_cash TEXT DEFAULT '100000';
ALTER TABLE portfolios ADD COLUMN linked_strategy_id TEXT REFERENCES strategies(id);
ALTER TABLE portfolios ADD COLUMN linked_goal_id TEXT REFERENCES user_goals(id);
```

---

## 4. Dialog / Interaction Flows

### 4.1 Happy Path: Create Paper Portfolio (Chat)

```
User: "帮我创建一个模拟投资组合，初始资金10万美元"

System Internal:
  1. [chat.respond]: intent = { category: "command", target_module: "portfolio", target_command: "create" }
  2. [portfolio-handler]: AI extracts → { name: "模拟投资组合", initial_cash: "100000", currency: "USD" }
  3. [portfolio-handler]: ready=true → portfolioRepo.create() → positionRepo.addCash()
  4. [portfolio-handler]: Publish event portfolio.created

System Reply:
  response_text: "✅ 已创建模拟投资组合「模拟投资组合」，初始资金 $100,000。\n你可以开始添加资产，或者让我帮你生成一个优化策略。"
  card_data: {
    card_type: "portfolio_created",
    data: {
      portfolio_id: "pf_abc123",
      name: "模拟投资组合",
      initial_cash: "100000",
      currency: "USD",
      positions: [{ symbol: "CASH", quantity: "100000", asset_type: "cash" }]
    }
  }
  suggested_actions: [
    { label: "添加资产", action_type: "navigate", href: "/portfolio?id=pf_abc123&mode=edit" },
    { label: "生成优化策略", action_type: "chat_prompt", prompt: "根据我的投资组合生成一个优化策略" },
    { label: "查看组合", action_type: "navigate", href: "/portfolio?id=pf_abc123" }
  ]
```

### 4.2 Happy Path: Create Paper Portfolio (UI)

```
User clicks "Create Paper Portfolio" on empty state
  → Modal opens:
    - Name: [text input, placeholder: "My Paper Portfolio"]
    - Initial Cash: [number input, default: 100000, min: 1000, max: 10000000]
    - Currency: [select: USD/CNY/EUR, default: USD]
  → User fills in, clicks "Create"
  → POST /v3/portfolios { name, initial_cash, base_currency, portfolio_type: "paper" }
  → Success → Navigate to Portfolio Detail view
  → Auto-creates CASH position with initial_cash amount
```

### 4.3 Happy Path: Add Position (UI)

```
User clicks "Add Asset" on Portfolio Detail
  → Inline form row appears in holdings table:
    - Symbol: [text input with autocomplete, e.g., "AAPL"]
    - Asset Type: [auto-detected from symbol: stock/etf/bond/crypto]
    - Quantity: [number input, e.g., 10 (shares)]
    - Cost Basis: [number input, e.g., 175.50 (price per share)]
  → User fills in, clicks "Add"
  → POST /v3/portfolios/:id/positions { symbol, asset_type, quantity, cost_basis }
  → Backend: validates cash sufficient (quantity * cost_basis ≤ CASH position)
  → Backend: deducts from CASH position automatically
  → Success → Position appears in table, CASH updates
```

### 4.4 Happy Path: Link to Strategy

```
User clicks "Link Strategy" on Portfolio Detail sidebar
  → Dropdown shows user's existing strategies (draft/active/paused)
  → User selects "Aggressive Growth" strategy
  → POST /v3/portfolios/:id/link-strategy { strategy_id: "strat_xyz" }
  → Backend: sets portfolio.linked_strategy_id + portfolio.linked_goal_id (from strategy.goal_id)
  → Backend: publishes portfolio.linked event
  → Success → Strategy badge appears on Portfolio Detail
  → Strategy's task generation now receives portfolio context
```

### 4.5 Happy Path: AI Review (Chat)

```
User clicks "AI Review" on Portfolio Detail
  → Redirects to Chat with pre-filled message:
    "请分析我的投资组合 [组合名称] 的表现和风险"

System Internal:
  1. [chat.respond]: intent = { category: "command", target_module: "portfolio", target_command: "review" }
  2. [portfolio-handler]: Loads portfolio + positions from DB
  3. [portfolio-handler]: Calls orchestrator with portfolio.review PromptSpec
  4. [portfolio-handler]: Returns briefing card

System Reply:
  response_text: "📊 投资组合分析报告..."
  card_data: {
    card_type: "portfolio_review",
    data: {
      portfolio_name: "...",
      total_value: 105000,
      cash_position: 30000,
      allocation_summary: [...],
      risk_assessment: "moderate",
      recommendations: [...]
    }
  }
```

### 4.6 Happy Path: Generate Optimized Strategy from Portfolio (Chat)

```
User: "根据我的投资组合生成一个优化策略"

System Internal:
  1. [chat.respond]: intent = { category: "command", target_module: "portfolio", target_command: "optimize" }
  2. [portfolio-handler]: Load user's portfolios → find active paper portfolio
  3. [portfolio-handler]: If multiple, ask which one; if one, proceed
  4. [portfolio-handler]: Call portfolio.optimize PromptSpec with positions data
  5. [portfolio-handler]: AI returns { goal suggestion + strategy parameters }
  6. [portfolio-handler]: Auto-create goal → auto-create strategy → auto-link
  7. [portfolio-handler]: Return result card with Goal + Strategy + Link confirmation

System Reply:
  response_text: "✅ 已根据你的投资组合生成优化策略..."
  card_data: {
    card_type: "portfolio_optimized",
    data: {
      portfolio_id: "...",
      created_goal: { id, title },
      created_strategy: { id, name, methodology },
      auto_linked: true,
      key_recommendations: [...]
    }
  }
```

### 4.7 Delete Portfolio

```
User clicks "Delete" on Portfolio Detail → Confirmation dialog
  → "删除将解除与策略和目标的关联，此操作不可恢复"
  → User confirms
  → DELETE /v3/portfolios/:id
  → Backend:
    1. Delete all positions (FK cascade)
    2. NULL out linked_strategy_id (if was linked, set strategy side reference to null)
    3. NULL out linked_goal_id
    4. Delete portfolio record
    5. Publish portfolio.deleted event
  → Success → Navigate to Portfolio list
```

### 4.8 Error Paths

| Scenario | Trigger | System Response |
|----------|---------|-----------------|
| Max portfolios reached | User tries to create 4th portfolio | `LIMIT_REACHED`: "最多可创建 3 个投资组合" |
| Insufficient cash | Buy 100 shares AAPL @ $200 with only $10,000 cash | `INSUFFICIENT_CASH`: "现金不足，需要 $20,000 但仅有 $10,000" |
| Symbol not found | User enters "XYZZZZ" | `INVALID_SYMBOL`: "未找到该资产代码" (demo 阶段跳过验证，接受任意 symbol) |
| Delete linked portfolio | Portfolio linked to active strategy | 允许删除，但先自动解除链接 |
| Archived strategy link | User tries to link archived strategy | `INVALID_LINK`: "已归档的策略无法关联" |

### 4.9 Edge Cases

| Case | Input Example | Expected Behavior |
|------|---------------|-------------------|
| 重复 symbol | 已有 AAPL 10 shares, 再买 5 shares | 合并：AAPL 15 shares, cost_basis 取加权平均 |
| 卖出全部 | Quantity 减至 0 | 自动删除该 position，金额返还 CASH |
| 初始金额为 0 | initial_cash = "0" | 允许 — 创建空 portfolio |
| 中文 symbol | "苹果" | Demo 阶段不做映射，提示输入 ticker |
| 删除有链接的 portfolio | portfolio linked to strategy | 自动 NULL 掉 portfolio.linked_strategy_id，然后删除 |
| Strategy 被删除 | linked_strategy 被 DELETE | strategy 删除时不管 portfolio（orphan link），portfolio 下次读取时如果 strategy 404 则自动清理 link |

---

## 5. Data Flow Architecture

### 5.1 Full Pipeline: Create Portfolio (Chat)

```
[User Message: "创建一个10万的模拟组合"]
    │
    ▼
[chat.respond PromptSpec] ── apps/api/src/modules/chat/routes.ts
    │ output.intent = { category: "command", target_module: "portfolio" }
    ▼
[Command Dispatch] ── chat/routes.ts L~200
    │ if (intent.target_module === 'portfolio')
    │   → handlePortfolioCommand(request, reply, message, output, container)
    ▼
[portfolio-handler.ts] ── apps/api/src/modules/chat/portfolio-handler.ts (NEW)
    │
    ├──→ [AI: portfolio.setup PromptSpec] (if orchestrator available)
    │       │ Extract: { intent_subtype, name, initial_cash, currency }
    │       │ ready: boolean
    │       ▼
    ├──→ [Switch on intent_subtype]
    │       ├─ "create" → portfolioRepo.create() + positionRepo.createCash()
    │       ├─ "review" → load positions → orchestrator(portfolio.review) → briefing card
    │       ├─ "optimize" → load positions → orchestrator(portfolio.optimize) → auto-create goal+strategy+link
    │       └─ "link" → portfolioRepo.linkStrategy()
    │
    └──→ [Response Assembly]
            │ { response_text, card_data, suggested_actions }
            ▼
        [Return ok(request, data)]
```

### 5.2 Full Pipeline: Create Portfolio (REST)

```
[POST /v3/portfolios]
    │ Body: { name, initial_cash, base_currency, portfolio_type }
    ▼
[Zod Validation] ── createPortfolioSchema
    │
    ├──→ [Count Check] portfolioRepo.countByUserId() ≤ MAX_PORTFOLIOS_PER_USER
    │
    ├──→ [Create Portfolio] portfolioRepo.create()
    │
    ├──→ [Create CASH Position] portfolioRepo.createPosition({ symbol: "CASH", ... })
    │
    ├──→ [Publish Event] portfolio.created
    │
    └──→ [Return 201] ok(request, { portfolio, positions: [cashPosition] })
```

### 5.3 Data Contracts Between Layers

| From → To | Data Shape | Key Fields |
|-----------|-----------|------------|
| Chat → portfolio-handler | `{ message, chatOutput, _setup_state, container }` | Same pattern as goal-handler |
| portfolio-handler → AI (setup) | `{ user_message, existing_portfolios }` | AI extracts parameters |
| AI → portfolio-handler | `{ ready, intent_subtype, name, initial_cash, currency, strategy_id?, confidence }` | Schema-validated |
| portfolio-handler → AI (review) | `{ portfolio_name, positions_json, total_value, allocation }` | Portfolio data dump |
| AI → portfolio-handler (review) | `{ summary, risk_level, diversification_score, recommendations[] }` | Briefing data |
| REST → Repository | Standard Drizzle insert/update/select | camelCase fields |

### 5.4 Link/Unlink State Machine

```
Portfolio (no link)
    │
    ├─→ POST /:id/link-strategy { strategy_id }
    │     → portfolio.linked_strategy_id = strategy_id
    │     → portfolio.linked_goal_id = strategy.goal_id
    │     → Publish: portfolio.linked
    │
    ▼
Portfolio (linked)
    │
    ├─→ DELETE /:id/link-strategy
    │     → portfolio.linked_strategy_id = NULL
    │     → portfolio.linked_goal_id = NULL
    │     → Publish: portfolio.unlinked
    │
    ├─→ DELETE /strategies/:id (external)
    │     → Orphan detected on next read → auto-cleanup
    │
    └─→ DELETE /portfolios/:id
          → Auto-unlink before delete → then cascade delete positions
```

---

## 6. PromptSpec Design

### 6.1 New: `portfolio.setup`

```
Purpose: Extract portfolio management parameters from natural language
Model: Primary provider (Anthropic/OpenAI)
Temperature: 0.1 (structured extraction)
Max Tokens: 1024

System Prompt Key Sections:
1. Role: "You are a portfolio management parameter extractor."
2. Intent subtypes: create | review | optimize | link | edit
3. Parameter definitions:
   - name (string, optional, default: "Paper Portfolio")
   - initial_cash (string, numeric, default: "100000")
   - currency (enum: USD/CNY/EUR, default: USD)
   - strategy_id (string, for link subtype)
   - portfolio_id (string, for review/optimize/edit — matched from existing_portfolios)
4. Readiness rules:
   - "create": ready if user expressed intent to create (name optional, cash optional)
   - "review": ready if portfolio identified
   - "optimize": ready if portfolio identified
   - "link": ready if portfolio + strategy identified
   - "edit": never ready in setup (routed to REST edit UI)
5. Output schema: portfolio-setup-response.schema.json

Input Variables:
| Variable | Source | Description |
|----------|--------|-------------|
| {{user_message}} | Request body | User's current message |
| {{existing_portfolios}} | DB query | User's portfolio list (id, name, value) |
| {{existing_strategies}} | DB query | User's strategy list (id, name, status) |

Output Schema:
{
  "intent_subtype": "create" | "review" | "optimize" | "link" | "edit",
  "ready": boolean,
  "parameters": {
    "name": string | null,
    "initial_cash": string | null,
    "currency": string | null,
    "portfolio_id": string | null,
    "strategy_id": string | null
  },
  "missing": string[],
  "clarification_question": string | null,
  "confidence": number
}
```

### 6.2 New: `portfolio.review`

```
Purpose: Generate investment portfolio analysis briefing
Model: Primary provider
Temperature: 0.3 (analytical but stable)
Max Tokens: 2048

Input Variables:
| Variable | Source | Description |
|----------|--------|-------------|
| {{portfolio_name}} | DB | Portfolio name |
| {{positions_json}} | DB | JSON array of positions with quantity, cost_basis, market_value |
| {{total_value}} | Computed | Sum of all position market values |
| {{cash_ratio}} | Computed | CASH / total_value percentage |
| {{linked_strategy}} | DB (optional) | Strategy methodology + allocation if linked |

Output: Free-text briefing (no strict schema — rendered as markdown in card)
```

### 6.3 New: `portfolio.optimize`

```
Purpose: Generate optimized Goal + Strategy based on portfolio holdings
Model: Primary provider
Temperature: 0.4 (creative but grounded)
Max Tokens: 2048

Input Variables:
| Variable | Source | Description |
|----------|--------|-------------|
| {{portfolio_name}} | DB | Portfolio name |
| {{positions_json}} | DB | Current holdings |
| {{total_value}} | Computed | Portfolio total value |
| {{user_context}} | Memory | Risk tolerance, investment horizon |

Output Schema:
{
  "suggested_goal": {
    "title": string,
    "description": string,
    "target_amount": string | null,
    "target_date": string | null
  },
  "suggested_strategy": {
    "name": string,
    "methodology": string,
    "asset_allocation": { ... },
    "risk_parameters": { ... },
    "rationale": string
  },
  "recommendations": string[]
}
```

### 6.4 Modified: `chat.respond`

**File**: `packages/ai/src/prompts/chat-respond.ts`
**Section to Add**: Intent classification rules
**Change**: Add `target_module: "portfolio"` to the intent taxonomy

```
Add to intent classification:
- category: "command", target_module: "portfolio", target_command: "create"
  Keywords: 创建组合, 模拟投资, paper portfolio, 新建投资组合, 创建paper trading
- category: "command", target_module: "portfolio", target_command: "review"
  Keywords: 分析组合, 组合分析, portfolio review, 投资组合报告
- category: "command", target_module: "portfolio", target_command: "optimize"
  Keywords: 优化组合, 生成策略, optimize portfolio, 根据组合生成策略
- category: "command", target_module: "portfolio", target_command: "link"
  Keywords: 关联策略, link strategy, 连接组合和策略
```

---

## 7. API Endpoints (New)

### 7.1 Portfolio CRUD

| Method | Path | Purpose | Auth |
|--------|------|---------|------|
| `POST /v3/portfolios` | Create paper portfolio | ✅ |
| `PATCH /v3/portfolios/:id` | Update name/currency | ✅ |
| `DELETE /v3/portfolios/:id` | Delete + cascade + unlink | ✅ |

### 7.2 Position Management

| Method | Path | Purpose | Auth |
|--------|------|---------|------|
| `POST /v3/portfolios/:id/positions` | Add position (auto-deduct cash) | ✅ |
| `PATCH /v3/portfolios/:id/positions/:pid` | Update quantity/cost_basis | ✅ |
| `DELETE /v3/portfolios/:id/positions/:pid` | Remove position (auto-return cash) | ✅ |

### 7.3 Linking

| Method | Path | Purpose | Auth |
|--------|------|---------|------|
| `POST /v3/portfolios/:id/link-strategy` | Link portfolio to strategy | ✅ |
| `DELETE /v3/portfolios/:id/link-strategy` | Unlink portfolio from strategy | ✅ |

### 7.4 AI Actions

| Method | Path | Purpose | Auth |
|--------|------|---------|------|
| `POST /v3/portfolios/:id/review` | Trigger AI review (→ Chat redirect) | ✅ |

---

## 8. Action & Event Design

### 8.1 User Actions (Frontend)

| Action | Trigger | API Call | Success Result | Error Result |
|--------|---------|----------|----------------|-------------|
| Create Portfolio | Modal submit | POST /v3/portfolios | Navigate to Detail | Toast error |
| Add Position | Inline form submit | POST /:id/positions | Row appears + cash updates | Toast "insufficient cash" |
| Edit Position | Inline edit save | PATCH /:id/positions/:pid | Row updates | Toast error |
| Remove Position | Row delete button | DELETE /:id/positions/:pid | Row removed + cash restores | Toast error |
| Link Strategy | Dropdown select | POST /:id/link-strategy | Badge appears | Toast error |
| Unlink Strategy | Badge X button | DELETE /:id/link-strategy | Badge removed | Toast error |
| AI Review | Button click | Client-side navigate | Redirect to Chat | N/A |
| Delete Portfolio | Confirm dialog | DELETE /v3/portfolios/:id | Navigate to list | Toast error |

### 8.2 Domain Events

| Event | Published By | Consumed By | Payload |
|-------|-------------|-------------|---------|
| `portfolio.created` | POST /portfolios | Activity, Notification | `{ portfolio_id, name, initial_cash }` |
| `portfolio.updated` | PATCH /portfolios/:id | Activity | `{ portfolio_id, changes }` |
| `portfolio.deleted` | DELETE /portfolios/:id | Activity | `{ portfolio_id, name }` |
| `portfolio.position_added` | POST /:id/positions | Activity | `{ portfolio_id, symbol, quantity }` |
| `portfolio.position_removed` | DELETE /:id/positions/:pid | Activity | `{ portfolio_id, symbol }` |
| `portfolio.linked` | POST /:id/link-strategy | Activity, Strategy module | `{ portfolio_id, strategy_id }` |
| `portfolio.unlinked` | DELETE /:id/link-strategy | Activity, Strategy module | `{ portfolio_id, strategy_id }` |
| `portfolio.review_requested` | POST /:id/review | Chat module | `{ portfolio_id }` |

---

## 9. Frontend Architecture

### 9.1 Page Structure

```
demov1.1-portfolio.astro (重写)
  │
  ├─→ Empty State (portfolioCount === 0)
  │     ├─ Hero: "Start Paper Trading"
  │     ├─ CTA Primary: "Create Paper Portfolio" → opens Modal
  │     └─ CTA Secondary: "Ask AI to Set Up" → navigate to Chat
  │
  ├─→ Portfolio List (portfolioCount >= 1, no :id in URL)
  │     ├─ Portfolio Cards (max 3) with:
  │     │   - Name, Total Value, Position Count, Status Badge
  │     │   - Linked Strategy badge (if linked)
  │     │   - Quick actions: View, Edit, Review
  │     └─ "Create New" card (if < 3)
  │
  └─→ Portfolio Detail (?id=xxx in URL or clicked card)
        ├─ Header: Name + Edit button + Delete button
        ├─ Stats Row: Total Value | Cash | Positions | Day Change
        ├─ Charts: Allocation Donut + Type Bar (existing)
        ├─ Holdings Table: Interactive with Add/Edit/Remove
        ├─ Sidebar:
        │   ├─ Strategy Link section
        │   ├─ AI Review button
        │   └─ Quick Actions grid
        └─ React Island: <PortfolioManager client:load />
```

### 9.2 Component: `PortfolioManager.tsx` (React Island)

```
States:
  - "list"    → show portfolio cards
  - "detail"  → show portfolio detail with charts + table
  - "create"  → show create modal (overlaid)

Props:
  - initialPortfolios: Portfolio[] (SSR-injected, initially empty for demo)
  - apiBase: string

Internal State:
  - portfolios: Portfolio[]
  - selectedId: string | null
  - positions: Position[]
  - isCreating: boolean
  - isEditing: boolean
```

### 9.3 Chat Card Types (New)

| Card Type | Rendered When | Data Shape |
|-----------|-------------|------------|
| `portfolio_created` | Portfolio created via Chat | `{ portfolio_id, name, initial_cash, currency }` |
| `portfolio_review` | AI review completed | `{ portfolio_name, total_value, risk_level, recommendations[] }` |
| `portfolio_optimized` | AI generated strategy from portfolio | `{ portfolio_id, goal, strategy, recommendations[] }` |
| `portfolio_setup_form` | Chat needs more info to create | `{ fields[], collected_params }` |

---

## 10. Constants (New)

```typescript
// packages/config/src/constants.ts

/** Portfolio limits (FEAT-14) */
export const MAX_PORTFOLIOS_PER_USER = 3;
export const PORTFOLIO_DEFAULT_CASH = '100000';
export const PORTFOLIO_MIN_CASH = '0';
export const PORTFOLIO_MAX_CASH = '10000000';
export const PORTFOLIO_SETUP_TIMEOUT_MS = 8_000;
export const PORTFOLIO_REVIEW_TIMEOUT_MS = 15_000;
```

---

## 11. Token Budget

| Scenario | Call Chain | ~Input Tokens | ~Output Tokens | ~Total |
|----------|-----------|---------------|----------------|--------|
| Create via Chat | emotion → respond → portfolio.setup | ~3000 | ~500 | ~3500 |
| Review via Chat | emotion → respond → portfolio.setup → portfolio.review | ~4000 | ~1500 | ~5500 |
| Optimize via Chat | emotion → respond → portfolio.setup → portfolio.optimize + goal/strategy creation | ~5000 | ~2000 | ~7000 |
| Create via REST | (no AI calls) | 0 | 0 | 0 |
| Add position via REST | (no AI calls) | 0 | 0 | 0 |

---

## 12. Implementation Phases

### Phase 1: Schema + Repository + REST CRUD (~2d)
- Schema migration (3 new columns)
- Repository methods: create, update, delete, createPosition, updatePosition, deletePosition, linkStrategy, unlinkStrategy
- Route handlers for all REST endpoints
- Integration tests
- Constants

### Phase 2: Chat Integration (~1.5d)
- portfolio-handler.ts (create, review subtypes)
- portfolio.setup PromptSpec
- portfolio.review PromptSpec
- Update chat.respond intent taxonomy
- Chat dispatch in routes.ts
- Chat card types

### Phase 3: Frontend (~2d)
- PortfolioManager.tsx React island
- Rewrite demov1.1-portfolio.astro
- api-client.ts portfolio methods
- Chat card rendering for portfolio types
- Empty state, create modal, holdings table

### Phase 4: Optimize + Link (~1.5d)
- portfolio.optimize PromptSpec
- Auto-create Goal + Strategy + Link flow
- Link/Unlink UI
- Strategy context injection for task generation
- Polish + edge case testing

**Total: ~7d**

---

## 13. Open Questions

| # | Question | Options | Recommendation |
|---|----------|---------|----------------|
| 1 | Paper trading 是否需要模拟实时价格变动？ | A) 静态价格 B) 周期刷新 | A) Demo 阶段用静态价格，Phase D 接入 API 后改为刷新 |
| 2 | Position 删除后 cash 如何计算？ | A) 返还 cost_basis B) 返还 market_value | A) 返还 cost_basis (paper trading = 原价退货) |
| 3 | Symbol 验证策略？ | A) 实时验证 B) 预设列表 C) 接受任意 | C) Demo 阶段接受任意输入 |
| 4 | 是否支持 short selling? | A) 支持 B) 不支持 | B) Demo 阶段不支持 — 负数 quantity 被拒绝 |
| 5 | Portfolio review 是否保存为 Report? | A) 保存 B) 不保存 | B) Demo 阶段仅在 Chat 中展示 |
