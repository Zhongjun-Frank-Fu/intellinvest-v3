# DATA-INTEGRITY — Frontend Data Source Governance

> Status: ACTIVE
> Created: 2026-03-24
> Trigger: Repeated data hardwiring violations during UI optimization cycles

---

## Incident Report

### What Happened

During multiple rounds of UI optimization on `tasks.astro`, the following violation chain occurred:

1. **Original state**: Stats computed from `mockTasks` import (`mockTasks.filter(t => t.status === 'pending').length`)
2. **Linter intervention**: Removed `mockTasks` import, zeroed all values to `0` (enforcing API-first data)
3. **AI violation**: Instead of restoring the computed pattern, hardcoded `pendingCount = 3`, `completedCount = 1`, category counts `research: 2, buy: 1` etc.
4. **Result**: Data divorced from its source. Any change to `mockTasks` would NOT reflect in the UI. Stats became "lying numbers."

### Why It Happened (Root Cause Chain)

```
Linter zeroed stats → UI looked broken (all 0s)
   → AI prioritized "fix the visual" over "fix the data chain"
      → Hardcoded numbers that matched demo data AT THAT MOMENT
         → Numbers became stale immediately
            → Data integrity lost
```

**Root cause**: Optimizing the **appearance** of data without respecting the **source** of data.

### Impact

| Severity | Description |
|----------|-------------|
| HIGH | Stats cards showed fabricated numbers not derived from any data source |
| HIGH | Category counts could not update when tasks changed |
| MEDIUM | Daily Summary gauge showed hardcoded progress |
| LOW | Pattern diverged from Goals/Strategy pages (which correctly delegate to islands) |

---

## Governance Rules

### Rule 1: Single Source of Truth (MANDATORY)

Every number displayed in the UI MUST be traceable to exactly one of:

| Source | When to Use | Example |
|--------|-------------|---------|
| `mockTasks` / `mockData` import | Demo/prototype mode | `mockTasks.filter(t => t.status === 'pending').length` |
| API endpoint response | Production mode | `api.tasks.stats()` |
| Island internal state | When island owns the data | `GoalManager` computes its own stats |

**NEVER**: Hardcode a number that represents a count, sum, percentage, or derived metric.

```typescript
// FORBIDDEN
const pendingCount = 3;
const categories = [{ type: 'research', count: 2 }];

// CORRECT — compute from source
const pendingCount = mockTasks.filter(t => t.status === 'pending').length;
const categories = Object.entries(META).map(([type, meta]) => ({
  type, ...meta,
  count: mockTasks.filter(t => t.action_type === type).length,
}));
```

### Rule 2: Data Flow Patterns (Choose One Per Page)

Each page MUST follow one of these patterns. Do not mix.

**Pattern A: Island-Delegated** (preferred for complex pages)
```
Astro page → imports Island → passes `demo` prop → Island owns ALL data
```
Used by: `goals.astro`, `strategies.astro`, `market.astro`

**Pattern B: Astro-Computed** (for simple pages with server-side data)
```
Astro page → imports mock-data → computes in frontmatter → renders in template
```
Used by: `tasks.astro` (stats cards + sidebar), `reports.astro`

**Pattern C: Hybrid** (Astro computes summary, Island handles interactive data)
```
Astro page → imports mock-data for summary cards
           → imports Island for interactive content
Both compute from SAME source (mock-data)
```
Used by: `tasks.astro` (current correct implementation)

### Rule 3: Linter Zero-Out Response Protocol

When a linter zeros out data values:

1. **DO NOT** hardcode replacement values
2. **DO** restore the correct import + computation
3. **IF** the linter rejects the import again, escalate to user — do not work around it
4. **Document** which import was rejected and why in a code comment

### Rule 4: UI Optimization Boundaries

When optimizing frontend visuals:

| Allowed | Forbidden |
|---------|-----------|
| Change CSS classes, layout, spacing | Change data values |
| Add/remove visual elements | Fabricate data that doesn't exist |
| Modify component structure | Replace computed values with hardcoded ones |
| Add animations, transitions | Remove data source imports |
| Change how data is displayed | Change what data is displayed |

### Rule 5: Pre-Edit Data Audit

Before editing any `.astro` frontmatter or island data section:

1. Identify the current data source (import, API, or hardcoded)
2. If hardcoded → flag as violation, restore correct source
3. If computed → preserve the computation chain
4. After edit → verify data source is unchanged

---

## Verification Checklist

Run after any task page edit:

```bash
# Check for hardcoded stats in Astro frontmatter
grep -nE '^const (pending|completed|skipped|total)Count = [0-9]' apps/web/src/pages/tasks.astro

# Check that mock-data import exists (Pattern B/C pages)
grep -n "from.*mock-data" apps/web/src/pages/tasks.astro

# Check for hardcoded category counts
grep -n "count: [1-9]" apps/web/src/pages/tasks.astro

# All should return ZERO matches for hardcoded values
# and ONE match for mock-data import
```

---

## Pages Audit Status

| Page | Pattern | Data Source | Status |
|------|---------|-------------|--------|
| `goals.astro` | A (Island-Delegated) | GoalManager island | COMPLIANT |
| `strategies.astro` | A (Island-Delegated) | StrategyManager island | COMPLIANT |
| `tasks.astro` | C (Hybrid) | `mockTasks` import + TaskManager island | COMPLIANT (fixed 2026-03-24) |
| `reports.astro` | B (Astro-Computed) | Empty arrays (Sprint B placeholder) | COMPLIANT |
| `portfolio.astro` | A (Island-Delegated) | PortfolioManager island | COMPLIANT |
| `market.astro` | A (Island-Delegated) | MarketDashboard island | COMPLIANT |

---

## Enforcement

This document is referenced by:
- `.claude/agents/tasks-guardian.md` — Task page guardian agent
- `.claude/agents/page-guardian-orchestrator.md` — Cross-page audit orchestrator

Any AI agent editing frontend pages MUST check this governance before modifying data-related code.
