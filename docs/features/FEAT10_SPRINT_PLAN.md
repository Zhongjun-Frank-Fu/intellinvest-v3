# FEAT-10: Chat→Report Bridge — Sub-Sprint Plan

| Field | Value |
|-------|-------|
| Status | Draft |
| Version | 1.0.0 |
| Created | 2026-03-20 |
| Last Updated | 2026-03-20 |
| Estimated Total | ~4d |
| Prerequisites | FEAT-7 (Strategy Bridge), FEAT-9 (Task Bridge) |
| Design Doc | [FEAT10_WORKFLOW_DESIGN.md](FEAT10_WORKFLOW_DESIGN.md) |
| Tech Spec | [FEAT10_TECH_SPEC.md](FEAT10_TECH_SPEC.md) |

### Related Documents
| Document | Relation |
|----------|----------|
| [FEAT7_SPRINT_PLAN.md](FEAT7_SPRINT_PLAN.md) | Pattern reference (Strategy Bridge) |
| [FEAT9_SPRINT_PLAN.md](FEAT9_SPRINT_PLAN.md) | Pattern reference (Task Bridge) |
| [CLAUDE.md](../CLAUDE.md) | Coding conventions |

---

## Overview

### Goal
Enable users to generate, view, and compare investment reports directly from Chat, following the established Chat→Module command bridge pattern (FEAT-7/8/9). AI-generated reports combine portfolio, strategy, task execution, and market data into structured assessments with scores and recommendations.

### Current State
```
User: "帮我生成投资报告"
     │
     ▼
Chat → detectIntent('generate-report')
     → chat.respond AI → static card_data (mock performance_report)
     → ✗ No command dispatch to report handler
     → ✗ No DB record created
     → ✗ No real data aggregation
```

### Target State
```
User: "帮我生成投资报告"
     │
     ▼
Chat → chat.respond AI → intent: { command, report }
     → report-handler.ts
       ├── report.setup AI → sub-intent + params
       ├── gather real context (portfolio, strategies, tasks)
       ├── report.generate AI → structured report content
       ├── reportRepo.create() + markReady()
       └── return report_generated card with scores, metrics, actions
```

---

## Phase 1: Backend Core (~2d)

> **Goal**: Report handler + setup prompt + schemas + tests — `pnpm typecheck && pnpm test` passes.

### CR-1: Report Setup PromptSpec + Schema (0.25d)

**File**: `packages/ai/src/prompts/report-setup.ts`

**Deliverables**:
- `report-setup` PromptSpec (use_case: `report.setup`, temp=0.1, 512 tokens)
- Sub-intent classification: `generate`, `view`, `compare`
- Parameter extraction: `report_type`, `period`, `strategy_filter`, `compare_with`
- `<user_input>` prompt injection defense

**Dependencies**: none

**Acceptance Criteria**:
```bash
pnpm typecheck --filter @intellinvest/ai
```

### CR-2: Report Setup Response Schema (0.1d)

**File**: `packages/contracts/schemas/ai/report-setup-response.schema.json`

**Deliverables**:
- JSON Schema with: `intent_subtype`, `report_type`, `period`, `period_start`, `period_end`, `strategy_filter`, `compare_with`, `confidence`
- All fields typed with enums and defaults

**Dependencies**: none

**Acceptance Criteria**:
```bash
pnpm build --filter @intellinvest/contracts
# Schema validates with AJV
```

### CR-3: Register PromptSpec + Constants (0.1d)

**File**: `packages/ai/src/prompts/defaults.ts`, `packages/config/src/constants.ts`

**Deliverables**:
- Register `reportSetupSpec` in defaults.ts
- Add constants: `REPORT_SETUP_TIMEOUT_MS`, `REPORT_GENERATE_TIMEOUT_MS`, `REPORT_RECENT_LIMIT`, `REPORT_SUMMARY_MAX_LENGTH`
- Re-export from `packages/config/src/index.ts`

**Dependencies**: CR-1

**Acceptance Criteria**:
```bash
pnpm build --filter @intellinvest/config --filter @intellinvest/ai
```

### CR-4: Report Handler — Core (0.5d)

**File**: `apps/api/src/modules/chat/report-handler.ts`

**Deliverables**:
- `handleReportCommand()` — main entry, Zod validation of AI output
- `handleReportGenerate()` — gather context → call report.generate AI → save DB → return card
- `handleReportView()` — query recent reports → return list card
- `handleReportCompare()` — load two reports → compute deltas → return comparison card
- Ownership verification on all DB access
- Prompt injection defense via `<user_input>` in setup prompt

**Dependencies**: CR-1, CR-2, CR-3

**Acceptance Criteria**:
```bash
npx tsc --noEmit  # in apps/api
```

### CR-5: Context Gathering Helpers (0.25d)

**File**: `apps/api/src/modules/chat/report-handler.ts` (within same file)

**Deliverables**:
- `gatherReportContext()` — aggregates portfolio, strategy, task execution, market data
- `computePeriodDates()` — converts `this_week`/`last_week`/`this_month` etc. to date range
- Content length sanitization with `REPORT_SUMMARY_MAX_LENGTH`

**Dependencies**: CR-4

**Acceptance Criteria**:
```bash
npx tsc --noEmit
```

### CR-6: Chat Respond Prompt Update (0.1d)

**File**: `packages/ai/src/prompts/chat-respond.ts`

**Deliverables**:
- Add `## Command Detection (Report Management)` section to system_prompt
- Keywords for generate/view/compare (Chinese + English)
- Exclusion rules ("报告" as verb vs noun)

**Dependencies**: none

**Acceptance Criteria**:
```bash
pnpm build --filter @intellinvest/ai
```

### CR-7: Route Dispatch Wiring (0.1d)

**File**: `apps/api/src/modules/chat/routes.ts`

**Deliverables**:
- Import `handleReportCommand` from report-handler
- Add dispatch block: `if (intent.target_module === 'report')` → `handleReportCommand()`
- Follow FEAT-9 pattern (memory extraction + setup_state passthrough)

**Dependencies**: CR-4

**Acceptance Criteria**:
```bash
npx tsc --noEmit
```

### CR-8: Integration Tests (0.5d)

**File**: `apps/api/src/__tests__/chat-report.test.ts`

**Deliverables**:
- T1: Generate weekly report → `report_generated` card + DB record
- T2: Generate monthly report → correct period dates
- T3: View reports (has reports) → `report_list` card
- T4: View reports (no reports) → guidance response
- T5: Compare reports (has 2+) → `report_comparison` card
- T6: Compare reports (< 2) → error guidance
- T7: No portfolio/strategy → guidance response
- T8: AI setup failure → 500 error
- T9: Invalid AI output → 422 validation error
- T10: 401 unauthorized
- T11: Cross-user isolation

**Dependencies**: CR-4, CR-5, CR-7

**Acceptance Criteria**:
```bash
npx vitest run src/__tests__/chat-report.test.ts
# All tests pass
```

---

## Phase 2: Frontend (~1.5d)

> **Goal**: Card renderers + action handlers + intent updates — visual verification passes.

### CR-9: Report Card Renderers (0.5d)

**File**: `apps/web/src/lib/chat-cards.ts`

**Deliverables**:
- `report_generated` card: score circle (SVG), metrics grid (4 cols), performance bar, recommendations list, action buttons
- `report_list` card: compact report rows with type badge, period, score pill, "view" link
- `report_comparison` card: side-by-side metrics, delta arrows (green/red), highlights list

**Dependencies**: CR-4 (must know exact data shape)

**Acceptance Criteria**:
```
Visual inspection — cards render with mock data in chat demo page
```

### CR-10: Action Handlers in chat.astro (0.25d)

**File**: `apps/web/src/pages/chat.astro`

**Deliverables**:
- `view_report` action: navigate to `/reports?id=${reportId}`
- `export_report` action: toast "PDF 导出功能即将上线" (placeholder for FEAT-11)
- `compare_reports` action: send comparison chat message via `__sendMessage()`
- `regenerate_report` action: send "重新生成报告" chat message

**Dependencies**: CR-9

**Acceptance Criteria**:
```
Button clicks trigger correct navigation/messages
```

### CR-11: Intent Detection Updates (0.1d)

**File**: `apps/web/src/lib/chat-intents.ts`

**Deliverables**:
- Add report sub-intent keywords for view/compare (current only has generate)
- Update follow-up suggestions: `['查看完整报告', '和上周对比', '导出报告']`
- Add `report_generated`, `report_list`, `report_comparison` to card type registry

**Dependencies**: none

**Acceptance Criteria**:
```
detectIntent('查看报告列表') === 'generate-report'
detectIntent('对比上周报告') === 'generate-report'
```

### CR-12: Demo Template Update (0.25d)

**File**: `apps/web/src/lib/chat-cards.ts` (template section)

**Deliverables**:
- Update `generate-report` demo template to use `report_generated` card type
- Include interactive action buttons (view, compare, regenerate)
- Replace static mock with dynamic `__DATE__` and score placeholders

**Dependencies**: CR-9

**Acceptance Criteria**:
```
Demo chat shows new report card format
```

### CR-13: DB Schema Enhancement (0.25d)

**File**: `packages/domain/src/schema/reports.ts`

**Deliverables**:
- Add `content` column (TEXT, nullable) to store AI-generated report JSON
- Add `strategy_id` column (TEXT, nullable, FK) for strategy-specific reports
- Migration SQL in test setup
- Update `ReportRepository` with `updateContent()` method

**Dependencies**: none

**Acceptance Criteria**:
```bash
pnpm build --filter @intellinvest/domain
npx vitest run src/__tests__/chat-report.test.ts
```

---

## Acceptance Criteria Summary

### Phase 1 Gate
| Check | Command/Method |
|-------|---------------|
| Type check | `cd apps/api && npx tsc --noEmit` |
| Package build | `pnpm build --filter @intellinvest/config --filter @intellinvest/ai --filter @intellinvest/contracts` |
| Tests | `npx vitest run src/__tests__/chat-report.test.ts` (11 tests) |
| Full regression | `npx vitest run` (all test files pass) |

### Phase 2 Gate
| Check | Command/Method |
|-------|---------------|
| Visual | Report cards render correctly in chat UI |
| Actions | view_report navigates, compare sends message |
| Demo | Demo template shows new card format |
| Type check (web) | Pre-existing Astro errors only |

---

## Risk & Mitigation

| Risk | Impact | Probability | Mitigation |
|------|--------|-------------|------------|
| report.generate uses 8192 tokens → expensive | High token cost per generation | Medium | Add token budget check before calling; cache recent reports |
| No real portfolio data yet (Part D pending) | Reports have empty performance data | High | Use aggregated task stats + strategy metadata as proxy; flag "limited data" in report |
| Report generation slow (30s timeout) | Poor UX, user sees loading spinner too long | Medium | Stream partial results; or generate summary first, details async |
| DB schema migration for `content` column | Could break existing report data | Low | ALTER TABLE ADD COLUMN (nullable) — safe for SQLite |
| Overlap with generate-report intent for market queries | "报告市场情况" mis-routed | Medium | Exclusion rule in chat.respond prompt; verb vs noun detection |

---

## Timeline

```
Day 1:  CR-1 + CR-2 + CR-3 + CR-6  (Prompts, schemas, constants, chat.respond update)
Day 2:  CR-4 + CR-5 + CR-7 + CR-13 (Handler, context helpers, route wiring, DB schema)
Day 3:  CR-8                        (Integration tests — 11 test cases)
Day 4:  CR-9 + CR-10 + CR-11 + CR-12 (Frontend cards, actions, intents, demo) *buffer day*
```

Day 4 is intentionally light (~1.1d of work in a full day) to absorb Day 2-3 overruns.
