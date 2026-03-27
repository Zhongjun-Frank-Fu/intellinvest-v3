# FEAT-10: Chat→Report Bridge — Workflow Design

| Field | Value |
|-------|-------|
| Status | Draft |
| Date | 2026-03-20 |
| Author | AI Architect |
| Related | [FEAT-7 Strategy Bridge](FEAT7_SPRINT_PLAN.md) · [FEAT-9 Task Bridge](FEAT9_WORKFLOW_DESIGN.md) · [CLAUDE.md](../CLAUDE.md) |

---

## 1. Problem Analysis: Current Gap

### 1.1 Current State

```
Chat Module                               Report Module
┌────────────────────────┐              ┌────────────────────────┐
│ detectIntent()         │              │ GET  /v3/reports       │
│   → 'generate-report'  │              │ GET  /v3/reports/:id   │
│                        │    ✗ Break   │ POST /v3/reports/      │
│ chat.respond AI        │ ──────────── │   generate             │
│   → returns card_data  │              │                        │
│   → performance_report │              │ reportRepo.create()    │
│     (static mock data) │              │ reportRepo.markReady() │
│                        │              │ report.generated event │
└────────────────────────┘              └────────────────────────┘

Problems:
1. No Chat→Report command dispatch (unlike strategy/goal/task)
2. chat.respond has NO "report" command detection in system_prompt
3. No report-setup PromptSpec for sub-intent classification
4. Report generation uses no real portfolio/task/strategy data
5. No report card types in chat frontend (only static demo templates)
6. Report API creates DB record but generates no actual content
```

### 1.2 What Exists (Reusable)

| Component | File | Status |
|-----------|------|--------|
| `report.generate` PromptSpec | `packages/ai/src/prompts/report-generate.ts` | Exists, needs input enrichment |
| `report-generate-response.schema.json` | `packages/contracts/schemas/ai/` | Exists, complete |
| `ReportRepository` | `packages/domain/src/repositories/report.repository.ts` | Exists, CRUD ready |
| `reports` DB table | `packages/domain/src/schema/reports.ts` | Exists |
| `reportRepo` in Container | `apps/api/src/container.ts` | Injected |
| `performance_report` card type | `apps/web/src/lib/chat-cards.ts` | Registered, basic renderer exists |
| `generate-report` intent | `apps/web/src/lib/chat-intents.ts` | Keyword detection exists |
| Report page UI | `apps/web/src/pages/reports.astro` | Mock data display |

### 1.3 Target State

```
Chat Module                                        Report Module
┌─────────────────────────────┐                  ┌────────────────────────┐
│ chat.respond AI             │                  │ GET /v3/reports        │
│   intent.target_module =    │                  │ GET /v3/reports/:id    │
│     "report"                │                  │ POST /v3/reports/      │
│          │                  │                  │   generate             │
│          ▼                  │                  └────────────────────────┘
│ report-handler.ts           │                            ▲
│   ├── report.setup AI       │                            │
│   │   (sub-intent classify) │                            │
│   │                         │                            │
│   ├── "generate" sub-intent │   reportRepo.create()     │
│   │   → gather context ─────┼───────────────────────────→│
│   │   → report.generate AI  │                            │
│   │   → save to DB          │                            │
│   │   → return report card  │                            │
│   │                         │                            │
│   ├── "view" sub-intent     │   reportRepo.findByUser() │
│   │   → list recent reports─┼───────────────────────────→│
│   │   → return list card    │                            │
│   │                         │                            │
│   └── "compare" sub-intent  │   reportRepo.findById()   │
│       → load two reports ───┼───────────────────────────→│
│       → AI comparison       │                            │
│       → return diff card    │                            │
└─────────────────────────────┘
```

---

## 2. Dialog / Interaction Flows

### 2.1 Happy Path: Generate Weekly Report (Single-Turn)

```
User: "帮我生成本周的投资报告"

System Internal:
  1. [chat.respond] → intent: { category: "command", target_module: "report", confidence: 0.92 }
  2. [report.setup] → { intent_subtype: "generate", report_type: "weekly", period: "this_week" }
  3. [gather context] → portfolio positions, strategy performance, task stats, market snapshot
  4. [report.generate] → AI generates structured report content (8192 tokens)
  5. [reportRepo.create] → save to DB, markReady
  6. [domain event] → report.generated

System Reply:
  response_text: "已生成本周投资报告（总评分 82/100）："
  card_data: {
    card_type: "report_generated",
    title: "本周投资报告",
    data: {
      report_id: "rpt-xxx",
      report_type: "weekly",
      period: "2026-03-14 ~ 2026-03-20",
      metrics: { overall_score: 82, discipline_score: 85, performance_score: 79 },
      summary: "本周整体表现稳健...",
      performance: { portfolio_return: "+2.7%", benchmark: "+1.8%", alpha: "+0.9%" },
      top_performers: ["VOO (+3.2%)", "QQQ (+2.8%)"],
      recommendations: ["考虑增加防御性配置", "关注下周 FOMC 会议"],
    }
  }
  suggested_actions: [
    { action_type: "view_report", label: "查看完整报告", report_id: "rpt-xxx" },
    { action_type: "navigate", label: "导出 PDF", href: "/reports" },
  ]
```

### 2.2 Happy Path: View Recent Reports

```
User: "我的报告列表" / "最近的报告"

System Internal:
  1. [chat.respond] → intent: { category: "command", target_module: "report" }
  2. [report.setup] → { intent_subtype: "view", report_type: null, period: null }
  3. [reportRepo.findByUserId] → recent 5 reports

System Reply:
  response_text: "您最近有 3 份报告："
  card_data: {
    card_type: "report_list",
    title: "最近报告",
    data: {
      reports: [
        { id: "rpt-003", type: "weekly", period: "3/14-3/20", score: 82, status: "ready" },
        { id: "rpt-002", type: "monthly", period: "Feb 2026", score: 88, status: "ready" },
        { id: "rpt-001", type: "strategy_review", period: "Q1 2026", score: 75, status: "ready" },
      ]
    }
  }
  suggested_actions: [
    { action_type: "navigate", label: "查看所有报告", href: "/reports" },
  ]
```

### 2.3 Happy Path: Compare Two Reports

```
User: "对比一下这周和上周的报告"

System Internal:
  1. [chat.respond] → intent: { category: "command", target_module: "report" }
  2. [report.setup] → { intent_subtype: "compare", compare_with: "last_week" }
  3. [find two most recent weekly reports]
  4. [build comparison data]

System Reply:
  response_text: "本周 vs 上周报告对比："
  card_data: {
    card_type: "report_comparison",
    title: "周度对比",
    data: {
      current: { period: "3/14-3/20", score: 82, return: "+2.7%" },
      previous: { period: "3/7-3/13", score: 78, return: "+1.2%" },
      delta: { score: +4, return: "+1.5pp" },
      highlights: ["纪律性提升 +8", "收益率显著改善"],
    }
  }
```

### 2.4 Error Paths

| Scenario | Trigger | System Response |
|----------|---------|-----------------|
| No portfolio data | User has no portfolios connected | "您还没有关联投资组合，无法生成报告。" + navigate to portfolio |
| No strategy | User has no active strategies | "建议先创建投资策略，报告将基于策略表现分析。" |
| AI generation failure | Orchestrator timeout/error | "报告生成失败，请稍后再试。" + retry action |
| Rate limit | Too many AI calls | Rate limit message + cooldown timer |
| No reports to compare | Less than 2 reports exist | "您需要至少 2 份报告才能进行对比。" |

### 2.5 Edge Cases

| Case | Input Example | Expected Behavior |
|------|---------------|-------------------|
| Ambiguous "report" | "报告一下市场情况" | NOT a report command — "报告" used as verb, routes to market analysis |
| Specific period | "生成3月份的报告" | Extract month → period_start/end = March 2026 |
| Strategy-specific | "VOO 策略的报告" | Filter by strategy name before generating |
| Already generated | "重新生成本周报告" | Generate new report (new version), don't return cached |
| Tax report | "生成税务报告" | report_type: "tax", needs realized gains data |

---

## 3. Data Flow

### 3.1 Full Pipeline Diagram

```
[User Input: "帮我生成本周投资报告"]
    │
    ▼
[Intent Detection] ── chat-intents.ts (frontend keyword pre-check)
    │ intent: 'generate-report'
    ▼
[AI Processing] ── PromptSpec: chat.respond
    │ intent: { category: "command", target_module: "report", confidence: 0.9 }
    ▼
[Command Router] ── routes.ts (line ~190)
    │ dispatches to report handler
    ▼
[Report Handler] ── report-handler.ts
    │
    ├──→ [AI Sub-Intent Classification] ── PromptSpec: report.setup (NEW)
    │       │ { intent_subtype, report_type, period, strategy_filter, compare_with }
    │       ▼
    ├──→ [Context Gathering]
    │       ├── portfolioRepo.findByUserId() → positions
    │       ├── strategyRepo.findActiveByUserId() → strategies
    │       ├── dailyTaskRepo.countByDateRangeAndUser() → task stats
    │       └── (market data from demo/cache)
    │       ▼
    ├──→ [AI Report Generation] ── PromptSpec: report.generate (EXISTING)
    │       │ { summary, performance_analysis, task_analysis, market_context,
    │       │   recommendations, metrics }
    │       ▼
    ├──→ [DB Persistence]
    │       ├── reportRepo.create() → report record
    │       └── reportRepo.markReady()
    │       ▼
    ├──→ [Domain Event] ── safePublish('report.generated')
    │       ▼
    └──→ [Response Assembly]
            │ card_data: { card_type: "report_generated", ... }
            ▼
        [Card Rendering] ── chat-cards.ts (report_generated, report_list, report_comparison)
            │ Score circle, metrics grid, sections accordion
            ▼
        [Action Binding] ── chat.astro
            │ view_report, export_pdf, compare_reports
            ▼
        [User Sees Result]
```

### 3.2 Data Contracts Between Layers

| From → To | Data Shape | Key Fields |
|-----------|-----------|------------|
| chat.respond → Router | `{ category: "command", target_module: "report" }` | Routes to report handler |
| Router → Handler | `(request, reply, message, output, container)` | Standard handler signature |
| Handler → report.setup AI | `{ user_message, recent_reports, active_strategies }` | Context for classification |
| report.setup AI → Handler | `{ intent_subtype, report_type, period, strategy_filter, compare_with }` | Zod-validated |
| Handler → report.generate AI | `{ portfolio, strategy, period, market, task_stats }` | Enriched context |
| report.generate AI → Handler | `ReportGenerateResponse` | Schema-validated (existing) |
| Handler → Frontend | `{ response_text, card_data, suggested_actions }` | Standard envelope |

### 3.3 Token Budget

| Scenario | Call Chain | ~Input | ~Output | ~Total |
|----------|-----------|--------|---------|--------|
| Generate report | emotion → respond → setup → generate | 3500 | 4500 | 8000 |
| View reports | emotion → respond → setup → (DB only) | 2000 | 300 | 2300 |
| Compare reports | emotion → respond → setup → (DB only) | 2500 | 400 | 2900 |

---

## 4. PromptSpec Design

### 4.1 New PromptSpec: `report.setup`

```
Purpose: Classify report sub-intent and extract parameters from user message
Model: claude-sonnet-4-6-20250514
Temperature: 0.1 (classification task → low creativity)
Max Tokens: 512

System Prompt Key Sections:
1. Role: "IntelliInvest's report management assistant"
2. Sub-Intent Classification:
   - "generate": Keywords: 生成报告, 创建报告, 做报告, generate report, create report
   - "view": Keywords: 查看报告, 报告列表, 最近的报告, my reports, recent reports
   - "compare": Keywords: 对比, 比较, vs, 上周对比, compare
3. Parameter Extraction:
   - report_type: daily | weekly | monthly | strategy_review
   - period: this_week | last_week | this_month | last_month | custom
   - period_start: YYYY-MM-DD | null
   - period_end: YYYY-MM-DD | null
   - strategy_filter: strategy name | null
   - compare_with: last_week | last_month | null
4. Prompt Injection Defense: <user_input> tags

Input Variables:
| Variable | Source |
|----------|--------|
| {{user_message}} | Request body |
| {{recent_reports}} | reportRepo.findByUserId (last 5) |
| {{active_strategies}} | strategyRepo.findActiveByUserId |

Output Schema: ai/report-setup-response.schema.json (NEW)
```

### 4.2 Modified: `chat.respond`

Add Report Command Detection block to system_prompt (after Task Management block):

```
## Command Detection (Report Management)

When the user wants to GENERATE, VIEW, or COMPARE investment reports:
  "intent": { "category": "command", "target_module": "report", "target_command": null, "confidence": 0.9 }

Trigger keywords (Chinese — Generate): "生成报告", "做一份报告", "投资报告", "周报", "月报", "业绩报告"
Trigger keywords (English — Generate): "generate report", "create report", "weekly report", "performance report"
Trigger keywords (Chinese — View): "查看报告", "报告列表", "最近的报告", "我的报告"
Trigger keywords (English — View): "my reports", "report list", "recent reports", "show reports"
Trigger keywords (Chinese — Compare): "对比报告", "上周对比", "这周和上周比较"
Trigger keywords (English — Compare): "compare reports", "vs last week"

DO NOT trigger for: "报告一下市场情况" (report as verb = query, not command)
```

---

## 5. Action & Event Design

### 5.1 User Actions (Frontend)

| Action | Trigger | API Call | Success | Error |
|--------|---------|----------|---------|-------|
| View Full Report | `data-action-type="view_report"` | Navigate to `/reports?id={report_id}` | Page navigation | N/A |
| Export PDF | `data-action-type="export_report"` | `GET /v3/reports/:id/export` (future) | Download starts | Toast |
| Compare Reports | `data-action-type="compare_reports"` | Send chat message via `__sendMessage()` | Chat reply | Toast |
| Regenerate | `data-action-type="regenerate_report"` | Send chat message | New report generated | Toast |

### 5.2 Domain Events

| Event | Published By | Payload |
|-------|-------------|---------|
| `report.generated` | report-handler.ts | `{ report_id, report_type, source: 'chat', strategy_id? }` |

### 5.3 New Card Types

| Card Type | When Used | Key Data |
|-----------|-----------|----------|
| `report_generated` | After AI generates report | metrics, summary, performance, recommendations |
| `report_list` | User asks to view reports | Array of report summaries |
| `report_comparison` | User compares two reports | current vs previous, deltas, highlights |

---

## 6. New Constants (packages/config)

```typescript
export const REPORT_SETUP_TIMEOUT_MS = 8_000;
export const REPORT_GENERATE_TIMEOUT_MS = 30_000;  // 8192 tokens → needs more time
export const REPORT_RECENT_LIMIT = 5;
export const REPORT_SUMMARY_MAX_LENGTH = 500;
export const REPORT_COMPARISON_MAX_ITEMS = 2;
```

---

## 7. Open Questions

| # | Question | Impact | Default If Unanswered |
|---|----------|--------|----------------------|
| 1 | Should report generation be async (job queue) or sync? | UX: loading spinner vs "generating..." card | Sync with timeout guard (30s) |
| 2 | Should we store AI-generated content in reports table? | DB schema change (add `content` column) | Store as JSON in new column |
| 3 | Should "tax report" be a sub-type? Needs realized gains API | Scope creep risk | Exclude from FEAT-10, add in FEAT-11 |
| 4 | PDF export — in scope or later? | Frontend complexity | Later (FEAT-11), just show "coming soon" |
