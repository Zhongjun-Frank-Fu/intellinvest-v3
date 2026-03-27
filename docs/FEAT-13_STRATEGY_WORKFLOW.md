# FEAT-13: Strategy Page Optimization — Workflow Design

| Field | Value |
|-------|-------|
| Status | Draft |
| Date | 2026-03-21 |
| Author | AI Architect |
| Related | FEAT-11 (Goals CRUD), FEAT-12 (Goals Workflow), FEAT-7 (Chat→Strategy) |

---

## 1. Problem Analysis: Current Gap

### 1.1 Current State

```
strategies.astro                         strategies/[id].astro
┌─────────────────────────┐             ┌─────────────────────────┐
│ IS_NEW_USER?             │             │ getStaticPaths() from   │
│  → EmptyState "Set Goal" │             │ mockStrategies only     │
│                          │             │                         │
│ Strategy cards            │             │ Hardcoded metrics       │
│  → Expandable list        │             │ Hardcoded allocation    │
│  → Hardcoded metrics      │             │ No edit / delete / AI   │
│  → "Generate Strategy"    │  ───────▶  │ refine functionality    │
│     → links to /chat      │  navigate  │                         │
│                          │             │ Tactics from mockTactics │
│ Sidebar:                 │             │ No real CRUD            │
│  → Goals overview         │             └─────────────────────────┘
│  → AI Insights (static)   │
└─────────────────────────┘
```

### 1.2 What's Wrong — The 7 Gaps

| # | Gap | Impact |
|---|-----|--------|
| G1 | **No smart routing**: IS_NEW_USER binary — either all empty or all mock | Users with goals but no strategies see mock data, not their own |
| G2 | **No goal recommendation**: "Generate Strategy" dumps user into Chat with no context | User must mentally pick which goal to target |
| G3 | **No strategy library concept**: All strategies shown flat, no active/library distinction | Users can't distinguish "running strategies" from "saved for later" |
| G4 | **Detail page is SSG-only**: `getStaticPaths()` uses mockStrategies, no runtime data fetching | Cannot show real strategies |
| G5 | **No CRUD on detail page**: Edit, delete, refine buttons exist but do nothing | Dead UI elements erode trust |
| G6 | **No tactic management**: Generate button exists but isn't wired | Users can't create/edit/delete tactics |
| G7 | **No Chat↔Strategy bidirectional flow**: Strategy can be created from Chat, but Chat can't refine an existing strategy | Broken AI advisor loop |

### 1.3 Target State

```
strategies.astro (React Island)
┌────────────────────────────────────────────────────────────────────┐
│                                                                    │
│  ┌─ State Router ─────────────────────────────────────────────┐   │
│  │                                                             │   │
│  │  hasGoals=false?  ──▶  EmptyState → /goals                 │   │
│  │  hasGoals=true, hasStrategies=false?  ──▶  GoalRecommender │   │
│  │  hasGoals=true, hasStrategies=true?   ──▶  StrategyLibrary │   │
│  │                                                             │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                    │
│  ┌─ GoalRecommender ──────────────────────────────────────────┐   │
│  │  🎯 "Emergency Fund needs a strategy"                       │   │
│  │  [Generate for this Goal]  [Pick another goal ▾]            │   │
│  │                                                             │   │
│  │  Algorithm: prioritize newest goal without active strategy  │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                    │
│  ┌─ StrategyLibrary ──────────────────────────────────────────┐   │
│  │                                                             │   │
│  │  ACTIVE STRATEGIES (linked to goals, running)               │   │
│  │  ┌──────┐ ┌──────┐                                         │   │
│  │  │Strat1│ │Strat2│  → expandable cards                     │   │
│  │  └──────┘ └──────┘                                         │   │
│  │                                                             │   │
│  │  LIBRARY (draft / paused / unlinked)                        │   │
│  │  ┌──────┐ ┌──────┐ ┌──────┐                                │   │
│  │  │Strat3│ │Strat4│ │Strat5│  → compact cards               │   │
│  │  └──────┘ └──────┘ └──────┘                                │   │
│  │                                                             │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                    │
│  strategies/detail.astro (React Island)                            │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │  Strategy header + status + goal link                       │   │
│  │  Performance metrics (from API or demo)                     │   │
│  │  Tactics list (CRUD + AI generate)                          │   │
│  │  Quick Actions: Refine / Edit / Delete / Ask Chat           │   │
│  │  AI Advisor panel (inline refine or send to Chat)           │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                                                                    │
└────────────────────────────────────────────────────────────────────┘
```

---

## 2. UX Design Principles

### 2.1 The Lazy User Principle (Enhanced)

The "laziest user" principle means two things:

1. **Minimize steps to value** — The shortest path from "I want a strategy" to "I have a running strategy" should be ≤3 clicks
2. **Prevent meaningless operations** — Don't let users create strategies without goals, generate tactics without strategies, or activate empty strategies

### 2.2 Anti-Patterns to Prevent

| Anti-Pattern | Why It's Bad | Our Prevention |
|---|---|---|
| Strategy without a goal | Orphaned strategy has no purpose, clutters library | Goal association is **required** at creation |
| Empty active strategy | Active strategy with no tactics = promise with no plan | Block activation until ≥1 tactic exists |
| Duplicate active strategies per goal | Confusing: which one is "the one"? | Warn when activating if goal already has an active strategy |
| Editing while active | Mid-flight changes could cause inconsistency | Create new **version**, not in-place edit |
| Deleting active strategy | Destroys running investment plan without confirmation | Require deactivation first, then double-confirm |

### 2.3 State Machine

```
                    ┌─────────┐
         create ──▶ │  DRAFT  │ ◀── refine/edit (creates new version)
                    └────┬────┘
                         │ activate (requires ≥1 tactic)
                         ▼
                    ┌─────────┐
         resume ──▶ │  ACTIVE │ ◀── (only 1 active per goal recommended)
                    └────┬────┘
                         │ pause
                         ▼
                    ┌─────────┐
                    │ PAUSED  │
                    └────┬────┘
                         │ archive
                         ▼
                    ┌──────────┐
                    │ ARCHIVED │ (terminal — read-only)
                    └──────────┘
```

---

## 3. User Flows

### 3.1 Flow A: First-Time User (No Goals)

```
User navigates to /strategies
    │
    ▼
StrategyManager checks: goals.length === 0
    │
    ▼
┌─────────────────────────────────────────────────────┐
│                                                     │
│   🎯  AI strategies appear after you set a goal     │
│                                                     │
│   Once you have a goal, your AI advisor will        │
│   generate personalized investment strategies.      │
│                                                     │
│          [ Set Your First Goal → ]                  │
│                                                     │
└─────────────────────────────────────────────────────┘

Click → navigates to /goals
```

**Rationale**: No intermediate steps. User can't do anything useful without a goal. Don't show them an empty table — show them the ONE thing they need to do.

---

### 3.2 Flow B: Has Goals, No Strategies — Goal Recommender

```
User navigates to /strategies
    │
    ▼
StrategyManager checks: goals.length > 0, strategies.length === 0
    │
    ▼
Algorithm picks recommended goal:
  1. Find goals with status='active'
  2. Filter goals that have 0 active strategies
  3. Sort by created_at DESC (newest first)
  4. Pick first — this is the "neediest" goal
    │
    ▼
┌──────────────────────────────────────────────────────────────────┐
│                                                                  │
│  Investment Strategies                                           │
│  AI-generated strategies aligned with your goals                 │
│                                                          [+ New] │
│                                                                  │
│  ┌─ 🎯 RECOMMENDED GOAL ────────────────────────────────────┐   │
│  │                                                            │   │
│  │  Emergency Fund                              $30,000 goal  │   │
│  │  6 months of living expenses                 by Dec 2026   │   │
│  │  ⚠️ No strategy yet                                        │   │
│  │                                                            │   │
│  │  [ ✨ Generate Strategy for This Goal ]  [ Other Goals ▾ ] │   │
│  │                                                            │   │
│  └────────────────────────────────────────────────────────────┘   │
│                                                                  │
│  No strategies in library yet.                                   │
│  Generate your first strategy to get started.                    │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘

Click "Generate Strategy for This Goal"
    │
    ▼
┌── Strategy Generation Flow (inline, not Chat redirect) ──────────┐
│                                                                   │
│  Phase 1: Confirm parameters                                     │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  Goal: Emergency Fund ($30,000 by Dec 2026)              │    │
│  │                                                          │    │
│  │  Risk Tolerance:  [Conservative ▾]                       │    │
│  │  Market Context:  [Current conditions]  (optional)       │    │
│  │                                                          │    │
│  │  [ Cancel ]                      [ ✨ Generate ] │    │
│  └──────────────────────────────────────────────────────────┘    │
│                                                                   │
│  Phase 2: Generation progress                                     │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  ✨ Generating strategy...                                │    │
│  │  ████████████░░░░░░░░  60%                               │    │
│  │  ✓ Analyzing risk profile                                 │    │
│  │  ✓ Designing asset allocation                             │    │
│  │  ◉ Generating investment methodology...                   │    │
│  └──────────────────────────────────────────────────────────┘    │
│                                                                   │
│  Phase 3: Result                                                  │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  ✅ Strategy Generated!                                   │    │
│  │                                                          │    │
│  │  "Conservative Income"  v1  DRAFT                        │    │
│  │  ─────────────────────────────────────                   │    │
│  │  Methodology: Focus on dividend-paying blue chips...     │    │
│  │  Allocation: 60% Bonds, 25% US Equities, 15% Cash       │    │
│  │                                                          │    │
│  │  [ View Details ]  [ Generate Tactics ]  [ Activate ]    │    │
│  └──────────────────────────────────────────────────────────┘    │
│                                                                   │
└───────────────────────────────────────────────────────────────────┘

Click "Other Goals ▾"
    │
    ▼
Dropdown shows all active goals with strategy count:
  ✓ Retirement Fund        (2 strategies)
    Emergency Fund         (0 strategies)  ← recommended
    Education Fund         (0 strategies)
```

**Rationale**:
- Algorithm recommends the most "needy" goal — prevents user from having to think about which goal to pick
- "Other Goals" dropdown allows override without requiring a separate page
- Generation happens inline, not via Chat redirect — eliminates context switch
- Result shows immediate next actions — user never lands in a dead-end

---

### 3.3 Flow C: Has Strategies — Strategy Library

```
┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│  Investment Strategies                                    [+ New]    │
│  AI-generated strategies aligned with your goals                     │
│                                                                      │
│  ┌─ Stats Row ───────────────────────────────────────────────────┐  │
│  │  Total: 4    Active: 2    Draft: 1    Avg Version: v1.5       │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌─ 🎯 RECOMMENDED ─────────────────────────────────────────────┐  │
│  │  Education Fund has no strategy yet                            │  │
│  │  [ ✨ Generate Strategy ]                                      │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ACTIVE STRATEGIES                                                   │
│  ┌─ Growth & Dividend Blend ─────── v2  🟢 ACTIVE ──────────────┐  │
│  │  🎯 Retirement Fund  ·  +12.4% return  ·  1.84 Sharpe        │  │
│  │  [expanded: metrics, allocation, tags]                         │  │
│  │                                              [ → Details ]     │  │
│  └───────────────────────────────────────────────────────────────┘  │
│  ┌─ Conservative Income ─────────── v1  🟢 ACTIVE ──────────────┐  │
│  │  🎯 Emergency Fund  ·  +5.1% return  ·  2.10 Sharpe          │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  LIBRARY                                                             │
│  ┌─ Tech Innovation Focus ────── v1  🟡 DRAFT ──────────────────┐  │
│  │  🎯 Retirement Fund  ·  Not yet activated                     │  │
│  └───────────────────────────────────────────────────────────────┘  │
│  ┌─ Global Macro Allocation ──── v1  ⏸️ PAUSED ──────────────────┐  │
│  │  🎯 Retirement Fund  ·  Paused Feb 15                         │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  SIDEBAR:                                                            │
│   ├─ Goals Overview (with strategy counts)                           │
│   ├─ AI Insights (context-aware)                                     │
│   └─ AI Recommendation                                               │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

**Key design decisions**:
- **Recommended goal banner** persists as long as any goal lacks an active strategy — gentle nudge, not blocking
- **Active vs Library split** makes it immediately clear what's "running" vs "saved"
- **Active strategies are expandable** (existing pattern preserved) — Library strategies are compact
- First active strategy is auto-expanded (existing behavior)

---

### 3.4 Flow D: Create New Strategy (Manual Onboard)

```
Click [+ New] button
    │
    ▼
┌── Modal: New Strategy ───────────────────────────────────────────┐
│                                                                   │
│  Step 1: Select Goal                                              │
│                                                                   │
│  Which goal should this strategy serve?                           │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │  ○ Retirement Fund     $500k by 2045    2 strategies        │ │
│  │  ● Emergency Fund      $30k by 2026     0 strategies  ⭐   │ │
│  │  ○ Education Fund      $50k by 2030     0 strategies  ⭐   │ │
│  └─────────────────────────────────────────────────────────────┘ │
│  ⭐ = recommended (no active strategy)                           │
│                                                                   │
│  Step 2: Strategy Method                                          │
│                                                                   │
│  ┌────────────────┐  ┌────────────────┐                          │
│  │ ✨ AI Generate  │  │ ✍️ Manual       │                          │
│  │ Let AI design   │  │ Define your    │                          │
│  │ an optimal      │  │ own strategy   │                          │
│  │ strategy        │  │ from scratch   │                          │
│  │                 │  │                │                          │
│  │  [Select]       │  │  [Select]      │                          │
│  └────────────────┘  └────────────────┘                          │
│                                                                   │
│  If AI Generate → risk tolerance selector → [Generate]            │
│  If Manual → strategy name + description fields → [Create Draft]  │
│                                                                   │
│  [ Cancel ]                                                       │
│                                                                   │
└───────────────────────────────────────────────────────────────────┘
```

**Prevention logic**:
- Goal with MAX_STRATEGIES_PER_GOAL (10) reached → show count but disable selection with tooltip "Limit reached"
- Goal with status='abandoned' → hidden from list
- If only 1 active goal with no strategy → auto-select it, skip step 1

---

### 3.5 Flow E: Strategy Detail Page

Convert from SSG `[id].astro` to SSG+Island pattern (`detail.astro` + `StrategyDetail.tsx`), same architecture as GoalDetail.

```
/strategies/detail?id=strat-001
┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│  ← All Strategies  ›  Growth & Dividend Blend                        │
│                                                     [Ask AI] [Edit]  │
│                                                                      │
│  ┌─ Strategy Header ────────────────────────────────────────────┐   │
│  │                                                               │   │
│  │  Growth & Dividend Blend          🟢 ACTIVE   v2             │   │
│  │  Blended growth and dividend approach for long-term wealth    │   │
│  │                                                               │   │
│  │  🎯 Retirement Fund  ·  Moderate Risk  ·  Monthly Rebalance  │   │
│  │  Updated Mar 15  ·  Stop Loss -8%                             │   │
│  │                                                               │   │
│  │  [ Pause ]  [ Refine with AI ✨ ]  [ ··· More ]              │   │
│  │                                                               │   │
│  └───────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ┌─ Stats Row ───────────────────────────────────────────────────┐  │
│  │  Return    Sharpe    Max DD    Alpha                           │  │
│  │  +14.2%    1.38      -8.5%    +3.1%                           │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌─ Performance Chart ───────────────────────────────────────────┐  │
│  │  [1M] [3M] [6M] [1Y] [All]                                   │  │
│  │  ░░░████████████████████████░░░░░░░░                          │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌─ Methodology ─────────────────────────────────────────────────┐  │
│  │  Focus on large-cap dividend stocks combined with growth      │  │
│  │  equities to balance income and capital appreciation...       │  │
│  │                                                    [Edit ✏️]  │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌─ Tactics (3) ─────────────────────── [+ Generate ✨] ────────┐  │
│  │                                                               │   │
│  │  ┌─ Buy: Monthly DCA into VTI ─── 🟢 active ─────────────┐  │   │
│  │  │  Buy $2,000 of VTI on the 1st of each month             │  │   │
│  │  │  📅 Monthly  ·  🎯 VTI  ·  🤖 AI                       │  │   │
│  │  │                     [Edit] [Pause] [Refine ✨] [Delete]  │  │   │
│  │  └─────────────────────────────────────────────────────────┘  │   │
│  │                                                               │   │
│  │  ┌─ Monitor: Track bond yields ─── 🟢 active ────────────┐  │   │
│  │  │  Monitor 10Y Treasury yield for rebalance triggers      │  │   │
│  │  │  📅 Weekly  ·  🤖 AI                                    │  │   │
│  │  │                     [Edit] [Pause] [Refine ✨] [Delete]  │  │   │
│  │  └─────────────────────────────────────────────────────────┘  │   │
│  │                                                               │   │
│  │  ┌─ Rebalance: Quarterly portfolio rebalance ─── 🟢 ─────┐  │   │
│  │  │  Rebalance to target allocation every quarter           │  │   │
│  │  │  📅 Quarterly  ·  🤖 AI                                 │  │   │
│  │  │                     [Edit] [Pause] [Refine ✨] [Delete]  │  │   │
│  │  └─────────────────────────────────────────────────────────┘  │   │
│  │                                                               │   │
│  └───────────────────────────────────────────────────────────────┘   │
│                                                                      │
│  ┌─ Quick Actions ───────────────────────────────────────────────┐  │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │  │
│  │  │ Generate      │  │ Ask Chat     │  │ View Tasks   │        │  │
│  │  │ Tactics ✨    │  │ for Advice   │  │ →            │        │  │
│  │  └──────────────┘  └──────────────┘  └──────────────┘        │  │
│  └───────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  SIDEBAR:                                                            │
│   ├─ Asset Allocation breakdown                                      │
│   ├─ Linked Goal card                                                │
│   ├─ Version History (v1, v2...)                                     │
│   └─ AI Recommendation                                               │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

---

### 3.6 Flow F: Refine Strategy (Two Paths)

#### Path 1: Inline AI Refine (Quick)

```
Click [Refine with AI ✨]
    │
    ▼
┌── Inline Refine Panel (slides in below header) ──────────────────┐
│                                                                   │
│  What would you like to improve?                                  │
│                                                                   │
│  ┌──────────────────────────────────────────────────────────────┐│
│  │  "Reduce max drawdown while maintaining similar returns"     ││
│  └──────────────────────────────────────────────────────────────┘│
│                                                                   │
│  Quick suggestions:                                               │
│  [ Reduce risk ]  [ Increase returns ]  [ Add diversification ]  │
│  [ Adjust for bear market ]  [ Optimize tax efficiency ]         │
│                                                                   │
│  [ Cancel ]                                   [ ✨ Refine ]      │
│                                                                   │
└───────────────────────────────────────────────────────────────────┘
    │
    ▼ API: PATCH /strategies/:id + AI call
    │
    ▼
┌── Result: New Version Created ───────────────────────────────────┐
│                                                                   │
│  ✅ Strategy refined → v3                                         │
│                                                                   │
│  Changes:                                                         │
│  • Increased bond allocation 25% → 30%                            │
│  • Added gold exposure at 5%                                      │
│  • Reduced crypto 10% → 5%                                        │
│  • Expected max drawdown: -5.8% (was -8.5%)                      │
│                                                                   │
│  [ View Changes ]  [ Accept & Activate v3 ]  [ Revert to v2 ]   │
│                                                                   │
└───────────────────────────────────────────────────────────────────┘
```

#### Path 2: Chat Advisor Refine (Deep)

```
Click [Ask Chat for Advice]
    │
    ▼
Navigate to: /chat?intent=strategy-refine&strategy_id=strat-001

Chat opens with context:
    "I'd like help refining my 'Growth & Dividend Blend' strategy
     for the Retirement Fund goal."

AI responds with analysis + refinement card
    │
    ▼ User confirms in Chat → API creates new version
    │
    ▼ Chat response includes action button:
    [ View Updated Strategy → ]  → navigates to /strategies/detail?id=strat-001
```

---

### 3.7 Flow G: Tactic Management

#### Generate Tactics

```
Click [+ Generate ✨] in Tactics section
    │
    ▼
┌── Confirmation Dialog ──────────────────────────────────────────┐
│                                                                  │
│  ✨ Generate AI Tactics                                          │
│                                                                  │
│  AI will analyze your strategy's methodology and allocation      │
│  to create actionable tactics.                                   │
│                                                                  │
│  Strategy: Growth & Dividend Blend v2                            │
│  Goal: Retirement Fund                                           │
│                                                                  │
│  ⚠️ This will also generate tasks for each tactic.               │
│                                                                  │
│  [ Cancel ]                              [ ✨ Generate ]         │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
    │
    ▼ POST /v3/strategies/:id/generate-tasks
    │ (existing endpoint — generates tactics + tasks + daily tasks in one call)
    ▼
Tactics appear in list with animation
```

#### Edit Tactic (Inline)

```
Click [Edit] on a tactic card
    │
    ▼
Card expands into edit mode:
┌─────────────────────────────────────────────────────────────────┐
│  Title: [ Monthly DCA into VTI                              ]   │
│  Description: [ Buy $2,000 of VTI on the 1st of each month ]   │
│  Action: [Buy ▾]   Target: [VTI    ]   Frequency: [Monthly ▾]  │
│                                                                  │
│  [ Cancel ]                           [ Save ]  [ Refine ✨ ]   │
└─────────────────────────────────────────────────────────────────┘
```

#### Refine Tactic with AI

```
Click [Refine ✨] on a tactic card
    │
    ▼
┌── Tactic Refine Dialog ────────────────────────────────────────┐
│                                                                 │
│  Refine: "Monthly DCA into VTI"                                 │
│                                                                 │
│  What should change?                                            │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │  "Adjust DCA amount based on RSI — buy more when low"   │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                 │
│  [ Cancel ]                                  [ ✨ Refine ]     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
    │
    ▼ AI refines tactic description + parameters
    ▼ Shows diff → user accepts or rejects
```

---

### 3.8 Flow H: Delete Strategy

```
Click [··· More] → [Delete]
    │
    ▼
┌── Delete Confirmation ──────────────────────────────────────────┐
│                                                                  │
│  ⚠️ Delete Strategy                                              │
│                                                                  │
│  Are you sure you want to delete                                 │
│  "Growth & Dividend Blend"?                                      │
│                                                                  │
│  This will also delete:                                          │
│  • 3 tactics                                                     │
│  • 12 tasks                                                      │
│  • 2 version history entries                                     │
│                                                                  │
│  This action cannot be undone.                                   │
│                                                                  │
│  ❌ Strategy is ACTIVE — you must pause it first.                │
│  [Pause Strategy] or [Cancel]                                    │
│                                                                  │
│  — OR if status is draft/paused: —                               │
│                                                                  │
│  Type "delete" to confirm: [          ]                          │
│                                                                  │
│  [ Cancel ]                                     [ Delete ]       │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
```

**Prevention logic**: Active strategies CANNOT be deleted — user must pause first. This prevents accidental destruction of a running investment plan.

---

## 4. Goal Recommendation Algorithm

### 4.1 Scoring Function

```typescript
interface GoalScore {
  goalId: string;
  score: number;
  reason: string;
}

function recommendGoal(
  goals: Goal[],
  strategies: Strategy[]
): GoalScore | null {
  const activeGoals = goals.filter(g => g.status === 'active');
  if (activeGoals.length === 0) return null;

  const scored = activeGoals.map(goal => {
    const goalStrategies = strategies.filter(s => s.goalId === goal.id);
    const activeCount = goalStrategies.filter(s => s.status === 'active').length;
    const totalCount = goalStrategies.length;

    let score = 0;
    let reason = '';

    // Priority 1: Goals with ZERO strategies (highest need)
    if (totalCount === 0) {
      score += 100;
      reason = 'No strategy yet';
    }
    // Priority 2: Goals with strategies but none active
    else if (activeCount === 0) {
      score += 50;
      reason = 'No active strategy';
    }
    // Priority 3: Goals with active strategies (low need)
    else {
      score += 0;
      reason = `${activeCount} active`;
    }

    // Tiebreaker: newer goals get slight boost (recency bias)
    const ageMs = Date.now() - new Date(goal.createdAt).getTime();
    const ageDays = ageMs / (1000 * 60 * 60 * 24);
    score += Math.max(0, 10 - ageDays * 0.01); // Max +10 for very new goals

    // Tiebreaker: higher priority goals get boost
    const priority = goal.priority ?? 3;
    score += (6 - priority) * 2; // Priority 1 → +10, Priority 5 → +2

    return { goalId: goal.id, score, reason };
  });

  // Sort descending by score
  scored.sort((a, b) => b.score - a.score);

  // Only recommend if there's actually something to recommend
  const top = scored[0];
  if (!top || top.score <= 0) return null;

  return top;
}
```

### 4.2 Extensibility Points

The algorithm is designed for future enhancement:

| Future Signal | How to Integrate |
|---|---|
| Goal deadline proximity | Add `score += urgencyBonus(goal.targetDate)` — goals near deadline get priority |
| Market conditions | API returns `marketSignal` → boost goals aligned with current market |
| User behavior | Track page visits per goal → frequently viewed goals get boost |
| AI suggestion | Backend recommends via `/strategies/recommend` endpoint |

Currently we use **Priority 1 (no strategies) > Priority 2 (no active) > recency + goal priority** which is simple, deterministic, and always gives a useful result.

---

## 5. Architecture: Astro → React Island Migration

### 5.1 Why React Islands

The current `strategies.astro` is pure Astro (SSG HTML + inline `<script>`). This works for static demo data but cannot:
- Fetch real API data at runtime
- Handle complex state (modals, inline editing, generation progress)
- Share state between components (goal recommender ↔ strategy list)

**Solution**: Same pattern as GoalManager / GoalDetail:

| File | Type | Purpose |
|---|---|---|
| `pages/strategies.astro` | Astro page | Layout shell + breadcrumb |
| `islands/StrategyManager.tsx` | React island | Main strategy list + recommender + creation |
| `pages/strategies/detail.astro` | Astro page | Layout shell + breadcrumb |
| `islands/StrategyDetail.tsx` | React island | Detail view + tactics + refine |

### 5.2 Data Flow

```
strategies.astro
  └─ <StrategyManager demo={IS_NEW_USER} client:load />
       │
       ├─ demo=true  → uses MOCK_GOALS + MOCK_STRATEGIES
       ├─ demo=false → api.goals.list() + api.strategies.list()
       │
       ├─ State Router:
       │    ├─ goals=[] → EmptyState (→ /goals)
       │    ├─ strategies=[] → GoalRecommender + empty library
       │    └─ strategies=[...] → Active/Library split view
       │
       ├─ GoalRecommender:
       │    └─ recommendGoal(goals, strategies) → highlighted card
       │
       └─ Create Strategy:
            ├─ AI: POST /v3/strategies/generate → progress → result
            └─ Manual: POST /v3/strategies → draft created

detail.astro?id=xxx
  └─ <StrategyDetail strategyId="" demo={IS_NEW_USER} client:load />
       │
       ├─ Resolve ID from URL param
       ├─ api.strategies.get(id) → { strategy, versions }
       ├─ api.strategies.tactics(id) → { tactics }
       │
       ├─ Actions:
       │    ├─ Activate: PATCH /v3/strategies/:id/activate
       │    ├─ Pause: PATCH /v3/strategies/:id/pause
       │    ├─ Generate tactics: POST /v3/strategies/:id/generate-tasks
       │    ├─ Refine: (future) POST /v3/strategies/:id/refine
       │    └─ Delete: (future) DELETE /v3/strategies/:id
       │
       └─ Chat integration:
            └─ Navigate to /chat?intent=strategy-refine&strategy_id=xxx
```

### 5.3 URL Strategy

| Old URL | New URL | Reason |
|---|---|---|
| `/strategies` | `/strategies` | No change |
| `/strategies/strat-001` | `/strategies/detail?id=strat-001` | SSG compatible, same as GoalDetail pattern |

---

## 6. Navigation URL Updates

All references to `/strategies/[id]` must be updated:

| File | Current | New |
|---|---|---|
| `strategies.astro` | `/strategies/${strategy.id}` | `/strategies/detail?id=${strategy.id}` |
| `GoalDetail.tsx` | Strategy links | `/strategies/detail?id=${id}` |
| `chat-intents.ts` | Action buttons | `/strategies/detail?id=${id}` |
| `dashboard.astro` | Strategy widgets | `/strategies/detail?id=${id}` |

---

## 7. API Gaps (Backend Changes Needed)

### 7.1 Existing Endpoints (Sufficient)

| Endpoint | Used For | Status |
|---|---|---|
| `GET /v3/strategies/goals` | Load user goals | ✅ Exists |
| `GET /v3/strategies` | Load user strategies | ✅ Exists |
| `GET /v3/strategies/:id` | Strategy detail | ✅ Exists |
| `POST /v3/strategies` | Manual create | ✅ Exists |
| `POST /v3/strategies/generate` | AI generate | ✅ Exists |
| `PATCH /v3/strategies/:id/activate` | Activate | ✅ Exists |
| `PATCH /v3/strategies/:id/pause` | Pause | ✅ Exists |
| `GET /v3/strategies/:id/tactics` | List tactics | ✅ Exists |
| `POST /v3/strategies/:id/generate-tasks` | Generate tactics+tasks | ✅ Exists |

### 7.2 New Endpoints Needed

| Endpoint | Purpose | Priority |
|---|---|---|
| `DELETE /v3/strategies/:id` | Delete strategy (cascade tactics/tasks) | P1 |
| `PATCH /v3/strategies/:id` | Update strategy metadata (name, etc.) | P1 |
| `PATCH /v3/strategies/:id/tactics/:tacticId` | Update tactic | P2 |
| `DELETE /v3/strategies/:id/tactics/:tacticId` | Delete tactic | P2 |
| `POST /v3/strategies/:id/refine` | AI refine → new version | P2 (FEAT-7 scope) |

### 7.3 Existing Endpoint Modifications

| Endpoint | Change | Reason |
|---|---|---|
| `GET /v3/strategies` | Add `?include=goal_title` or join | Frontend needs goal title without separate call |
| `DELETE /v3/strategies/:id` | Validate not active | Prevent deleting running strategy |

---

## 8. Demo Data (IS_NEW_USER = true)

### 8.1 Demo Scenarios

The StrategyManager React island must handle 3 demo scenarios:

| Scenario | Condition | Display |
|---|---|---|
| New user, no goals | `IS_NEW_USER && goals=[]` | EmptyState → /goals |
| New user, has goals, no strategies | Not applicable in current mock (mock always has both) | GoalRecommender |
| New user, has goals + strategies | `IS_NEW_USER && goals+strategies present` | Full library view with mock data |

### 8.2 Mock Data Mapping

```typescript
const MOCK_STRATEGIES = [
  { id: 'strat-001', goalId: 'goal-001', name: 'Growth & Dividend Blend', status: 'active', currentVersion: 2, ... },
  { id: 'strat-002', goalId: 'goal-001', name: 'Tech Innovation Focus', status: 'draft', currentVersion: 1, ... },
  { id: 'strat-003', goalId: 'goal-002', name: 'Conservative Income', status: 'active', currentVersion: 1, ... },
  { id: 'strat-004', goalId: 'goal-001', name: 'Global Macro Allocation', status: 'paused', currentVersion: 1, ... },
];

const MOCK_GOALS = [
  { id: 'goal-001', title: 'Retirement Fund', ... },
  { id: 'goal-002', title: 'Emergency Fund', ... },
];
```

---

## 9. Interaction Edge Cases

| Edge Case | Trigger | Behavior |
|---|---|---|
| Generate while already generating | Double-click "Generate" | Disable button, show spinner, debounce |
| Goal deleted while viewing strategies | Background event | Strategies show "Goal removed" badge, remain in library |
| MAX_STRATEGIES_PER_GOAL reached | 10 strategies for one goal | Disable "Generate for this Goal", show tooltip |
| AI generation fails | API 500 or timeout | Show error toast + retry button, preserve form state |
| Strategy has no tactics, user clicks Activate | Missing prerequisite | Show warning: "Generate tactics first to activate" |
| User navigates to detail with invalid ID | `?id=nonexistent` | 404-style empty state: "Strategy not found" + back link |
| Rapid state transitions | Click activate then immediately pause | Queue transitions, disable buttons during API call |
| Version conflict | Two tabs editing same strategy | Last-write-wins (acceptable for MVP), v2 shows conflict toast |

---

## 10. Chat Integration Points

| From | To | Mechanism |
|---|---|---|
| Strategy page → Chat | "Ask Chat for Advice" button | Navigate to `/chat?intent=strategy-refine&strategy_id=xxx` |
| Strategy page → Chat | "Get Strategy Suggestion" | Navigate to `/chat?intent=generate-strategy&goal_id=xxx` |
| Chat → Strategy page | "View Strategy" action button | Navigate to `/strategies/detail?id=xxx` |
| Chat → Strategy page | "Save to Strategies" action | POST API → redirect to detail |
| Chat inline → Strategy | Refine response card with "Apply" | PATCH API → toast + page refresh |

---

## 11. Open Questions

| # | Question | Default Decision | Needs Confirmation |
|---|---|---|---|
| Q1 | Should strategy deletion cascade to tasks/daily_tasks? | Yes — orphaned tasks are useless | Need DB cascade setup |
| Q2 | Can archived strategies be un-archived? | No — terminal state | Confirm with product |
| Q3 | Should "Refine" create a new version or edit in-place? | New version (auditable) | Confirm versioning UX |
| Q4 | Max tactics per strategy? | No limit for MVP | May need limit later |
| Q5 | Should the recommender banner be dismissible? | Yes, per session (not persisted) | UX preference |
