# Changelog — 2026-03-24

## Data Architecture Upgrade v0.2 (Phase 0 + Phase 1)

### New Schema Tables (11 tables)

**Layer A — Authoritative Data (6 tables):**
- `ohlcv_bars` — Historical OHLCV price data (daily/weekly/monthly)
- `financial_statements` — Income statements, balance sheets, cash flow statements
- `company_profiles` — Company metadata (sector, industry, CEO, employees, etc.)
- `analyst_ratings` — Analyst/firm ratings with target prices
- `earnings_calendar` — Earnings release dates with EPS/revenue estimates and actuals
- `economic_indicators` — Macro indicators (CPI, GDP, unemployment, etc.)

**Layer B — Event Log (1 table):**
- `domain_events` — Persistent domain event store with 3-timestamp semantics (occurred_at, recorded_at, processed_at)

**Layer C — Derived / Materialized (2 tables):**
- `portfolio_snapshots` — Daily portfolio value snapshots for charting and analytics
- `embeddings` — Vector embeddings pre-structure for RAG (entity_type + entity_id)

**Layer E — Operational / Config (2 tables):**
- `prompt_versions` — Versioned prompt templates with active/inactive status
- `feature_flags` — Dynamic feature flags with global/user scope

### New Repositories (8 repositories)
- `OhlcvRepository`, `FinancialsRepository`, `CompanyProfileRepository`
- `AnalystRatingRepository`, `EarningsCalendarRepository`, `EconomicIndicatorRepository`
- `EventRepository`, `PortfolioSnapshotRepository`

### New Raw API Types (6 types in market-data-types.ts)
- `RawOHLCV`, `RawFinancialStatement`, `RawCompanyProfile`
- `RawAnalystRating`, `RawEarningsEvent`, `RawEconomicIndicator`

### Event System Upgrade
- `PersistingEventBus` — wraps `InProcessEventBus`, persists events to DB before dispatch
- `DomainEvent` interface extended with optional `occurred_at`, `recorded_at`, `processed_at` (backward-compatible)
- `EVENT_TYPES` constant registry (30+ event type constants)
- New event types: `recommendation.served`, `tool.invoked`, `market.ingested`, `portfolio.snapshot.taken`

### DI Container Updates
- All 8 new repositories wired into `Container` interface and `createContainer()`
- `InProcessEventBus` replaced with `PersistingEventBus(eventRepo, inProcessBus)`

### Documentation Updates
- `SSOT_MATRIX.md` — Added 11 new canonical objects (#26-#36) with full governance tags
- `GLOSSARY.md` — Added 17 data architecture terms
- `DATA_ARCH_UPGRADE_TECH_SPEC.md` — Full implementation plan (Phases 0-5)

### Files Created
```
packages/domain/src/schema/ohlcv.ts
packages/domain/src/schema/financials.ts
packages/domain/src/schema/company-profiles.ts
packages/domain/src/schema/analyst-ratings.ts
packages/domain/src/schema/earnings-calendar.ts
packages/domain/src/schema/economic-indicators.ts
packages/domain/src/schema/domain-events.ts
packages/domain/src/schema/portfolio-snapshots.ts
packages/domain/src/schema/embeddings.ts
packages/domain/src/schema/prompt-versions.ts
packages/domain/src/schema/feature-flags.ts
packages/domain/src/repositories/ohlcv.repository.ts
packages/domain/src/repositories/financials.repository.ts
packages/domain/src/repositories/company-profile.repository.ts
packages/domain/src/repositories/analyst-rating.repository.ts
packages/domain/src/repositories/earnings-calendar.repository.ts
packages/domain/src/repositories/economic-indicator.repository.ts
packages/domain/src/repositories/event.repository.ts
packages/domain/src/repositories/portfolio-snapshot.repository.ts
packages/domain/src/events/persisting-bus.ts
packages/domain/src/events/event-types.ts
docs/DATA_ARCH_UPGRADE_TECH_SPEC.md
docs/CHANGELOG_2026-03-24.md
```

### Files Modified
```
packages/domain/src/schema/index.ts — barrel export (11 new tables)
packages/domain/src/repositories/index.ts — barrel export (8 new repos)
packages/domain/src/events/types.ts — 3 optional timestamp fields added
packages/domain/src/events/index.ts — PersistingEventBus + EVENT_TYPES exports
packages/connectors/src/market-data-types.ts — 6 new Raw* interfaces
apps/api/src/container.ts — 10 repos + PersistingEventBus wiring
apps/api/src/__tests__/helpers/test-app.ts — 10 new repos + 11 new DDLs
apps/api/src/events/task-subscribers.ts — fix pre-existing type errors (task_generated→task, body→description)
apps/api/src/modules/portfolio/routes.ts — 2 snapshot endpoints
docs/SSOT_MATRIX.md — 11 new canonical objects
docs/GLOSSARY.md — 17 new terms
```

## Phase 2: Demo/Production Data Unification

### Seed Script
- `packages/domain/src/seed/seed-demo.ts` — 完整 demo 数据种子 (~70+ 实体)
- Root `package.json` — 新增 `seed:demo` 命令

### Demo Prop Removal
- `apps/web/src/islands/GoalManager.tsx` — 移除 `if (demo)` 分支
- `apps/web/src/islands/StrategyManager.tsx` — 移除 `if (demo)` 分支
- `apps/web/src/islands/MarketDashboard.tsx` — 移除 `if (demo)` 分支
- `apps/web/src/islands/PortfolioManager.tsx` — 移除 `if (demo/emptyDemo/isOffline)` 分支
- `apps/web/src/lib/mock-data.ts` — 标记为 `@deprecated`

## Phase 3: Derived Layer

- `scripts/snapshot-portfolios.ts` — 每日投资组合快照任务
- `apps/api/src/modules/portfolio/routes.ts` — `GET /:id/snapshots` + `GET /:id/snapshots/latest`
- Root `package.json` — 新增 `snapshot:portfolios` 命令

## Phase 4: Config Versioning

### Prompt Versioning
- `packages/ai/src/prompts/db-registry.ts` — `DbPromptRegistry` (DB + 缓存 + 回退)
- `packages/domain/src/repositories/prompt.repository.ts` — `PromptRepository`
- `scripts/seed-prompts.ts` — 将 21 个硬编码 prompt 迁移到 DB
- `packages/ai/src/index.ts` — 导出 `DbPromptRegistry`
- Root `package.json` — 新增 `seed:prompts` 命令

### Feature Flags
- `packages/domain/src/repositories/feature-flag.repository.ts` — `FeatureFlagRepository`
- `packages/config/src/feature-flags.ts` — `FeatureFlagReader` 运行时读取器

## Phase 5: Documentation Sync

### Updated Docs
```
docs/CHARTER.md — 新增文档条目, schema 计数更新
docs/GLOSSARY.md — 17 个数据架构术语 (已在 Phase 0 完成)
docs/SSOT_MATRIX.md — 11 个新 canonical objects + 治理标签 (已在 Phase 0 完成)
docs/modules/module-market-intelligence.md — 6 个新 canonical objects + 6 新端点
docs/modules/module-audit-ops.md — DomainEvent + FeatureFlag + 持久化策略
docs/modules/module-ai-orchestration.md — PromptVersion + Embedding + 版本化策略
docs/modules/module-web-experience.md — §30 Demo/Production 统一
docs/cc/cc-api-endpoint-registry.md — 8 个新端点
docs/cc/cc-event-taxonomy.md — 4 个新事件类型
docs/IMPLEMENTATION_STATUS.md — M12 里程碑
docs/JSON_SCHEMA_REGISTRY.md — 11 新 domain schemas + 4 新 event schemas
```
