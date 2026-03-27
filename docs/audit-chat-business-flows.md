# AI Chatbot Business Flow Audit Report

**Date**: 2026-03-24
**Auditor**: Claude (Software Engineer + UX Designer)
**Scope**: All AI Chat intents, inter-module CTAs, action handlers, and API endpoints

---

## Executive Summary

- **Core flows (Strategy, Goal, Task, Report, Portfolio)**: All production-ready with full DB writes + domain events
- **Broken intents**: 4 intents linked from production pages have no backend handler
- **Missing API endpoints**: 2 (portfolio rebalance, report export)
- **Stub action handlers**: 2 (report export, report comparison)
- **Missing UI CTAs**: 3 pages lack AI-driven buttons that should exist

---

## 1. Backend Chat Handlers — Implementation Status

### Fully Implemented (Production-Ready)

| Module | Intent | Handler File | DB Write | Domain Event |
|--------|--------|-------------|----------|-------------|
| Strategy Gen | `generate-strategy` | strategy-handler.ts | `strategyRepo.create()` + `createVersion()` | `strategy.created` |
| Goal Creation | `goal-setting` | goal-handler.ts | `goalRepo.create()` | `goal.created` |
| Goal Sub-intents | list, progress, update, advise, refine | goal-handler.ts | Various | Various |
| Task Generation | `generate-tasks` | task-handler.ts | `dailyTaskRepo.createTask()` + `createDailyTask()` | `task.completed/skipped` |
| Task Complete/Skip | (auto-routed) | task-handler.ts | `dailyTaskRepo.complete/skip()` | Events published |
| Report Generation | `generate-report` | report-handler.ts | `reportRepo.create()` + `updateContent()` | `report.generated` |
| Portfolio CRUD | create, add_position, remove_position, review, delete | portfolio-handler.ts | Full CRUD | All events |
| Portfolio Optimize | (auto-routed) | portfolio-handler.ts | AI suggestions only | None (user must act) |
| Portfolio Link Strategy | (auto-routed) | portfolio-handler.ts | `portfolioRepo.linkStrategy()` | `portfolio.strategy_linked` |
| Compliance Check | `compliance-check` | (direct execution) | N/A | N/A |

### Stubs / Incomplete

| Feature | Handler | Problem | Priority |
|---------|---------|---------|----------|
| Report PDF Export | `export_report` in action-handlers.ts | Shows toast "即将上线" only | P2 |
| Report Comparison | `compare_reports` in action-handlers.ts | Just sends chat message, no DB logic | P2 |
| Portfolio Optimize UI | `apply_portfolio_optimization` handler exists | Button NOT wired in portfolio_optimize card renderer | P1 |

---

## 2. Frontend Page → Chat Intent Links

### Broken Intents (No Backend Handler)

| Intent | Used In | Impact | Fix Priority |
|--------|---------|--------|-------------|
| `set-goal` | Dashboard (Getting Started + Quick Action) | **Blocks core onboarding** | **P0** |
| `discuss-task` | Tasks detail page | Task AI discussion broken | P1 |
| `discuss-performance` | Reports/metrics/sharpe.astro, return.astro | Performance AI analysis broken | P1 |
| `discuss-sectors` | Reports/metrics/sector.astro | Sector AI discussion broken | P1 |

### Working Intents

| Intent | Used In | Status |
|--------|---------|--------|
| `rebalance` | Dashboard | Working |
| `portfolio-review` | Portfolio page | Working |
| `generate-tasks` | Tasks page header | Working |
| `generate-report` | Reports page header + templates | Working |
| `compliance-check` | Activity page | Working |
| `risk-analysis` | Reports/metrics/risk | Working |
| `generate-strategy` | Available but not directly CTA'd | Working |
| `strategy-refine` | Available but not directly CTA'd | Working |
| `market-analysis` | Available but not directly CTA'd | Working |

---

## 3. Missing UI CTAs

| Page | Missing CTA | Expected Behavior |
|------|------------|-------------------|
| Portfolio page | "AI Rebalance" button | → `/chat?intent=rebalance&from=portfolio&source=system` |
| Portfolio page | "Optimize Positions" button | → `/chat?intent=portfolio-review&from=portfolio&source=system` |
| Strategy detail `[id].astro` | "Refine with AI" button | → `/chat?intent=strategy-refine&strategy={id}&from=strategy&source=system` |
| Strategy detail `[id].astro` | Edit/Pause/Activate buttons | Currently onclick stubs, non-functional |

---

## 4. Missing API Endpoints

| Endpoint | Description | Needed By |
|----------|------------|-----------|
| `POST /v3/portfolios/:id/rebalance` | Execute rebalance trades | Portfolio optimize flow |
| `POST /v3/reports/:id/export` | Generate PDF export | Report export action |

---

## 5. Action Handler Registry (24 total)

### Real API Calls (5)
- `activate_strategy` → PATCH `/v3/strategies/{id}/activate`
- `complete_task` → PATCH `/v3/tasks/daily/{id}/complete`
- `skip_task` → PATCH `/v3/tasks/daily/{id}/skip`
- `apply_portfolio_optimization` → POST/DELETE `/v3/portfolios/{id}/positions`
- `apply_fitness_refinement` → POST `/v3/strategies/{id}/refine`

### Chat Message Senders (8)
- `generate_tasks`, `generate_tasks_for_strategy`, `generate_strategy_for_goal`
- `mark_goal_achieved`, `edit_goal`, `check_goal_progress`
- `compare_reports`, `regenerate_report`

### Navigation Only (5)
- `navigate`, `view_report`, `view_goals`, `goal_detail`

### Stubs (2)
- `export_report` — toast only
- `compare_reports` — chat message only

---

## 6. Prioritized Fix Plan

### P0 — Blocks Core User Flow
1. **`set-goal` intent handler** — Dashboard onboarding path depends on this

### P1 — Feature Gaps
2. **`discuss-task` handler** — Route to general chat with task context
3. **`discuss-performance` handler** — Route to performance analysis
4. **`discuss-sectors` handler** — Route to sector analysis
5. **Portfolio page AI CTAs** — Add Rebalance + Optimize buttons
6. **Strategy detail page** — Wire Edit/Pause/Activate + Add "Refine with AI"
7. **Portfolio optimize card** — Wire trade execution button

### P2 — Nice to Have
8. **Report PDF export** — Implement actual export
9. **Report comparison** — DB-backed comparison flow
10. **HSM v2 flow migration** — Some flows have TODO comments
