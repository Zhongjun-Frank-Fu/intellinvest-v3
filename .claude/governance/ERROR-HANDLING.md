# ERROR-HANDLING — Frontend API Error & Degradation Governance

> Status: ACTIVE
> Created: 2026-03-25
> Trigger: TaskManager showing blocking error screen with manual retry when API returns 500

---

## Core Principle

**Never block the user.** API failures are infrastructure problems, not user problems. The user should always see a usable interface, never a dead-end error screen.

---

## Incident Report

### What Happened

TaskManager island called API on mount. API returned 500. Component showed:
- Full-screen red error block
- "Unable to load tasks" message
- Manual "Retry" button (only option)

User had to manually click Retry or refresh page. No auto-recovery. No way to interact with the page.

### Root Cause

```
API down → fetch throws → setError(message) → render blocked by `if (error) return <ErrorBlock>`
                                                ↑ This is the anti-pattern
```

The `if (error) return` pattern **replaces the entire component** with an error screen. The user cannot do anything else.

---

## Mandatory Pattern: Graceful Degradation

All React islands that fetch from API MUST follow this pattern:

### 1. Auto-Retry (max 2 attempts)

```typescript
// Attempt 1
if (await fetchApi()) { setLoading(false); return; }
// Attempt 2 after 2s delay
await new Promise(r => setTimeout(r, 2000));
if (await fetchApi()) { setLoading(false); return; }
// Both failed → degrade gracefully
```

### 2. Never Block with Error Screen

```typescript
// FORBIDDEN — blocks the entire component
if (error) {
  return <div className="error">...</div>;
}

// CORRECT — show empty state + non-blocking banner
{apiOffline && (
  <div className="banner">API offline — will auto-reconnect.</div>
)}
// ... rest of component renders normally (empty lists, 0 counts, etc.)
```

### 3. Background Recovery Poll

```typescript
// Poll every 30s until API comes back
const poll = setInterval(async () => {
  if (await fetchApi()) clearInterval(poll);
}, 30_000);
```

### 4. Astro Page Stats Fallback

```typescript
// FORBIDDEN — leave "—" placeholder forever
} catch { /* silently fail */ }

// CORRECT — show zeros + helpful message
} catch {
  setText('stat-pending', '0');
  setText('summary-remaining', 'Connect to API to see your tasks');
}
```

---

## Error UI Hierarchy

| Severity | UI Treatment | Example |
|----------|-------------|---------|
| **API offline** | Yellow banner, non-blocking, auto-retry | "API offline — will auto-reconnect" |
| **Auth required** | Redirect to login | 401/403 → `/login?redirect=/tasks` |
| **Partial failure** | Show what loaded, grey out failed section | News loaded, movers failed |
| **Rate limited** | Toast notification + cooldown timer | "Too many requests, retry in 30s" |
| **Invalid data** | Console.warn + skip bad items | Malformed task → filter out, show rest |

---

## Per-Component Checklist

Before shipping any island that fetches from API:

- [ ] Has auto-retry (2 attempts with delay)
- [ ] Error state does NOT block rendering (`if (error) return` is FORBIDDEN)
- [ ] Shows empty/zero state on failure (not error screen)
- [ ] Has non-blocking offline banner (yellow, dismissable)
- [ ] Has background recovery poll (30s interval)
- [ ] Cleanup: poll interval cleared on unmount
- [ ] Astro stats show "0" on failure (not "—")
- [ ] Loading skeleton shown during initial fetch only (not during retry)

---

## Affected Components

| Island | Status | Pattern |
|--------|--------|---------|
| `TaskManager.tsx` | ✅ Fixed | Auto-retry + banner + poll |
| `TaskCalendar.tsx` | ✅ OK | Demo-only, no API calls yet |
| `MarketDashboard.tsx` | ⚠️ Review | May have blocking error |
| `GoalManager.tsx` | ⚠️ Review | May have blocking error |
| `StrategyManager.tsx` | ⚠️ Review | May have blocking error |
| `PortfolioManager.tsx` | ⚠️ Review | May have blocking error |

---

## Enforcement

This document is referenced by:
- `.claude/governance/DATA-INTEGRITY.md` — companion data governance
- All island code reviews must verify against the checklist above

Any AI agent creating or modifying React islands MUST check this governance before adding `if (error) return` patterns.
