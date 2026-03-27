# v0.14.0 — Lite Production Hardening

This release completes 5 sprints (S11–S15) focused on observability, frontend production hardening, test coverage, deployment pipeline, and performance baseline.

## Highlights

**Observability** — OpenTelemetry tracing across the chat streaming pipeline with 5 spans, structured Pino logging, component-level health checks, and a Grafana dashboard for monitoring.

**Frontend Hardening** — ErrorBoundary wrapping for all major React islands, client-side auth guard for SSG pages, and production-track portfolio CRUD.

**Test Coverage** — 996 total tests (923 API + 55 domain + 18 Playwright E2E). New coverage for container feature flags, session store round-trips, environment matrix validation, and core user flows.

**Deployment Pipeline** — 4-job GitHub Actions CI (quality → E2E → Lighthouse → Docker), secrets provider interface with runtime refresh, and validated 4 deployment configurations.

## Infrastructure

- `ISessionStore` with InMemory / Redis / WriteThrough (ADR-010)
- `ITokenBudget` with atomic Redis Lua counter + in-memory fallback
- `ISecretsProvider` with `EnvSecretsProvider` + `CloudflareSecretsProvider` stub
- `IRateLimiter` injected via DI container
- OTel SDK dynamic initialization with OTLP exporters
- Pino structured logging (JSON prod, pretty dev)
- Health check with DB / session_store / AI component status

## Quality Metrics

| Metric | Value |
|--------|-------|
| API tests (Vitest) | 923 passing |
| Domain tests (Vitest) | 55 passing |
| Playwright E2E tests | 18 passing |
| Test files | 45+ |
| Deployment configs validated | 4 |

## Breaking Changes

None. All new env vars have backward-compatible defaults. The system works without Redis (degrades to in-memory implementations).

## Upgrade Notes

- No migration required from v0.13
- New optional env vars: `OTEL_ENABLED`, `OTEL_EXPORTER_ENDPOINT`, `LOG_LEVEL`, `SERVICE_NAME`, `SECRETS_PROVIDER`
- Docker image unchanged — same `Dockerfile` and `docker-compose.yml`
