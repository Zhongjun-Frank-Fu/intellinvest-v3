# FEAT-14: Paper Trading Portfolio — Sub-Sprint Plan

| Field | Value |
|-------|-------|
| Status | Draft |
| Version | 1.0.0 |
| Created | 2026-03-21 |
| Last Updated | 2026-03-21 |
| Estimated Total | ~7d |
| Prerequisites | FEAT-13 (Strategy CRUD), FEAT-8 (Goals CRUD) |
| Design Doc | [FEAT-14_PORTFOLIO_WORKFLOW.md](./FEAT-14_PORTFOLIO_WORKFLOW.md) |

### Related Documents
| Document | Relation |
|----------|----------|
| FEAT-14_PORTFOLIO_WORKFLOW.md | Workflow design (input) |
| CLAUDE.md | Coding conventions |
| module-portfolio-execution.md | Existing module spec |

---

## Overview

### Goal

Enable paper trading portfolio management with full CRUD (create/edit/delete portfolios and positions), strategy↔portfolio linking, AI-powered portfolio review and optimization via Chat, and an interactive frontend replacing the current static mock page. The system supports a maximum of 3 portfolios per user, enforces cash-based position accounting, and maintains AI Chat-first dual-channel UX.

### Current State

```
Portfolio Module (READ-only)          Strategy Module          Chat Module
┌────────────────────────┐          ┌──────────────┐        ┌──────────────┐
│ GET  /portfolios       │          │ Full CRUD    │        │ 4 handlers:  │
│ GET  /portfolios/:id   │  ✗ No   │ No portfolio │  ✗ No  │ goal         │
│ GET  /:id/positions    │  link    │ awareness    │  handler│ strategy     │
│ POST /:id/sync         │          │              │        │ task         │
│                        │          └──────────────┘        │ report       │
│ No CREATE/UPDATE/DELETE│                                  │ (no portfolio│
│ No paper trading setup │                                  │  handler)    │
│ No position management │                                  └──────────────┘
│ No strategy/goal link  │
└────────────────────────┘
```

### Target State

```
Portfolio Module (Full CRUD + Paper Trading)
┌──────────────────────────────────────────────┐
│ POST   /portfolios           (create)        │
│ PATCH  /portfolios/:id       (update)        │
│ DELETE /portfolios/:id       (delete+unlink) │
│ POST   /:id/positions        (add asset)     │
│ PATCH  /:id/positions/:pid   (edit asset)    │
│ DELETE /:id/positions/:pid   (remove asset)  │
│ POST   /:id/link-strategy    (link)          │
│ DELETE /:id/link-strategy    (unlink)        │──→ Strategy Module
│ POST   /:id/review           (AI review)     │──→ Chat Module
│ GET, GET/:id, GET/:id/pos    (existing)      │
└──────────────────────────────────────────────┘
       │                              │
       ▼                              ▼
Chat: portfolio-handler.ts     Frontend: PortfolioManager.tsx
(create, review, optimize)     (interactive CRUD, charts, link UI)
```

---

## Phase 1: Schema + Repository + Constants (~1.5d)

> **Goal**: Database layer is complete — new columns, all repository methods, constants. No route handlers yet.

### PT-1: Add portfolio constants (0.1d)

**File**: `packages/config/src/constants.ts`

**Deliverables**:
- `MAX_PORTFOLIOS_PER_USER = 3`
- `PORTFOLIO_DEFAULT_CASH = '100000'`
- `PORTFOLIO_MIN_CASH = '0'`
- `PORTFOLIO_MAX_CASH = '10000000'`
- `PORTFOLIO_SETUP_TIMEOUT_MS = 8_000`
- `PORTFOLIO_REVIEW_TIMEOUT_MS = 15_000`

**Dependencies**: none

**Acceptance Criteria**:
```bash
pnpm typecheck
```

---

### PT-2: Schema migration — add columns to portfolios (0.25d)

**File**: `packages/domain/src/schema/portfolios.ts`

**Deliverables**:
- Add `initialCash` column (`TEXT`, default `'100000'`)
- Add `linkedStrategyId` column (`TEXT`, nullable, FK → `strategies.id`)
- Add `linkedGoalId` column (`TEXT`, nullable, FK → `user_goals.id`)
- Add corresponding imports (`strategies`, `userGoals`)

**Secondary files**:
- `apps/api/src/__tests__/helpers/test-app.ts` — add 3 columns to `CREATE TABLE portfolios` migration

**Dependencies**: none

**Acceptance Criteria**:
```bash
pnpm typecheck
# Verify columns exist in schema exports
```

---

### PT-3: Expand PortfolioRepository — CRUD methods (0.5d)

**File**: `packages/domain/src/repositories/portfolio.repository.ts`

**Deliverables**:
- `create(data: { userId, name, portfolioType, baseCurrency, initialCash })` — insert portfolio
- `update(id, userId, data: { name?, baseCurrency? })` — update metadata
- `delete(id, userId)` — delete portfolio (returns deleted row or null)
- `linkStrategy(id, userId, strategyId, goalId)` — set linked_strategy_id + linked_goal_id
- `unlinkStrategy(id, userId)` — NULL both link columns
- `createPosition(data: { portfolioId, symbol, assetType, quantity, costBasis })` — insert position
- `updatePosition(id, data: { quantity?, costBasis?, currentPrice?, marketValue?, unrealizedPnl? })` — update position
- `deletePosition(id)` — delete position (returns deleted row or null)
- `findPositionById(id)` — single position lookup
- `findPositionBySymbol(portfolioId, symbol)` — find by symbol (for merge logic)
- `deletePositionsByPortfolioId(portfolioId)` — cascade helper
- `findActiveByUserId(userId)` — find non-archived portfolios (for chat context)

**Dependencies**: PT-2

**Acceptance Criteria**:
```bash
pnpm typecheck
```

---

### PT-4: Export new repository methods + update domain index (0.1d)

**File**: `packages/domain/src/index.ts`

**Deliverables**:
- Verify `PortfolioRepository` export includes new methods (auto via class — just confirm build)

**Secondary files**:
- Rebuild domain package to regenerate `.d.ts`

**Dependencies**: PT-3

**Acceptance Criteria**:
```bash
cd packages/domain && pnpm build
```

---

## Phase 2: REST API Routes (~2d)

> **Goal**: All portfolio REST endpoints work, tested, and type-checked. No AI or frontend yet.

### PT-5: Portfolio CRUD route handlers (0.5d)

**File**: `apps/api/src/modules/portfolio/routes.ts`

**Deliverables**:
- Zod schemas: `createPortfolioSchema`, `updatePortfolioSchema`
- `POST /` — create paper portfolio + auto-create CASH position
  - Validates `countByUserId ≤ MAX_PORTFOLIOS_PER_USER`
  - Creates portfolio → creates CASH position with `initial_cash` amount
  - Publishes `portfolio.created` event
- `PATCH /:id` — update portfolio name/currency (blocks archived)
  - Ownership check via `verifyOwnership`
- `DELETE /:id` — cascade delete positions → unlink → delete portfolio
  - Publishes `portfolio.deleted` event

**Dependencies**: PT-1, PT-3

**Acceptance Criteria**:
```bash
cd apps/api && pnpm typecheck
```

---

### PT-6: Position management route handlers (0.5d)

**File**: `apps/api/src/modules/portfolio/routes.ts`

**Deliverables**:
- Zod schemas: `createPositionSchema`, `updatePositionSchema`
- `POST /:id/positions` — add position
  - Validate ownership
  - If same symbol exists → merge (add quantity, weighted-average cost_basis)
  - Check `quantity * cost_basis ≤ CASH position quantity` → deduct cash
  - Reject if symbol === 'CASH' (cash managed by system)
- `PATCH /:id/positions/:pid` — update position
  - Validate position belongs to portfolio
  - If quantity changes → adjust CASH accordingly (delta * cost_basis)
  - If quantity = 0 → auto-delete position + return cash
- `DELETE /:id/positions/:pid` — remove position
  - Return `quantity * cost_basis` to CASH position
  - Reject deleting CASH position directly

**Dependencies**: PT-5

**Acceptance Criteria**:
```bash
cd apps/api && pnpm typecheck
```

---

### PT-7: Strategy link/unlink route handlers (0.25d)

**File**: `apps/api/src/modules/portfolio/routes.ts`

**Deliverables**:
- Zod schema: `linkStrategySchema`
- `POST /:id/link-strategy` — link portfolio to strategy
  - Verify strategy exists and belongs to user
  - Verify strategy is not archived
  - Set `linked_strategy_id` + `linked_goal_id` (from strategy.goalId)
  - Publish `portfolio.linked` event
- `DELETE /:id/link-strategy` — unlink
  - NULL both link columns
  - Publish `portfolio.unlinked` event

**Dependencies**: PT-5

**Acceptance Criteria**:
```bash
cd apps/api && pnpm typecheck
```

---

### PT-8: Integration tests — Portfolio REST (1d)

**File**: `apps/api/src/__tests__/portfolio.test.ts`

**Deliverables** (test cases):
- **Create**: happy path, default cash, max limit (4th rejected), missing name, 401
- **Update**: rename, update archived (rejected), 404, 401
- **Delete**: happy path + verify positions gone, delete with strategy link (auto-unlink), 404, 401
- **Add Position**: happy path, insufficient cash, merge duplicate symbol, reject CASH symbol, 401
- **Edit Position**: update quantity (cash adjusts), set quantity to 0 (auto-delete), 404, 401
- **Remove Position**: happy path (cash restored), reject removing CASH, 404, 401
- **Link Strategy**: happy path, link archived strategy (rejected), link nonexistent strategy (404), 401
- **Unlink Strategy**: happy path, unlink when not linked (idempotent), 401
- **Cross-user isolation**: User B cannot access User A's portfolio

**Dependencies**: PT-5, PT-6, PT-7

**Acceptance Criteria**:
```bash
cd apps/api && pnpm test
# All tests pass, 0 failures
```

---

## Phase 3: Chat Integration (~1.5d)

> **Goal**: Chat can create portfolios, review them, and generate optimized strategies. All via natural language.

### PT-9: portfolio.setup PromptSpec (0.25d)

**File**: `packages/ai/src/prompts/portfolio-setup.ts`

**Deliverables**:
- PromptSpec with `id: 'portfolio.setup'`, `temperature: 0.1`, `max_tokens: 1024`
- System prompt extracts: `intent_subtype` (create|review|optimize|link|edit), `name`, `initial_cash`, `currency`, `portfolio_id`, `strategy_id`
- Bilingual keyword recognition (Chinese + English)
- Registration in prompt registry

**Secondary files**:
- `packages/ai/src/prompts/registry.ts` — register `portfolio.setup`

**Dependencies**: none (AI package independent)

**Acceptance Criteria**:
```bash
cd packages/ai && pnpm build
```

---

### PT-10: portfolio.review PromptSpec (0.25d)

**File**: `packages/ai/src/prompts/portfolio-review.ts`

**Deliverables**:
- PromptSpec with `id: 'portfolio.review'`, `temperature: 0.3`, `max_tokens: 2048`
- Input: portfolio_name, positions_json, total_value, cash_ratio, linked_strategy
- Output: Free-text analysis (summary, risk assessment, recommendations)
- Registration in prompt registry

**Dependencies**: none

**Acceptance Criteria**:
```bash
cd packages/ai && pnpm build
```

---

### PT-11: portfolio.optimize PromptSpec (0.25d)

**File**: `packages/ai/src/prompts/portfolio-optimize.ts`

**Deliverables**:
- PromptSpec with `id: 'portfolio.optimize'`, `temperature: 0.4`, `max_tokens: 2048`
- Input: portfolio_name, positions_json, total_value, user_context
- Output: `{ suggested_goal, suggested_strategy, recommendations[] }`
- Registration in prompt registry

**Dependencies**: none

**Acceptance Criteria**:
```bash
cd packages/ai && pnpm build
```

---

### PT-12: Chat→Portfolio handler (0.5d)

**File**: `apps/api/src/modules/chat/portfolio-handler.ts`

**Deliverables**:
- `handlePortfolioCommand(request, reply, message, chatOutput, container)` — main entry
- Sub-intent routing:
  - `create` → AI extract params → portfolioRepo.create() + createCash → card response
  - `review` → identify portfolio → load positions → orchestrator(portfolio.review) → briefing card
  - `optimize` → identify portfolio → load positions → orchestrator(portfolio.optimize) → auto-create goal + strategy + link → result card
  - `link` → identify portfolio + strategy → portfolioRepo.linkStrategy()
  - `edit` → return redirect card to Portfolio UI
- Multi-turn state accumulation via `_setup_state` (same pattern as goal-handler)
- Error handling: rate limit, 503 no orchestrator, portfolio not found

**Dependencies**: PT-3, PT-9, PT-10, PT-11

**Acceptance Criteria**:
```bash
cd apps/api && pnpm typecheck
```

---

### PT-13: Chat dispatch + intent update (0.25d)

**File**: `apps/api/src/modules/chat/routes.ts`

**Deliverables**:
- Import `handlePortfolioCommand` from `./portfolio-handler.js`
- Add dispatch block after report handler:
  ```typescript
  if (intent?.category === 'command' && intent.target_module === 'portfolio') {
    extractMemoriesAsync(...);
    if (parsed.data._setup_state) output._setup_state = parsed.data._setup_state;
    return handlePortfolioCommand(request, reply, parsed.data.message, output, container);
  }
  ```

**Secondary files**:
- `packages/ai/src/prompts/chat-respond.ts` — add portfolio intent classification rules

**Dependencies**: PT-12

**Acceptance Criteria**:
```bash
cd apps/api && pnpm typecheck
```

---

### PT-14: Integration tests — Chat→Portfolio (0.5d)

**File**: `apps/api/src/__tests__/chat-portfolio.test.ts`

**Deliverables** (test cases):
- Create portfolio via chat (mock orchestrator, verify DB record)
- Review portfolio via chat (503 without orchestrator)
- Optimize portfolio (503 without orchestrator)
- 401 without auth
- Rate limit enforcement
- Multi-turn state accumulation (missing name → clarify → complete)

**Dependencies**: PT-12, PT-13, PT-8

**Acceptance Criteria**:
```bash
cd apps/api && pnpm test
# All tests pass
```

---

## Phase 4: Frontend (~2d)

> **Goal**: Interactive Portfolio page replaces static mock. Users can create, edit, delete portfolios and positions through the UI.

### PT-15: API client — portfolio methods (0.25d)

**File**: `apps/web/src/lib/api-client.ts`

**Deliverables**:
- `portfolio.create(data)` → POST /portfolios
- `portfolio.update(id, data)` → PATCH /portfolios/:id
- `portfolio.delete(id)` → DELETE /portfolios/:id
- `portfolio.addPosition(id, data)` → POST /portfolios/:id/positions
- `portfolio.updatePosition(id, pid, data)` → PATCH /portfolios/:id/positions/:pid
- `portfolio.removePosition(id, pid)` → DELETE /portfolios/:id/positions/:pid
- `portfolio.linkStrategy(id, strategyId)` → POST /portfolios/:id/link-strategy
- `portfolio.unlinkStrategy(id)` → DELETE /portfolios/:id/link-strategy

**Dependencies**: PT-5, PT-6, PT-7

**Acceptance Criteria**:
```bash
cd apps/web && pnpm build
# Build succeeds, 0 errors
```

---

### PT-16: PortfolioManager React island (1d)

**File**: `apps/web/src/islands/PortfolioManager.tsx`

**Deliverables**:
- 3-state router: `list` | `detail` | `create`
- **List view**: Portfolio cards (max 3) + "Create New" card
  - Each card: name, total value, position count, linked strategy badge
  - Click → detail view
- **Create modal**: Name + initial cash + currency → POST /portfolios
- **Detail view**:
  - Header: name + edit/delete buttons
  - Stats row: Total Value | Cash | Positions | Linked Strategy
  - Holdings table with Add/Edit/Remove inline actions
  - Add Position form (symbol, quantity, cost_basis)
  - Sidebar: Link Strategy dropdown, AI Review button, Delete
- **State management**: React `useState` + `useEffect` fetch on mount
- **Error handling**: Toast-style error messages for insufficient cash, max limit, etc.
- **Animations**: Reuse existing design-tokens-v2.css classes (`cascade`, `stat-card`, `fade-up`, `btn-ripple`, `expand-collapse`)

**Dependencies**: PT-15

**Acceptance Criteria**:
```bash
cd apps/web && pnpm build
# Visual: create portfolio, add positions, link strategy — all functional
```

---

### PT-17: Rewrite demov1.1-portfolio.astro (0.5d)

**File**: `apps/web/src/pages/demov1.1-portfolio.astro`

**Deliverables**:
- Replace static mock with `<PortfolioManager client:load />` island
- Empty state component with two CTAs:
  - "Create Paper Portfolio" → opens create modal in island
  - "Ask AI to Set Up" → navigates to Chat with pre-filled prompt
- Pass API base URL as prop
- Preserve DemoV1Layout wrapper (activeTab="cabin", activeNav="portfolio")
- Mobile-responsive: cards stack on mobile, table becomes card view

**Secondary files**:
- `apps/web/src/pages/portfolio.astro` — same changes for ProdLayout version

**Dependencies**: PT-16

**Acceptance Criteria**:
```bash
cd apps/web && pnpm build
# 0 errors, pages render correctly
```

---

### PT-18: Chat card rendering — portfolio types (0.25d)

**File**: `apps/web/src/lib/chat-cards.ts`

**Deliverables**:
- Register 4 new card types:
  - `portfolio_created` — shows created portfolio summary + action buttons
  - `portfolio_review` — renders AI analysis as formatted markdown sections
  - `portfolio_optimized` — shows created goal + strategy + link status
  - `portfolio_setup_form` — shows form fields for missing parameters
- Use existing card patterns (rounded-xl, border, surface bg, action buttons with data attributes)

**Secondary files**:
- `apps/web/src/pages/chat/*.astro` — add event delegation for new portfolio action buttons

**Dependencies**: PT-16

**Acceptance Criteria**:
```bash
cd apps/web && pnpm build
```

---

## Acceptance Criteria Summary

### Phase 1 Gate
| Check | Command/Method |
|-------|---------------|
| Type check | `cd packages/domain && pnpm build` |
| Config build | `cd packages/config && pnpm build` |

### Phase 2 Gate
| Check | Command/Method |
|-------|---------------|
| API type check | `cd apps/api && pnpm typecheck` |
| All tests pass | `cd apps/api && pnpm test` |
| New test count | ≥ 25 new test cases in portfolio.test.ts |

### Phase 3 Gate
| Check | Command/Method |
|-------|---------------|
| AI build | `cd packages/ai && pnpm build` |
| API type check | `cd apps/api && pnpm typecheck` |
| All tests pass | `cd apps/api && pnpm test` |
| Chat tests pass | chat-portfolio.test.ts all green |

### Phase 4 Gate
| Check | Command/Method |
|-------|---------------|
| Web build | `cd apps/web && pnpm build` |
| Visual: empty state | Portfolio page shows CTA when no portfolios |
| Visual: create flow | Can create portfolio with name + cash |
| Visual: add position | Can add AAPL with quantity + cost, cash deducted |
| Visual: link strategy | Can link existing strategy, badge appears |
| Visual: delete | Can delete portfolio, redirects to list |

---

## Risk & Mitigation

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| Cash accounting bugs (negative cash, rounding errors) | Incorrect portfolio values | Medium | Use string arithmetic via `parseFloat` with explicit rounding; test boundary cases |
| Schema migration breaks existing tests | Test suite failures | Low | Add columns with defaults + nullable; update test-app.ts migration in same PR |
| AI portfolio.optimize creates duplicate goals | Data pollution | Low | Check for existing linked goal before creating; use idempotency key |
| Position merge logic complexity | Wrong cost basis after merges | Medium | Weighted average formula: `(old_qty * old_cost + new_qty * new_cost) / total_qty`; unit test |
| Frontend state drift (optimistic updates) | UI shows stale data | Medium | Re-fetch full portfolio after each mutation; no optimistic updates in v1 |
| Chat intent collision (portfolio vs other modules) | Wrong handler receives message | Low | Strict keyword taxonomy in chat.respond prompt; test with ambiguous phrases |
| Max portfolio limit race condition | User creates 4+ via concurrent requests | Low | Count check + insert in same transaction (SQLite serializes writes) |

---

## Timeline

```
Day 1:  PT-1 + PT-2 + PT-3 + PT-4    (Schema + Repository + Constants)
Day 2:  PT-5 + PT-6 + PT-7            (REST route handlers)
Day 3:  PT-8                           (REST integration tests — full day for thoroughness)
Day 4:  PT-9 + PT-10 + PT-11          (3 PromptSpecs — parallel, independent)
Day 5:  PT-12 + PT-13                  (Chat handler + dispatch wiring)
Day 6:  PT-14 + PT-15                  (Chat tests + API client)
Day 7:  PT-16                          (PortfolioManager React island — full day)
Day 8:  PT-17 + PT-18                  (Page rewrite + Chat cards)
Day 9*: Buffer                         (Edge cases, polish, cross-browser)
```

*Day 9 is buffer (~50% utilization expected)

---

## Dependency Graph

```
PT-1 (constants) ──────────────────────────┐
                                           │
PT-2 (schema) ──→ PT-3 (repository) ──→ PT-4 (export) ──→ PT-5 (CRUD routes) ──→ PT-6 (positions) ──→ PT-8 (tests)
                                                          │                      │
                                                          └──→ PT-7 (link) ──────┘
                                                          │
PT-9  (setup prompt)  ──┐                                 └──→ PT-15 (api-client) ──→ PT-16 (island) ──→ PT-17 (page)
PT-10 (review prompt) ──┼──→ PT-12 (handler) ──→ PT-13 (dispatch) ──→ PT-14 (chat tests)
PT-11 (optimize prompt)─┘                                                            PT-18 (cards)
```
