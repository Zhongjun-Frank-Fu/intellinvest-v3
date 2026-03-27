# ADR-001: Monorepo with Turborepo + pnpm Workspaces

- **Status**: Accepted
- **Date**: 2025-01-15
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 is a full-stack AI investment platform comprising a Fastify API, an Astro frontend, and several shared libraries (domain models, AI orchestration, connectors, contracts, config, streaming, UI components, testing utilities). During v2 development, separate repositories led to version drift between shared types, duplicated CI pipelines, and painful cross-repo refactors.

We needed a repository strategy that:
- Keeps all code in one place for atomic cross-package changes
- Provides fast, incremental builds
- Supports independent package versioning if needed later
- Works with our existing pnpm dependency management

## Decision Drivers

- **Atomic commits**: Schema changes in `@intellinvest/domain` must be testable against `apps/api` in a single PR
- **Build performance**: 8 packages + 2 apps must build in under 60 seconds on CI
- **Developer ergonomics**: Single `pnpm dev` command to start everything
- **Ecosystem maturity**: Tool must be production-proven with active maintenance

## Considered Options

1. **Turborepo + pnpm workspaces** — Incremental builds, task caching, dependency-aware pipeline
2. **Nx** — Full-featured monorepo tool with generators, affected commands, and graph visualization
3. **Lerna** — Original JS monorepo tool, now maintained by Nx team
4. **Simple pnpm workspaces** — No build orchestration, just workspace linking

## Decision

Adopt **Turborepo v2.4+ with pnpm 9+ workspaces**.

### Configuration

```json
// turbo.json
{
  "globalDependencies": ["**/.env.*local"],
  "tasks": {
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**", ".astro/**"] },
    "dev": { "cache": false, "persistent": true },
    "test": { "dependsOn": ["build"], "outputs": ["coverage/**"] },
    "lint": { "dependsOn": ["^build"] },
    "typecheck": { "dependsOn": ["^build"] },
    "clean": { "cache": false }
  }
}
```

### Package Structure

```
intellinvest-v3/
  apps/
    api/          → @intellinvest/api (Fastify 5)
    web/          → @intellinvest/web (Astro 5)
  packages/
    ai/           → @intellinvest/ai
    config/       → @intellinvest/config
    connectors/   → @intellinvest/connectors
    contracts/    → @intellinvest/contracts
    domain/       → @intellinvest/domain
    streaming/    → @intellinvest/streaming
    testing/      → @intellinvest/testing
    ui/           → @intellinvest/ui
```

## Consequences

### Positive

- **Atomic changes**: A Drizzle schema change + API route update + contract schema update can be a single commit with full CI validation
- **Fast CI**: Turborepo remote caching + task hashing means unchanged packages skip builds entirely
- **Consistent tooling**: Single `tsconfig.base.json`, single ESLint config, single Prettier config
- **Simple DX**: `pnpm dev` starts API (3001) + Web (4321) simultaneously via Turbo

### Negative

- **Monorepo learning curve**: Developers must understand workspace protocol (`workspace:*`) and Turbo task dependencies
- **Single CI pipeline**: All packages build/test together; a broken test in `@intellinvest/ui` blocks `apps/api` deployment
- **Larger clone**: Full repository clone includes all packages even when working on one

### Risks

- **Turbo cache invalidation bugs** — Mitigation: CI runs with `--force` on release branches; development uses cache
- **pnpm workspace hoisting issues** — Mitigation: `shamefully-hoist=false` in `.npmrc`; explicit peer dependencies

## Related

- Implementation: `turbo.json`, `pnpm-workspace.yaml`, root `package.json`
- Deployment: ADR-001 §5 defines Docker Compose as fallback; primary target is Cloudflare Pages + Workers
