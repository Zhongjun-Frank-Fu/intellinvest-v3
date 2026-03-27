# QAR Cross-Audit: Sprint 0-7

| Field | Value |
|-------|-------|
| Audit Date | 2026-03-17 |
| Scope | Sprint 0-7 (all completed sprints) |
| Baseline | [QUALITY_ATTRIBUTE_REQUIREMENTS.md](QUALITY_ATTRIBUTE_REQUIREMENTS.md) |
| Method | Automated code inspection + pattern matching |

---

## Scorecard

| # | Quality Attribute | Priority | Status | Score |
|---|-------------------|----------|--------|-------|
| QA-01 | Performance | P0 | Adequate | 6/10 |
| QA-02 | Reliability | P0 | Good | 7/10 |
| QA-03 | Security | P0 | Good (1 critical) | 7/10 |
| QA-04 | Auditability | P0 | Good | 8/10 |
| QA-05 | Modifiability | P1 | Good | 8/10 |
| QA-06 | Testability | P1 | Excellent infra, gaps in coverage | 7/10 |
| QA-07 | Usability | P1 | Good | 8/10 |
| QA-08 | Observability | P1 | Adequate | 5/10 |
| QA-09 | Scalability | P2 | N/A (deferred) | — |
| QA-10 | Deployability | P2 | Partial | 5/10 |
| QA-11 | Cost Efficiency | P2 | Good | 7/10 |
| QA-12 | Accessibility | P2 | Partial | 6/10 |

---

## Findings by QA

### QA-01 Performance (6/10)

**Pass:**
- Pagination on all list endpoints via `parsePagination()` utility
- Parallel queries in some repositories
- Astro static SSG reduces JS payload
- Minimal frontend dependencies (no lodash/moment)

**Fail / Risk:**
- [ ] **SQLite pragmas missing in db-init.ts** — `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL` not set at app startup (set only in `packages/domain/src/db.ts` for package-level, but `apps/api/src/db-init.ts` may override)
- [ ] **N+1 in task generation** — `strategy/routes.ts:392-436` loops per-tactic to generate tasks, sequential AI calls instead of batch
- [ ] **No connection pooling** — Single SQLite connection, no pool config for PostgreSQL path
- [ ] **No performance baselines measured** — S10 not started, no autocannon/Lighthouse data

### QA-02 Reliability (7/10)

**Pass:**
- `safePublish()` correctly wraps event publishing in try/catch with logging
- `parseBodyWithSchema()` validates all request inputs with Zod
- `verifyOwnership()` / `ownershipPreHandler()` consistently applied
- AI provider fallback chain (Anthropic primary, OpenAI fallback)
- BudgetChecker prevents token over-consumption

**Fail / Risk:**
- [ ] **No DB transaction wrapping** — Task generation chain (create tactics + tasks + daily tasks) has no transaction; partial failure leaves inconsistent data
- [ ] **No idempotency_key** — QA-02-S06 requires OrderRequest dedup, not implemented
- [ ] **No circuit breaker** — QA-02 retry matrix specifies circuit breakers for external APIs, not implemented
- [ ] **In-memory EventBus loses events on restart** — No persistence/replay mechanism

### QA-03 Security (7/10)

**Pass:**
- HSTS, X-Content-Type-Options, X-Frame-Options, CSP headers set in `plugins/security-headers.ts`
- JWT via httpOnly cookies (access + refresh), not localStorage
- CORS properly restrictive (whitelist mode)
- Rate limiting: 100 req/min global, per-user AI rate limiter
- `verifyOwnership()` on all user-scoped resources
- Password hashing with proper algorithms

**Critical:**
- [ ] **CRITICAL: .env contains real API keys** — `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` present in committed `.env` file; must rotate immediately and use vaulting
- [ ] **Hardcoded demo credentials** — `demov1.1-chat.astro` line ~1692 contains embedded auth tokens

**Fail / Risk:**
- [ ] **No CSRF protection** — QA-03-S06 requires CSRF token validation; not implemented (partially mitigated by SameSite cookies)
- [ ] **Cookie security flags unverified** — HttpOnly confirmed, but Secure flag and SameSite=Strict need production verification
- [ ] **No DOMPurify** — QA-03-S02 requires XSS filtering for community content; not found in code

### QA-04 Auditability (8/10)

**Pass:**
- `trace_id` generated per request via `plugins/trace.ts` using AsyncLocalStorage
- X-Trace-Id header propagated to responses
- Audit plugin logs all mutations (non-GET requests) as `audit.api_request` events
- `AIRun` table records prompt_id, version, input/output tokens, latency, trace_id
- StrategyVersion provides immutable version history

**Fail / Risk:**
- [ ] **Audit events not tested for coverage** — No test verifying all Command operations produce AuditEvent
- [ ] **No ReportVersion.input_snapshot** — QA-04-S03 requires input snapshots for reports; report.generate creates report but snapshot completeness unverified

### QA-05 Modifiability (8/10)

**Pass:**
- Clean DI container in `container.ts` — all repos/services injected
- Module registration pattern isolates routes (12 modules, each with `register(app, container)`)
- No cross-module direct DB access — all through repository layer
- AI provider abstraction via ProviderRegistry with adapter pattern
- PromptSpec registry decouples prompts from business logic
- packages/contracts provides shared type definitions

**Fail / Risk:**
- [ ] **IdentityService lives in apps/api** — not extracted to packages/domain, reducing reusability
- [ ] **Container.orchestrator is optional** — every AI endpoint must null-check; should use null object pattern
- [ ] **In-memory EventBus limits distribution** — cannot scale to multi-server

### QA-06 Testability (7/10)

**Pass:**
- Excellent test infrastructure: `createFullTestApp()` + `registerAndLogin()` in test-app.ts
- In-memory SQLite for test isolation (no DB mocking)
- 14 test files covering: auth, chat, container, e2e-flow, identity, ownership, plugins, portfolio, security, server, strategy, task, api-interface
- Comprehensive security test suite (JWT expiry, CORS, rate limiting, input validation)
- E2E flow test covers: register -> login -> goal -> strategy -> activate -> tasks -> complete

**Fail / Risk:**
- [ ] **No coverage reporting configured** — vitest exists but no `--coverage` output
- [ ] **Community module has no dedicated tests** — cloning, reviews, publish/unlist untested
- [ ] **Execution module tests unclear** — approve/reject flow may not be individually tested
- [ ] **AI orchestrator not mocked in tests** — tests may attempt real API calls or fail on missing keys
- [ ] **No concurrency/race condition tests** — critical for financial operations

### QA-07 Usability (8/10)

**Pass:**
- OnboardingWizard: 6-step flow completable in one session (2-3 minutes)
- Core operations all ≤3 steps (create goal: 2, complete task: 1, generate strategy: 2)
- Clear progress bar with percentage in onboarding
- Skip buttons for non-critical steps

**Fail / Risk:**
- [ ] **No offline/disconnect handling** — QA-07-S04 requires input preservation during network loss
- [ ] **No React Error Boundary** — unhandled errors crash the entire island

### QA-08 Observability (5/10)

**Pass:**
- Trace ID propagation via AsyncLocalStorage + X-Trace-Id header
- Audit plugin captures mutations
- AIRun table tracks per-call metrics (tokens, latency, provider, model)
- Fastify built-in structured logging (pino)

**Fail / Risk:**
- [ ] **Very sparse business logging** — modules don't log key operations (strategy created, task completed, etc.)
- [ ] **No metrics collection** — QA-08-M defines 30+ metrics, none are instrumented
- [ ] **No alerting rules** — QA-08-A defines 14 alert rules, none are configured
- [ ] **No health check metrics** — `/v3/health` returns status but no DB/AI provider health
- [ ] **No frontend error reporting** — client-side errors not captured

### QA-10 Deployability (5/10)

**Pass:**
- GitHub Actions CI yml exists
- pnpm monorepo + turbo build pipeline
- .env.example template available

**Fail / Risk:**
- [ ] **CI pipeline unverified** — never pushed to test green status
- [ ] **wrangler.toml unverified** — Cloudflare deployment config untested
- [ ] **No staging environment** — only local dev
- [ ] **No rollback procedure tested**

### QA-12 Accessibility (6/10)

**Pass:**
- ARIA labels on TaskTracker buttons, Toast notifications, ThemeToggle
- Semantic HTML in onboarding wizard (progress bar with aria-valuenow)
- Role attributes on status/alert elements

**Fail / Risk:**
- [ ] **No visible focus styles** — Tailwind used but no explicit focus ring configuration
- [ ] **Dropdown menus use onclick only** — no keyboard event handlers (chat-more-dd, etc.)
- [ ] **No screen reader testing evidence**
- [ ] **Color contrast unverified** — WCAG 4.5:1 ratio not measured

---

## Critical Action Items (Priority Order)

### P0 — Must Fix Now

| # | Issue | QA | Severity | Est |
|---|-------|-----|----------|-----|
| 1 | **Rotate exposed API keys in .env** | QA-03 | CRITICAL | 0.5h |
| 2 | **Remove hardcoded credentials from chat page** | QA-03 | CRITICAL | 0.5h |
| 3 | **Add SQLite pragmas** (WAL, foreign_keys) to db-init.ts | QA-01 | HIGH | 0.5h |
| 4 | **Wrap task generation in DB transaction** | QA-02 | HIGH | 2h |

### P1 — Should Fix This Sprint

| # | Issue | QA | Est |
|---|-------|-----|-----|
| 5 | Add React Error Boundary to island wrapper | QA-07 | 2h |
| 6 | Add idempotency_key to execution approve flow | QA-02 | 4h |
| 7 | Mock AI orchestrator in test setup | QA-06 | 2h |
| 8 | Configure vitest coverage reporting | QA-06 | 1h |
| 9 | Add DOMPurify for community content rendering | QA-03 | 2h |
| 10 | Batch task generation (eliminate N+1) | QA-01 | 4h |

### P2 — Plan for Next Phase

| # | Issue | QA | Est |
|---|-------|-----|-----|
| 11 | Implement circuit breaker for external APIs | QA-02 | 1d |
| 12 | Add business operation logging to all modules | QA-08 | 1d |
| 13 | Instrument QA-08 metrics (at least top 10) | QA-08 | 2d |
| 14 | Add community/execution dedicated test files | QA-06 | 1d |
| 15 | Add keyboard handlers to dropdown menus | QA-12 | 0.5d |
| 16 | Configure CSRF protection | QA-03 | 0.5d |
| 17 | Add offline input preservation | QA-07 | 1d |
| 18 | Add visible focus styles (Tailwind ring) | QA-12 | 0.5d |

---

## QAR Checklist Status (from QAR doc section 6)

### P0 Must Pass

- [ ] QA-01: All API p95 < 200ms (non-AI) — **NOT MEASURED** (S10 pending)
- [ ] QA-02: All external APIs have retry + fallback — **PARTIAL** (AI fallback yes, no circuit breaker)
- [ ] QA-02: idempotency_key dedup — **NOT IMPLEMENTED**
- [ ] QA-02-SLA: Monthly uptime >= 99.5% — **NOT MEASURED**
- [x] QA-03: user_id isolation 100% coverage — **PASS**
- [x] QA-04: All Commands produce AuditEvent — **PASS** (audit plugin on all mutations)
- [x] QA-04: trace_id flows end-to-end — **PASS**

### P1 Should Pass

- [x] QA-05: New LLM provider / connector doesn't touch business modules — **PASS**
- [x] QA-06: Modules independently testable — **PASS**
- [ ] QA-06: CI < 10 min — **UNVERIFIED**
- [x] QA-07: Onboarding completable in single session — **PASS**
- [ ] QA-08: All alert metrics instrumented — **FAIL** (0/14 rules configured)
- [ ] QA-08: Structured JSON logging with trace_id — **PARTIAL** (trace_id yes, business logging sparse)

### P2 Should Pass

- [ ] QA-09: API horizontally scalable — **DEFERRED**
- [ ] QA-10: Zero-downtime deployment — **UNVERIFIED**
- [x] QA-11: Token consumption trackable per use_case — **PASS** (AIRun table)
- [ ] QA-12: WCAG 2.1 AA — **PARTIAL** (ARIA yes, keyboard/contrast gaps)
