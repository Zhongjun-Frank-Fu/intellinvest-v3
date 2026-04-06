# Frontend Configuration & UX Flow Optimization Analysis

> **Date**: 2026-03-12
> **Scope**: M-01 (Web Experience) + CC-06/07/08 (Lifecycle Flows) + CC-04 (Sync Protocols)
> **Objective**: Identify frontend configuration gaps and user interaction flow optimization opportunities

---

## Executive Summary

Analyzed 6 core documents covering the frontend architecture and 4 key user interaction flows. Identified **22 optimization items** across 5 categories:

| Category | Items | Severity |
|----------|-------|----------|
| A. Critical UX Gaps (functional holes) | 5 | High |
| B. Real-time & Notification Gaps | 4 | High |
| C. Multi-step Flow UX Gaps | 5 | Medium |
| D. Missing UI Patterns & Specs | 5 | Medium |
| E. Configuration & Performance Issues | 3 | Low-Medium |

---

## A. Critical UX Gaps

### UX-01: Client Timeout vs Long-running AI Generation Mismatch

**Location**: CC-04 `1.2` vs CC-07 `10` vs M-01 `14.3`

**Problem**: CC-04 defines client HTTP timeout as **15s default**. However:
- Report generation (CC-07): end-to-end **< 30s**
- Strategy generation (CC-05): **< 15s** (borderline)
- Tactic + Task generation (CC-06): sequential AI calls, combined **20-30s**

A synchronous HTTP request from the client will timeout before report generation completes. M-01 `14.3` describes streaming UI for AI generation, but CC-07 does **not** define any streaming or async pattern for report generation.

**Recommendation**: Add to CC-07 and M-01:
```
Report generation must use one of:
  (a) SSE streaming (consistent with Chat/Strategy streaming)
  (b) Async pattern: POST returns job_id → client polls status → fetch result

Recommended: Option (b) for reports (not naturally streamable)
  POST /api/reports/generate → { report_id, status: "generating" }
  GET  /api/reports/{id}/status → { status: "generating" | "ready" | "failed", progress? }
  GET  /api/reports/{id} → full report (when ready)
```

Also: CC-04 `1.2` should add a note that AI generation endpoints use SSE or async patterns, not bounded by the 15s default.

---

### UX-02: No Global Notification Mechanism for Time-sensitive Approvals

**Location**: M-01 `6.2` + CC-08 `4.1`

**Problem**: `ApprovalBanner` island exists **only on Dashboard**. ExecutionIntents expire in **24 hours** (CC-08 `3.3`). If a user is on `/strategy`, `/tasks`, `/reports`, or `/community`, they will miss new approval notifications entirely.

Current definition:
- `ApprovalBanner`: Dashboard only, CSR (event-driven)
- `approval.new` frontend event: triggers ApprovalBanner display

But there's no mechanism to show approval notifications on non-Dashboard pages.

**Recommendation**: Add a **global NotificationBadge island** or extend SmartDock:
```
Option A: Extend SmartDock (already global floating panel)
  SmartDock currently shows TodayChecklist.
  Add a "Pending Approvals" section or badge counter.
  When approval.new fires → badge appears on SmartDock.

Option B: Add NotificationCenter island (global)
  New island: NotificationCenter (bell icon, top-right)
  Shows: pending approvals, report ready, conflict alerts
  Persistent across all authenticated pages.
```

Recommendation: **Option A** (reuse SmartDock) for M1, evolve to Option B for M3.

---

### UX-03: Onboarding Flow UX Undefined

**Location**: M-02 `6.1` (completeOnboarding) + M-01 `5` (UserProfile → Settings, Onboarding)

**Problem**: M-02 defines `completeOnboarding` command and `OnboardingState` read model. M-01 lists "Onboarding" under Settings page data source. But **no document** defines:
- What onboarding steps exist
- The order and UI of each step
- Which data is collected (risk_tolerance, investment_horizon, budget, experience_level)
- Whether onboarding is blocking (must complete before Dashboard access)
- First-time empty state → onboarding transition

For an investment platform, onboarding directly impacts strategy generation quality (CC-06 Phase 1 uses UserProfile + risk_tolerance as AI context).

**Recommendation**: Define onboarding flow, either in M-01 or as a new section in M-02:
```
Onboarding Steps (suggested):
  Step 1: Welcome + value proposition (static)
  Step 2: Investment experience level (beginner/intermediate/expert)
  Step 3: Risk tolerance assessment (conservative/moderate/aggressive)
  Step 4: Investment horizon + monthly budget
  Step 5: (Optional) Connect broker account
  Step 6: Create first goal → auto-generate strategy

Blocking: Yes — redirect to /onboarding if onboarding_status != completed
Exception: /settings always accessible
```

---

### UX-04: Cross-strategy Conflict Resolution UI Undefined

**Location**: CC-06 `5.3` + M-01 (missing)

**Problem**: CC-06 defines 4 types of daily task conflicts (direction, duplicate, quantity, budget). When conflicts are detected, the system emits `daily-task.conflict.detected` and "标记冲突任务，通知用户手动解决". But:
- No UI pattern defined for conflict resolution
- No island defined in M-01 for conflict display
- SmartDock shows TodayChecklist but no conflict handling UI
- User needs to understand conflicts and make decisions — this is a critical interaction

**Recommendation**: Add conflict resolution UI spec to M-01:
```
Conflict Resolution UI:
  Location: SmartDock (inline with TodayChecklist) + Task Tracker page

  Display:
    ⚠️ Conflict Badge on affected tasks
    Expandable conflict detail panel:
      - Source strategy A says: Buy SPY x 10
      - Source strategy B says: Sell SPY x 5
      - Options: [Keep A] [Keep B] [Skip Both] [Custom]

  Behavior:
    - Conflicted tasks shown with yellow border + warning icon
    - Cannot execute conflicted tasks until resolved
    - Resolution creates audit trail
    - Budget warnings shown as non-blocking yellow banner
```

---

### UX-05: Strategy-to-Task Generation Multi-step UX Gap

**Location**: CC-06 Phases 1-4 + M-01 `14.3`

**Problem**: After user activates a strategy, the system runs **3 sequential AI generation steps**:
1. Strategy Generation: ~15s
2. Tactic Generation: ~10s
3. Task Generation: ~8s

Total: **up to 33s** of waiting. M-01 `14.3` shows a streaming UI mockup for "strategy generation" but doesn't cover the full 3-step chain. The user could see strategy generated, then be confused about what's happening during tactic/task generation.

**Recommendation**: Define a **multi-step generation progress UI**:
```
Generation Pipeline Progress UI:
  ┌────────────────────────────────────────┐
  │  Setting up your investment plan...     │
  │                                         │
  │  ✅ Strategy generated                  │ ← Step 1 complete
  │  🔄 Creating action tactics...          │ ← Step 2 in progress
  │  ⏳ Building daily tasks                │ ← Step 3 pending
  │                                         │
  │  ████████████████░░░░░░  70%            │
  │  You can review the strategy while      │
  │  we finish setting up tasks.            │
  │  [View Strategy Draft]                  │ ← Non-blocking CTA
  └────────────────────────────────────────┘

Key behaviors:
  - User can view/edit strategy while tactics/tasks generate in background
  - Each step completion triggers a toast notification
  - If Step 2 or 3 fails, strategy remains usable — fallback tactics/tasks generated later
```

---

## B. Real-time & Notification Gaps

### UX-06: Unified Real-time Update Strategy Undefined

**Location**: M-01 `15` (Open Question) + various islands

**Problem**: M-01 has an open question: "是否使用 SSE 还是 polling 接收实时更新？— 建议 Chat 用 SSE，其他用 polling". But the actual decisions are inconsistent across islands:

| Island | Current Spec | Needs Real-time? | Latency Requirement |
|--------|-------------|-------------------|---------------------|
| ChatPanel | SSE (streaming) | Yes | Immediate |
| ApprovalBanner | "event-driven" (undefined) | Yes | < 30s |
| MarketTicker | "polling" | Yes | 30-60s |
| PortfolioChart | SWR (30s dedup) | Nice-to-have | 30-60s |
| SmartDock | SWR? (undefined) | Yes (conflicts) | < 60s |
| TaskCalendar | undefined | Nice-to-have | Minutes |

**Recommendation**: Close this open question with a concrete decision:
```
Real-time strategy:
  Tier 1 (SSE): Chat streaming, AI generation progress
    → Dedicated SSE endpoint per use case

  Tier 2 (Short polling, 15-30s): ApprovalBanner, SmartDock
    → SWR with revalidateInterval: 15_000
    → Immediate revalidate on user action (approve/reject/complete)

  Tier 3 (Standard SWR, 30-60s): MarketTicker, PortfolioChart
    → SWR with dedupingInterval: 30_000

  Tier 4 (On-demand): TaskCalendar, StrategyEditor, Reports
    → SWR with revalidateOnFocus: true only

  Future (M5+): WebSocket for Tier 2 when scale demands
```

---

### UX-07: Approval Notification Delivery Chain Incomplete

**Location**: CC-08 `4.1` + M-01 `6.3`

**Problem**: When AI proposes a trade (CC-08 Phase 1), the only delivery mechanism is:
1. `execution.intent.proposed` event fires
2. Client eventually polls/detects via `approval.new` frontend event
3. ApprovalBanner shows on Dashboard

Missing:
- **No push notification** (browser notification API)
- **No email notification** for time-sensitive approvals
- **No deep link** from notification to approval action
- **No sound/vibration** for mobile

For a financial app where approvals expire in 24h, missed approvals = missed trades.

**Recommendation**: Add to CC-08 Phase 2:
```
Notification delivery chain:
  1. In-app: ApprovalBanner + SmartDock badge (immediate via polling)
  2. Browser push: requestPermission on first approval → push on subsequent
  3. Email: If user hasn't acted within 2h → send reminder email via Connector Hub
  4. Deep link: /dashboard?approve={intent_id} → auto-scroll to approval card
```

---

### UX-08: Report Ready Notification UX Not Defined

**Location**: CC-07 Phase 5 + M-01

**Problem**: CC-07 Phase 5 says:
- Web App: show "report ready" prompt on Dashboard
- (Optional) Connector Hub: send email

But M-01 has no island or component for report notifications. Users who request a report (30s generation) need feedback:
1. During generation: progress indicator
2. On completion: clear notification to view report
3. If they navigate away: notification when they return

**Recommendation**: Add to M-01:
```
Report generation UX flow:
  1. User clicks "Generate Report" → inline loading state (see UX-01 for async pattern)
  2. If user stays on /reports: show progress → auto-display when ready
  3. If user navigates away: toast notification "Your weekly report is ready" + [View] CTA
  4. Global: NotificationCenter/SmartDock badge for unread reports
```

---

### UX-09: Market Data Staleness Indicator Missing

**Location**: M-01 `6.2` (MarketTicker: polling) + CC-04 `7.2`

**Problem**: MarketTicker uses polling. If market data API is degraded (CC-03 `market.data-source.unhealthy`), the user sees stale prices with no indication. For investment decisions (especially approvals), stale market data is dangerous.

**Recommendation**: Add staleness indicator:
```
MarketTicker enhancement:
  - Show "Last updated: X min ago" timestamp
  - If data > 5min old: yellow "Delayed" badge
  - If data > 15min old: red "Stale" badge + warning on approval page
  - If market.data-source.unhealthy: show "Market data unavailable" banner

ApprovalBanner enhancement:
  - Show current price with "as of HH:MM" timestamp
  - If price data stale: "⚠️ Price may not reflect current market"
```

---

## C. Multi-step Flow UX Gaps

### UX-10: Strategy Revision Feedback Loop UX

**Location**: CC-06 `2.3` + M-01 `6.2` (StrategyEditor)

**Problem**: CC-06 defines `reviseStrategy` which calls AI to create a new version. But M-01's `StrategyEditor` island is described as "CSR (form)" with no detail on:
- How revision requests are composed (free-text? structured?)
- How old vs new version are compared (diff view?)
- Whether revision is inline or opens a new view

**Recommendation**: Spec the revision UX:
```
Strategy Revision UX:
  1. User clicks "Revise" on current strategy
  2. Slide-out panel or modal:
     - Current strategy summary (read-only)
     - "What would you like to change?" free-text input
     - Optional: checkboxes for common adjustments
       [ ] Increase risk tolerance
       [ ] Shift to more conservative
       [ ] Focus on specific sector
       [ ] Adjust for current market conditions
  3. Submit → streaming AI generation (10-15s)
  4. Side-by-side diff view: Old version | New version
     - Changed sections highlighted
     - Key metric deltas shown (allocation %, risk level)
  5. Actions: [Accept New Version] [Keep Current] [Revise Again]
```

---

### UX-11: Approval Decision Context Insufficient

**Location**: CC-08 `4.1`

**Problem**: CC-08 lists approval display information but some critical decision-support data is missing:
- No historical price chart for the symbol
- No portfolio impact preview (what will allocation look like after trade?)
- No comparison to original task recommendation vs current market
- No risk indicator beyond the static rationale text

For a Human-in-the-Loop approval of real money trades, the user needs rich decision context.

**Recommendation**: Enhance approval card spec in CC-08 `4.1`:
```
Enhanced approval display:
  Current (CC-08 4.1):
    ✓ symbol + quantity + intent_type
    ✓ current price + estimated total
    ✓ rationale
    ✓ related DailyTask
    ✓ current holdings
    ✓ expiry countdown

  Add:
    + Mini price chart (5-day sparkline for the symbol)
    + Portfolio impact preview:
      "After this trade: SPY will be 25% of portfolio (currently 20%)"
    + Risk indicator badge: "Within policy limits ✅" or "Near concentration limit ⚠️"
    + Quick reject reasons (dropdown: "Price too high", "Want to wait", "Changed mind", "Other")
```

---

### UX-12: Task Execution → Approval Flow Transition UX

**Location**: CC-06 `6.1` + CC-08

**Problem**: When a user completes a trade-related DailyTask, CC-06 shows the Task Module calls `proposeExecution` which enters CC-08 approval flow. But the UX transition is undefined:
- User is on SmartDock or /tasks page
- They click "Execute" on a buy-SPY task
- System proposes execution → returns ExecutionIntent
- Now user needs to approve... but approval UI is on Dashboard?

**Recommendation**: Define inline task-to-approval transition:
```
Task execution flow UX:
  1. User on SmartDock/TaskTracker sees: "Buy SPY x 10"
  2. User clicks [Execute] → confirmation dialog:
     "This will create a trade order for review. Continue?"
  3. On confirm → proposeExecution API call
  4. If success:
     - Task status → "awaiting_approval"
     - Inline approval card appears (same context as CC-08 4.1)
     - User can approve/reject immediately without navigating
  5. If user doesn't approve immediately:
     - Task shows "Pending your approval" badge
     - ApprovalBanner picks it up on Dashboard
```

---

### UX-13: Report Content Navigation UX

**Location**: CC-07 `5.2` (ReportContent structure)

**Problem**: CC-07 defines rich report output with 5 sections (summary, performance, tasks, market, recommendations) + 3 metrics. But M-01 has no report-specific UI components. A financial report needs careful content design:
- Section navigation (long content)
- Expandable/collapsible sections
- Score/metric visualizations
- Print/export capability

**Recommendation**: Add Report UI spec to M-01:
```
Report Viewer components:
  ReportHeader: type badge + period + overall score gauge
  ReportNav: sticky sidebar with section links
  ReportSection: collapsible card per section
  MetricCard: circular gauge for each score (0-100)
  RecommendationList: actionable recommendation with [Apply] buttons
  ReportActions: [Regenerate] [Export PDF] [Share] (M3+)

  AI-generated badge: visible if ai_generated = true
  Degraded badge: visible if fallback report
```

---

### UX-14: Chat → Action Integration UX

**Location**: CC-06 `6.2` + M-01 `6.2` (ChatPanel)

**Problem**: CC-06 shows users can modify daily tasks via Chat ("帮我把今天的 SPY 任务改成买 10 股"). But M-01's ChatPanel is described generically as "CSR (streaming)" with data source "AI Orchestration (via API)". No spec for:
- How chat actions are confirmed before execution
- How chat responses with actionable items are rendered
- Whether chat can directly trigger approval flow
- Action confirmation UX within chat

**Recommendation**: Define Chat action patterns:
```
Chat action patterns:
  1. Information query → plain text response (no action needed)

  2. Task modification → confirmation card:
     AI: "I'll update your SPY task to buy 10 shares."
     [Confirm Change] [Cancel]
     → On confirm: patchDailyPlan API call
     → Show: "✅ Task updated" inline

  3. Trade suggestion → proposal card:
     AI: "Based on current market, I suggest buying 10 shares of QQQ."
     [Create Trade Order] [Not now]
     → On "Create": proposeExecution → inline approval card

  4. Strategy query → rich card with action buttons:
     AI: "Your current strategy is 60% equities..."
     [Revise Strategy] [View Details]
```

---

## D. Missing UI Patterns & Specs

### UX-15: Form Validation Pattern Not Specified

**Location**: M-01 `13.1` (Validation Error: 422 → field-level) + M-01 `13.3`

**Problem**: M-01 mentions 422 → "字段级红色提示" and `ValidationError(body.error.details)` but no form validation component spec:
- No inline validation (before submit) pattern
- No async validation pattern (e.g., email uniqueness check)
- No multi-step form validation (onboarding has multiple steps)
- No financial input validation (amount precision, symbol format)

**Recommendation**: Add form validation spec:
```
Form validation patterns:
  1. Inline sync validation:
     - Required fields: show error on blur if empty
     - Format validation: email, decimal, symbol format
     - Range validation: quantity > 0, budget > 0

  2. Server validation (422 response):
     - Map error.details fields to form field names
     - Show red border + error message below field
     - Scroll to first error field

  3. Financial input specifics:
     - Currency: display formatted, store as decimal string
     - Quantity: integer input with min/max bounds
     - Symbol: uppercase auto-format + existence check (debounced)

  4. Multi-step form:
     - Validate current step before allowing next
     - Show step completion indicators
     - Allow back-navigation without losing data
```

---

### UX-16: Mobile-specific Interaction Patterns Missing

**Location**: M-01 `11` (responsive: 375px+)

**Problem**: M-01 declares mobile support (375px+) but no mobile-specific interaction patterns:
- SmartDock as "floating panel" — how does this work on mobile?
- ApprovalBanner on mobile — swipe to approve?
- Chart interactions on touch screens
- Task completion gestures

Financial apps on mobile need careful touch interaction design.

**Recommendation**: Add mobile interaction notes:
```
Mobile adaptations:
  SmartDock:
    - Desktop: floating bottom-right panel
    - Mobile: bottom sheet (swipe up to expand, swipe down to minimize)
    - Badge counter visible when minimized

  ApprovalBanner:
    - Desktop: inline card on Dashboard
    - Mobile: full-width card, large touch targets for [Approve]/[Reject]
    - Swipe actions: right = approve, left = reject (with confirmation)

  Charts:
    - Pinch-to-zoom on PortfolioChart
    - Horizontal scroll for time range
    - Long-press for data point details (no hover on mobile)

  Tasks:
    - Swipe-to-complete gesture on SmartDock tasks
    - Pull-to-refresh on task list
```

---

### UX-17: Navigation Structure & Breadcrumbs Not Defined

**Location**: M-01 `6.1`

**Problem**: 10 pages with nested routes (/strategy/*, /tasks/*, /portfolio/*, etc.) but no navigation structure spec:
- No sidebar/navbar definition
- No breadcrumb pattern for deep pages (/strategy/123/version/5)
- No back-navigation behavior
- No page transition patterns

**Recommendation**: Add navigation spec:
```
Navigation structure:
  Desktop:
    Left sidebar (collapsible):
      - Dashboard (home icon)
      - Strategy (compass icon)
      - Tasks (checklist icon)
      - Portfolio (wallet icon)
      - Reports (chart icon)
      - Community (people icon)
      - Settings (gear icon, bottom)

    Breadcrumb bar (below header):
      Dashboard > Strategy > "Growth Strategy" > Version 3

  Mobile:
    Bottom tab bar (5 tabs):
      Dashboard | Tasks | Portfolio | Strategy | More

    "More" menu: Reports, Community, Settings

  Page transitions:
    - Astro View Transitions API for smooth navigation
    - Preserve scroll position on back
    - Loading indicator (NProgress) during SSR navigation
```

---

### UX-18: Dark Mode Not Addressed

**Location**: M-01 (not mentioned)

**Problem**: For a financial/investment app used during market hours (often with multiple monitors, sometimes in dim lighting), dark mode is a high-demand feature. M-01 mentions "theme" in global UI state but has no dark mode spec.

**Recommendation**: Add dark mode as open question with suggested approach:
```
Dark mode strategy:
  M1: Not implemented, but design system should use CSS variables from day one
  M2: Implement toggle in Settings, persist in UserProfile.theme_preference

  Implementation:
    - CSS custom properties for all colors (packages/ui)
    - Tailwind dark: variant
    - System preference detection: prefers-color-scheme
    - Toggle: System | Light | Dark
    - Charts: separate dark palette
```

---

### UX-19: Empty State Actions Not Connected to Flows

**Location**: M-01 `14.5`

**Problem**: Empty states have CTA buttons but no defined target flows:
- "开始创建你的第一个投资策略" → which page? /strategy/new? Or Chat?
- "连接你的券商账户开始跟踪" → Settings? Or inline?
- No progressive disclosure (what to do second after first strategy)

**Recommendation**: Connect empty states to onboarding/flow:
```
Empty state flow connections:
  No strategies → [Create Strategy]
    → opens guided wizard (Goal input → AI generate → review)
    → Alternative: "Or tell our AI advisor" → opens Chat

  No portfolio → [Connect Broker]
    → Settings > Connections (iframe or redirect)
    → Alternative: [Add Manually] → inline form

  No tasks → auto-populated when strategy active
    → If no strategy: "Tasks are generated from your strategy. Create one first."
    → [Create Strategy] link

  No reports → "Reports are generated automatically after your first week of activity."
    → Show: days until first report + what data is being collected
```

---

## E. Configuration & Performance Issues

### UX-20: SWR Configuration Not Standardized

**Location**: M-01 `12.4`

**Problem**: M-01 shows one SWR example with `dedupingInterval: 30_000` but doesn't standardize configurations across all data types. Different data has different freshness requirements (per CC-04 `7.2`).

**Recommendation**: Define SWR configuration matrix:
```typescript
// apps/web/src/lib/swr-config.ts
export const swrConfigs = {
  // Real-time data: aggressive refresh
  pendingApprovals: {
    refreshInterval: 15_000,
    dedupingInterval: 10_000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
  },

  todayChecklist: {
    refreshInterval: 30_000,
    dedupingInterval: 15_000,
    revalidateOnFocus: true,
  },

  // Market data: moderate refresh
  portfolioSummary: {
    refreshInterval: 60_000,
    dedupingInterval: 30_000,
    revalidateOnFocus: true,
  },

  marketSnapshot: {
    refreshInterval: 60_000,
    dedupingInterval: 30_000,
  },

  // Stable data: conservative refresh
  strategy: {
    dedupingInterval: 120_000,
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
  },

  // Immutable data: no refresh
  reportVersion: {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
  },
} as const;
```

---

### UX-21: SSR Timeout Strategy Needs Refinement

**Location**: M-01 `12.3`

**Problem**: All SSR pages use 3s per-request timeout (Reports uses 5s). But:
- Dashboard makes 5 parallel requests → worst case all timeout at 3s → still only 3s total (parallel). This is fine.
- But `Promise.allSettled` means even if 4/5 succeed in 100ms, we still wait 3s for the last one before rendering.
- No "fast path" optimization: render with available data, let slow requests complete client-side.

**Recommendation**: Add progressive SSR rendering strategy:
```
Progressive SSR strategy:
  Option A (Simple): Keep Promise.allSettled with timeouts (current)
    Pros: Simple, predictable
    Cons: Waits for slowest request

  Option B (Recommended for M2): Promise.race timeout wrapper
    const withTimeout = (promise, ms) =>
      Promise.race([promise, sleep(ms).then(() => null)]);

    // Render with whatever data arrives within 1.5s
    // Remaining data loads client-side via SWR
    const data = await Promise.all([
      withTimeout(api.portfolio.getSummary(user.id), 1500),
      withTimeout(api.tasks.getToday(user.id), 1500),
      ...
    ]);

    // SSR renders with available data + skeleton for missing
    // SWR hydration fills in the rest

  Benefit: Dashboard LCP improves from 3.5s → ~2.0s typical
```

---

### UX-22: State Management Library Decision Should Be Closed

**Location**: M-01 `15` (Open Question: "前端状态管理库？— 建议 Zustand")

**Problem**: This is listed as an open question but the architecture depends on it. SWR patterns, optimistic updates, SmartDock persistence, theme state, auth state — all need a defined state management approach.

**Recommendation**: Close this decision:
```
State management decision:
  Server state: SWR (react-query alternative also acceptable)
    - All API data managed via SWR hooks
    - Cache, revalidation, optimistic updates handled by SWR

  Client state: Zustand (lightweight, React-compatible)
    - Theme preference
    - Navigation state (sidebar open/closed)
    - Toast queue
    - SmartDock open/collapsed state
    - Optimistic update rollback queue

  Auth state: httpOnly cookie (server) + lightweight auth context (client)
    - No token in client memory
    - Auth context: { isAuthenticated, user_id, onboarding_status }

  Rationale for Zustand over alternatives:
    - Simpler than Redux (no boilerplate)
    - Better than Context for cross-island state (performance)
    - Works with Astro islands (standalone stores)
```

---

## Priority Matrix

| Priority | Items | Rationale | 状态 |
|----------|-------|-----------|------|
| **P0 (Must fix for M1)** | UX-01, UX-02, UX-06, UX-22 | Functional correctness / blocking architecture decisions | ✅ 全部已解决 |
| **P1 (Should fix for M1)** | UX-03, UX-04, UX-05, UX-12, UX-15 | Core UX flows need spec before implementation | ✅ 全部已解决 |
| **P2 (Fix for M2)** | UX-07, UX-08, UX-09, UX-10, UX-11, UX-13, UX-14, UX-20, UX-21 | Enhanced UX, performance optimization | ✅ 全部已解决 |
| **P3 (Plan for M3+)** | UX-16, UX-17, UX-18, UX-19 | Polish, mobile, dark mode | ✅ UX-17/UX-19 已解决；UX-16/UX-18 为 M3+ 计划 |

---

## 解决记录

### 已解决（22/22）

| Item | 解决位置 | 日期 |
|------|---------|------|
| UX-01 | CC-07 §2.4（Async Job + Polling 模式） | 2026-03-12 |
| UX-02 | M-01 §16（SmartDock 通知扩展） | 2026-03-12 |
| UX-03 | M-01 §17（Onboarding 6 步流程） | 2026-03-12 |
| UX-04 | M-01 §18（冲突解决 UI） | 2026-03-12 |
| UX-05 | M-01 §21（Multi-step Generation Progress） | 2026-03-12 |
| UX-06 | M-01 §19（Real-time 4-Tier 分层策略） | 2026-03-12 |
| UX-07 | CC-08 §11（Notification Delivery Chain） | 2026-03-12 |
| UX-08 | CC-07 §7 + M-01 §16.3（Report Ready 通知） | 2026-03-12 |
| UX-09 | M-01 §19.3（Market Staleness Indicator） | 2026-03-12 |
| UX-10 | M-01 §21.3（Strategy Revision UX） | 2026-03-12 |
| UX-11 | CC-08 §4.1（增强审批上下文：sparkline + 组合影响 + 风险 badge） | 2026-03-12 |
| UX-12 | CC-08 §12（Task-to-Approval Inline Transition） | 2026-03-12 |
| UX-13 | M-01 §22.3（Report Viewer Components） | 2026-03-12 |
| UX-14 | M-01 §22.2 + §25.5（Chat Action Patterns） | 2026-03-12 |
| UX-15 | M-01 §22.1（Form Validation Patterns） | 2026-03-12 |
| UX-16 | M-01 §11（移动端 375px+ 响应式声明）— M3+ 细化 | 2026-03-12 |
| UX-17 | M-01 §22.4（Navigation Structure） | 2026-03-12 |
| UX-18 | M-01 §20.3（Dark Mode CSS Variables 预留）— M2 实现 | 2026-03-12 |
| UX-19 | M-01 §29（空状态 CTA 交互定义） | 2026-03-13 |
| UX-20 | M-01 §19.2（SWR Configuration Matrix） | 2026-03-12 |
| UX-21 | M-01 §22.5（Progressive SSR Rendering） | 2026-03-12 |
| UX-22 | M-01 §20（State Management: SWR + Zustand） | 2026-03-12 |

### 后续业务逻辑优化（2026-03-13 补充）

| 优化项 | 解决位置 | 说明 |
|--------|---------|------|
| Onboarding 首策略自动激活 | CC-06 §2.6 + M-01 §17.3 | 新用户 Goal→Strategy 后自动激活，即时看到 DailyTask |
| 策略激活前冲突预检 | CC-06 §2.5 | 将冲突发现前移到激活前，支持主动预防 |
| Chat→页面上下文传递 | M-01 §27 | Context Query Parameter + Banner 实现跨入口上下文连贯 |
| 报告 Recommendation→Action 闭环 | CC-07 §11 + M-01 §28 | AI 建议附加可执行操作，闭合复盘→行动循环 |
| 空状态 CTA 目标路由 | M-01 §29 | 4 种空状态 CTA 连接到具体流程和页面 |

---

## DemoV1.1 前端实装记录（2026-03-17 更新）

> 以下为 DemoV1.1 静态 Demo 层面已完成的前端交互实装，对应上述 UX 分析中的可视化和交互改进。

### 已完成交互系统

| 系统 | 实现文件 | 说明 |
|------|---------|------|
| Toast 通知系统 | `islands/Toast.tsx` + `DemoV1Layout.astro` | 全局 `window.showToast()` API，支持 success/info/warning/error |
| 空状态组件 | `components/EmptyState.astro` | 统一空状态 pattern，Material icon + 标题 + 描述 + CTA |
| 移动端侧边栏 | `islands/SidebarToggle.tsx` + `DemoV1Layout.astro` | `hidden lg:flex` + 汉堡菜单 + 半透明遮罩 |
| 任务退出动画 | `islands/TaskTracker.tsx` | `exiting` state Set → 350ms opacity+translateX 退出 → 状态更新 |

### 已完成微交互

| 交互 | 文件 | 技术细节 |
|------|------|---------|
| Strategy 卡片 crossfade | `demov1.1-strategies.astro` | `opacity` + `pointer-events` 替换 `display:none`；`showEl()`/`hideEl()` helpers |
| Execution 卡片 crossfade | `demov1.1-conduct.astro` | 同上 pattern |
| Portfolio donut spin-in | `demov1.1-portfolio.astro` + `design-tokens-v2.css` | `@keyframes donut-spin` 800ms rotate+opacity |
| Market card hover lift | `demov1.1-market.astro` + `design-tokens-v2.css` | `.card-lift` → `translateY(-2px)` + `box-shadow` |
| Progress bar smooth | `TaskTracker.tsx` | `transition: width 600ms cubic-bezier(0.4, 0, 0.2, 1)` |

### Chat AI 图表模板系统（20 个模板）

**文件**: `pages/demov1.1-chat.astro`

**基础分析模板（8 个，原有）**:
- `generate-strategy` — 策略生成报告 + 资产配置环形图
- `portfolio-review` — 投资组合健康评估 + 评分仪表
- `rebalance` — 再平衡分析 + 交易表 + 税务影响
- `risk-analysis` — VaR/CVaR + 压力测试场景
- `market-analysis` — 市场情报简报 + 恐贪仪表
- `generate-report` — 绩效报告 + 归因分析
- `compliance-check` — 合规审计清单
- `generate-tasks` — AI 日常任务计划
- `strategy-refine` — 策略优化建议

**股票分析模板（5 个，2026-03-17 新增）**:
- `analyze-stock` — 深度分析：SVG sparkline + RSI/MACD/MA 信号 + 支撑/阻力位
- `analyze-news` — 新闻影响：多空新闻卡片 + 情绪仪表 + 组合影响
- `earnings-analysis` — 财报：季度营收柱状图 + EPS 惊喜偏差 + 基本面网格
- `sector-analysis` — 板块：4×2 色阶热力图 + 机构资金流向
- `momentum-scan` — 动量：5-股信号表 + 市场宽度仪表

**专业图表模板（6 个，2026-03-17 新增）**:
- `chart-candlestick` — K线图：10 根蜡烛 + 成交量柱 + 看涨吞没形态识别
- `chart-ohlc` — OHLC 柱状图：10 根 OHLC bars + 开高低收面板
- `chart-renko` — 砖型图：等高砖块阶梯 + 趋势/反转/砖块计数
- `chart-heikin-ashi` — 平均K线：平滑蜡烛 + 无下影线上升趋势 + 耗竭信号
- `chart-footprint` — 成交足迹图：价格层级买卖量分布 + POC/Delta/Net Flow
- `chart-kagi` — 卡吉图：粗(阳)/细(阴)线 + 肩(S)/腰(W)标记 + 反转信号

**关键词路由**: 中英文双语关键词检测，专业图表优先于通用 `chart` 关键词。

**建议提示按钮**: 11 个统一样式按钮覆盖所有模板类型。

### 按钮修复总览

所有 12 个 `demov1.1-*.astro` 页面的非功能按钮均已修复：
- 导航类按钮 → 正确的 `href` 链接
- 操作类按钮 → toast 反馈 或 状态变更动画
- Chat 发送 → 完整的消息发送逻辑 + AI 模板响应
- Settings → toggle 状态切换 + 保存反馈 + 确认弹窗

### 剩余工作

| 项目 | 优先级 | 说明 |
|------|--------|------|
| ARIA 标签补全 | P2 | `role="tablist"`, `aria-current="page"`, `aria-label` |
| Focus 管理 | P2 | 全局 `:focus-visible` 样式 |
| 语义化增强 | P2 | `role="progressbar"` + `aria-valuenow` |
| Token 冲突 | P2 | 清理 `global.css` 与 `design-tokens-v2.css` 重复变量 |
