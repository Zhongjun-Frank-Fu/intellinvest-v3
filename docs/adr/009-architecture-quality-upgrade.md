# ADR-009: Architecture Quality Upgrade Roadmap

- **Status**: Proposed
- **Date**: 2026-03-25
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

A scenario-based quality attribute analysis of IntelliInvest v3 (conducted 2026-03-25) identified critical gaps in scalability, reliability, and security that must be addressed before production launch. The analysis evaluated 10 quality attributes across 20+ scenarios and produced a prioritized list of architectural improvements.

### Quality Attribute Assessment Summary

| Quality Attribute | Rating | Key Finding |
|------------------|--------|-------------|
| Performance | Medium | AI calls block for 30s; no async task queue |
| Security | Good | JWT non-revocable; no RBAC middleware; no CSRF double-submit |
| Reliability | Medium | SQLite not crash-safe in production; no automated backup |
| Scalability | Insufficient | SQLite single-writer; in-memory EventBus/RateLimiter |
| Maintainability | Excellent | Clean module structure; DI; consistent conventions |
| Testability | Medium | Backend strong (22 test files); frontend zero coverage |
| Deployability | Good | Docker + health checks; needs orchestration upgrade |
| Observability | Medium | Structured logging + trace IDs; no centralized collection or alerting |
| Interoperability | Excellent | Adapter pattern for brokers and market data providers |
| Conceptual Integrity | Excellent | Consistent naming, structure, and patterns throughout |

## Decision

Implement a **4-phase upgrade plan** with 17 tasks, ordered by dependency and priority.

---

## Phase 0: Foundation Hardening (Sprint 1)

Goal: Fix immediate production risks. No feature changes.

### T-001: Enforce PostgreSQL in Production

**Problem**: `docker-compose.yml` defaults to SQLite; `synchronous=NORMAL` is not crash-safe.

**Changes**:
- `packages/config/src/env.ts` — Add Zod `.refine()`: reject `sqlite` when `NODE_ENV=production`
- `packages/domain/src/db.ts` — Add connection pool config for Neon driver
- `docker-compose.yml` — Switch to `DB_DRIVER=pg`; add `postgres` service for local fallback
- `.env.example` — Add `DATABASE_URL` example

**Acceptance**: Production startup rejects SQLite; all 22 API tests still pass on in-memory SQLite.

### T-002: RateLimiter Abstraction + Redis Backend

**Problem**: `RateLimiter` uses `Map<string, number[]>` — memory leak on empty keys; no cross-instance sharing.

**Changes**:
- Extract `IRateLimiter` interface from existing `RateLimiter` class
- New `RedisRateLimiter` implementing sliding window via `ZRANGEBYSCORE`
- `container.ts` selects implementation based on `REDIS_URL` env var
- Add `REDIS_URL` to env schema (optional)

**Acceptance**: No `REDIS_URL` → memory fallback; with Redis → shared state across instances.

### T-003: EventBus Redis Implementation

**Problem**: `InProcessEventBus` uses `Map<string, Set<Handler>>` — events don't cross process boundaries.

**Changes**:
- New `RedisEventBus` implementing `IEventBus` via Redis Pub/Sub
- Extend `EVENT_BUS_IMPL` enum: `'in-process' | 'queue' | 'redis'`
- Factory in `container.ts` uses environment to select implementation

**Acceptance**: Two bus instances via Redis receive the same published event.

### T-004: JWT Token Revocation

**Problem**: `auth.ts` only checks JWT signature and expiry; no revocation within 15m TTL.

**Changes**:
- New `ITokenRevocationStore` interface + memory/Redis implementations
- `authenticate` pre-handler checks revocation list
- `POST /logout` adds tokens to blacklist with TTL = remaining expiry
- New `POST /revoke-all` endpoint for password changes

**Acceptance**: Logout invalidates access token immediately; blacklist auto-cleans via TTL.

---

## Phase 1: Performance & Resilience (Sprint 2)

Goal: Fix user-facing latency and failure handling.

### T-005: AI Request Async Task Queue

**Problem**: `orchestrator.execute()` blocks for up to 30s synchronously.

**Changes**:
- New `packages/ai/src/queue/` — BullMQ task queue (Redis) with memory fallback
- New `ai_task_runs` table (id, status, input, output, error, timestamps)
- Strategy/Report/Task generation → enqueue + return 202 with `task_id`
- New status polling endpoint per module
- Backward compat: `?sync=true` query param preserves synchronous behavior

**Acceptance**: Enqueue returns < 500ms; completed tasks retrievable by `task_id`.

### T-006: Provider-Specific Prompt Overrides

**Problem**: Fallback provider receives same prompt; different models may fail JSON parsing.

**Changes**:
- `PromptSpec` gains `provider_overrides` field
- Orchestrator merges overrides when switching providers
- Cover `chat-respond`, `strategy-generate`, `report-generate` use cases

### T-007: Market Data Sync Concurrency + Batch Writes

**Problem**: Serial API calls + per-row DB inserts during market sync.

**Changes**:
- `p-limit(3)` for concurrent adapter calls
- `batchUpsertQuotes()` in MarketRepository (single transaction)
- Skip OPEN circuit breakers automatically

### T-008: Degradation Transparency

**Problem**: Mock/cached data returned without user awareness.

**Changes**:
- `ok()` envelope gains optional `meta: { degraded, data_source, data_age_ms }`
- Market routes populate `meta` based on adapter state
- Frontend shows yellow banner when `degraded=true`

---

## Phase 2: Security & Observability (Sprint 3)

Goal: Production-grade security controls and monitoring.

### T-009: Declarative Permission Middleware

**Problem**: `verifyOwnership()` must be manually called per route — easy to forget.

**Changes**:
- New `requireRole()` and `requireOwner()` preHandler factories
- Migrate all user-scoped routes to declarative style
- CI lint: routes with `/:id` must have ownership check

### T-010: Secrets Manager Integration

**Problem**: 10+ API keys as plaintext env vars; no rotation strategy.

**Changes**:
- New `loadSecrets()` supporting env/Cloudflare/AWS backends
- `SECRETS_PROVIDER` env var (default: `env`)
- Called at server startup before `parseEnv()`

### T-011: OpenTelemetry Integration

**Problem**: Pino logs + trace IDs exist but no centralized collection, metrics, or alerting.

**Changes**:
- New `telemetry.ts` — OTel SDK init (traces + metrics)
- Spans in orchestrator: `ai.execute`, `ai.budget_check`, `ai.provider_call`
- Metrics: `ai.request.duration_ms`, `api.request.duration_ms`, `market.circuit_breaker.state`
- `OTEL_ENABLED=false` default → zero overhead when off

### T-012: Anomaly Detection Rules

**Problem**: Audit events recorded but no alerting on suspicious patterns.

**Changes**:
- Rule engine subscribing to audit events
- Rules: brute force login, repeated 403s, rate limit bypass
- Async processing; results written to `audit_events` + logs

### T-013: CSRF Double-Submit Protection

**Problem**: `SameSite=strict` only in production; no CSRF token mechanism.

**Changes**:
- `@fastify/csrf-protection` with double-submit cookie
- Frontend `ApiClient` sends `x-csrf-token` on mutations
- GET/HEAD/OPTIONS exempt

---

## Phase 3: Testing & Documentation (Sprint 4)

Goal: Long-term maintainability and knowledge preservation.

### T-014: Frontend Test Infrastructure

**Problem**: Zero test files in `apps/web/src/`.

**Changes**:
- Vitest + React Testing Library + jsdom config
- Tests for 5 core islands: PortfolioManager, ChatInterface, GoalManager, StrategyBuilder, TaskTracker
- ≥ 3 test cases per island; ≥ 60% coverage for islands directory

### T-015: E2E Critical Path Tests

**Changes**:
- Playwright setup with `webServer` config (API + Web)
- 3 flows: auth, strategy creation, portfolio management
- Mock AI provider; total runtime < 2 minutes

### T-016: Drizzle Migration Workflow

**Problem**: No migration files; schema changes via `db:push` only.

**Changes**:
- `drizzle.config.ts` in domain package
- `migrations/` directory for versioned SQL files
- `runMigrations()` called on production startup
- Scripts: `db:generate`, `db:migrate`, `db:push`

### T-017: ADR Documentation

**Problem**: Code references ADR-001, ADR-008 etc. but no files exist.

**Changes**:
- `docs/adr/` directory with template + 8 ADRs (001-008)
- Each ADR: Context → Decision → Consequences → Risks → Related files

---

## New Environment Variables

All optional with backward-compatible defaults:

| Variable | Default | Task | Purpose |
|----------|---------|------|---------|
| `REDIS_URL` | _(empty = memory)_ | T-002 | Redis for rate limiter, event bus, token revocation, task queue |
| `SECRETS_PROVIDER` | `env` | T-010 | Secret loading backend |
| `OTEL_ENABLED` | `false` | T-011 | OpenTelemetry toggle |
| `OTEL_EXPORTER_ENDPOINT` | _(empty)_ | T-011 | OTel collector address |

## Consequences

### Positive

- Addresses all 5 critical quality attribute gaps identified in analysis
- Every change is backward-compatible (feature flags, optional env vars, interface abstractions)
- Redis is the single new infrastructure dependency; all uses degrade gracefully without it
- Testing coverage expands from backend-only to full-stack

### Negative

- Redis becomes a soft dependency for production; operational complexity increases
- 4-sprint timeline delays feature development
- Async AI pattern changes frontend interaction model

### Risks

- **Scope creep** — Each task is scoped and independently deliverable; resist expanding scope within tasks
- **Redis operational burden** — Use managed Redis (Upstash, ElastiCache) to minimize ops
- **Frontend migration** — Async AI requires frontend polling/WebSocket; phase gradually with `?sync=true` escape hatch

## Related

- Quality attribute analysis: Conducted 2026-03-25
- All ADRs in `docs/adr/` — This ADR references planned changes in T-001 through T-017
- Implementation tracking: GitHub project board (to be created)
