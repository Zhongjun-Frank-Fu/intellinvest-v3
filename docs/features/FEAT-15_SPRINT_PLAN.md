# FEAT-15: Card Pipeline V2 — Sprint Plan

| Field | Value |
|-------|-------|
| Status | Draft |
| Version | 1.1.0 |
| Created | 2026-04-05 |
| Last Updated | 2026-04-05 |
| Audit | [FEAT-15_ARCHITECTURE_AUDIT.md](FEAT-15_ARCHITECTURE_AUDIT.md) — v1.1 incorporates all audit fixes |
| Estimated Total | ~14d (4 Phases) |
| Prerequisites | v0.14.0 (HSM v1.03 + SessionStore + Streaming) |
| Design Doc | [FEAT-15_WORKFLOW_DESIGN.md](FEAT-15_WORKFLOW_DESIGN.md) |
| Tech Spec | [FEAT-15_TECH_SPEC.md](FEAT-15_TECH_SPEC.md) |
| Target Release | v0.15.0 |

### Related Documents

| Document | Relation |
|----------|----------|
| [FEAT-7 Strategy Bridge](FEAT7_SPRINT_PLAN.md) | 被迁移: strategy-handler → UD/LF Resolver |
| [FEAT-8 Goal Bridge](FEAT8_SPRINT_PLAN.md) | 被迁移: goal-handler → UD/LF Resolver |
| [FEAT-9 Task Bridge](FEAT9_SPRINT_PLAN.md) | 被迁移: task-handler → UD/LF Resolver |
| [FEAT-10 Report Bridge](FEAT10_SPRINT_PLAN.md) | 被迁移: report-handler → UD/AN Resolver |
| [CLAUDE.md](../CLAUDE.md) | 编码规范 |

---

## Overview

### Goal

将 Chat 卡片系统从分散的 handler-based 构建模式升级为统一的 Resolver Pipeline + Composite Card 编排模式。引入 5 种基础 Resolver (UD/LF/MK/CH/AN)、CardOrchestrator 调度引擎、FormCage 表单生命周期管理、复合卡片前端渲染。

### Current State → Target State

```
Current (v0.14):                        Target (v0.15):

Intent → Handler → CardShell            Intent → CTIE v2 → CardPlan
  (每个 handler 自行获取数据)                → CardOrchestrator
  (一次只能产出一张卡片)                      → 5 Resolver (UD/LF/MK/CH/AN)
  (表单无独立生命周期)                        → CardEmitter (单卡/复合卡)
                                           → FormCage (表单独立生命周期)
```

### Feature Flag

```
FF_CARD_PIPELINE_V2 = 'ff_card_pipeline_v2'
  ON  → 新管线 (Orchestrator + Resolver)
  OFF → 旧路径 (Handler + 直接 CardShell)
```

---

## Phase 1: Core Infrastructure (~3d)

> **Goal**: CardOrchestrator + Resolver 接口 + DI 注入 — `pnpm typecheck && pnpm test` 通过

### CP-01: CardPlan + CardEvent 类型定义 + Orchestrator 核心 (1d)

**New Files**:
- `apps/api/src/modules/chat/pipeline/card-plan.ts` — CardPlan (Single/Composite) 类型
- `apps/api/src/modules/chat/pipeline/card-event.ts` — CardEvent 联合类型 + `CompositeCardShell extends CardShell` *(审计修正 M-2)*
- `apps/api/src/modules/chat/pipeline/card-orchestrator.ts` — 核心调度引擎
- `apps/api/src/modules/chat/pipeline/index.ts` — Pipeline exports

**Modified Files**:
- `packages/config/src/constants.ts` — 新增 Pipeline V2 常量
- `packages/config/src/index.ts` — Re-export
- `apps/api/src/modules/chat/card-entity.ts` — `CompositeCardShell extends CardShell` (增加 `layout` + `slots` 字段, 非独立类型)

**Deliverables**:
- `CardOrchestrator.execute(plan, ctx)` 返回 `AsyncIterable<CardEvent>`
- 单卡模式: 派发到对应 Resolver, 输出 shell → card_ready
- 复合卡模式: 按 merge_strategy 调度, 输出 composite_shell → slot_* → card_ready
- 超时保护: `CARD_ORCHESTRATOR_TIMEOUT_MS` / `COMPOSITE_CARD_TIMEOUT_MS`

**Acceptance Criteria**:
```bash
pnpm typecheck --filter @intellinvest/api
```

### CP-02: CardEmitter + Routes/Bridge 接入 + DI (1.5d)

> *(审计修正 H-1, H-2, M-1: SSE 发射在 routes.ts; Container 是 interface; entry_action 返回 PageResult)*

**New Files**:
- `apps/api/src/modules/chat/pipeline/card-emitter.ts` — CardEvent → SSEWriter 调用

**Modified Files**:
- `apps/api/src/modules/chat/streaming-hsm-bridge.ts` — BridgeResult 扩展 `card_events?: CardEvent[]` 字段
- `apps/api/src/modules/chat/routes.ts` — streaming handler 消费 `BridgeResult.card_events`, 调用 CardEmitter
- `apps/api/src/modules/chat/hsm/session-router.ts` — entry_action 内调用 Orchestrator, CardEvent → CardDirective 转换, 放入 PageResult.cards[] (FF 控制)
- `apps/api/src/container.ts` — **修改 Container interface** 增加 optional 字段 + `createContainer()` FF 控制实例化

**Deliverables**:
- `CardEmitter.emit(event, sseWriter)` 将 CardEvent 转为 SSE 帧
- Bridge 返回 `BridgeResult.card_events` (新字段), routes.ts 消费并发射
- entry_action 内部: Orchestrator 输出 CardEvent[] → 转换为 CardDirective[] → 放入 PageResult.cards[]
- Container interface 扩展: `cardOrchestrator?`, `resolverRegistry?`, `formStore?`, `marketDataLayer?`
- FF_CARD_PIPELINE_V2=true 时走新管线, false 时走旧路径

**Dependencies**: CP-01

**Acceptance Criteria**:
```bash
pnpm typecheck && pnpm test --filter @intellinvest/api
# 现有测试不得 break — FF=false 时完全走旧路径
```

### CP-03: Resolver 基类 + Registry + Expectations 扩展 (1d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/base-resolver.ts` — ICardResolver 接口
- `apps/api/src/modules/chat/resolvers/index.ts` — ResolverRegistry + exports

**Modified Files**:
- `apps/api/src/modules/chat/hsm/card-expectations.ts` — 新增图表/分析卡片 expectations + **`form_fields?: FormFieldDef[]`** 字段 *(审计修正 H-3)*

**Deliverables**:
- `ICardResolver` 接口: `canResolve()`, `resolve()`, `resolveStreaming?()`
- `ResolverRegistry`: `register()`, `getResolver()`, `getResolverForCardType()`
- 每个 card_type 可被路由到唯一 Resolver
- CardExpectation 扩展: `form_fields?: FormFieldDef[]` — 为 FormCage schema 派生提供元数据
  - 迁移现有 handler 中硬编码的 FormField 定义到 expectations 注册表

**Dependencies**: CP-01

**Acceptance Criteria**:
```bash
pnpm typecheck --filter @intellinvest/api
```

---

## Phase 2: Five Base Resolvers (~5d)

> **Goal**: 5 种 Resolver 全部实现 + 表单管线完整 — 单卡模式端到端可用

### CP-04: UserDataResolver (UD) (0.75d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/user-data.resolver.ts`

**Deliverables**:
- `INTENT_DATA_SCOPE` 映射表 (intent → domain + mode + filters)
- `UserDataProbe`: 查询前先确认数据, 动态决定 list vs detail card_type
- 复用现有 Repository 层 (strategyRepo, taskRepo, goalRepo, portfolioRepo)
- 数据 Transform: DB 行 → CardData 格式

**Dependencies**: CP-03

**Acceptance Criteria**:
- `list-strategies` → 返回 strategy_list 或 strategy_detail
- `portfolio-review` → 返回 portfolio_review CardData

### CP-05: FormCage 实体 + FormStore (1d)

**New Files**:
- `apps/api/src/modules/chat/form-cage.ts` — FormCage 实体 + IFormStore 接口 + InMemoryFormStore + DBFormStore
- `packages/domain/src/schema/form-cages.ts` — form_cages 表定义

**Modified Files**:
- `packages/domain/src/schema/index.ts` — 导出 formCages

**Deliverables**:
- FormCage 实体: 完整生命周期状态管理
- IFormStore 接口: createCage, saveDraft, loadDraft, updateStatus, listCages, searchPublished, cloneFrom, expireStale
- InMemoryFormStore (开发) + DBFormStore (生产) 双实现
- form_cages 表 + 索引

**Dependencies**: CP-03

**Acceptance Criteria**:
```bash
pnpm typecheck --filter @intellinvest/domain
pnpm typecheck --filter @intellinvest/api
```

### CP-06: LiveFormResolver (LF) (0.75d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/live-form.resolver.ts`

**Deliverables**:
- 意图识别后创建 FormCage (从 CardExpectation 派生 schema)
- CFC Phase1+2 预填数据注入
- 发射 CardShell(form) + prefilled data
- 与现有 `INTENT_FORM_CARDS` 映射兼容

**Dependencies**: CP-05

**Acceptance Criteria**:
- `generate-strategy` → 创建 FormCage + 返回 strategy_setup_form CardShell
- `set-goal` → 创建 FormCage + 返回 goal_setup_form CardShell

### CP-07: FormPublisher + REST API (1d)

**New Files**:
- `apps/api/src/modules/chat/form-publisher.ts`

**Modified Files**:
- `apps/api/src/modules/chat/routes.ts` — 新增 6 个 FormCage REST 端点

**Deliverables**:
- FormPublisher: validate → service.create → domain event → cage status update
- 6 个 REST 端点:
  - `GET /v3/chat/forms` — 列出 session 内所有 FormCage
  - `GET /v3/chat/forms/:cage_id` — 单个 FormCage 详情
  - `PUT /v3/chat/forms/:cage_id/draft` — 保存草稿
  - `POST /v3/chat/forms/:cage_id/publish` — 提交表单
  - `GET /v3/chat/forms/history` — 历史已发布表单
  - `POST /v3/chat/forms/:cage_id/clone` — 克隆为新草稿

**Dependencies**: CP-06

**Acceptance Criteria**:
```bash
# 端点可通过 curl 调用
curl -X POST localhost:3001/v3/chat/forms/{cage_id}/publish
# → 201 Created + Strategy/Goal/Task 实体创建
```

### CP-08: MarketDataResolver (MK) (0.75d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/market-data.resolver.ts`

**Modified Files**:
- `apps/api/src/modules/chat/market-data-resolver.ts` — 封装为 IMarketDataLayer (仅实时数据)

**Deliverables**:
- IMarketDataLayer 接口 + DefaultMarketDataLayer (封装现有 MarketDataResolver 实时查询逻辑)
  - `resolve(request)` / `resolveQuote(symbols)` — 仅处理实时行情与基本面数据
  - **不含** `resolveHistorical()` — 历史 OHLCV 由 ChartResolver 直接使用 `container.ohlcvRepo` (审计修正 M-3)
- MARKET_API_ROUTES 路由表 (data_type → primary/fallback API)
- MarketResolveResultV2: 扩展 supplementary (news, sentiment, fundamentals)
- 降级链: live → cache → mock

**Dependencies**: CP-03

**Acceptance Criteria**:
- `analyze-stock AAPL` → 返回 quote + news 数据
- API 超时 → 自动降级到 cache/mock

### CP-09: MarketDataLayer 集成到现有 market-handler (0.5d)

**Modified Files**:
- `apps/api/src/modules/chat/market-handler.ts` — 使用 IMarketDataLayer 替代直接调用

**Deliverables**:
- market-handler 通过 DI 获取 IMarketDataLayer
- 现有所有 market 相关测试仍然通过

**Dependencies**: CP-08

**Acceptance Criteria**:
```bash
pnpm test --filter @intellinvest/api -- --grep "market"
```

---

## Phase 3: Chart + Analytics + Composite (~4d)

> **Goal**: CH/AN Resolver + 复合卡推断 + 前端复合布局

### CP-10: ChartResolver (CH) — 基础模式 (0.75d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/chart.resolver.ts`

**Deliverables**:
- ChartTypeClassifier: intent + entity → ChartPlan
- DataFetcher: 使用 `container.ohlcvRepo` 直接获取 OHLCV (审计修正 M-3, 不经 MarketDataLayer 中转)
- ChartDataFormatter: 格式化为前端图表库所需格式
- 简单模式 (streaming: false): 直接返回完整图表数据

**Dependencies**: CP-08

**Acceptance Criteria**:
- `show-chart AAPL 1M` → 返回 candlestick ChartData

### CP-11: ChartAnalysisEngine + StreamingChartPipeline (1d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/chart-analysis-engine.ts`

**Modified Files**:
- `apps/api/src/modules/chat/resolvers/chart.resolver.ts` — 增加 resolveStreaming() 分支

**Deliverables**:
- AnalysisEngine: 纯计算层
  - RSI(period): Relative Strength Index
  - MACD(fast, slow, signal): Moving Average Convergence Divergence
  - SMA(period) / EMA(period): Simple/Exponential Moving Average
  - BOLLINGER(period, stddev): Bollinger Bands
  - ATR(period): Average True Range
- StreamingChartPipeline: AsyncIterable 渐进输出
  - `{ phase: 'data', chunk }` → `{ phase: 'indicator', name, data }` → `{ phase: 'complete' }`
- 触发阈值: indicators ≥ 3 || timeframe ≥ 1Y

**Dependencies**: CP-10

**Acceptance Criteria**:
- `technical-analysis AAPL RSI MACD BOLLINGER 1Y` → 流式输出 3 个指标面板

### CP-12: AnalyticsResolver (AN) + PipelineRegistry (0.5d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/analytics.resolver.ts`
- `apps/api/src/modules/chat/resolvers/analysis-pipelines/index.ts`

**Deliverables**:
- IAnalysisPipeline 接口
- IAnalysisPipelineRegistry: register/get/list
- AnalyticsResolver: 路由 MetricRequest → Pipeline
- MetricParser: 从 intent 直接映射 (run-backtest → backtest pipeline)

**Dependencies**: CP-03

**Acceptance Criteria**:
```bash
pnpm typecheck --filter @intellinvest/api
```

### CP-13: BacktestPipeline 初始实现 (1d)

**New Files**:
- `apps/api/src/modules/chat/resolvers/analysis-pipelines/backtest.pipeline.ts`

**Deliverables**:
- BacktestPipeline.execute(): AsyncIterable<AnalysisUpdate>
  1. 加载策略配置 (复用 UD 查询)
  2. 获取历史行情 (复用 MK 查询)
  3. 模拟交易执行 (逐日遍历 + 策略规则)
  4. 计算汇总指标 (sharpe, max_drawdown, win_rate 等)
  5. 流式输出进度 (每 BACKTEST_PROGRESS_INTERVAL_MS 一次)
- BacktestConfig 验证 (Zod schema)
- BacktestResult 完整数据结构

**Dependencies**: CP-04 (UD), CP-08 (MK), CP-12

**Acceptance Criteria**:
- `run-backtest strategy_id=xxx 2024-01-01~2025-01-01` → 返回完整 BacktestResult
- 包含 equity_curve, trades, monthly_returns

### CP-14: CompositeInferrer + CTIE v2 集成 (0.75d)

**New Files**:
- `apps/api/src/modules/chat/pipeline/composite-inferrer.ts`

**Modified Files**:
- `apps/api/src/modules/chat/hsm/card-type-inferrer.ts` — 注入 CompositeInferRule[] 作为 `inferCardType()` 的前置拦截器 (审计修正 M-4)
- `apps/api/src/modules/chat/hsm/events.ts` — 新增 CompositeCardRequested 事件

**Deliverables**:
- CompositeInferRule[] 前置拦截器 (非独立 `inferComposite()` 分支):
  - 在 `inferCardType()` 入口处先遍历 CompositeInferRule[], 命中则直接返回 CompositeCardPlan
  - 未命中再走原有 CTIE v1 单卡评分逻辑 (weightedScore + prefer_composite 信号不变)
- 5 条预置规则:
  1. `MULTI_TICKER_COMPARE`: ≥2 tickers + compare_with → comparison
  2. `STRATEGY_COMPARE_BACKTEST`: compare-strategies + ≥2 → comparison (waterfall)
  3. `DASHBOARD_OVERVIEW`: portfolio-overview → dashboard
  4. `STRATEGY_DRILL_DOWN`: view-strategy + with_backtest → drill_down
  5. `TIMELINE_REVIEW`: monthly-review → timeline

**Dependencies**: CP-01, CP-03

**Acceptance Criteria**:
- 2 tickers + compare_with → CompositeCardPlan (comparison)
- 单 ticker + analyze → SingleCardPlan (不变)

---

## Phase 4: Frontend + Tests + Integration (~2d)

> **Goal**: 前端复合卡片渲染 + 全量测试 + E2E

### CP-15: 前端 CompositeLayout + SSE 事件处理 (1d)

**New Files**:
- `apps/web/src/islands/cards/CompositeLayout.tsx` — 4 种布局 (comparison/dashboard/drill_down/timeline)
- `apps/web/src/islands/cards/CompositeSlot.tsx` — Slot 渲染器 (loading/partial/ready/error)

**Modified Files**:
- `packages/streaming/src/types.ts` — 新增 CompositeCard SSE 事件类型
- `apps/web/src/lib/chat-cards.ts` — 新增 composite card 类型
- `apps/web/src/islands/cards/CardRenderer.tsx` — composite 路由分支
- `apps/web/src/islands/cards/CardShell.tsx` — composite shell 骨架

**Deliverables**:
- CompositeLayout: 根据 layout 类型渲染 grid/flex 布局
  - comparison: 2 列等宽
  - dashboard: N 格网格 (支持 span)
  - drill_down: 主卡 + 可展开子卡
  - timeline: 垂直时间轴
- CompositeSlot: 每个 slot 独立管理状态, 支持 loading → partial → ready
- error slot: 显示错误信息 + 重试按钮

**Dependencies**: CP-01 (CardEvent 类型)

**Acceptance Criteria**:
- comparison 布局正确渲染 2 列
- slot 独立 loading/ready 状态切换

### CP-16: useCompositeCard hook + IncrementalRenderer 扩展 (0.5d)

**New Files**:
- `apps/web/src/lib/composite-card-renderer.ts` — useCompositeCard hook

**Modified Files**:
- `apps/web/src/lib/incremental-card-renderer.ts` — 增加 composite 分支

**Deliverables**:
- useCompositeCard: 管理 CompositeCardState
  - handleCompositeShell → 初始化布局骨架
  - handleSlotLoading/Partial/Ready → 逐步更新 slot 状态
  - handleCardReady → 标记整体完成
- IncrementalCardRenderer: 检测 composite_shell 事件 → 切换到 composite 模式

**Dependencies**: CP-15

### CP-17: 单元测试 — Orchestrator + UD/LF/MK Resolver (1d)

**New Files**:
- `apps/api/src/__tests__/card-orchestrator.test.ts`
- `apps/api/src/__tests__/resolvers/user-data.resolver.test.ts`
- `apps/api/src/__tests__/resolvers/live-form.resolver.test.ts`
- `apps/api/src/__tests__/resolvers/market-data.resolver.test.ts`

**Test Coverage**:

| Test File | Scenarios | Count |
|-----------|-----------|-------|
| card-orchestrator | single plan dispatch, composite parallel, composite waterfall, timeout handling, partial failure | ~15 |
| user-data.resolver | list strategies, detail strategy, empty result, filter by status | ~8 |
| live-form.resolver | create cage, prefill, draft save/load, TTL expiry | ~10 |
| market-data.resolver | quote resolve, fallback to cache, fallback to mock, multi-type request | ~8 |

**Dependencies**: CP-04, CP-06, CP-08

### CP-18: 单元测试 — CH/AN Resolver + FormCage + Composite (1d)

**New Files**:
- `apps/api/src/__tests__/resolvers/chart.resolver.test.ts`
- `apps/api/src/__tests__/resolvers/analytics.resolver.test.ts`
- `apps/api/src/__tests__/composite-card.test.ts`
- `apps/api/src/__tests__/form-cage.test.ts`

**Test Coverage**:

| Test File | Scenarios | Count |
|-----------|-----------|-------|
| chart.resolver | classify chart type, simple mode, streaming mode, indicator calc | ~10 |
| analytics.resolver | route to pipeline, backtest execute, progress updates | ~8 |
| composite-card | composite shell emit, slot ordering, partial failure graceful | ~8 |
| form-cage | lifecycle (caged→active→published), TTL expiry, clone, history | ~12 |

**Dependencies**: CP-10, CP-12, CP-13, CP-14

### CP-19: E2E 测试 + 集成验证 (0.5d)

**New Files**:
- `apps/web/e2e/composite-card.spec.ts`

**Test Scenarios**:
1. 单卡模式 (FF on): 发送 "分析 AAPL" → 收到 stock_analysis card
2. 表单模式: 发送 "创建策略" → 收到 form card → 填写 → 提交 → 成功
3. 复合卡模式: 发送 "对比 AAPL 和 MSFT" → 收到 comparison layout + 2 slots
4. 降级模式 (FF off): 发送 "分析 AAPL" → 走旧路径 → 仍返回 card

**Dependencies**: CP-15, CP-16, 所有 Resolver

---

## Phase Summary

| Phase | Sprint Tasks | Duration | New Files | Modified Files | Est. Tests |
|-------|-------------|----------|-----------|----------------|------------|
| P1: Core Infrastructure | CP-01 ~ CP-03 | 3.5d | N1~N6 | M1~M3, M5b, M8~M10 | — |
| P2: Five Resolvers | CP-04 ~ CP-09 | 5d | N7~N12, N14~N15 | M4~M7 | — |
| P3: Chart + Analytics + Composite | CP-10 ~ CP-14 | 4d | N13, N16~N18 | M1 (v2), M6 | — |
| P4: Frontend + Tests | CP-15 ~ CP-19 | 2d | N19~N30 | M11~M15 | ~80 |
| **Total** | **19 tasks** | **~14.5d** | **30 files** | **16 files** | **~80 tests** |

---

## Execution Order & Dependency Chain

```
Phase 1 (3d):
  CP-01 ──┬── CP-02 (requires CP-01)
          └── CP-03 (requires CP-01)

Phase 2 (5d):               ┌─ CP-06 ── CP-07
  CP-03 ──┬── CP-04         │
          ├── CP-05 ────────┘
          └── CP-08 ── CP-09

Phase 3 (4d):
  CP-08 ── CP-10 ── CP-11
  CP-03 ── CP-12 ── CP-13 (also needs CP-04, CP-08)
  CP-01 + CP-03 ── CP-14

Phase 4 (2d):
  CP-01 ── CP-15 ── CP-16
  All Resolvers ── CP-17 ── CP-18
  CP-15 + CP-16 + All ── CP-19
```

**Critical Path**: CP-01 → CP-03 → CP-08 → CP-10 → CP-11 (图表全链路)
**Parallel Track A**: CP-01 → CP-03 → CP-05 → CP-06 → CP-07 (表单全链路)
**Parallel Track B**: CP-01 → CP-03 → CP-12 → CP-13 (分析全链路)

---

## Definition of Done (v0.15.0)

- [ ] `pnpm typecheck` — 全量类型检查通过
- [ ] `pnpm test` — 所有测试通过 (预计 996 + ~80 = ~1076)
- [ ] `pnpm lint` — 无新增 lint 错误
- [ ] `pnpm build` — 构建成功
- [ ] FF_CARD_PIPELINE_V2=false 时所有现有功能不受影响
- [ ] FF_CARD_PIPELINE_V2=true 时:
  - [ ] 单卡模式: 5 种 Resolver 均可正常返回卡片
  - [ ] 表单模式: FormCage 全生命周期 (create → save → publish)
  - [ ] 复合卡模式: comparison 布局可正常渲染
  - [ ] 降级模式: Resolver 超时/失败时返回 error card
- [ ] E2E: 4 个核心场景通过
- [ ] CHANGELOG.md 更新
- [ ] FEAT_INDEX.md 已注册 FEAT-15
- [ ] GLOSSARY.md 新增术语
