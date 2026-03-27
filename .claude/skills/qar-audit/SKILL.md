---
name: qar-audit
description: Run quality attribute cross-audit against QUALITY_ATTRIBUTE_REQUIREMENTS.md for completed sprints. Checks security headers, ownership verification, pagination, trace_id propagation, test coverage, SQLite pragmas, and more.
disable-model-invocation: true
---

# QAR Cross-Audit

Automated quality attribute audit for IntelliInvest v3, based on docs/QUALITY_ATTRIBUTE_REQUIREMENTS.md.

## Integrated Tooling

### MCP Servers
- **Context7** (`@upstash/context7-mcp`) — Fetch latest OWASP security checklists, helmet.js configuration docs, and Node.js security best practices
- **Playwright** (`@playwright/mcp`) — Live security header testing: inspect response headers (HSTS, CSP, X-Frame-Options), verify CORS behavior, and test authentication flows

### Installed Skills
- **`backend-fastify`** — Fastify middleware and plugin patterns: security header plugins, CORS configuration, preHandler hooks, and auth guard patterns
- **`typescript-testing`** — Coverage validation patterns: verify test threshold enforcement, check coverage report generation, and audit mock completeness

## When to Run

- After completing a sprint
- Before milestone sign-off
- After major refactoring

## Checks

### QA-01 Performance
- [ ] All list endpoints use `parsePagination()` from `apps/api/src/utils/pagination.ts`
- [ ] No N+1 query patterns in repository methods (check for loops calling DB)
- [ ] SQLite pragmas (WAL, foreign_keys) set in `packages/domain/src/db.ts`
- [ ] No blocking synchronous operations in request handlers

### QA-02 Reliability
- [ ] All event publishing uses `safePublish()` from `apps/api/src/utils/events.ts` (grep for bare `eventBus.publish`)
- [ ] All request body validation uses `parseBodyWithSchema()` (grep for `request.body` without validation)
- [ ] Multi-step DB operations wrapped in error isolation (try/catch per step)
- [ ] `idempotency_key` on financial operations (check `execution.repository.ts`)

### QA-03 Security
- [ ] Security headers set in `apps/api/src/plugins/security-headers.ts` (HSTS, CSP, X-Frame-Options)
- [ ] No API keys in `.env` (should be empty, only in `.env.example`)
- [ ] No hardcoded credentials in frontend pages (grep for `password`)
- [ ] All user-scoped routes have `verifyOwnership()` or `ownershipPreHandler()`
- [ ] User-generated content (community) passes through `stripHtml()` from `utils/sanitize.ts`
- [ ] CORS whitelist-only (check `plugins/cors.ts`)

### QA-04 Auditability
- [ ] Audit plugin registered in `plugins/index.ts`
- [ ] `trace_id` propagated via `plugins/trace.ts` (check X-Trace-Id header in responses)
- [ ] All Command operations (POST/PATCH/DELETE) produce audit events

### QA-05 Modifiability
- [ ] No cross-module direct DB access (modules only use container repos)
- [ ] AI provider abstraction via `ProviderRegistry` (no direct SDK calls in routes)
- [ ] Constants centralized in `packages/config/src/constants.ts` (grep for magic numbers)

### QA-06 Testability
- [ ] `createFullTestApp()` works with in-memory SQLite
- [ ] Coverage report available via `pnpm --filter @intellinvest/api run test:coverage`
- [ ] Mock orchestrator available via `createMockOrchestrator()` for AI tests

### QA-08 Observability
- [ ] Structured logging via pino (check `server.ts` logger config)
- [ ] `trace_id` in all response envelopes (check `utils/envelope.ts`)

## Output

Generate a markdown report in the format of `docs/QAR_CROSS_AUDIT_S0_S7.md` with:
- Scorecard (QA attribute / status / score)
- Specific findings with file:line references
- Action items prioritized as P0/P1/P2
