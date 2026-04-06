# IntelliInvest v3 — Data Architecture Upgrade Plan

## Context

**Problem**: Data Architecture Spec v0.1 defines a 5-layer model (Authoritative / Event Log / Derived / Ephemeral / Config), but the current codebase only partially implements it. Two critical pain points:

1. **User data doesn't sync across Demo/Production** — Demo pages use hardcoded `mock-data.ts` (1385 lines), Production uses API. No shared data layer.
2. **API-crawled data missing from schema** — 8 market data adapters (FMP, TwelveData, Finnhub, etc.) provide data with no persistent storage for: historical OHLCV, financial statements, company profiles, analyst ratings, earnings calendar, economic indicators.

**Outcome**: After this upgrade, all 5 layers are implemented, Demo/Production share a single data path, and all external API data has canonical storage.

---

## Phase 0: Schema Extension — Authoritative Data (Sprint N, ~2 weeks)

All new tables follow the pattern in `packages/domain/src/schema/market.ts`: `sqliteTable`, `text('id').primaryKey().$defaultFn(createId)`, text for numerics, `sql`(datetime('now'))` timestamps.

### 0.1 Historical OHLCV Table [P0, Size L]

**Create:**
- `packages/domain/src/schema/ohlcv.ts` — `ohlcvBars` table: `id, symbol, bar_date, timeframe (enum daily|weekly|monthly), open, high, low, close, volume (integer), adj_close, source, created_at`. UNIQUE(symbol, bar_date, timeframe). INDEX(symbol, bar_date).
- `packages/domain/src/repositories/ohlcv.repository.ts` — `upsertBars(bars[])`, `findBars(symbol, from, to, timeframe)`, `getLatestBar(symbol)`
- `packages/contracts/src/types/generated/domain/ohlcv.ts` — contract type

**Modify:**
- `packages/connectors/src/market-data-types.ts` — add `RawOHLCV` interface
- `packages/connectors/src/fmp-adapter.ts` — add `fetchHistoricalPrices(symbol, from, to)` using FMP `/historical-price-full`
- `packages/connectors/src/twelve-data-adapter.ts` — add same method as fallback
- `packages/connectors/src/market-adapter-manager.ts` — add `fetchOHLCV()` method
- `packages/connectors/src/mock-market-data.ts` — add mock OHLCV data
- `packages/domain/src/schema/index.ts` — export `ohlcvBars`
- `packages/domain/src/repositories/index.ts` — export `OhlcvRepository`
- `apps/api/src/container.ts` — wire `ohlcvRepo`
- `apps/api/src/modules/market/routes.ts` — add `GET /market/ohlcv/:symbol?from=&to=&timeframe=` with L1→L2→L3 cache-through

### 0.2 Financial Statements Table [P0, Size L]

**Create:**
- `packages/domain/src/schema/financials.ts` — `financialStatements`: `id, symbol, statement_type (enum income|balance_sheet|cash_flow), period (enum annual|quarterly), fiscal_date, filed_date, data (JSON), source, created_at`. UNIQUE(symbol, statement_type, period, fiscal_date).
- `packages/domain/src/repositories/financials.repository.ts` — `upsert()`, `findBySymbol(symbol, type, period, limit)`, `getLatest(symbol, type)`
- `packages/contracts/src/types/generated/domain/financial-statement.ts`

**Modify:**
- `packages/connectors/src/market-data-types.ts` — add `RawFinancialStatement`
- `packages/connectors/src/fmp-adapter.ts` — add `fetchFinancials()` using `/income-statement`, `/balance-sheet-statement`, `/cash-flow-statement`
- Same barrel exports + container + market-adapter-manager
- `apps/api/src/modules/market/routes.ts` — add `GET /market/financials/:symbol?type=&period=`

### 0.3 Company Profiles Table [P1, Size M]

**Create:**
- `packages/domain/src/schema/company-profiles.ts` — `companyProfiles`: `id, symbol (UNIQUE), name, sector, industry, market_cap, description, ceo, website, employees (integer), ipo_date, exchange, country, logo_url, source, updated_at, created_at`
- `packages/domain/src/repositories/company-profile.repository.ts` — `upsertProfile()`, `getProfile(symbol)`, `findBySector(sector)`

**Modify:** FMP adapter (`/profile`), barrel exports, container, market routes (`GET /market/profile/:symbol`)

### 0.4 Analyst Ratings Table [P1, Size M]

**Create:**
- `packages/domain/src/schema/analyst-ratings.ts` — `analystRatings`: `id, symbol, analyst_name, firm, rating (enum strong_buy|buy|hold|sell|strong_sell), target_price, published_at, source, created_at`
- `packages/domain/src/repositories/analyst-rating.repository.ts`

**Modify:** Finnhub adapter (`/recommendation`), barrel exports, container, routes (`GET /market/ratings/:symbol`)

### 0.5 Earnings Calendar [P2, Size S]

- `packages/domain/src/schema/earnings-calendar.ts` — `earningsCalendar`: `id, symbol, earnings_date, fiscal_quarter, eps_estimate, eps_actual, revenue_estimate, revenue_actual, source, created_at`
- Routes: `GET /market/earnings?from=&to=&symbol=`

### 0.6 Economic Indicators [P2, Size S]

- `packages/domain/src/schema/economic-indicators.ts` — `economicIndicators`: `id, indicator_name, value, period, released_at, source, created_at`
- Routes: `GET /market/economic-indicators?name=`

---

## Phase 1: Event Log Persistence (Sprint N, parallel with Phase 0)

### 1.1 Domain Events Table [P0, Size M]

**Create:**
- `packages/domain/src/schema/domain-events.ts` — `domainEvents`: `id, event_type, trace_id, actor_id, actor_type (enum user|system|ai), source_module, payload (JSON), schema_version, occurred_at, recorded_at, processed_at (nullable)`. INDEX(event_type, occurred_at), INDEX(trace_id), INDEX(actor_id).

**Modify:**
- `packages/domain/src/schema/index.ts` — export
- `packages/domain/src/events/types.ts` — add optional `occurred_at`, `recorded_at`, `processed_at` to `DomainEvent` (backward-compatible)

### 1.2 Persisting Event Bus [P0, Size M]

**Create:**
- `packages/domain/src/events/persisting-bus.ts` — `PersistingEventBus implements IEventBus`. Wraps existing `InProcessEventBus`: on `publish()` → insert row with `recorded_at=now()` → dispatch to handlers → update `processed_at`. Graceful fallback: if DB insert fails, still dispatch (log error).
- `packages/domain/src/repositories/event.repository.ts` — `insertEvent()`, `findByType(type, from, to)`, `findByTrace(traceId)`, `findByActor(actorId)`

**Modify:**
- `apps/api/src/container.ts` — swap `new InProcessEventBus()` → `new PersistingEventBus(eventRepo, inProcessBus)`
- `packages/domain/src/events/index.ts`, `packages/domain/src/repositories/index.ts` — exports

### 1.3 New Event Types [P1, Size S]

**Create:**
- `packages/domain/src/events/event-types.ts` — constants: `recommendation.served`, `tool.invoked`, `market.ingested`, `portfolio.snapshot.taken`

**Modify:**
- Chat routes: publish `recommendation.served` after AI response
- Market routes: publish `market.ingested` after L3 batch fetch
- Existing `safePublish()` call sites: add `occurred_at` field

---

## Phase 2: Demo/Production Data Unification (Sprint N+1)

### 2.1 Comprehensive Seed Script [P1, Size L]

**Create:**
- `packages/domain/src/seed/seed-demo.ts` — Insert all data from current `mock-data.ts` into DB: 1 demo user, 2 goals, 4 strategies+versions, 5 tactics, 8 tasks, 2 portfolios+positions, market snapshots, news, quotes, sectors, movers, conversations
- `packages/domain/src/seed/seed-data/` — JSON fixtures for deterministic seed

**Modify:**
- Root `package.json` — add `"seed:demo": "tsx packages/domain/src/seed/seed-demo.ts"`

### 2.2 Remove Demo Prop Forking [P1, Size L]

**Modify (all islands in `apps/web/src/islands/`):**
- `ChatPanel.tsx`, `GoalManager.tsx`, `MarketDashboard.tsx`, `PortfolioManager.tsx`, `StrategyManager.tsx`, `StrategyDetail.tsx`, `ConductDashboard.tsx`, + all market sub-islands
- Remove `if (demo) { use mock } else { fetch API }` branches → always fetch API
- Remove `demo` prop imports from all `demov1.1-*.astro` pages

**Deprecate:**
- `apps/web/src/lib/mock-data.ts` — add `@deprecated` comment, remove after verification

### 2.3 API Client Enhancement [P1, Size S]

- Ensure all island API calls have error boundaries and loading states for the unified path

---

## Phase 3: Derived Layer (Sprint N+1, parallel with Phase 2)

### 3.1 Portfolio Snapshots [P1, Size M]

**Create:**
- `packages/domain/src/schema/portfolio-snapshots.ts` — `portfolioSnapshots`: `id, portfolio_id (FK), snapshot_date, total_value, cash_balance, invested_value, day_pnl, day_pnl_pct, total_pnl, total_pnl_pct, positions_data (JSON), created_at`. UNIQUE(portfolio_id, snapshot_date).
- `packages/domain/src/repositories/portfolio-snapshot.repository.ts`
- `scripts/snapshot-portfolio.ts` — daily job: query active portfolios → fetch quotes → compute → insert → publish event

**Modify:** Schema/repo barrel, container, portfolio routes (`GET /portfolios/:id/snapshots?from=&to=`)

### 3.2 Embeddings Table (RAG Pre-structure) [P2, Size S]

**Create:**
- `packages/domain/src/schema/embeddings.ts` — `embeddings`: `id, entity_type, entity_id, chunk_index, content_hash, embedding_model, dimensions, vector (JSON text), metadata (JSON), created_at`. UNIQUE(entity_type, entity_id, chunk_index, embedding_model).

---

## Phase 4: Config Versioning (Sprint N+2, independent)

### 4.1 Prompt Version History [P1, Size L]

**Create:**
- `packages/domain/src/schema/prompt-versions.ts` — `promptVersions`: `id, prompt_id, version, use_case, system_prompt, user_template, model, max_tokens, temperature, output_schema_ref, is_active (boolean), created_by, created_at`. UNIQUE(prompt_id, version).
- `packages/domain/src/repositories/prompt.repository.ts` — `getActivePrompt()`, `listVersions()`, `createVersion()`, `activateVersion()`
- `scripts/seed-prompts.ts` — reads 21 hardcoded `PromptSpec` objects → inserts as v1.0.0

**Modify:**
- `packages/ai/src/prompts/registry.ts` — add `DbPromptRegistry` class that reads from DB with in-memory cache, falls back to hardcoded specs
- `apps/api/src/container.ts` — wire `promptRepo`, create `DbPromptRegistry`

### 4.2 Dynamic Feature Flags [P2, Size S]

**Create:**
- `packages/domain/src/schema/feature-flags.ts` — `featureFlags`: `id, flag_key (UNIQUE), enabled (boolean), description, scope (enum global|user), metadata (JSON), updated_by, updated_at, created_at`
- `packages/domain/src/repositories/feature-flag.repository.ts`
- `packages/config/src/feature-flags.ts` — runtime reader with in-memory cache

---

## Phase 5: Documentation Update (Sprint N+2, after all phases)

**Update (per CHARTER → GLOSSARY → GOVERNANCE → CLOUD sequence):**

| Doc | Changes |
|-----|---------|
| `docs/SSOT_MATRIX.md` | Add 11 new canonical objects with ownership, mutability, reconstructability, retention, sensitivity, serving purpose tags |
| `docs/JSON_SCHEMA_REGISTRY.md` | Add schema entries for all new types |
| `docs/modules/module-market-intelligence.md` | Add OHLCV, financials, profiles, ratings, earnings, economic indicators |
| `docs/modules/module-audit-ops.md` | Document event persistence strategy |
| `docs/modules/module-ai-orchestration.md` | Document prompt versioning |
| `docs/modules/module-web-experience.md` | Document demo unification |
| `docs/cc/cc-api-endpoint-registry.md` | Add ~10 new endpoints |
| `docs/cc/cc-event-taxonomy.md` | Add new event types |
| `docs/GLOSSARY.md` | Add terms: OHLCV, financial statement, domain event persistence, portfolio snapshot, embedding, feature flag |
| `docs/IMPLEMENTATION_STATUS.md` | Update completion percentages |

**Create:**
- `docs/DATA_ARCH_UPGRADE_TECH_SPEC.md` — This plan as a formal tech spec
- `docs/CHANGELOG_2026-03-24.md` — Change log entry

---

## Dependency Graph & Sprint Schedule

```
Sprint N (Week 1-2):
  ├── Phase 0.1 OHLCV ──────────────┐
  ├── Phase 0.2 Financials ──────────┤ (parallel)
  ├── Phase 0.3 Profiles ───────────┤
  ├── Phase 1.1 Events Schema ──┐   │
  └── Phase 1.2 Persisting Bus ─┘   │
                                     │
Sprint N+1 (Week 3-4):              │
  ├── Phase 0.4 Ratings ────────────┤
  ├── Phase 0.5 Earnings ──────────┤
  ├── Phase 0.6 Economic ──────────┤
  ├── Phase 1.3 New Events ────────┤
  ├── Phase 2.1 Seed Script ◀──────┘ (depends on Phase 0)
  ├── Phase 2.2 Remove Demo Forking (depends on 2.1)
  └── Phase 3.1 Portfolio Snapshots (depends on Phase 0+1)

Sprint N+2 (Week 5-6):
  ├── Phase 2.3 API Client Enhancement
  ├── Phase 3.2 Embeddings Table
  ├── Phase 4.1 Prompt Versioning
  ├── Phase 4.2 Feature Flags
  └── Phase 5 Documentation (after all)
```

**Total estimated effort**: ~130 hours across 6 weeks / 3 sprints

---

## Verification

After each phase:
1. `pnpm test` — all existing tests pass (no regressions)
2. `pnpm drizzle-kit push` — schema applied successfully
3. New repo tests pass (in-memory SQLite)
4. New route tests pass (full test app)
5. After Phase 2: `pnpm seed:demo` → start API → all demo pages load from API (no mock-data imports)
6. After Phase 4: `pnpm seed:prompts` → AI orchestrator reads from DB
7. After Phase 5: CHARTER → GLOSSARY → GOVERNANCE → CLOUD check passes for all modified docs
