# IntelliInvest V3 — 多维度测试计划

**版本**: 1.0
**日期**: 2026-03-28
**当前基线**: 1166 tests / 57 files / 0 failures
**目标基线**: ~1800 tests / 85+ files / 0 failures
**覆盖率目标**: Statements 80% / Branches 70% / Functions 85%

---

## 一、现状评估

### 1.1 覆盖率矩阵

| 模块 | 端点总数 | 已覆盖 | 覆盖率 | 风险等级 |
|------|---------|--------|--------|---------|
| Identity (Auth) | 10 | 3 | 30% | HIGH |
| Strategy | 18 | 6 | 33% | HIGH |
| Task | 11 | 7 | 64% | LOW |
| Portfolio | 13 | 5 | 38% | HIGH |
| Report | 2 | 2 | 100% | - |
| Execution | 8 | 3 | 38% | MEDIUM |
| Market | 11 | 0 | 0% | CRITICAL |
| Chat | 4 | 1 | 25% | HIGH |
| Notification | 4 | 4 | 100% | - |
| Admin (core) | 5 | 2 | 40% | MEDIUM |
| Admin (analytics) | 7 | 0 | 0% | HIGH |
| Admin (replay/gdpr) | 3 | 0 | 0% | MEDIUM |
| Community | 6 | 4 | 67% | LOW |
| **合计** | **99** | **37** | **37%** | - |

### 1.2 测试层级分布

| 层级 | 当前文件数 | 当前测试数 | 目标增量 |
|------|-----------|-----------|---------|
| Unit (API 逻辑) | 57 | 1,166 | +350 |
| Unit (Web 前端) | 7 | ~60 | +120 |
| Unit (packages) | 13 | ~150 | +50 |
| Integration (API E2E) | 5 | ~30 | +80 |
| E2E (Playwright) | 15 | ~50 | +30 |
| **合计** | **92** | **~1,456** | **+630** |

---

## 二、测试计划 — 六维度

### 维度 1: API 端点覆盖 (Priority: P0)

> 目标: 所有 99 个端点至少 1 个 happy path + 1 个 error case

#### Phase 1A — CRITICAL (Market 模块全覆盖)

**CREATE** `apps/api/src/__tests__/market.test.ts` (~25 tests)

```
describe('Market Module')
├── GET /v3/market/snapshot
│   ├── returns 200 with market data (no auth required)
│   └── includes degradation meta (data_source, data_age_ms)
├── GET /v3/market/snapshots
│   ├── returns array of recent snapshots
│   └── respects ?limit parameter
├── GET /v3/market/quote/:symbol
│   ├── returns 200 for known symbol (AAPL)
│   ├── returns 404 for unknown symbol
│   └── includes L1/L2/L3 cache headers
├── GET /v3/market/quotes?symbols=AAPL,MSFT
│   ├── returns batch quotes
│   ├── returns 400 for >50 symbols
│   └── partial success (some symbols not found)
├── GET /v3/market/indicators/:symbol
│   ├── returns SMA/EMA/RSI data
│   └── returns 404 for unknown symbol
├── GET /v3/market/sectors
│   └── returns sector performance array
├── GET /v3/market/movers?type=gainer
│   ├── returns gainers sorted by change_pct
│   └── type=loser returns losers
├── GET /v3/market/news
│   ├── returns news items
│   └── ?symbol=AAPL filters by symbol
├── GET /v3/market/sentiment
│   └── returns sentiment snapshot
├── GET /v3/market/state
│   └── returns composite market state
├── GET /v3/market/ohlcv/:symbol
│   ├── returns OHLCV bars
│   └── respects date range params
└── GET /v3/market/fundamentals/:symbol
    ├── returns financials and profile
    └── returns 404 for unknown symbol
```

#### Phase 1B — Identity 完整覆盖

**MODIFY** `apps/api/src/__tests__/identity.test.ts` (+20 tests)

```
describe('Identity — Password Management')
├── POST /v3/identity/password/change
│   ├── changes password with correct current password
│   ├── returns 400 with wrong current password
│   ├── returns 401 without auth
│   └── new password works on next login
├── POST /v3/identity/password/forgot
│   ├── returns 200 for existing email (no leak)
│   └── returns 200 for non-existent email (no leak)
└── POST /v3/identity/password/reset
    ├── resets with valid token
    └── returns 400 with invalid/expired token

describe('Identity — Session Management')
├── POST /v3/identity/refresh
│   ├── returns new access token with valid refresh cookie
│   ├── returns 401 with expired refresh token
│   └── returns 401 with tampered token
├── POST /v3/identity/logout
│   ├── clears auth cookies
│   └── subsequent /me returns 401
└── POST /v3/identity/revoke-all
    └── invalidates all existing sessions

describe('Identity — Settings')
├── GET /v3/identity/settings
│   └── returns user preferences
└── PATCH /v3/identity/settings
    ├── updates theme/language/currency
    └── rejects invalid values

describe('Identity — GDPR')
├── POST /v3/identity/export
│   └── returns downloadable user data
└── DELETE /v3/identity/me
    └── marks account for deletion
```

#### Phase 1C — Chat Stream 测试

**MODIFY** `apps/api/src/__tests__/chat-stream-full.test.ts` (+15 tests)

```
describe('Chat Streaming Endpoint')
├── POST /v3/chat/stream
│   ├── returns SSE stream with correct headers
│   ├── emits chunk events with text
│   ├── emits done event at stream end
│   ├── emits card event for intent-triggered cards
│   ├── returns 401 without auth
│   └── handles AI provider failure gracefully
├── POST /v3/chat/system-entry
│   ├── processes system-initiated message (0 AI tokens)
│   ├── returns card without LLM call
│   └── returns 401 without auth
└── FF_SESSION_SERVICE_ENABLED=true path
    ├── routes through SessionService
    └── emits Kafka events (chat.semantic)
```

#### Phase 1D — Strategy & Portfolio 完整覆盖

**MODIFY** `apps/api/src/__tests__/strategy.test.ts` (+25 tests)

```
describe('Strategy — Goals Detail')
├── GET /v3/strategies/goals/:id
│   ├── returns goal with linked strategies
│   └── returns 404 for non-existent goal
├── GET /v3/strategies/goals/:id/details
│   └── returns full context (strategies, tasks, executions)
├── POST /v3/strategies/goals/:id/enhance
│   └── returns AI-enhanced description
├── PATCH /v3/strategies/goals/:id
│   ├── updates title and description
│   └── returns 400 for invalid fields
└── DELETE /v3/strategies/goals/:id
    ├── deletes goal without linked strategies
    └── returns 409 when strategies are linked

describe('Strategy — State Transitions')
├── PATCH /v3/strategies/:id/activate
│   ├── activates draft strategy
│   ├── returns 400 for already-active strategy
│   └── emits strategy.activated event
├── PATCH /v3/strategies/:id/pause
│   ├── pauses active strategy
│   └── returns 400 for draft strategy
└── DELETE /v3/strategies/:id
    ├── deletes draft strategy
    └── returns 409 for active strategy

describe('Strategy — Refinement')
├── POST /v3/strategies/:id/refine
│   ├── creates new version with AI refinement
│   ├── preserves previous version
│   └── handles AI unavailability
└── POST /v3/strategies/:id/tactics
    ├── creates tactic linked to strategy
    └── validates action_type enum
```

**MODIFY** `apps/api/src/__tests__/portfolio.test.ts` (+20 tests)

```
describe('Portfolio — Detail & Snapshots')
├── GET /v3/portfolios/:id
│   ├── returns portfolio with summary
│   └── returns 404 for other user's portfolio
├── PATCH /v3/portfolios/:id
│   ├── updates name
│   └── returns 403 for other user
├── DELETE /v3/portfolios/:id
│   ├── deletes portfolio and positions
│   └── returns 404 for non-existent
├── GET /v3/portfolios/:id/snapshots
│   └── returns snapshot history
├── GET /v3/portfolios/:id/snapshots/latest
│   └── returns latest snapshot
├── PATCH /v3/portfolios/:id/positions/:pid
│   ├── updates quantity
│   └── returns 404 for non-existent position
├── DELETE /v3/portfolios/:id/positions/:pid
│   └── removes position
├── POST /v3/portfolios/:id/link-strategy
│   └── links portfolio to strategy
└── DELETE /v3/portfolios/:id/link-strategy
    └── unlinks portfolio from strategy
```

#### Phase 1E — Admin / Execution 补全

**CREATE** `apps/api/src/__tests__/admin-analytics.test.ts` (~20 tests)

```
describe('Admin Analytics API (FF_ADMIN_ANALYTICS)')
├── returns 403 for non-admin user
├── returns FEATURE_DISABLED when FF off
├── GET /admin/analytics/intent-distribution
│   ├── returns intent frequency data
│   └── respects ?period=7d|30d
├── GET /admin/analytics/session-quality
│   └── returns quality metrics over time
├── GET /admin/analytics/card-usage
│   └── returns card type ranking
├── GET /admin/analytics/ai-cost
│   └── returns command volume data
├── GET /admin/analytics/alerts
│   └── returns alert feed with severity
├── GET /admin/analytics/user-activity
│   └── returns DAU metrics
├── GET /admin/analytics/system-health
│   └── returns health status
└── caching behavior
    ├── second call returns cached data
    └── alerts bypass cache (TTL=0)
```

**CREATE** `apps/api/src/__tests__/admin-gdpr.test.ts` (~8 tests)

```
describe('Admin GDPR Cleanup')
├── DELETE /admin/users/:userId/data
│   ├── returns 200 with cleanup result
│   ├── returns 403 for non-admin
│   ├── returns 400 for self-deletion
│   └── returns 207 for partial failure
└── cleanup verification
    ├── Redis keys deleted
    ├── OLAP data anonymized
    └── App DB records cascade-deleted
```

**MODIFY** `apps/api/src/__tests__/execution-e2e.test.ts` (+10 tests)

```
describe('Execution — Extended')
├── GET /v3/execution/history
│   ├── returns all execution history
│   └── respects pagination
├── GET /v3/execution/:id
│   └── returns intent with order details
├── POST /v3/execution/:id/reject
│   ├── rejects pending intent
│   └── returns 400 for already-approved
└── error handling
    ├── returns 404 for non-existent intent
    └── returns 403 for other user's intent
```

---

### 维度 2: 安全测试 (Priority: P0)

**CREATE** `apps/api/src/__tests__/security-comprehensive.test.ts` (~35 tests)

```
describe('Security — Authentication')
├── JWT tampering
│   ├── modified payload rejected
│   ├── expired token returns 401
│   ├── wrong signing key rejected
│   └── missing Bearer prefix returns 401
├── Role escalation prevention
│   ├── register with role=admin gets role=user
│   ├── PATCH /me cannot set role
│   └── non-admin cannot access /admin/* routes
├── Session fixation
│   ├── token from deleted user returns 401
│   └── revoked token returns 401
└── Rate limiting
    ├── AI endpoints rate limited (429 after threshold)
    └── login brute force protection

describe('Security — Authorization (Ownership)')
├── Cross-user data isolation
│   ├── user A cannot read user B's strategies
│   ├── user A cannot read user B's portfolios
│   ├── user A cannot read user B's conversations
│   ├── user A cannot modify user B's tasks
│   └── user A cannot delete user B's goals
├── ID enumeration prevention
│   └── sequential ID probing returns 404 (not 403)
└── SQL injection
    ├── search params sanitized
    ├── sort params sanitized
    └── filter params sanitized

describe('Security — Input Validation')
├── XSS prevention
│   ├── script tags in display_name stripped
│   ├── HTML in strategy description escaped
│   └── JS in chat message sanitized
├── CSRF protection
│   └── SameSite cookie policy enforced
├── Request size limits
│   ├── oversized JSON body rejected (413)
│   └── large file upload rejected
└── Content-Type enforcement
    ├── non-JSON content-type rejected for JSON endpoints
    └── missing content-type returns 400
```

---

### 维度 3: 前端组件测试 (Priority: P1)

> 使用 Vitest + React Testing Library + jsdom

**CREATE** `apps/web/src/__tests__/islands/ChatPanel.test.tsx` (~20 tests)

```
describe('ChatPanel')
├── renders empty state with quick actions
├── displays conversation list
├── sends message on form submit
├── shows streaming text during SSE
├── renders card_directive events
├── applies card_patch to existing cards
├── STREAM_DONE finalizes cards into message
├── shows error state on network failure
├── supports keyboard shortcuts (Ctrl+Enter)
└── scrolls to bottom on new message

describe('ChatPanel Reducer')
├── STREAM_START initializes streaming state
├── STREAM_CHUNK appends text
├── STREAM_CARD_DIRECTIVE adds card
├── STREAM_CARD_PATCH updates card
├── STREAM_CARDS_COMPLETE finalizes
├── STREAM_DONE merges cards + resets
├── STREAM_ERROR sets error state
├── SELECT_CONVERSATION loads history
├── NEW_CONVERSATION resets state
└── DELETE_CONVERSATION removes from list
```

**CREATE** `apps/web/src/__tests__/islands/PortfolioManager.test.tsx` (~12 tests)

```
describe('PortfolioManager')
├── renders portfolio list
├── creates new portfolio via form
├── shows positions table
├── adds position with symbol search
├── edits position quantity
├── deletes position with confirmation
├── shows portfolio value chart
├── handles API errors gracefully
├── demo mode uses mock data
├── syncs portfolio on button click
├── links strategy to portfolio
└── shows empty state for new users
```

**CREATE** `apps/web/src/__tests__/islands/StrategyWorkspace.test.tsx` (~10 tests)

```
describe('StrategyWorkspace')
├── renders strategy detail with versions
├── activates strategy with confirmation
├── pauses active strategy
├── triggers AI refinement
├── displays version diff
├── shows allocation chart
├── manages tactics list
├── handles version rollback
├── demo mode uses mock data
└── shows risk parameters
```

**CREATE** `apps/web/src/__tests__/lib/api-client.test.ts` (~8 tests)

```
describe('API Client')
├── includes auth cookie in requests
├── parses JSON response
├── throws on non-2xx response
├── retries on 502/503
├── handles network timeout
├── refreshes token on 401
├── aborts on component unmount
└── batch request deduplication
```

**CREATE** `apps/web/src/__tests__/lib/stream-normalizer.test.ts` (+15 tests)

```
describe('StreamNormalizer — Multi-card Events')
├── parses card_directive event
├── parses card_patch event
├── parses cards_complete event
├── handles mixed legacy + new events
├── handles out-of-order events
├── reconnects after connection drop
├── parses event id: lines
├── resumes from Last-Event-Id
├── handles malformed SSE data
├── ignores unknown event types
├── handles empty data lines
├── handles multi-line data
├── handles : comment lines
├── fires error callback on parse failure
└── handles concurrent streams
```

---

### 维度 4: 集成 / 端到端测试 (Priority: P1)

#### 4A — API 集成测试 (跨模块链路)

**CREATE** `apps/api/src/__tests__/integration/user-journey-full.test.ts` (~15 tests)

```
describe('Full User Journey — Happy Path')
├── register → onboarding → dashboard
├── create goal → generate strategy → activate → generate tasks
├── complete tasks → view reports
├── create portfolio → add positions → link strategy
├── execute trade → approve → verify positions updated
├── chat: "分析我的投资组合" → receives portfolio card
├── chat: "帮我生成一个投资策略" → receives strategy card
├── chat: "查看今天的任务" → receives task list
├── notification: strategy activated → notification created
├── settings: change language → affects AI responses
├── report: generate monthly report → download
├── community: publish strategy → appears in feed
├── community: clone strategy → appears in user's strategies
├── GDPR: export data → download
└── GDPR: delete account → all data removed
```

**CREATE** `apps/api/src/__tests__/integration/error-resilience.test.ts` (~12 tests)

```
describe('Error Resilience')
├── AI provider timeout → graceful degradation
├── AI provider rate limit → retry with backoff
├── AI provider error → fallback provider
├── Database connection lost → 503 with retry-after
├── Redis unavailable → falls back to memory
├── Event bus publish failure → logged, not thrown
├── Concurrent strategy activate → idempotent
├── Duplicate task completion → no double-counting
├── Race condition: parallel portfolio updates
├── Malformed webhook payload → logged, 400 response
├── Large conversation history → truncation works
└── Token budget exceeded → returns budget_exceeded error
```

**CREATE** `apps/api/src/__tests__/integration/data-consistency.test.ts` (~10 tests)

```
describe('Data Consistency')
├── Strategy cascade: delete strategy → versions + tactics deleted
├── Portfolio cascade: delete portfolio → positions + snapshots deleted
├── Goal cascade: delete goal → linked strategies detached
├── User cascade: delete user → all owned resources deleted
├── Version immutability: activated version cannot be edited
├── Task deduplication: same task not created twice per day
├── Snapshot consistency: positions sum = portfolio total
├── Audit trail: all mutations create audit_events
├── Event ordering: events emitted in correct sequence
└── Concurrent writes: optimistic concurrency control works
```

#### 4B — Playwright E2E 测试

**CREATE** `apps/web/e2e/dashboard.spec.ts` (~8 tests)

```
describe('Dashboard E2E')
├── shows stats cards (strategies, tasks, portfolio value)
├── Today's Tasks section loads and displays
├── Portfolio Health score renders
├── AI Recommendations visible
├── clicking "Generate tasks" navigates to task page
├── clicking strategy card navigates to strategy detail
├── responsive: mobile layout hides sidebar
└── responsive: tablet layout adjusts grid
```

**CREATE** `apps/web/e2e/chat-flow.spec.ts` (~10 tests)

```
describe('Chat E2E Flow')
├── sends message and receives streaming response
├── quick action "Set a goal" sends correct intent
├── quick action "Analyze AAPL" shows stock card
├── conversation history persists across page reload
├── new conversation button resets chat
├── message with card renders card component
├── error state shows retry button
├── typing indicator during AI response
├── conversation list shows recent chats
└── language switching changes chat language
```

**CREATE** `apps/web/e2e/settings.spec.ts` (~6 tests)

```
describe('Settings E2E')
├── profile: updates display name
├── preferences: changes risk tolerance
├── appearance: toggles light/dark theme
├── notifications: toggles email notifications
├── security: changes password
└── data controls: triggers data export
```

**MODIFY** `apps/web/e2e/auth.spec.ts` (+5 tests)

```
describe('Auth E2E — Extended')
├── register → redirects to dashboard
├── login → shows user name in sidebar
├── logout → redirects to login page
├── expired token → auto-refresh or redirect
└── invalid credentials → shows error message
```

---

### 维度 5: 性能与压力测试 (Priority: P2)

**CREATE** `apps/api/src/__tests__/performance/load-profile.test.ts` (~10 tests)

```
describe('Performance Baselines')
├── GET /v3/health responds < 10ms
├── GET /v3/market/snapshot responds < 50ms
├── GET /v3/strategies (empty) responds < 30ms
├── GET /v3/strategies (100 items) responds < 100ms
├── POST /v3/identity/login responds < 200ms
├── GET /v3/tasks/daily responds < 50ms
├── GET /v3/notifications (100 items) responds < 50ms
├── POST /v3/chat/stream first byte < 500ms
├── GET /v3/portfolios/:id/snapshots (365 days) responds < 200ms
└── concurrent 50 requests to /health — all < 100ms
```

**CREATE** `apps/api/src/__tests__/performance/memory-leak.test.ts` (~5 tests)

```
describe('Memory Leak Detection')
├── 1000 sequential requests — heap stays stable
├── 100 SSE connections opened and closed — no leaks
├── EventBus with 1000 events — memory bounded
├── Session store with 500 sessions — cleanup works
└── AI orchestrator with 100 runs — token budget tracks correctly
```

---

### 维度 6: P04 流处理管道测试 (Priority: P1)

> 验证 P04 新增的 Flink/Kafka/OLAP 管道组件

**CREATE** `apps/api/src/__tests__/datalake-import.test.ts` (~12 tests)

```
describe('DatalakeImporter')
├── imports single partition successfully
├── skips already-imported partitions (watermark)
├── handles multiple parquet files per partition
├── batch insert chunks correctly (500-row batches)
├── falls back to JSON lines when DuckDB unavailable
├── tracks watermark in analytics.import_watermarks
├── handles S3 list errors gracefully
├── handles S3 get errors per-file (continues others)
├── empty partition (0 rows) — no insert, watermark updated
├── concurrent import — watermark prevents duplicates
├── CLI entry point respects FF_DATALAKE_ENABLED
└── all 5 IMPORT_SOURCES configured correctly
```

**MODIFY** `apps/api/src/__tests__/p04-e2e-pipeline.test.ts` (+10 tests)

```
describe('P04 Pipeline — Extended')
├── DatalakeImporter → TimescaleDB flow
│   ├── S3 JSON lines → batch INSERT
│   ├── watermark increments after import
│   └── second import skips already-processed
├── Analytics Cache → API flow
│   ├── cache warm → API returns cached data
│   ├── cache cold → API queries DB
│   └── cache invalidation on data import
├── Alert → Notification → Frontend flow
│   ├── 5 alert topics produce correct notification types
│   ├── severity mapping: critical/warning/info
│   └── notification appears in GET /notifications
└── UserProfile → AI Context flow
    ├── profile update → Redis → enricher builds context
    ├── experience level inference (beginner/intermediate/advanced)
    └── context string contains all profile fields
```

---

## 三、执行计划

### Wave 1: Critical Gaps (Week 1) — 预计 +150 tests

| 任务 | 文件 | 测试数 | 工时 |
|------|------|--------|------|
| Market 全覆盖 | market.test.ts (NEW) | 25 | 6h |
| Identity 补全 | identity.test.ts (MOD) | 20 | 4h |
| Security 综合 | security-comprehensive.test.ts (NEW) | 35 | 8h |
| Chat Stream | chat-stream-full.test.ts (MOD) | 15 | 4h |
| Strategy 补全 | strategy.test.ts (MOD) | 25 | 5h |
| Portfolio 补全 | portfolio.test.ts (MOD) | 20 | 4h |
| Admin Analytics | admin-analytics.test.ts (NEW) | 20 | 4h |
| Execution 补全 | execution-e2e.test.ts (MOD) | 10 | 3h |
| **小计** | | **~170** | **38h** |

### Wave 2: Frontend + Integration (Week 2) — 预计 +180 tests

| 任务 | 文件 | 测试数 | 工时 |
|------|------|--------|------|
| ChatPanel 组件 | ChatPanel.test.tsx (NEW) | 20 | 5h |
| PortfolioManager | PortfolioManager.test.tsx (NEW) | 12 | 3h |
| StrategyWorkspace | StrategyWorkspace.test.tsx (NEW) | 10 | 3h |
| API Client | api-client.test.ts (NEW) | 8 | 2h |
| StreamNormalizer 扩展 | stream-normalizer.test.ts (MOD) | 15 | 3h |
| User Journey 集成 | user-journey-full.test.ts (NEW) | 15 | 5h |
| Error Resilience | error-resilience.test.ts (NEW) | 12 | 4h |
| Data Consistency | data-consistency.test.ts (NEW) | 10 | 3h |
| Admin GDPR | admin-gdpr.test.ts (NEW) | 8 | 2h |
| DatalakeImporter | datalake-import.test.ts (NEW) | 12 | 3h |
| P04 Pipeline 扩展 | p04-e2e-pipeline.test.ts (MOD) | 10 | 3h |
| **小计** | | **~132** | **36h** |

### Wave 3: E2E + Performance (Week 3) — 预计 +60 tests

| 任务 | 文件 | 测试数 | 工时 |
|------|------|--------|------|
| Dashboard E2E | dashboard.spec.ts (NEW) | 8 | 3h |
| Chat Flow E2E | chat-flow.spec.ts (NEW) | 10 | 4h |
| Settings E2E | settings.spec.ts (NEW) | 6 | 2h |
| Auth E2E 扩展 | auth.spec.ts (MOD) | 5 | 2h |
| Performance 基线 | load-profile.test.ts (NEW) | 10 | 4h |
| Memory Leak | memory-leak.test.ts (NEW) | 5 | 3h |
| Community 补全 | community.test.ts (MOD) | 5 | 2h |
| **小计** | | **~49** | **20h** |

---

## 四、验收标准

### 每个 Wave 完成后必须满足

1. `pnpm test` — 全部通过，0 失败
2. `pnpm typecheck` — 0 新增类型错误
3. 无回归：已有 1166 tests 保持通过

### 最终验收

| 维度 | 指标 | 目标 |
|------|------|------|
| 端点覆盖率 | 已测端点 / 总端点 | ≥ 85% (84/99) |
| 测试总数 | Vitest + Playwright | ≥ 1,800 |
| 测试文件数 | .test.ts + .spec.ts | ≥ 85 |
| Statement Coverage | c8/istanbul | ≥ 80% |
| Branch Coverage | c8/istanbul | ≥ 70% |
| Function Coverage | c8/istanbul | ≥ 85% |
| 安全测试 | 专项安全用例 | ≥ 35 |
| 前端组件测试 | React island 测试 | ≥ 3 核心组件 |
| E2E 测试 | Playwright 场景 | ≥ 20 场景 |
| 性能基线 | 响应时间断言 | 10 端点有基线 |
| P04 管道测试 | Flink/Kafka/OLAP | ≥ 20 用例 |

---

## 五、测试工具与配置

### 已有工具链

| 工具 | 用途 | 配置 |
|------|------|------|
| Vitest | Unit + Integration | vitest.workspace.ts (6 workspaces) |
| Playwright | E2E | playwright.config.ts (Chromium) |
| c8/istanbul | Coverage | vitest.config.ts (thresholds) |
| Fastify inject | API 请求模拟 | test-app.ts helper |
| jsdom | 前端 DOM | apps/web/vitest.config.ts |
| React Testing Library | 组件测试 | @testing-library/react |

### 测试辅助函数

| 函数 | 用途 |
|------|------|
| `createFullTestApp()` | 创建完整 Fastify 实例 + 内存 SQLite |
| `registerAndLogin(app, email, password)` | 注册用户并返回 JWT token |
| `createMockOrchestrator()` | Mock AI 编排器 |
| `createMockStreamBus()` | Mock Kafka StreamBus |
| `createMockRedis()` | Mock Redis 客户端 |
| `createMockLogger()` | Mock Pino logger |

### 新增建议

| 工具 | 用途 | 备注 |
|------|------|------|
| `@testing-library/user-event` | 真实用户交互模拟 | ChatPanel 测试需要 |
| `msw` (Mock Service Worker) | 前端 API Mock | 替代 fetch mock |
| `clinic.js` | Node.js 性能诊断 | 内存泄漏检测 |

---

## 六、风险与缓解

| 风险 | 影响 | 缓解措施 |
|------|------|---------|
| Market API 测试依赖外部数据 | 测试不稳定 | 使用 mock 数据 + data_source: 'mock' |
| Playwright 测试在 CI 中 flaky | 误报失败 | retries: 2 + screenshot-on-failure |
| Admin 测试需要 FF 开启 | 测试隔离性 | 在测试中动态设置 env |
| SSE 流测试时序敏感 | 偶尔超时 | 增加 timeout + 使用 EventEmitter 同步 |
| 前端组件依赖 API | 测试复杂度 | msw 拦截 + demo mode 测试 |
| 性能测试受 CI 环境影响 | 基线不稳定 | 使用相对阈值 (< 2x baseline) |

---

## 附录: 文件索引

### 新增文件 (16 files)

```
apps/api/src/__tests__/market.test.ts
apps/api/src/__tests__/admin-analytics.test.ts
apps/api/src/__tests__/admin-gdpr.test.ts
apps/api/src/__tests__/security-comprehensive.test.ts
apps/api/src/__tests__/datalake-import.test.ts
apps/api/src/__tests__/integration/user-journey-full.test.ts
apps/api/src/__tests__/integration/error-resilience.test.ts
apps/api/src/__tests__/integration/data-consistency.test.ts
apps/api/src/__tests__/performance/load-profile.test.ts
apps/api/src/__tests__/performance/memory-leak.test.ts
apps/web/src/__tests__/islands/ChatPanel.test.tsx
apps/web/src/__tests__/islands/PortfolioManager.test.tsx
apps/web/src/__tests__/islands/StrategyWorkspace.test.tsx
apps/web/src/__tests__/lib/api-client.test.ts
apps/web/e2e/dashboard.spec.ts
apps/web/e2e/chat-flow.spec.ts
apps/web/e2e/settings.spec.ts
```

### 修改文件 (8 files)

```
apps/api/src/__tests__/identity.test.ts        (+20 tests)
apps/api/src/__tests__/strategy.test.ts         (+25 tests)
apps/api/src/__tests__/portfolio.test.ts        (+20 tests)
apps/api/src/__tests__/execution-e2e.test.ts    (+10 tests)
apps/api/src/__tests__/chat-stream-full.test.ts (+15 tests)
apps/api/src/__tests__/p04-e2e-pipeline.test.ts (+10 tests)
apps/api/src/__tests__/community.test.ts        (+5 tests)
apps/web/e2e/auth.spec.ts                       (+5 tests)
apps/web/src/__tests__/lib/stream-normalizer.test.ts (+15 tests)
```
