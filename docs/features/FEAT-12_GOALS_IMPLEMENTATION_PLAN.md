# FEAT-12: Goals Full-Function Workflow — Product Design + Implementation Plan

| Field | Value |
|-------|-------|
| Status | Draft |
| Date | 2026-03-21 |
| Author | Product Designer + AI Architect |
| Estimated Total | ~5d |
| Prerequisites | FEAT-8 (Chat→Goal bridge), FEAT-11 (Goals CRUD) |

---

## 0. Problem Diagnosis

### Current State

```
Goals Page (GoalManager.tsx)          Chat (goal-handler.ts)
┌──────────────────────────┐        ┌──────────────────────────┐
│ Inline create/edit form  │        │ 4 sub-intents:           │
│ CRUD via API             │   ✗    │  create, list,           │
│ Status management        │ ───── │  progress, update         │
│ Delete with confirm      │        │ 4 card types rendered    │
│                          │        │ goal.setup PromptSpec    │
│ ✗ No detail page         │        │                          │
│ ✗ No related entities    │        │ ✗ No advice/analysis     │
│ ✗ No AI enhancement      │        │ ✗ No feasibility check   │
│ ✗ No Chat context bridge │        │ ✗ No deep linking back   │
└──────────────────────────┘        └──────────────────────────┘

               ✗ No goal detail page (/goals/[id]) exists
               ✗ No way to see strategies/tasks/executions per goal
               ✗ Chat can't give goal-specific advice
               ✗ Goals can't send context to Chat for analysis
```

### Three Core Deficiencies

| # | Deficiency | User Impact |
|---|-----------|-------------|
| 1 | Edits persist but detail page doesn't exist | User has no way to see the full picture of a goal |
| 2 | Related entities (strategies/tasks/executions) invisible | User can't understand how goals connect to actions |
| 3 | Chat↔Goals integration is shallow | Chat can CRUD but can't ADVISE; Goals can't ASK Chat |

### Target State

```
Goals Library (/goals)              Goal Detail (/goals/[id])
┌─────────────────────┐           ┌──────────────────────────────┐
│ Goal cards w/ CRUD   │──click──→│ Header: title, desc, meta    │
│ Create/Edit inline   │          │ AI Enhancement: enhance desc │
│ Status management    │          │ Progress: visual + stats     │
│ "Ask AI" per goal    │          │ Strategies: linked list      │
│                      │          │ Tasks: active tasks          │
│                      │          │ Executions: recent trades    │
│                      │          │ "Ask AI" → Chat w/ context   │
└─────────────────────┘          └──────────────────────────────┘
         │                                    │
         │         ┌──────────────┐           │
         └────────→│   Chat       │←──────────┘
                   │ goal.advise  │
                   │ PromptSpec   │
                   │              │
                   │ Returns:     │
                   │ goal_advice  │
                   │ card with    │
                   │ actionable   │
                   │ suggestions  │
                   └──────────────┘
```

---

## 1. Data Chain (Existing)

Understanding the full entity graph is critical. This already exists in the DB:

```
userGoals
  │ id, title, description, targetAmount, targetDate, priority, status
  │
  └──→ strategies (goalId FK)
        │ id, name, status, currentVersion
        │
        └──→ strategyVersions (strategyId FK)
              │ methodology, assetAllocation, riskParameters
              │
              └──→ tactics (strategyVersionId FK)
                    │ title, actionType, targetAsset, frequency
                    │
                    └──→ tasks (tacticId FK)
                          │ title, actionType, targetAsset, status
                          │
                          └──→ dailyTasks (taskId FK)
                                │ scheduledDate, category, status
                                │
                                └──→ executionIntents (dailyTaskId FK, nullable)
                                      │ symbol, quantity, status, intentType
                                      │
                                      └──→ orderRequests → orderResults
```

**Key Repositories Already Available:**
- `goalRepo.findById(id)` → single goal
- `strategyRepo.findByGoalId(goalId)` → all strategies for a goal
- `strategyRepo.findVersionsByStrategyId(sid)` → version history
- `tacticRepo.findByStrategyId(sid)` → tactics for latest version
- `dailyTaskRepo.findByDateRangeAndUser(...)` → tasks in range
- `executionRepo.findHistoryByUserId(...)` → execution history

**Missing Repository Method:**
- Need: a way to get tasks/executions chained from a goal (through the strategy→tactic→task chain)

---

## 2. Design: Three Pillars

### Pillar 1: Persistent Editing with Real Data

**Status: 90% done.** GoalManager already calls real API in non-demo mode.

**Remaining work:**
- Goal detail page needs inline edit capability
- AI-enhanced description: user clicks "Enhance with AI" → one AI call → saves enriched description to DB (never call again for same content)

**Token Budget for AI Enhancement:**
```
| Action              | AI Calls | ~Tokens | When                          |
|---------------------|----------|---------|-------------------------------|
| Enhance description | 1 call   | ~400    | Only on explicit user action  |
| Enhance title       | 0 calls  | 0       | Title is user's choice        |
| Create goal         | 0 calls  | 0       | Direct form submission        |
| Edit goal           | 0 calls  | 0       | Direct PATCH call             |
| Delete goal         | 0 calls  | 0       | Direct DELETE call            |
```

**Rule: No AI call for any CRUD operation. AI is only for value-add enhancement.**

### Pillar 2: Goal Detail Page

**Route:** `/goals/[id]`

**Page Sections:**

```
┌─────────────────────────────────────────────────────┐
│ ← Back to Goals                          Edit  ⋮   │
│                                                     │
│ ┌─ Header ────────────────────────────────────────┐ │
│ │ [flag icon]  Retirement Fund              P1    │ │
│ │ Build a diversified retirement portfolio...     │ │
│ │ $500,000 target  ·  by Jan 2045  ·  Active     │ │
│ │                                                 │ │
│ │ [Enhance with AI]  (if description is short)    │ │
│ └─────────────────────────────────────────────────┘ │
│                                                     │
│ ┌─ Progress ──────────────────────────────────────┐ │
│ │ ████████░░░░░░░░░░░  35%                        │ │
│ │ $175,000 of $500,000  ·  6,934 days remaining   │ │
│ │ Need ~$3,900/month to stay on track             │ │
│ └─────────────────────────────────────────────────┘ │
│                                                     │
│ ┌─ Linked Strategies (2) ─────────────────────────┐ │
│ │ ▸ Conservative Growth   Active   3 tactics      │ │
│ │ ▸ Balanced Retirement   Draft    0 tactics      │ │
│ │                                                 │ │
│ │ [+ Generate Strategy with AI]                   │ │
│ └─────────────────────────────────────────────────┘ │
│                                                     │
│ ┌─ Active Tasks (5) ─────────────────────────────-┐ │
│ │ ☐ Buy VTI ($2,000)       due today   must      │ │
│ │ ☐ Review allocation       due Fri    should    │ │
│ │ ☐ Monitor bond yields     due Mon    optional  │ │
│ │                                                 │ │
│ │ See all tasks →                                 │ │
│ └─────────────────────────────────────────────────┘ │
│                                                     │
│ ┌─ Recent Executions (3) ────────────────────────-┐ │
│ │ ✓ Bought VTI ×50       $10,250   Mar 18        │ │
│ │ ✓ Sold AAPL ×10        $1,720    Mar 15        │ │
│ │ ⏳ Buy BND ×30          pending   Mar 21        │ │
│ └─────────────────────────────────────────────────┘ │
│                                                     │
│ ┌─ AI Advisor ────────────────────────────────────┐ │
│ │ 🤖 Ask AI about this goal:                      │ │
│ │                                                 │ │
│ │ [Is this goal on track?]                        │ │
│ │ [Suggest strategy adjustments]                  │ │
│ │ [Analyze feasibility]                           │ │
│ │ [How to optimize tax for this goal?]            │ │
│ └─────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────┘
```

**Data Sources per Section:**

| Section | API Call | New? | Cacheable |
|---------|----------|------|-----------|
| Header | GET /goals/:id | Exists | No (real-time) |
| Progress | Computed from portfolio + goal | New computation | No |
| Strategies | GET /goals/:id returns strategies | Exists | No |
| Tasks | New endpoint needed | **New** | No |
| Executions | New endpoint needed | **New** | No |
| AI Advisor | No API call (just links to Chat) | N/A | N/A |

### Pillar 3: Chat↔Goals Deep Integration

**Current Chat→Goal flow:**
```
User: "设个退休目标"
  → goal.setup PromptSpec (512 tokens, temp 0.1)
  → CRUD sub-handler
  → Card response
```

**New: Goal→Chat Advice flow:**
```
User clicks "Ask AI about this goal" from Goal Detail
  → /chat?intent=goal-advise&goal_id=xxx&question=feasibility
  → chat-intents.ts detects goal-advise intent
  → goal-handler.ts: new "advise" sub-intent
  → goal.advise PromptSpec (NEW, temp 0.3, max 1024 tokens)
  → Returns goal_advice card with structured recommendations
```

**New PromptSpec: goal.advise**

```
Purpose: Given a goal + its full context (strategies, progress, tasks),
         generate actionable investment advice.

Input:
  - goal: { title, description, targetAmount, targetDate, priority, status }
  - strategies: [{ name, status, methodology, allocation }]
  - progress: { current, target, pct, daysRemaining }
  - question_type: "feasibility" | "adjustment" | "optimization" | "general"

Output:
  - assessment: string (1-2 sentences)
  - recommendations: [{ title, description, priority, action_type }]
  - risk_factors: [string]
  - confidence: number (0-1)

Token Budget: ~1024 max output
Temperature: 0.3 (more creative than CRUD but still controlled)
```

**Token Optimization Strategy:**

| Scenario | Calls | ~Total Tokens | Optimization |
|----------|-------|---------------|--------------|
| View goal detail | 0 AI | 0 | Pure DB queries |
| Edit goal fields | 0 AI | 0 | Direct PATCH |
| Enhance description | 1 AI | ~400 | Once, then saved to DB |
| Ask AI advice | 1 AI | ~1500 | Only on explicit user action |
| Chat create goal | 1 AI | ~512 | Existing goal.setup |
| Chat list goals | 0 AI | 0 | Direct DB query (no AI) |
| Chat update goal | 1 AI | ~512 | Existing goal.setup |

**Key Rule: No speculative AI calls. Every AI call requires explicit user action.**

---

## 3. New API Endpoints

### 3.1 GET /goals/:id/details — Full goal context

Returns goal + strategies + active tasks + recent executions in a single call.
Avoids N+1 queries on the frontend.

```
Response:
{
  goal: { ...goalFields },
  strategies: [{
    id, name, status, methodology,
    tactic_count: number,
    allocation_summary: string
  }],
  active_tasks: [{
    id, title, actionType, targetAsset, dueDate, category, status
  }],
  recent_executions: [{
    id, symbol, intentType, quantity, status, createdAt
  }],
  stats: {
    strategy_count: number,
    active_task_count: number,
    completed_task_count: number,
    execution_count: number
  }
}
```

**Implementation:** Single route handler that chains repository calls.
No AI call. Pure data aggregation.

### 3.2 POST /goals/:id/enhance — AI-enhanced description

Calls AI once to generate an enriched description based on goal title + target.
Saves result to DB. Subsequent loads return the saved description (no re-call).

```
Request: {} (empty — uses goal's existing data)
Response: { goal: { ...updatedGoal } }
```

**PromptSpec: goal.enhance (NEW)**
- Temperature: 0.2
- Max tokens: 256
- Input: title, target_amount, target_date
- Output: { enhanced_description: string }
- One-shot. Result saved to `description` field.

### 3.3 Chat advise sub-intent (modification to existing handler)

Add `advise` to goal-handler's sub-intent routing. No new endpoint — uses existing POST /chat.

---

## 4. New Frontend Components

### 4.1 Goal Detail Page: `/goals/[id].astro`

- Astro page with `GoalDetail` React island
- ProdLayout with Breadcrumb: Goals > [Goal Title]
- Uses `api.goals.getDetails(id)` (new api-client method)

### 4.2 GoalDetail React Island

Sections (all from single API call):
- **GoalHeader**: title, description, meta, status, edit button, enhance button
- **GoalProgress**: progress bar, stats (computed from portfolio data, simulated for now)
- **GoalStrategies**: linked strategy cards with tactic counts
- **GoalTasks**: active daily tasks chained from this goal's strategies
- **GoalExecutions**: recent execution intents linked through task chain
- **GoalAdvisor**: Quick-action chips that navigate to Chat with goal context

### 4.3 Updated GoalManager (minor)

- Goal cards now link to `/goals/[id]` on title click
- "View Details" action added to card action bar

---

## 5. PromptSpec Design

### 5.1 goal.enhance (NEW)

```
ID: goal-enhance
Use case: goal.enhance
Model: claude-sonnet-4-6-20250514
Temperature: 0.2
Max tokens: 256

System prompt:
  You are an investment goal advisor. Given a user's goal title and parameters,
  write a clear, professional 2-3 sentence description that explains what this
  goal means, why it matters, and what achieving it looks like.

  Be specific to the financial context. Don't use generic filler.
  Write in the SAME LANGUAGE as the title.

  Output ONLY raw JSON: { "enhanced_description": "..." }

User template:
  Goal: {{title}}
  Target: {{target_amount}} by {{target_date}}
  Priority: {{priority}}
```

**Token estimate:** ~100 input + ~150 output = ~250 total per call.
**Called:** Once per goal, only on user click. Result saved permanently.

### 5.2 goal.advise (NEW)

```
ID: goal-advise
Use case: goal.advise
Model: claude-sonnet-4-6-20250514
Temperature: 0.3
Max tokens: 1024

System prompt:
  You are IntelliInvest's investment advisor. Analyze the user's investment goal
  and its current state to provide specific, actionable advice.

  ## Input Context
  - Goal details (title, amount, date, priority, status)
  - Linked strategies (names, methodologies, statuses)
  - Progress data (current vs target)
  - Question type: feasibility | adjustment | optimization | general

  ## Rules
  1. Be SPECIFIC. Reference actual numbers, dates, strategy names from the context.
  2. Give 2-4 concrete recommendations, each with a clear action.
  3. Identify 1-3 risk factors relevant to THIS goal.
  4. For feasibility: assess if the goal is achievable given current trajectory.
  5. For adjustment: suggest specific parameter changes (amount, date, allocation).
  6. For optimization: suggest tax, timing, or allocation improvements.
  7. Write in the user's language (detect from goal title).

  Output JSON:
  {
    "assessment": "1-2 sentence overall assessment",
    "recommendations": [
      { "title": "...", "description": "...", "priority": "high|medium|low", "action_type": "adjust_allocation|change_timeline|add_strategy|rebalance|review" }
    ],
    "risk_factors": ["..."],
    "confidence": 0.0-1.0
  }

User template:
  Goal: {{goal_json}}
  Strategies: {{strategies_json}}
  Progress: {{progress_json}}
  Question: {{question_type}}
  User message: {{user_message}}
```

**Token estimate:** ~400 input + ~600 output = ~1000 total per call.
**Called:** Only when user explicitly asks for advice from goal detail or Chat.

### 5.3 goal.setup (MODIFICATION)

Add `advise` to sub-intent classification:

```
- "advise": User wants advice or analysis about a goal.
  Keywords: 建议, 分析, 可行吗, on track, feasible, adjust, optimize, 优化, 怎么样
```

No other changes to existing PromptSpec. This just adds routing.

---

## 6. Token Optimization Summary

### Per-Session Token Budget

| User Journey | AI Calls | Total ~Tokens | Justification |
|---|---|---|---|
| Browse goals list | 0 | 0 | Pure DB |
| View goal detail | 0 | 0 | Pure DB |
| Create goal (form) | 0 | 0 | Direct POST |
| Edit goal (form) | 0 | 0 | Direct PATCH |
| Delete goal | 0 | 0 | Direct DELETE |
| Create goal (Chat) | 1 | ~512 | goal.setup (existing) |
| Enhance description | 1 | ~250 | goal.enhance (one-time) |
| Ask AI advice | 1 | ~1000 | goal.advise (on-demand) |
| Chat list goals | 0 | 0 | No AI (existing) |
| Chat update goal | 1 | ~512 | goal.setup (existing) |

### Optimization Principles Applied

1. **Zero AI for CRUD**: All create/read/update/delete operations are direct API calls. No LLM involved.
2. **One-shot enhancement**: Description enhancement calls AI once, saves to DB, never re-calls.
3. **On-demand advice**: AI advice only fires when user explicitly requests it.
4. **Context bundling**: Goal detail loads all related data in ONE API call (not N+1).
5. **Lean PromptSpecs**: goal.enhance uses 256 max tokens (description is short). goal.advise uses 1024 (richer output but bounded).
6. **Existing PromptSpec reuse**: goal.setup (512 tokens) handles Chat CRUD unchanged.

### Projected Monthly Token Usage (per active user)

```
Assumptions: 5 goals, 2 descriptions enhanced, 3 advice requests/week

Monthly estimate:
  CRUD operations:     0 tokens (all direct API)
  Description enhance: 2 × 250 = 500 tokens (one-time)
  Advice requests:     12 × 1000 = 12,000 tokens
  Chat goal ops:       8 × 512 = 4,096 tokens
  ─────────────────────────────────────
  Total:               ~16,600 tokens/month/user
  Cost at $3/M input:  ~$0.05/month/user
```

---

## 7. Implementation Phases

### Phase 1: Goal Detail Backend (1d)

| ID | Task | File | Estimate |
|---|---|---|---|
| GF-1 | GET /goals/:id/details endpoint | apps/api/src/modules/strategy/routes.ts | 0.5d |
| GF-2 | goal.enhance PromptSpec + schema | packages/ai/src/prompts/goal-enhance.ts | 0.25d |
| GF-3 | POST /goals/:id/enhance endpoint | apps/api/src/modules/strategy/routes.ts | 0.25d |

**GF-1 Details:**
- Chain: goalRepo.findById → strategyRepo.findByGoalId → for each strategy: tacticRepo.findByStrategyId → count tasks
- Return aggregated response in single call
- No AI involved

**GF-3 Details:**
- If goal.description is already >100 chars, return as-is (no re-enhancement)
- Call goal.enhance PromptSpec
- Save result to goalRepo.update(id, userId, { description: enhanced })

### Phase 2: Goal Detail Frontend (1.5d)

| ID | Task | File | Estimate |
|---|---|---|---|
| GF-4 | GoalDetail React island | apps/web/src/islands/GoalDetail.tsx | 0.75d |
| GF-5 | /goals/[id].astro page | apps/web/src/pages/goals/[id].astro | 0.25d |
| GF-6 | api-client: getDetails, enhance | apps/web/src/lib/api-client.ts | 0.1d |
| GF-7 | GoalManager: link to detail page | apps/web/src/islands/GoalManager.tsx | 0.1d |
| GF-8 | Dashboard: update goal link | apps/web/src/pages/dashboard.astro | 0.1d |

**GF-4 Sections:**
- GoalHeader: edit opens inline form (reuse GoalForm pattern from GoalManager)
- GoalProgress: progress bar + stats (simulated until portfolio connected)
- GoalStrategies: card list with "Generate Strategy" CTA
- GoalTasks: condensed task list with status pills
- GoalExecutions: recent execution rows
- GoalAdvisor: chip buttons → navigate to Chat with context

### Phase 3: Chat↔Goals Deep Integration (1.5d)

| ID | Task | File | Estimate |
|---|---|---|---|
| GF-9 | goal.advise PromptSpec + schema | packages/ai/src/prompts/goal-advise.ts | 0.25d |
| GF-10 | goal-handler: add advise sub-intent | apps/api/src/modules/chat/goal-handler.ts | 0.5d |
| GF-11 | goal_advice card type rendering | apps/web/src/lib/chat-cards.ts | 0.25d |
| GF-12 | chat-intents: add goal-advise routing | apps/web/src/lib/chat-intents.ts | 0.1d |
| GF-13 | chat.astro: handle advice card actions | apps/web/src/pages/chat.astro | 0.15d |
| GF-14 | goal.setup PromptSpec: add advise sub-intent | packages/ai/src/prompts/goal-setup.ts | 0.1d |

**GF-10 Details — handleGoalAdvise:**
```
1. Match goal by name (reuse matchGoal)
2. Load full context: strategies, tactics, simulated progress
3. Call goal.advise PromptSpec with bundled context
4. Return goal_advice card with:
   - assessment text
   - recommendation chips (each has action_type)
   - risk factors list
   - "Apply recommendation" buttons → navigate to appropriate page
```

**GF-11 — goal_advice card rendering:**
```html
<div class="goal-advice-card">
  <h3>AI Assessment</h3>
  <p>{assessment}</p>

  <h4>Recommendations</h4>
  <div class="recommendations">
    {recommendations.map(r => (
      <div class="rec-item">
        <span class="priority-badge">{r.priority}</span>
        <h5>{r.title}</h5>
        <p>{r.description}</p>
        <button data-action="{r.action_type}">{action_label}</button>
      </div>
    ))}
  </div>

  <h4>Risk Factors</h4>
  <ul>{risk_factors}</ul>
</div>
```

### Phase 4: Integration Testing + Polish (0.5d)

| ID | Task | Estimate |
|---|---|---|
| GF-15 | Integration tests for /goals/:id/details | 0.15d |
| GF-16 | Integration tests for /goals/:id/enhance | 0.1d |
| GF-17 | Visual verification + cross-page navigation | 0.15d |
| GF-18 | Update FEAT12 plan status | 0.1d |

---

## 8. Chat↔Goals Integration Detail

### 8.1 Goal Detail → Chat (outbound)

From the Goal Detail page, user can send context-rich queries to Chat:

```
User clicks "Is this goal on track?" chip on /goals/goal-001

→ Navigates to: /chat?intent=goal-advise&goal_id=goal-001&question=feasibility&from=goals

→ Chat detects intent: goal-advise
→ chat-intents.ts: detectIntent() returns { category: 'command', target_module: 'goal' }
→ routes.ts dispatches to handleGoalCommand()
→ goal-handler.ts: setup.intent_subtype === 'advise'
→ handleGoalAdvise():
    1. Load goal + strategies + progress
    2. Call goal.advise PromptSpec
    3. Return goal_advice card
```

**Pre-built question types (chips on detail page):**

| Chip Label | question_type | What AI analyzes |
|---|---|---|
| Is this on track? | feasibility | Progress vs timeline |
| Suggest adjustments | adjustment | Amount/date/allocation changes |
| Optimize for taxes | optimization | Tax-loss harvesting opportunities |
| General advice | general | Holistic goal review |

### 8.2 Chat → Goal Detail (inbound)

Chat responses include deep links back to goal detail:

```
After Chat creates a goal:
  suggested_actions: [
    { action_type: 'navigate', label: 'View Details', href: '/goals/goal-001' }
  ]

After Chat gives advice:
  goal_advice card includes:
    - "Apply: Adjust allocation" → /goals/goal-001 (edit mode)
    - "Apply: Generate new strategy" → /chat?intent=generate-strategy&goal_id=goal-001
    - "View goal" → /goals/goal-001
```

### 8.3 Advice Card Actions

| Action Type | Where it navigates | What happens |
|---|---|---|
| adjust_allocation | /goals/[id] (edit mode) | Opens edit form with focus on relevant field |
| change_timeline | /goals/[id] (edit mode) | Opens edit form with target_date focused |
| add_strategy | /chat?intent=generate-strategy&goal_id=X | Chat generates strategy for this goal |
| rebalance | /tasks | Shows task list (rebalance tasks) |
| review | /goals/[id] | Shows detail page for review |

---

## 9. Data Flow Diagram

### View Goal Detail (zero AI)

```
Browser: GET /goals/[id].astro
  → Astro renders page shell
  → GoalDetail island mounts (client:load)
  → api.goals.getDetails(id)
    → GET /v3/strategies/goals/:id/details
      → goalRepo.findById(id)
      → strategyRepo.findByGoalId(id)
      → for each strategy: tacticRepo.findByStrategyId(sid) → count
      → chain to tasks/executions via JOIN queries
    ← { goal, strategies, active_tasks, recent_executions, stats }
  → Render all sections from single response
```

### Enhance Description (one AI call, persisted)

```
User clicks "Enhance with AI" on GoalDetail header
  → api.goals.enhance(id)
    → POST /v3/strategies/goals/:id/enhance
      → goalRepo.findById(id)
      → IF description.length > 100: return as-is (no AI)
      → orchestrator.execute({ use_case: 'goal.enhance', input: {...} })
        → ~250 tokens
      → goalRepo.update(id, userId, { description: enhanced })
    ← { goal: updatedGoal }
  → Re-render header with enriched description
  → "Enhance" button disappears (description is now rich)
```

### Ask AI Advice (one AI call)

```
User clicks "Is this on track?" on GoalDetail
  → Navigate to /chat?intent=goal-advise&goal_id=X&question=feasibility
  → Chat page loads, detects intent
  → Sends to API: POST /v3/chat { message: "...", intent context }
  → goal-handler.ts: handleGoalAdvise()
    → Load goal + strategies + simulated progress
    → orchestrator.execute({ use_case: 'goal.advise', input: {...} })
      → ~1000 tokens
    ← goal_advice card
  → Chat renders advice card with action buttons
  → User clicks "Apply: Adjust allocation"
    → Navigate to /goals/[id]?edit=true
```

---

## 10. Risk Matrix

| Risk | Impact | Probability | Mitigation |
|---|---|---|---|
| Goal detail page slow (N+1 queries) | Bad UX | Medium | Single /details endpoint aggregates all data |
| AI advice hallucination (wrong numbers) | Trust loss | Low | Pass exact numbers in prompt, temp 0.3 |
| Token cost creep | Budget overrun | Low | All AI calls gated by explicit user action |
| Missing task/execution data (no portfolio) | Empty sections | High | Show "Connect portfolio to see real data" + simulated placeholder |
| Chat advice doesn't match goal context | Confusion | Medium | Bundle full goal context into prompt |

---

## 11. Timeline

```
Day 1:  GF-1 + GF-2 + GF-3           (Backend: detail + enhance endpoints)
Day 2:  GF-4 + GF-5 + GF-6           (Frontend: detail page + island)
Day 3:  GF-7 + GF-8 + GF-9 + GF-10  (Linking + advise PromptSpec + handler)
Day 4:  GF-11 + GF-12 + GF-13 + GF-14 (Chat cards + intent routing)
Day 5:  GF-15 + GF-16 + GF-17 + GF-18 (Testing + polish + buffer)
```

---

## 12. Acceptance Criteria

### Phase 1 Gate
- [ ] `GET /goals/:id/details` returns goal + strategies + tasks + executions
- [ ] `POST /goals/:id/enhance` calls AI once, saves to DB, doesn't re-call
- [ ] `pnpm typecheck && pnpm test` passes

### Phase 2 Gate
- [ ] `/goals/[id]` page renders all 6 sections
- [ ] Edit form on detail page calls PATCH API and persists
- [ ] Astro build succeeds (all pages including new dynamic route)

### Phase 3 Gate
- [ ] "Ask AI" chips navigate to Chat with correct context
- [ ] Chat returns goal_advice card with structured recommendations
- [ ] Card action buttons navigate to correct pages
- [ ] goal.setup PromptSpec routes `advise` sub-intent correctly

### Phase 4 Gate
- [ ] All tests pass
- [ ] Full user journey: create goal → view detail → enhance → ask AI → apply recommendation
- [ ] Token usage per advice call < 1500
