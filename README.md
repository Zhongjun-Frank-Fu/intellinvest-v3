# IntelliInvest v3

AI-driven investment advisory platform.

## Tech Stack

- **Runtime**: Node.js 20+, pnpm 9+
- **Build**: Turborepo, TypeScript 5.7
- **API**: Fastify 5, Drizzle ORM, Zod
- **Web**: Astro 5, React 19, Tailwind 4
- **AI**: Anthropic SDK, OpenAI SDK
- **Database**: SQLite (libsql) / PostgreSQL (Neon)
- **Testing**: Vitest
- **Linting**: ESLint + typescript-eslint, Prettier

## Monorepo Structure

```
apps/
  api/          Fastify REST API server
  web/          Astro + React frontend

packages/
  ai/           AI provider integrations (Anthropic, OpenAI)
  config/       Environment validation (Zod schemas)
  connectors/   External data connectors (brokers, market data)
  contracts/    JSON Schema registry + AJV validators
  domain/       Database schema (32+ tables), repositories, events
  streaming/    Real-time data pipelines (Kafka-ready, in-memory fallback)
  testing/      Shared test utilities
  ui/           Shared React component library

docs/
  adr/          Architecture Decision Records (ADR-001 through ADR-009)
```

## Getting Started

```bash
# Install dependencies
pnpm install

# Copy environment config
cp .env.example .env
# Edit .env — set ANTHROPIC_API_KEY and JWT_SECRET at minimum

# Run all packages in dev mode
pnpm dev

# API only
cd apps/api && pnpm dev
```

## Environment Variables

### Required

| Variable | Default | Description |
|----------|---------|-------------|
| `ANTHROPIC_API_KEY` | — | Anthropic API key (required for AI features) |
| `JWT_SECRET` | — | Min 32 chars (required) |

### Database

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_DRIVER` | `sqlite` | `sqlite` (dev) or `pg` (production) |
| `DATABASE_URL` | — | PostgreSQL connection string (required when `DB_DRIVER=pg`) |
| `SQLITE_PATH` | `./dev.db` | SQLite file path |

### AI

| Variable | Default | Description |
|----------|---------|-------------|
| `AI_PROVIDER` | `anthropic` | `anthropic` or `openai` |
| `OPENAI_API_KEY` | — | OpenAI API key (fallback provider) |
| `AI_RATE_LIMIT_MAX` | `20` | Max AI requests per window per user |
| `AI_RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit sliding window (ms) |
| `AI_BUDGET_DAILY_TOKENS` | `100000` | Per-user daily token budget |
| `AI_BUDGET_MONTHLY_TOKENS` | `2000000` | Per-user monthly token budget |

### Infrastructure (Optional)

| Variable | Default | Description |
|----------|---------|-------------|
| `REDIS_URL` | _(empty)_ | Redis URL — enables shared rate limiting, event bus, token revocation |
| `EVENT_BUS_IMPL` | `in-process` | `in-process`, `queue`, or `redis` |
| `SECRETS_PROVIDER` | `env` | Secret loading backend: `env`, `cloudflare`, `aws` |
| `OTEL_ENABLED` | `false` | Enable OpenTelemetry traces and metrics |
| `OTEL_EXPORTER_ENDPOINT` | _(empty)_ | OTel collector endpoint |

### Logging

| Variable | Default | Description |
|----------|---------|-------------|
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `SERVICE_NAME` | `intellinvest-api` | Service identifier for logs and traces |
| `NODE_ENV` | `development` | `development`, `production`, `test` |

See `.env.example` for the full list including market data provider keys and feature flags.

## Scripts

```bash
pnpm build       # Build all packages (dependency-ordered)
pnpm test        # Run all tests
pnpm lint        # ESLint across all packages
pnpm typecheck   # TypeScript type checking
pnpm format      # Prettier formatting
```

## Database

SQLite is the default for local development. **Production must use PostgreSQL** (enforced by startup validation when `NODE_ENV=production`).

```bash
# Local development (default)
DB_DRIVER=sqlite
SQLITE_PATH=./dev.db

# Production
DB_DRIVER=pg
DATABASE_URL=postgres://user:pass@host/db
```

Drizzle ORM manages the schema. Push schema changes:

```bash
cd packages/domain
pnpm db:push        # Apply schema to dev database
pnpm db:generate    # Generate migration files
pnpm db:migrate     # Run pending migrations (production)
```

## Testing

```bash
pnpm test                    # All tests via Turbo
cd apps/api && pnpm test     # API tests only (22 test files)
```

Coverage thresholds: 80% statements, 70% branches, 85% functions.

Tests run against in-memory SQLite — no external database required.

## API Modules

| Module | Prefix | Description |
|--------|--------|-------------|
| **Identity** | `/v3/identity` | Register, login, profile, token refresh |
| **Strategy** | `/v3/strategies` | Goals, strategies, tactics, AI generation |
| **Portfolio** | `/v3/portfolios` | Positions, sync with brokers |
| **Tasks** | `/v3/tasks` | Daily investment task generation and lifecycle |
| **Chat** | `/v3/chat` | AI chat with SSE streaming (HSM state machine) |
| **Execution** | `/v3/execution` | Order intents, requests, results |
| **Market** | `/v3/market` | Snapshots, quotes, sentiment, news |
| **Report** | `/v3/reports` | AI-generated portfolio reports |
| **Notification** | `/v3/notification` | User notifications |
| **Community** | `/v3/community` | Strategy sharing and reviews |
| **Audit** | `/v3/audit` | Audit event log (admin) |
| **Health** | `/v3/health` | Liveness and readiness probes |

## Architecture Decisions

Architecture Decision Records are maintained in [`docs/adr/`](docs/adr/):

| ADR | Title | Status |
|-----|-------|--------|
| [001](docs/adr/001-monorepo-turborepo.md) | Monorepo with Turborepo + pnpm | Accepted |
| [002](docs/adr/002-dual-database-strategy.md) | Dual Database Strategy (SQLite + PostgreSQL) | Accepted |
| [003](docs/adr/003-jwt-cookie-authentication.md) | JWT Authentication via httpOnly Cookies | Accepted |
| [004](docs/adr/004-event-driven-architecture.md) | Event-Driven Architecture with Pluggable Bus | Accepted |
| [005](docs/adr/005-ai-orchestrator-design.md) | AI Orchestrator with Provider Fallback + Budget | Accepted |
| [006](docs/adr/006-astro-islands-frontend.md) | Astro 5 SSG with React 19 Islands | Accepted |
| [007](docs/adr/007-contract-first-api-design.md) | Contract-First API Design with JSON Schema | Accepted |
| [008](docs/adr/008-token-usage-tracking.md) | AI Token Usage Tracking and Budget Enforcement | Accepted |
| [009](docs/adr/009-architecture-quality-upgrade.md) | Architecture Quality Upgrade Roadmap | Proposed |

## Architecture Quality Upgrade Roadmap

A scenario-based quality attribute analysis (2026-03-25) identified improvements across 4 phases. See [ADR-009](docs/adr/009-architecture-quality-upgrade.md) for the full plan.

### Phase 0 — Foundation Hardening
- **T-001**: Enforce PostgreSQL in production (reject SQLite via Zod refinement)
- **T-002**: RateLimiter abstraction + Redis backend
- **T-003**: EventBus Redis implementation (cross-instance events)
- **T-004**: JWT token revocation list

### Phase 1 — Performance & Resilience
- **T-005**: AI request async task queue (BullMQ, return 202 + task_id)
- **T-006**: Provider-specific prompt overrides for fallback
- **T-007**: Market data sync concurrency control + batch writes
- **T-008**: Degradation transparency (response `meta.degraded` flag)

### Phase 2 — Security & Observability
- **T-009**: Declarative `requireRole()` / `requireOwner()` middleware
- **T-010**: Secrets manager integration (Cloudflare/AWS)
- **T-011**: OpenTelemetry traces + metrics
- **T-012**: Anomaly detection rules (brute force, 403 patterns)
- **T-013**: CSRF double-submit cookie protection

### Phase 3 — Testing & Documentation
- **T-014**: Frontend test infrastructure (Vitest + React Testing Library)
- **T-015**: E2E critical path tests (Playwright)
- **T-016**: Drizzle migration workflow (versioned SQL files)
- **T-017**: ADR documentation library

## Deployment

### Docker Compose (Local / Staging)

```bash
docker compose up
# API: http://localhost:3001
# Web: http://localhost:4321
```

### Production Target

Cloudflare Pages (Web) + Cloudflare Workers or Docker (API) + Neon PostgreSQL.
