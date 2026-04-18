# CLAUDE.md — AI Coding Conventions

## Project Context (READ FIRST)

**Stack**: TypeScript-first ESM monorepo. Astro 5.5 SSG + React 19 islands (frontend), Fastify 5.2 (backend), Drizzle ORM + Neon PostgreSQL (prod) / libsql SQLite (dev), Turborepo + pnpm workspaces. Deployed to Cloudflare Pages (web) + Fly.io (api).

**Module system**: All packages use `"type": "module"`. **Always use ES module imports** (`import x from './y.js'`). NEVER use `require()`. Always use `.js` extension in relative imports (TS source still uses `.ts` files, but imports point at `.js`).

**Env file locations**: Web env lives in `apps/web/.env` (NOT root). API env in `.env` at repo root. `PUBLIC_API_URL` is a build-time variable for the web app — production must be `/api`, never `https://intellinvest-api.fly.dev` (cross-origin breaks SameSite=Lax cookies).

**Two-track frontend** (see Frontend Environment Isolation section): production pages have NO prefix, demo pages start with `demov1.1-`. **Production work must use production routes** — never default to demo/dev routes for screenshots, walkthroughs, or smoke tests.

**Hooks active**: This repo has 7 PostToolUse hooks in `.claude/settings.json` (Prettier, cross-ref check, package tests, contract validators, monorepo typecheck, ESLint --fix, astro check). Edits to `.ts/.tsx` files automatically run typecheck + tests + lint — wait for them rather than re-running manually.

## Anti-Regression Rules (MANDATORY)

These rules exist because of recurring real failures in this repo (43+ buggy_code regressions over 34 sessions, recurrent breakage in AI chat / auth / rich card subsystems).

1. **Don't claim a fix complete without running the test suite.** When the hook output shows test failures, fix them before declaring done. Never leave tests red.

2. **Before editing a fragile subsystem, list what currently works.** The fragile subsystems are:
   - `apps/api/src/modules/chat/` (HSM v1.03 streaming, SSE, card pipeline)
   - `apps/api/src/modules/identity/` + `apps/web/src/lib/auth-*.ts` (login, session monitor, refresh, circuit breaker)
   - `apps/api/src/services/metrics/builders/` (card data builders)
   - `apps/api/src/modules/market/routes.ts` + `apps/api/src/services/market-data-gateway.ts`

   Before touching these, write a short TODO of "currently working flows I must not break" (e.g., "login → /me → guard succeeds", "chart_candlestick returns ≥60 bars when ticker present"). After the change, verify each item.

3. **Don't substitute fake/AI-fabricated data when real data is unavailable.** Throw a typed error (`MarketDataUnavailableError`, etc.) and let the caller render a degraded state. Past incident: `fetchHistoricalBars()` silently returned `[]` → AI filled with 8 fabricated candles instead of 60-90 real bars.

4. **Don't widen scope beyond the asked fix.** No drive-by refactors, no "while I'm here" cleanups, no adding error handling to unrelated code paths. Each session = one focused goal.

5. **Verify production routes, not demo routes.** When taking screenshots or running smoke tests for production behavior, use `/<page>.astro` URLs, not `/demov1.1-<page>` URLs.

6. **State the verification plan before coding** when the change crosses a fragility boundary. Format: "(1) files I'll change, (2) what could break, (3) how I'll verify each change without preview screenshots."

## Dev Server Startup (MANDATORY)

When opening Preview or running the dev environment, **ALWAYS start both servers**:

```bash
# 1. Web frontend (Astro + Vite)
preview_start web-dev    # port 4321

# 2. API backend (Fastify + HSM v1.03 streaming)
preview_start api-dev    # port 3001 — includes ALL APIs: identity, tasks, chat/stream (HSM), strategies, portfolios, reports, market
```

The API server (`api-dev`) contains:
- REST endpoints for all modules (identity, strategy, task, portfolio, report, market, etc.)
- Chat streaming via SSE (`POST /v3/chat/stream`) — HSM v1.03 state machine
- Task Generation V2 pipeline (`POST /v3/tasks/daily/generate-v2`)
- AI orchestrator (Anthropic/OpenAI providers)

**Both servers MUST be running for the app to function.** The web frontend calls the API at `http://localhost:3001`.

## Build & Test

```bash
pnpm test              # Run all tests (via Turbo)
pnpm lint              # ESLint all TS files
pnpm build             # Build all packages
pnpm typecheck         # Type check
cd apps/api && pnpm test   # API tests only
```

## Architecture

- **Monorepo**: Turborepo + pnpm workspaces. Packages build before apps (`dependsOn: ["^build"]`).
- **ES Modules**: All packages use `"type": "module"`. Use `.js` extensions in imports.
- **Database**: Drizzle ORM. SQLite (libsql) for development, PostgreSQL (Neon) for production. Driver selected by `DB_DRIVER` env var. **Production MUST use PostgreSQL** (see ADR-002).
- **Validation**: Zod schemas for request bodies (`parseBodyWithSchema`), Zod for env config, AJV for contract schemas.
- **DI**: `Container` object created in `apps/api/src/container.ts`, passed to all route modules.
- **Events**: Pluggable event bus (`IEventBus`) — in-process (default), Redis Pub/Sub (multi-instance). See ADR-004.
- **AI**: Centralized `AIOrchestrator` with provider fallback, budget control, and token tracking. See ADR-005.
- **ADRs**: Architecture Decision Records in `docs/adr/` (ADR-001 through ADR-009). **Always update relevant ADR when making architectural changes.**

## Code Patterns

### Route Handlers (Fastify)
- Use `parseBodyWithSchema(body, schema, request, reply)` for request validation. Returns `{ ok, data }` or `{ ok: false, response }`. Caller must `if (!parsed.ok) return parsed.response;`.
- Use `verifyOwnership()` for inline ownership checks, or `ownershipPreHandler()` factory for declarative route-level checks. Prefer declarative `requireOwner()` / `requireRole()` preHandler factories when available (T-009).
- Use `safePublish(eventBus, event, request.log)` for domain events — never bare `try/catch {}`.
- Use `checkAiRateLimit(limiter, request, reply)` for AI endpoints. Rate limiter implements `IRateLimiter` interface (memory or Redis backend).
- Return `ok(request, data, pagination?, meta?)` / `fail(request, code, message)` from handlers. Use `meta: { degraded, data_source }` for market data responses (T-008).

### Constants & Config
- Business constants live in `packages/config/src/constants.ts` (re-exported from `@intellinvest/config`).
- Magic numbers should be centralized there.
- Environment variables validated with Zod in `packages/config/src/env.ts`.

### Naming
- Database columns: `snake_case` (e.g., `user_id`, `created_at`)
- TypeScript fields: `camelCase` (e.g., `userId`, `createdAt`)
- API request/response fields: `snake_case` (e.g., `goal_id`, `target_amount`)
- Error codes: `UPPER_SNAKE_CASE` (e.g., `VALIDATION_ERROR`, `NOT_FOUND`)

### Testing
- Test files: `src/__tests__/*.test.ts`
- Use `createFullTestApp()` and `registerAndLogin()` from `apps/api/src/__tests__/helpers/test-app.ts`.
- Tests run against in-memory SQLite. No mocking of the database.
- All domain event publishing uses `safePublish()` — failures are logged, not swallowed.

## Key Files

| File | Purpose |
|------|---------|
| `apps/api/src/container.ts` | DI container, wires repos + AI orchestrator |
| `apps/api/src/utils/validate.ts` | `parseBody`, `parseBodyWithSchema`, `EMAIL_RE` |
| `apps/api/src/utils/ownership.ts` | `verifyOwnership`, `ownershipPreHandler` |
| `apps/api/src/utils/envelope.ts` | `ok()`, `fail()`, response envelope (with optional `meta`) |
| `apps/api/src/utils/events.ts` | `safePublish()` — logged event publishing |
| `apps/api/src/utils/rate-limiter.ts` | `IRateLimiter` interface + memory implementation |
| `packages/config/src/constants.ts` | Business rule constants |
| `packages/config/src/env.ts` | Zod env schema + `parseEnv()` |
| `packages/domain/src/schema/` | Drizzle table definitions (32+ tables) |
| `packages/domain/src/events/` | `IEventBus`, `InProcessEventBus`, `PersistingEventBus` |
| `packages/ai/src/orchestrator.ts` | `AIOrchestrator` — provider fallback + budget control |
| `docs/adr/` | Architecture Decision Records (ADR-001 through ADR-009) |

## Don'ts

- Don't use bare `try { await eventBus.publish(...) } catch {}` — use `safePublish()`.
- Don't use `reply.send()` inside route handlers for error responses — return the value directly (e.g., `return fail(request, ...)`).
- Don't hardcode numbers — add to `packages/config/src/constants.ts`.
- Don't import `zod` in packages that don't list it as a dependency.
- Don't skip ownership checks on user-scoped resources.
- Don't deploy SQLite to production — use PostgreSQL (`DB_DRIVER=pg`). See ADR-002.
- Don't add new architecture decisions without documenting them in `docs/adr/`. Follow the template at `docs/adr/000-template.md`.
- Don't create in-memory state (Maps, Sets) for cross-request data without providing a Redis-backed alternative behind an interface. See T-002, T-003.
- Don't make AI calls synchronously in request handlers for long-running operations — use the async task queue pattern (T-005).

## Frontend Environment Isolation (MANDATORY)

The web app has **two completely separate frontend tracks**. They MUST NEVER cross-reference each other.

### Two Tracks

| Track | Pages | Layout | URL prefix | Data source |
|-------|-------|--------|------------|-------------|
| **Production** | `pages/*.astro` (no prefix) | `ProdLayout.astro` | `/` | API + `IS_NEW_USER` branching |
| **Demo** | `pages/demov1.1-*.astro` | `DemoV1Layout.astro` | `/demov1.1-` | Hardcoded mock data, `demo` prop |

### Hard Rules

1. **NEVER link production pages to `demov1.1-*` URLs** — not via `<a href>`, not via `window.location`, not via any redirect.
2. **NEVER link demo pages to production URLs** (without the `demov1.1-` prefix).
3. **When adding a feature to production**: create/copy the island or component into the production page directly. Do NOT import from or redirect to a demo page.
4. **Demo is a design reference, not a dependency** — "reference demov1.1-X" means replicate the pattern, not link to it.
5. **Islands can be shared** — a React island (e.g., `PortfolioManager.tsx`) can be used in both tracks via `demo` prop. But the Astro page that imports it must belong to the correct track.
6. **Before editing any page**: check the filename — `demov1.1-*` = demo track, everything else = production track. Route accordingly.

### Shared Code (OK to share)

- `src/islands/*.tsx` — React islands (use `demo` prop to toggle mode)
- `src/components/*.astro` — Stateless Astro components
- `src/lib/*.ts` — Utilities, API client, mock data, i18n
- `src/styles/*.css` — Design tokens

### Current Feature Parity Gaps

| Feature | Demo | Production | Action Needed |
|---------|------|------------|---------------|
| PortfolioManager (interactive CRUD) | ✅ `demov1.1-portfolio` | ❌ Static only | Add island to `portfolio.astro` |
| StrategyPortfolioLink (bidirectional linking) | ✅ `demov1.1-strategy/[id]` | ✅ `strategies/[id].astro` | Parity achieved |
| ConductDashboard | ✅ `demov1.1-conduct` | ✅ `execution.astro` | Already shared |
| GoalManager | ✅ Shared | ✅ Shared | Parity achieved |
| TaskTracker | ✅ Shared | ✅ Shared | Parity achieved |
| MarketDashboard | ✅ Shared | ✅ Shared | Parity achieved |

### Promotion Workflow

To bring a demo-only feature into production:
1. Ensure the island supports both `demo` and non-demo mode
2. Import the island in the **production** `.astro` page (NOT the demo page)
3. Wire it to the production layout (`ProdLayout`) and production URLs
4. Verify no `demov1.1-*` URLs leak into the production page
5. Test both tracks independently

## Navigation Link Integrity (MANDATORY)

The app uses a **tab-based layout** where each tab group contains specific pages. Sidebar Quick Actions and inline links MUST respect tab boundaries.

### Tab Groups

| Tab ID | Tab Label | Pages |
|--------|-----------|-------|
| `cabin` | Overview | Dashboard, Goals, Strategy, Tasks, Portfolio, Reports, Market |
| `chat` | Chat | Chat sessions |
| `conduct` | Execution | Execution, Activity |
| `community` | Community | Community |
| `settings` | Settings | Settings |

### Hard Rules

1. **Quick Action links MUST stay within the same tab group.** A Portfolio page (cabin) Quick Action must link to other cabin pages (`/strategies`, `/reports`, `/market`, `/goals`, `/tasks`), NEVER to `/execution` (conduct) or `/activity` (conduct).
2. **Cross-tab navigation is ONLY allowed in dedicated CTA components** — clearly styled as workflow transitions (e.g., "Analyze Portfolio with AI → Chat"). These must be visually distinct from Quick Actions (different card style, arrow icon, descriptive text).
3. **Before adding any `<a href="...">` to a page**: check the target URL's tab group against the current page's tab group. If different → it is NOT a Quick Action, it MUST be a CTA component or explicitly justified.
4. **Dead-end links are forbidden** — every link target must exist as a built page. If the target page does not exist yet, use a `<button>` with a toast placeholder, not an `<a>`.

### Allowed Cross-Tab Patterns

| Pattern | Example | Requirement |
|---------|---------|-------------|
| **AI Workflow CTA** | "Analyze with AI" → `/chat?intent=...` | Must use CTA card style (border-primary, arrow icon, descriptive subtitle) |
| **Universal utility** | Settings gear in header | Part of global chrome, not page-specific |
| **Explicit "open in new tab"** | External links | Must use `target="_blank"` + `rel="noopener"` |

### Forbidden in Quick Actions

- `/execution` from any cabin page
- `/activity` from any cabin page
- `/chat` without intent context
- `/settings` (use header gear icon instead)
- Any `demov1.1-*` URL from production pages

## AI Automation Tooling

### MCP Servers

| Server | Package | Purpose |
|--------|---------|---------|
| **Context7** | `@upstash/context7-mcp` | Library documentation retrieval — fetch up-to-date docs for any npm/pip package |
| **Playwright** | `@playwright/mcp@latest` | Browser automation — screenshot, navigate, click, fill forms for E2E testing |
| **Astro Docs** | `mcp-remote` → `mcp.docs.astro.build` | Astro framework docs — query SSG/SSR/island patterns directly |
| **Anime.js** | `anime-js-mcp-server` | Animation component library — get components, examples, and docs for anime.js |
| **GSAP Master** | `bruzethegreat-gsap-master-mcp-server` | GSAP animation code generation — timelines, ScrollTrigger, complex sequences |
| **AgentQL** | `agentql-mcp` | AI-powered web element querying — locate elements by natural language description |

Config locations:
- Global: `~/.claude.json` → `mcpServers` (context7)
- Project `Intellinvest`: `~/.claude.json` → `projects["...Intellinvest"]` (agentql)
- Project `intellinvest-v3`: `~/.claude.json` → `projects["...intellinvest-v3"]` (playwright, astro-docs, anime-js, gsap-master)

### Playwright Test Agents (`.claude/agents/`)

| Agent | File | Purpose |
|-------|------|---------|
| **Test Planner** | `playwright-test-planner.md` | Analyze specs → generate test plans with coverage strategy |
| **Test Generator** | `playwright-test-generator.md` | Generate Playwright test code from plans or specs |
| **Test Healer** | `playwright-test-healer.md` | Auto-fix broken selectors and flaky tests |

### Installed Skills (`.agents/skills/` → symlinked to `.claude/skills/`)

**Testing & QA:**
- `playwright-skill` — 70+ Playwright testing guides (TestDino): POM, CI, migration, CLI
- `typescript-testing` / `react-testing` / `node-testing` — TS/React/Node test patterns
- `gherkin` — BDD/Gherkin spec writing

**Animation:**
- `gsap-core` — GSAP fundamentals: tweens, timelines, easing
- `gsap-timeline` — Complex timeline sequencing and control
- `gsap-scrolltrigger` — Scroll-driven animations with ScrollTrigger
- `gsap-plugins` — SplitText, MorphSVG, DrawSVG, MotionPath plugins
- `gsap-react` — `useGSAP` hook and React integration patterns
- `gsap-performance` — 60fps optimization, will-change, GPU layers
- `gsap-frameworks` — GSAP with Astro, Next.js, Vue, Svelte
- `gsap-utils` — Utility methods, responsive animations, matchMedia

**Frontend:**
- `astro` — Astro framework: SSG, component islands, partial hydration, adapters
- `react-components` / `react-writing-code` — React component and coding patterns
- `tailwind-css` — Tailwind CSS patterns and utilities
- `copywriting` — UX copy, microcopy, and content guidelines

**Backend:**
- `backend-fastify` — Fastify 5.x + TypeScript backend template with JWT, OpenAPI, MCP
- `typescript-writing-code` / `node-writing-code` — TS/Node coding best practices
- `software-principles` — SOLID, DRY, clean architecture principles

**DevOps & Workflow:**
- `dev-workflow` — Development workflow automation
- `git-committing` — Git commit message conventions and branching
- `project-management` — Task planning and project tracking
- `versioning` — Semantic versioning and changelog practices
- `prompting` — Prompt engineering patterns for AI tools
- `research-methods` — Technical research and decision-making
- `code-documentation` — Code documentation standards
- `cosmic` — Cosmic CMS SDK integration
- `clipboard` — Clipboard utilities

### Custom Project Skills (`.claude/skills/` — project-specific)

| Skill | Purpose |
|-------|---------|
| `api-doc` | Generate/update OpenAPI 3.1 spec from Fastify routes |
| `check-impact` | Analyze file change impact — outputs affected files and severity |
| `sync-refs` | Verify cross-reference integrity after batch edits |
| `gen-test` | Generate integration tests for API endpoints |
| `db-migrate` | Generate Drizzle ORM migration files |
| `drizzle-gen` | Generate Drizzle schema from requirements |
| `new-module` | Scaffold a new API module (routes, handler, repo, tests) |
| `new-page` | Scaffold a new Astro page with layout and empty state |
| `cross-quality` | Post-sprint cross-quality audit (code, security, tests) |
| `qar-audit` | Quality Attribute Requirements audit |
| `endpoint-coverage` | Check API endpoint test coverage |
| `preview-check` | Verify preview/staging deployment |
| `ai-cost-report` | Analyze AI token usage and cost |
| `update-alignment` | Check module alignment with architecture spec |

## Architecture Quality Upgrade (ADR-009)

A 4-phase upgrade plan is tracked in [ADR-009](docs/adr/009-architecture-quality-upgrade.md). When implementing any task from T-001 to T-017, follow these conventions:

### Interface-First Pattern

New infrastructure components (rate limiter, event bus, token revocation, task queue) MUST follow this pattern:

1. Define an **interface** (e.g., `IRateLimiter`, `IEventBus`, `ITokenRevocationStore`)
2. Implement a **memory-based** version (development/testing fallback)
3. Implement a **Redis-based** version (production)
4. Select implementation in `container.ts` based on `REDIS_URL` env var presence

```typescript
// Example: container.ts
const rateLimiter = env.REDIS_URL
  ? new RedisRateLimiter(env.REDIS_URL, env.AI_RATE_LIMIT_MAX, env.AI_RATE_LIMIT_WINDOW_MS)
  : new RateLimiter(env.AI_RATE_LIMIT_MAX, env.AI_RATE_LIMIT_WINDOW_MS);
```

### Async AI Pattern (T-005)

Long-running AI operations (strategy generation, report generation, task decomposition) should:

1. Enqueue the request → return `202 Accepted` with `{ task_id }`
2. Provide a status polling endpoint: `GET .../status/:task_id`
3. Support `?sync=true` query param for backward compatibility (with extended timeout)

### Response Meta (T-008)

Market data and AI responses should include degradation metadata:

```typescript
ok(request, data, pagination, {
  degraded: true,
  data_source: 'cache',       // 'live' | 'cache' | 'mock'
  data_age_ms: 45000,
});
```

### New Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `REDIS_URL` | _(empty = memory)_ | Shared state for rate limiter, event bus, token revocation, task queue |
| `SECRETS_PROVIDER` | `env` | Secret loading backend: `env` / `cloudflare` / `aws` |
| `OTEL_ENABLED` | `false` | OpenTelemetry traces + metrics |
| `OTEL_EXPORTER_ENDPOINT` | _(empty)_ | OTel collector address |

All new env vars MUST have backward-compatible defaults. The system MUST work without Redis (degraded to memory implementations).

## Design Context

> Full design spec: `.impeccable.md` in project root

### Brand: Modern / Elegant / Efficient
- **Users**: Mixed — beginners to experienced individual investors managing portfolios with AI guidance
- **Mood**: Calm authority. Premium consumer fintech (Linear, Vercel Dashboard feel), not enterprise or gamified
- **Anti-refs**: No Bloomberg density, no dated bank UI, no Robinhood gamification

### Design Principles
1. **Clarity over density** — One focal point per screen. Financial data is complex; UI should simplify
2. **Confidence through craft** — Pixel-perfect alignment, consistent spacing, deliberate typography
3. **Progressive disclosure** — Essential first, depth on demand
4. **Calm authority** — Muted surfaces, restrained color, deliberate emphasis
5. **System consistency** — Use design tokens religiously. Reuse patterns, don't reinvent

### Tech Stack (Frontend)
- Astro 5.5 (SSG) + React 19 islands + Tailwind CSS 4.0 (`@theme` tokens)
- Inter font + Material Symbols Outlined icons
- Dark-first theme: navy/slate palette with blue (#1978e5) primary + green (#10b981) accent
- Design tokens in `apps/web/src/styles/global.css` and `design-tokens-v2.css`

### Component Patterns
- **Cards**: `rounded-xl border border-border bg-surface p-5` + `hover:border-border-hover`
- **Primary button**: `rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white`
- **Ghost button**: `rounded-lg border border-border px-4 py-2 text-sm text-text hover:bg-surface`
- **Inputs**: `rounded-lg border border-border bg-surface text-sm focus:border-primary`
- **Layout**: Sidebar (w-64) + sticky Header + scrollable Content (p-8)
