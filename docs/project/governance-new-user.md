# New User Governance Rules

**Version**: 1.0
**Date**: 2026-03-24
**Scope**: All modules — defines how the system treats a user from registration through full activation

---

## 1. User Lifecycle States

```
REGISTERED → ONBOARDING → ACTIVE → [SUSPENDED | ARCHIVED]
```

| State | `onboardingStatus` | Description |
|-------|-------------------|-------------|
| **Registered** | `pending` | Account created, no profile data, no business data |
| **Onboarding** | `in_progress` | User started onboarding wizard but not completed |
| **Active** | `completed` | Onboarding done, full access to all features |
| **Suspended** | N/A | Admin action — read-only access |

---

## 2. Module-Level Empty States

When a new user registers, ALL business modules start at zero:

| Module | Initial State | Empty State Behavior |
|--------|--------------|---------------------|
| **Chat** | 0 conversations | Welcome screen with 6 suggestion chips |
| **Goals** | 0 goals | Empty state: "Set your first investment goal" CTA |
| **Strategy** | 0 strategies | Empty state: "Generate your first AI strategy" CTA |
| **Tasks** | 0 tasks | Empty state: "Generate tasks from a strategy" CTA |
| **Portfolio** | 0 portfolios | Empty state: "Create your first portfolio" CTA |
| **Reports** | 0 reports | Empty state: "Generate your first report" CTA |
| **Market** | Read-only | Always available — no user data required |
| **Community** | Deep setup | User can browse but cannot post until profile complete |
| **Execution** | 0 trade intents | Empty state: "No pending trades" |

---

## 3. Onboarding Checklist (Getting Started)

Dashboard displays a 6-step checklist for new users:

| Step | Description | Completion Trigger | Auto-Checked |
|------|------------|-------------------|-------------|
| 1 | Create your account | User exists in DB | ✅ Yes (on register) |
| 2 | Complete onboarding | `onboardingStatus = 'completed'` | ✅ Yes (on wizard finish) |
| 3 | Set your first investment goal | `goals.count > 0` for this user | No |
| 4 | Generate an AI strategy | `strategies.count > 0` for this user | No |
| 5 | Review your portfolio | `portfolios.count > 0` for this user | No |
| 6 | Complete your first task | Any `daily_task.status = 'completed'` | No |

**Rule**: Steps 3-6 must query real API data, not hardcoded flags.

---

## 4. Data Isolation Rules

| Rule | Description |
|------|------------|
| **User-scoped data** | All business data (goals, strategies, tasks, portfolios, reports, conversations) is filtered by `user_id` |
| **No cross-user access** | API enforces `conversation.userId === request.user.sub` on all endpoints |
| **Community is shared** | Community posts are visible to all users; authorship tracked by `user_id` |
| **Market is global** | Market data has no user ownership — read-only for all |

---

## 5. Demo User Accounts

| Account | Role | Purpose | Initial Data |
|---------|------|---------|-------------|
| `demo@intellinvest.dev` | Default Demo | Primary test account with existing data | Has conversations, may have goals/strategies |
| `alice@demo.intellinvest.dev` | Growth Investor | Fresh new user | Empty — 0 across all modules |
| `bob@demo.intellinvest.dev` | Conservative Saver | Fresh new user | Empty — 0 across all modules |
| `charlie@demo.intellinvest.dev` | Day Trader | Fresh new user | Empty — 0 across all modules |
| `diana@demo.intellinvest.dev` | ESG Investor | Fresh new user | Empty — 0 across all modules |
| `evan@demo.intellinvest.dev` | Retirement Planner | Fresh new user | Empty — 0 across all modules |

**Rule**: The 5 fresh users (Alice–Evan) must always start with zero business data. They exist to test the full new-user journey from login → onboarding → first goal → first strategy → first task.

---

## 6. Auto-Login Behavior

| Scenario | Behavior |
|----------|----------|
| No session cookie | ProdLayout `ensureAuth()` auto-logs in with `demo@intellinvest.dev` |
| Valid session cookie | Skip auto-login, use existing session |
| API unavailable | Show mock data in demo mode (no API writes) |
| Explicit login via `/login` page | User-chosen account, overrides auto-login |

**Rule**: Auto-login is a convenience for development/demo. In production, auto-login should be disabled and replaced with a proper login redirect.

---

## 7. Community Module — Deep Setup State

For new users, Community operates in a "deep setup" mode:

| Capability | New User (pending) | Active User (completed) |
|-----------|-------------------|----------------------|
| Browse posts | ✅ Yes | ✅ Yes |
| View strategies | ✅ Yes | ✅ Yes |
| Like / Bookmark | ❌ No — prompt to complete onboarding | ✅ Yes |
| Post / Comment | ❌ No — prompt to complete onboarding | ✅ Yes |
| Share strategy | ❌ No — must have ≥1 strategy | ✅ Yes |

---

## 8. Frontend Display Rules

### Dashboard
- **New user**: Show "Welcome, {displayName}!" + Getting Started checklist
- **Active user**: Show portfolio summary + daily tasks + AI insights

### Sidebar
- **User profile**: Display real `displayName` from API `/me`, not hardcoded mock
- **Conversations**: Load from API, scoped to authenticated user
- **Plan badge**: Show "Free Plan" for all demo users

### IS_NEW_USER Flag
- **Current**: Hardcoded `true` in `mock-data.ts`
- **Target**: Replace with runtime check: `user.onboardingStatus !== 'completed'`
- **Migration path**: Phase out `IS_NEW_USER` flag in favor of API-driven state

---

## 9. Data Seed Rules (for testing)

When resetting to a clean state:

```
1. Keep all 6 user accounts (demo + 5 fresh)
2. Delete all conversations, goals, strategies, tasks, portfolios, reports for fresh users
3. Preserve demo@intellinvest.dev data as the "experienced user" reference
4. Community seed data (if any) is shared and not deleted
5. Market data is external/global and never user-specific
```

---

## 10. Future: Production User Governance

When moving beyond demo:

1. Remove auto-login from ProdLayout
2. Enforce `/login` redirect for unauthenticated access
3. Add email verification step after registration
4. Add "Plan" concept (Free/Pro/Enterprise) with feature gating
5. Add user settings persistence (theme, language, notification preferences)
6. Add account deletion / data export (GDPR compliance)
