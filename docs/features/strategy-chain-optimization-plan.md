# Strategy Feature Chain — Optimization Plan

## Current Chain Architecture

```
Portfolio ──(link)──→ Goal ──→ Strategy ──→ Tactics ──→ Tasks
                                  ↑           ↑
                             Refinement   Auto-regenerate
                             Evaluation   Cancel old + new
                             Backtest     Per-symbol mapping
```

## Optimization Items (Priority Order)

---

### OPT-1: Refine → Auto Backtest [P0 — Data Integrity]

**Problem**: Refinement creates new strategy version with AI-estimated metrics, but never runs actual backtest. Users see unvalidated numbers.

**Current state**: `triggerAutoBacktest()` only called in chat flows (strategy-handler.ts:313, 720), NOT in API refine endpoints.

**Fix**:
- Add `triggerAutoBacktest(id, version.id, container, request.log)` after version creation in:
  - `POST /:id/refine` (routes.ts ~line 1248)
  - `POST /:id/apply-refine` (routes.ts ~line 1085)
- Import `triggerAutoBacktest` from `../../modules/chat/backtest-trigger.js`

**Files**: `apps/api/src/modules/strategy/routes.ts`
**Effort**: Small (2 lines each)

---

### OPT-2: Portfolio ↔ Strategy API Wiring [P0 — Feature Completeness]

**Problem**: StrategyPortfolioLink uses localStorage only. Backend API exists but frontend never calls it.

**Current state**:
- Backend: `POST /portfolios/:id/link-strategy` + `DELETE /portfolios/:id/link-strategy` fully implemented
- Frontend: `handleLink()` and `handleUnlink()` write to localStorage only

**Fix**:
- Import `apiClient` into StrategyPortfolioLink.tsx
- `handleLink()`: Call `POST /v3/portfolios/${portfolioId}/link-strategy` with `{ strategy_id }`
- `handleUnlink()`: Call `DELETE /v3/portfolios/${portfolioId}/link-strategy`
- Keep localStorage as cache/fallback for optimistic UI
- Add error handling with toast notifications

**Files**: `apps/web/src/islands/StrategyPortfolioLink.tsx`
**Effort**: Medium (rewrite handleLink/handleUnlink + add API import)

---

### OPT-3: Strategy Activation → Task Auto-Generation Verification [P1 — Reliability]

**Problem**: Two event subscribers race on `strategy.activated` — ai-subscribers generates tactics, task-subscribers generates tasks. If tactic generation is slow, task generation may run before tactics exist.

**Current state**:
- `ai-subscribers.ts`: generates tactics on `strategy.activated`
- `task-subscribers.ts`: generates tasks on `strategy.activated`
- No ordering guarantee between them

**Fix**:
- Option A: Chain events — ai-subscribers publishes `tactic.batch_created` after tactics saved, task-subscribers listens for that instead of `strategy.activated`
- Option B: task-subscribers checks if tactics exist, retries with delay if not

**Files**: `apps/api/src/events/ai-subscribers.ts`, `apps/api/src/events/task-subscribers.ts`
**Effort**: Medium

---

### OPT-4: Refine → semanticHints Passthrough [P2 — Quality]

**Problem**: When refining via API, no semantic context (sector focus, style preference, time horizon) is passed to tactic generation. Chat-based refinement has this via EnrichedContext but API refine does not.

**Current state**:
- `generateTacticsForVersion()` accepts `semanticHints` parameter
- Both refine routes pass `undefined` for semanticHints
- No way for frontend to send hints

**Fix**:
- Extend `refineStrategySchema` to accept optional `semantic_hints` object
- Extract hints from strategy methodology/allocation (parse style, sector, horizon)
- Pass to `generateTacticsForVersion()` in both refine routes

**Files**: `apps/api/src/modules/strategy/routes.ts`
**Effort**: Small-Medium

---

### OPT-5: Version History UI Enhancement [P2 — UX]

**Problem**: Strategy detail page shows version history but doesn't display per-version backtest_config diff or tactic changes.

**Fix**:
- Show strategy_type badge per version (e.g., "v1 RSI → v2 MACD")
- Show param diff between versions
- Show tactic count per version with cancelled/active status
- Link to old version tactics (read-only)

**Files**: `apps/web/src/pages/strategies/[id].astro` or related island
**Effort**: Medium

---

### OPT-6: Task Regeneration on Tactic Change [P2 — Lifecycle]

**Problem**: When tactics are regenerated after refinement, old daily tasks still reference old (cancelled) tactics. No auto-cleanup or regeneration of daily tasks.

**Current state**:
- `strategy.version.created` event triggers `handleStrategyVersionCreated()` in task-subscribers
- This function exists but needs verification of full task refresh logic

**Fix**:
- Verify `handleStrategyVersionCreated()` properly:
  1. Finds new version's tactics
  2. Generates tasks for each new tactic
  3. Marks old daily tasks as superseded (not deleted — preservable history)
- Add `daily_task.superseded` status if not exists

**Files**: `apps/api/src/events/task-subscribers.ts`, `packages/domain/src/schema/daily-tasks.ts`
**Effort**: Medium

---

### OPT-7: Portfolio Rebalance Signal on Strategy Change [P3 — Integration]

**Problem**: When a linked strategy is refined, the portfolio doesn't know. No rebalance suggestion is generated.

**Fix**:
- Subscribe to `strategy.refined` event
- If strategy has linked portfolio(s), create a "rebalance review" notification/task
- Show allocation drift between current portfolio holdings and new strategy allocation

**Files**: New subscriber in `apps/api/src/events/portfolio-subscribers.ts`
**Effort**: Large

---

### OPT-8: Fitness Auto-Evaluation After Refine [P3 — Quality]

**Problem**: After refinement, fitness score is not recalculated. Old fitness data persists on the strategy.

**Fix**:
- After new version creation in refine routes, fire-and-forget fitness evaluation
- Update version record with new fitness metrics
- Clear 24h fitness cache

**Files**: `apps/api/src/modules/strategy/routes.ts`
**Effort**: Small

---

## Implementation Order

```
Phase A (Data Integrity):     OPT-1 → OPT-3
Phase B (Feature Complete):   OPT-2 → OPT-4
Phase C (UX Polish):          OPT-5 → OPT-6
Phase D (Advanced):           OPT-7 → OPT-8
```

## Acceptance Criteria

- [x] OPT-1: After refine, backtest runs and updates version metrics ✅ DONE
- [x] OPT-2: Portfolio link/unlink calls API, persists server-side ✅ DONE
- [x] OPT-3: Tasks always generated after tactics (no race) ✅ DONE — event chain: strategy.activated → tactics → strategy.tactics_ready → tasks
- [x] OPT-4: Refine tactics have sector/style context ✅ DONE — inferSemanticHints() auto-extracts from methodology + backtest config
- [ ] OPT-5: Version history shows strategy type + param changes (deferred — frontend UX)
- [ ] OPT-6: Daily tasks refresh when tactics change (deferred — verify strategy.version.created subscriber)
- [ ] OPT-7: Portfolio gets rebalance signal on strategy change (deferred — new subscriber needed)
- [x] OPT-8: Fitness score: new version has no cached fitness by design ✅ VERIFIED — auto-fresh on next evaluate call
