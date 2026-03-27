# ADR-002: Dual Database Strategy (SQLite + PostgreSQL)

- **Status**: Accepted (with planned amendment — see Risks)
- **Date**: 2025-01-20
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 needs a relational database for user data, investment strategies, portfolios, tasks, AI run logs, and audit events (32+ tables). The platform must support:

- Zero-config local development (no external database process)
- Production deployment on serverless platforms (Cloudflare Workers, Vercel Edge)
- Future scaling to thousands of concurrent users

## Decision Drivers

- **Development friction**: Requiring PostgreSQL locally increases setup time and introduces "works on my machine" issues
- **Serverless compatibility**: Cloudflare Workers cannot run a PostgreSQL client directly; need HTTP-based or embedded options
- **ORM consistency**: One schema definition must work across both database engines
- **Data integrity**: Foreign keys, transactions, and constraints must work identically in dev and prod

## Considered Options

1. **SQLite (libsql) for dev + PostgreSQL (Neon) for production** — via Drizzle ORM dual-dialect support
2. **PostgreSQL everywhere** — Local Docker + Neon for production
3. **SQLite everywhere** — Including production via Turso (libsql cloud)
4. **Prisma with provider switching** — Prisma's multi-provider support

## Decision

Use **Drizzle ORM v0.39+** with a driver-switching factory:

- **Development/Testing**: SQLite via `@libsql/client` (file-based or `:memory:`)
- **Production**: PostgreSQL via `@neondatabase/serverless` (Neon HTTP driver)
- **Driver selection**: `DB_DRIVER` environment variable (`sqlite` | `pg`)

### Implementation

```typescript
// packages/domain/src/db.ts
export function createDb(config: DbConfig) {
  if (config.driver === 'pg') return createPgDb(config.url);
  return createSqliteDb(config.url, config.authToken);
}
```

### SQLite Pragmas (Development)

```sql
PRAGMA journal_mode = WAL;        -- Write-Ahead Logging for concurrent reads
PRAGMA foreign_keys = ON;         -- Enforce referential integrity
PRAGMA synchronous = NORMAL;      -- Balance between safety and speed
PRAGMA busy_timeout = 5000;       -- 5s wait on locked tables
```

### Schema Convention

All tables defined with `sqliteTable()` in Drizzle. Column names use `snake_case`. Drizzle handles SQL dialect differences transparently.

## Consequences

### Positive

- **Zero-config dev**: `pnpm dev` works immediately — SQLite file auto-created at `./dev.db`
- **Fast tests**: In-memory SQLite (`createTestDb()`) — tests run in milliseconds, no Docker needed
- **Type safety**: Single Drizzle schema → TypeScript types used everywhere
- **Serverless-ready**: Neon HTTP driver works in Cloudflare Workers / Vercel Edge

### Negative

- **Dialect differences**: Some SQLite behaviors differ from PostgreSQL (e.g., `datetime('now')` vs `now()`, no native `uuid` type)
- **Schema drift risk**: Drizzle abstracts most differences, but raw SQL in migrations could diverge
- **Production SQLite temptation**: Easy to accidentally deploy SQLite to production

### Risks

- **SQLite in production** — `synchronous=NORMAL` is not crash-safe; single-file DB has no replication or HA
  - **Mitigation (planned, T-001)**: Add Zod refinement in `env.ts` to reject `DB_DRIVER=sqlite` when `NODE_ENV=production`
- **Migration management** — No migration files currently exist; schema changes are applied via `db:push`
  - **Mitigation (planned, T-016)**: Implement Drizzle Kit migration workflow with versioned SQL files
- **Connection pooling** — `createPgDb()` currently creates a single Neon connection, no pool configuration
  - **Mitigation (planned, T-001)**: Add `pool_size` and `idle_timeout` parameters to Neon driver config

## Related

- Implementation: `packages/domain/src/db.ts`, `packages/config/src/env.ts`
- Schema: `packages/domain/src/schema/`
- Testing: `packages/domain/src/db.ts:createTestDb()` (in-memory SQLite)
- Planned changes: T-001 (PostgreSQL enforcement), T-016 (Migration workflow)
