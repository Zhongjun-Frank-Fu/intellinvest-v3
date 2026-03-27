# Hardwired Mock Data Registry

Tracks all places where hardcoded/mock data is used as a placeholder for real API-driven or AI-generated logic. Each entry must be resolved before production release.

---

## HW-001: Portfolio Auto-Generate Button

| Field | Value |
|-------|-------|
| **Location** | `apps/web/src/islands/PortfolioManager.tsx` — `handleAutoGenerate()` |
| **Added** | 2026-03-22 |
| **Description** | "Auto-Generate Demo" button in the Paper Trading empty state seeds 2 hardcoded portfolios (Growth Portfolio + Income & Dividends) with static positions directly into localStorage. |
| **Mock Data** | `seedPortfolios` (2 portfolios) + `seedPositions` (10 positions) constants in the same file |
| **What it replaces** | Should be replaced with AI-generated portfolio recommendations based on user's risk profile, goals, and market conditions — or fetched from the API. |
| **Search marker** | `TODO(HARDWIRED)` in the source code |
| **Resolution criteria** | Button triggers an API call or AI agent that generates a personalized portfolio, not a static seed. |

---

## How to find all hardwired items

```bash
grep -rn "TODO(HARDWIRED)" apps/web/src/
```
