# Changelog

All notable changes to IntelliInvest v3 will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.14.0] — 2026-03-27

### Infrastructure (P0-1 Lite Streaming Upgrade)

- **SessionStore**: `ISessionStore` interface with InMemory / Redis / WriteThrough implementations (ADR-010)
- **TokenBudget**: Atomic Lua counter (Redis) + in-memory fallback with daily/monthly limits
- **HSM focus_stack**: Immutability fix preventing cross-session state contamination
- **AI Rate Limiter**: `IRateLimiter` interface injected via DI container
- **OTel Tracing**: 5 spans across chat streaming pipeline (`chat.stream`, `chat.session.load`, `chat.ai.call`, `chat.hsm.transition`, `chat.session.persist`)
- **OTel SDK Init**: Dynamic import of OpenTelemetry Node SDK with OTLP exporters
- **Structured Logging**: Pino logger replacing `consoleLogger`, JSON in production, pino-pretty in dev
- **Health Check**: Component-level status reporting (DB, session_store, AI) with overall status aggregation

### Frontend

- **ErrorBoundary**: `withErrorBoundary` HOC wrapping 8 major React islands (ChatPanel, PortfolioManager, StrategyManager, TaskManager, GoalManager, ConductDashboard, StrategyDetail, PortfolioDashboard)
- **AuthGuard**: Client-side route guard for SSG pages — redirects unauthenticated users to `/login?redirect=...`
- **Portfolio CRUD**: Interactive portfolio management in production track
- **Toast Notifications**: System-wide toast component for user feedback

### DevOps

- **GitHub Actions CI**: 4-job pipeline — quality (lint/typecheck/build/test), Playwright E2E, Lighthouse CI, Docker build smoke test
- **Docker**: Multi-stage Alpine production build with health check, non-root user, < 200MB image
- **Secrets Provider**: `ISecretsProvider` interface with `EnvSecretsProvider` (default) + `CloudflareSecretsProvider` stub, runtime `refresh()` support
- **Environment Matrix**: Validated 4 deployment configs (local-dev, docker-dev, staging, production)
- **Grafana Dashboard**: 7-panel chat pipeline dashboard (request rate, p95 latency, HSM transitions, AI fallback rate, session health, token budget, error rate)

### Quality

- 11 token-budget unit tests (daily/monthly limits, user isolation, Redis Lua mock)
- 8 container feature flag toggle tests (session store driver, token budget FF, rate limiter, telemetry)
- 12 session store E2E round-trip tests (multi-turn state evolution, TTL expiry, concurrent isolation, WriteThroughSessionStore DB persist)
- 7 environment matrix validation tests (4 deployment configs + secrets + observability + budget limits)
- 18 Playwright E2E core user flow tests (auth flow, auth guard redirect, cabin tab navigation, task view toggle, chat page, cross-tab integrity)
- API performance baseline script (autocannon: health, login, strategies, chat/stream, market/quotes)
- Lighthouse CI configuration (Performance >= 85, Accessibility >= 90)

### Test Summary

| Suite | Tests | Files |
|-------|-------|-------|
| API (Vitest) | 923 | 45 |
| Domain (Vitest) | 55 | — |
| Web (Playwright) | 18 | 1 |
| **Total** | **996** | — |

## [0.13.0] — 2026-03-xx

- HSM v1.03 streaming pipeline
- SSE card-based chat UI
- Semantic evaluation engine
- Focus stack state management
- Form card fast-path for structured inputs
