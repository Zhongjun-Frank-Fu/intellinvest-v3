# FEAT-15: Card Pipeline V2 — Tech Spec

| Field | Value |
|-------|-------|
| Status | Draft |
| Version | 1.1.0 |
| Date | 2026-04-05 |
| Audit | [FEAT-15_ARCHITECTURE_AUDIT.md](FEAT-15_ARCHITECTURE_AUDIT.md) — v1.1 incorporates all audit fixes |
| Related | [Workflow Design](FEAT-15_WORKFLOW_DESIGN.md) · [Sprint Plan](FEAT-15_SPRINT_PLAN.md) · [CLAUDE.md](../CLAUDE.md) |

---

## 1. Overview

将 Chat 卡片系统从"每个 handler 自行构建卡片"升级为"统一 Resolver 管线 + 复合卡片编排"。引入 5 种基础 Resolver (UD/LF/MK/CH/AN)、CardOrchestrator 调度引擎、FormCage 表单生命周期管理、以及复合卡片前端渲染。

**版本目标**: v0.15.0

---

## 2. New Files

| # | File | Package | Purpose | Sprint Task |
|---|------|---------|---------|-------------|
| N1 | `apps/api/src/modules/chat/pipeline/card-orchestrator.ts` | api | 核心调度引擎 — CardPlan → CardEvent stream | CP-01 |
| N2 | `apps/api/src/modules/chat/pipeline/card-plan.ts` | api | CardPlan 类型定义 (Single / Composite) | CP-01 |
| N3 | `apps/api/src/modules/chat/pipeline/card-event.ts` | api | CardEvent 类型定义 (shell/slot_loading/slot_ready/card_ready) | CP-01 |
| N4 | `apps/api/src/modules/chat/pipeline/card-emitter.ts` | api | CardEvent → SSE event 转换输出层 | CP-02 |
| N5 | `apps/api/src/modules/chat/pipeline/index.ts` | api | Pipeline module exports | CP-01 |
| N6 | `apps/api/src/modules/chat/resolvers/base-resolver.ts` | api | Resolver 基类/接口定义 | CP-03 |
| N7 | `apps/api/src/modules/chat/resolvers/user-data.resolver.ts` | api | UD: 用户数据查询 Resolver | CP-04 |
| N8 | `apps/api/src/modules/chat/resolvers/live-form.resolver.ts` | api | LF: 实时表单 Resolver | CP-06 |
| N9 | `apps/api/src/modules/chat/resolvers/market-data.resolver.ts` | api | MK: 市场数据 Resolver | CP-08 |
| N10 | `apps/api/src/modules/chat/resolvers/chart.resolver.ts` | api | CH: 图表数据 Resolver | CP-10 |
| N11 | `apps/api/src/modules/chat/resolvers/analytics.resolver.ts` | api | AN: 分析指标 Resolver | CP-12 |
| N12 | `apps/api/src/modules/chat/resolvers/index.ts` | api | Resolver module exports + registry | CP-03 |
| N13 | `apps/api/src/modules/chat/pipeline/composite-inferrer.ts` | api | CTIE v2 复合卡推断规则引擎 | CP-14 |
| N14 | `apps/api/src/modules/chat/form-cage.ts` | api | FormCage 实体 + FormStore 接口 | CP-05 |
| N15 | `apps/api/src/modules/chat/form-publisher.ts` | api | FormPublisher — 表单验证 + 提交 + 事件发射 | CP-07 |
| N16 | `apps/api/src/modules/chat/resolvers/analysis-pipelines/backtest.pipeline.ts` | api | 回测分析管线 | CP-13 |
| N17 | `apps/api/src/modules/chat/resolvers/analysis-pipelines/index.ts` | api | AnalysisPipelineRegistry | CP-12 |
| N18 | `apps/api/src/modules/chat/resolvers/chart-analysis-engine.ts` | api | 技术指标计算引擎 (RSI/MACD/SMA/Bollinger) | CP-11 |
| N19 | `apps/web/src/islands/cards/CompositeLayout.tsx` | web | 复合卡片布局容器 (comparison/dashboard/drill_down/timeline) | CP-15 |
| N20 | `apps/web/src/islands/cards/CompositeSlot.tsx` | web | 复合卡片 slot 渲染器 (loading/partial/ready/error) | CP-15 |
| N21 | `apps/web/src/lib/composite-card-renderer.ts` | web | 复合卡片状态管理 hook | CP-16 |
| N22 | `apps/api/src/__tests__/card-orchestrator.test.ts` | api | Orchestrator 单元测试 | CP-17 |
| N23 | `apps/api/src/__tests__/resolvers/user-data.resolver.test.ts` | api | UD Resolver 测试 | CP-17 |
| N24 | `apps/api/src/__tests__/resolvers/live-form.resolver.test.ts` | api | LF Resolver 测试 | CP-17 |
| N25 | `apps/api/src/__tests__/resolvers/market-data.resolver.test.ts` | api | MK Resolver 测试 | CP-17 |
| N26 | `apps/api/src/__tests__/resolvers/chart.resolver.test.ts` | api | CH Resolver 测试 | CP-18 |
| N27 | `apps/api/src/__tests__/resolvers/analytics.resolver.test.ts` | api | AN Resolver 测试 | CP-18 |
| N28 | `apps/api/src/__tests__/composite-card.test.ts` | api | 复合卡片集成测试 | CP-18 |
| N29 | `apps/api/src/__tests__/form-cage.test.ts` | api | FormCage 生命周期测试 | CP-18 |
| N30 | `apps/web/e2e/composite-card.spec.ts` | web | 复合卡片 E2E 测试 | CP-19 |

## 3. Modified Files

| # | File | Change Scope | Sprint Task |
|---|------|-------------|-------------|
| M1 | `apps/api/src/modules/chat/hsm/card-type-inferrer.ts` | 扩展: CompositeInferRule[] 作为 `inferCardType()` 的**前置拦截器** — 先匹配复合规则, 不命中再走原有单卡评分 (审计修正 M-4) | CP-14 |
| M2 | `apps/api/src/modules/chat/card-entity.ts` | 扩展: `CompositeCardShell extends CardShell` (非独立类型), 增加 `layout` + `slots` 字段 (审计修正 M-2) | CP-01 |
| M3 | `apps/api/src/modules/chat/hsm/card-expectations.ts` | 扩展: 新增复合卡片/图表/分析 expectations + **`form_fields?: FormFieldDef[]`** 字段 (审计修正 H-3) | CP-03 |
| M4 | `apps/api/src/modules/chat/hsm/session-router.ts` | 修改: entry_action 内部调用 CardOrchestrator, 输出转换为 CardDirective[] 放入 PageResult (FF 控制) | CP-02 |
| M5 | `apps/api/src/modules/chat/streaming-hsm-bridge.ts` | 修改: BridgeResult 扩展 `card_events?: CardEvent[]` 字段 (审计修正 H-1) | CP-02 |
| M5b | `apps/api/src/modules/chat/routes.ts` | 修改: streaming handler 消费 BridgeResult.card_events, 调用 CardEmitter 发射 SSE (审计修正 H-1) | CP-02 |
| M6 | `apps/api/src/modules/chat/hsm/events.ts` | 扩展: 新增 `CompositeCardRequested` 事件类型 (可选, HSM 语义事件层) | CP-14 |
| M7 | `apps/api/src/modules/chat/market-data-resolver.ts` | 重构: 封装为 IMarketDataLayer 接口, 原逻辑保留为 DefaultMarketDataLayer 实现 | CP-08 |
| M8 | `apps/api/src/container.ts` | 修改 Container **interface 定义** + `createContainer()`: 新增 optional 字段 `cardOrchestrator?`, `resolverRegistry?`, `formStore?`, `marketDataLayer?`, FF 控制实例化 (审计修正 H-2) | CP-02 |
| M9 | `packages/config/src/constants.ts` | 新增: Pipeline V2 相关常量 | CP-01 |
| M10 | `packages/config/src/index.ts` | Re-export 新常量 | CP-01 |
| M11 | `packages/streaming/src/types.ts` | 扩展: 新增 CompositeCard SSE event 类型 | CP-15 |
| M12 | `apps/web/src/lib/chat-cards.ts` | 扩展: 新增 composite card 类型定义 + CompositeCardData 接口 | CP-15 |
| M13 | `apps/web/src/lib/incremental-card-renderer.ts` | 扩展: 增加 CompositeCardState 处理分支 | CP-16 |
| M14 | `apps/web/src/islands/cards/CardRenderer.tsx` | 修改: 增加 composite card_type 路由到 CompositeLayout | CP-15 |
| M15 | `apps/web/src/islands/cards/CardShell.tsx` | 扩展: 支持 composite shell 骨架渲染 | CP-15 |

---

## 4. Data Structures

### 4.1 CardPlan — 调度计划

```typescript
// Source: apps/api/src/modules/chat/pipeline/card-plan.ts

/** Resolver 类型标识 */
type ResolverType = 'UD' | 'LF' | 'MK' | 'CH' | 'AN';

/** 单卡计划 */
interface SingleCardPlan {
  kind: 'single';
  resolver: ResolverType;
  card_type: string;
  params: Record<string, unknown>;
  confidence: number;
}

/** 复合卡布局类型 */
type CompositeLayout = 'comparison' | 'dashboard' | 'drill_down' | 'timeline';

/** 复合卡计划 */
interface CompositeCardPlan {
  kind: 'composite';
  layout: CompositeLayout;
  slots: CardSlot[];
  merge_strategy: 'parallel' | 'sequential' | 'waterfall';
}

/** Slot 定义 */
interface CardSlot {
  slot_id: string;
  resolver: ResolverType;
  card_type: string;
  params: Record<string, unknown>;
  depends_on?: string[];         // waterfall 模式下的依赖 slot_id
  position: SlotPosition;
}

/** Slot 在布局中的位置 */
interface SlotPosition {
  col: number;
  row: number;
  span?: number;                 // 跨列数 (dashboard 模式)
}

/** 统一 CardPlan 类型 */
type CardPlan = SingleCardPlan | CompositeCardPlan;
```

### 4.2 CardEvent — 输出事件流

```typescript
// Source: apps/api/src/modules/chat/pipeline/card-event.ts

// 审计修正 M-2: CompositeCardShell extends CardShell, 非独立类型
interface CompositeCardShell extends CardShell {
  layout: CompositeLayout;
  slots: SlotPlaceholder[];
}

type CardEvent =
  | { type: 'shell';           card_id: string; shell: CardShell }
  | { type: 'composite_shell'; card_id: string; shell: CompositeCardShell }
  | { type: 'slot_loading';    card_id: string; slot_id: string }
  | { type: 'slot_partial';    card_id: string; slot_id: string; data: Record<string, unknown>; progress?: number }
  | { type: 'slot_ready';      card_id: string; slot_id: string; data: Record<string, unknown> }
  | { type: 'card_ready';      card_id: string; data: Record<string, unknown> }
  | { type: 'card_error';      card_id: string; error: string; recoverable: boolean };

interface SlotPlaceholder {
  slot_id: string;
  card_type: string;
  position: SlotPosition;
  expected_fields: string[];
}
```

### 4.3 Resolver 接口

```typescript
// Source: apps/api/src/modules/chat/resolvers/base-resolver.ts

import type { Container } from '../../../container.js';

/** Resolver 上下文 — 从 HSM Session + Flow 传入 */
interface ResolverContext {
  user_id: string;
  session_id: string;
  conversation_id: string;
  card_id: string;                    // 预分配的 card_id (cuid2)
  slot_id?: string;                   // 复合卡片时的 slot 标识
  intent: string;
  entities: EntityAnnotation[];
  enriched_context?: EnrichedContext;  // 用户偏好、历史上下文等
  upstream_data?: Record<string, unknown>;  // waterfall 模式下前序 slot 的输出
}

/** Resolver 输出 */
interface ResolverResult {
  card_type: string;
  data: Record<string, unknown>;
  metadata?: {
    data_source?: 'live' | 'cache' | 'mock';
    degraded?: boolean;
    data_age_ms?: number;
  };
}

/** 基础 Resolver 接口 */
interface ICardResolver {
  readonly type: ResolverType;

  /** 是否能处理此 card_type */
  canResolve(card_type: string): boolean;

  /** 执行解析 — 返回结果或流式 partial updates */
  resolve(ctx: ResolverContext): Promise<ResolverResult>;

  /** 流式解析 (可选, 用于 CH/AN 的流式输出) */
  resolveStreaming?(ctx: ResolverContext): AsyncIterable<ResolverPartialUpdate>;
}

type ResolverPartialUpdate =
  | { phase: 'progress'; progress: number; message?: string }
  | { phase: 'partial';  data: Record<string, unknown> }
  | { phase: 'complete'; result: ResolverResult };

/** Resolver 注册表 */
interface ResolverRegistry {
  register(resolver: ICardResolver): void;
  getResolver(type: ResolverType): ICardResolver;
  getResolverForCardType(card_type: string): ICardResolver | null;
}
```

### 4.4 FormCage — 表单隔离容器

```typescript
// Source: apps/api/src/modules/chat/form-cage.ts

interface FormCage {
  cage_id: string;                     // cuid2
  form_type: string;                   // 'strategy_setup_form' | 'goal_setup_form' | ...
  card_id: string;                     // 关联的 CardShell id
  session_id: string;                  // 所属 chat session
  user_id: string;

  // 生命周期状态
  status: FormCageStatus;
  created_at: string;                  // ISO 8601 UTC (与现有 Drizzle schema 一致, 审计修正 FIX-8)
  updated_at: string;                  // ISO 8601 UTC
  ttl_ms: number;                      // 默认 FORM_CAGE_TTL_MS (30 min)

  // 表单 Schema
  schema: FormSchema;                  // 从 CardExpectation.form_fields 派生 (审计修正 H-3)
  draft: Record<string, unknown>;      // 当前草稿值
  history: FormSnapshot[];             // 编辑历史快照 (max 10)

  // CFC 预填充
  prefilled: Record<string, CollectedField>;
}

type FormCageStatus = 'caged' | 'active' | 'paused' | 'published' | 'expired';

interface FormSchema {
  fields: FormFieldDef[];              // 复用现有 CardForm.tsx 的 FormFieldDef
  required_fields: string[];
  optional_fields: string[];
}

interface FormSnapshot {
  snapshot_at: number;                 // epoch ms
  data: Record<string, unknown>;
  trigger: 'auto_save' | 'manual_save' | 'prefill';
}

/** FormStore — 持久化接口 */
interface IFormStore {
  // Session 范围操作
  createCage(cage: Omit<FormCage, 'cage_id' | 'created_at' | 'updated_at'>): Promise<FormCage>;
  getCage(cage_id: string): Promise<FormCage | null>;
  saveDraft(cage_id: string, data: Record<string, unknown>): Promise<void>;
  loadDraft(cage_id: string): Promise<Record<string, unknown> | null>;
  updateStatus(cage_id: string, status: FormCageStatus): Promise<void>;
  listCages(session_id: string, filters?: { status?: FormCageStatus; form_type?: string }): Promise<FormCage[]>;

  // 跨 Session 操作 (历史表单检索)
  searchPublished(user_id: string, form_type?: string, limit?: number): Promise<FormCage[]>;
  cloneFrom(source_cage_id: string, new_session_id: string): Promise<FormCage>;

  // TTL 管理
  expireStale(): Promise<number>;      // 清理过期 cages, 返回清理数量
}
```

### 4.5 UserDataResolver — 数据查询范围

```typescript
// Source: apps/api/src/modules/chat/resolvers/user-data.resolver.ts

/** 数据域定义 */
type DataDomain = 'strategy' | 'task' | 'tactic' | 'goal' | 'portfolio';

/** Intent → 数据域映射 */
const INTENT_DATA_SCOPE: Record<string, DataScope> = {
  'list-strategies':    { domain: 'strategy', mode: 'list' },
  'view-strategy':      { domain: 'strategy', mode: 'detail', id_from: 'entity' },
  'list-tasks':         { domain: 'task',     mode: 'list', filters: { status: 'active' } },
  'task-today':         { domain: 'task',     mode: 'list', filters: { due: 'today' } },
  'show-tactics':       { domain: 'tactic',   mode: 'list', parent_from: 'strategy_id' },
  'goal-progress':      { domain: 'goal',     mode: 'detail', id_from: 'entity' },
  'list-goals':         { domain: 'goal',     mode: 'list' },
  'portfolio-review':   { domain: 'portfolio', mode: 'detail', id_from: 'entity' },
  'portfolio-overview': { domain: 'portfolio', mode: 'list' },
};

interface DataScope {
  domain: DataDomain;
  mode: 'list' | 'detail';
  id_from?: 'entity' | 'param';       // detail 模式下 ID 来源
  parent_from?: string;                // 关联查询的父级字段
  filters?: Record<string, unknown>;   // 预设过滤条件
  sort?: { field: string; order: 'asc' | 'desc' };
  limit?: number;
}

/** UserDataProbe 结果 — 在发射 CardShell 之前确定最终 card_type */
interface ProbeResult {
  domain: DataDomain;
  count: number;                       // 匹配记录数
  resolved_card_type: string;          // 根据 count 动态决定: list vs detail
  data: unknown[];                     // 查询结果
}
```

### 4.6 MarketDataLayer — 统一市场数据接口

```typescript
// Source: apps/api/src/modules/chat/resolvers/market-data.resolver.ts

type MarketDataType = 'quote' | 'historical' | 'news' | 'sentiment' | 'fundamentals';

interface MarketRequest {
  symbols: string[];
  data_types: MarketDataType[];
  timeframe?: '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | '3Y' | '5Y';
  indicators?: IndicatorConfig[];
}

interface IndicatorConfig {
  name: 'RSI' | 'MACD' | 'SMA' | 'EMA' | 'BOLLINGER' | 'ATR' | 'VWAP';
  period?: number;
  params?: Record<string, number>;
}

/** 扩展现有 MarketResolveResult */
interface MarketResolveResultV2 {
  data: Record<string, MarketDataPoint>;
  supplementary?: {
    news?: NewsItem[];
    sentiment?: SentimentData;
    fundamentals?: FundamentalData;
    historical?: Record<string, OHLCV[]>;
  };
  data_source: 'live' | 'cache' | 'mock';
  degraded_symbols: string[];
  resolve_latency_ms: number;
}

/** MarketDataLayer 接口 (封装现有 market-data-resolver.ts) */
// 审计修正 M-3: resolveHistorical 移除 — ChartResolver 直接使用 container.ohlcvRepo
// OhlcvRepository 已存在且已注入 Container, 当前未被调用
interface IMarketDataLayer {
  resolve(request: MarketRequest): Promise<MarketResolveResultV2>;
  resolveQuote(symbols: string[]): Promise<Record<string, MarketDataPoint>>;
  // resolveHistorical → 由 ChartResolver 通过 container.ohlcvRepo 直接获取
}

/** API 路由表 */
const MARKET_API_ROUTES: Record<MarketDataType, { primary: string; fallback: string | null }> = {
  quote:        { primary: 'fmp',        fallback: 'twelvedata' },
  historical:   { primary: 'twelvedata', fallback: 'fmp' },
  news:         { primary: 'finnhub',    fallback: 'fmp' },
  sentiment:    { primary: 'stocktwits', fallback: null },
  fundamentals: { primary: 'fmp',        fallback: null },
};
```

### 4.7 ChartResolver — 图表分类与分析

```typescript
// Source: apps/api/src/modules/chat/resolvers/chart.resolver.ts

type ChartType = 'candlestick' | 'ohlc' | 'line' | 'area' | 'bar' | 'scatter' | 'heatmap';
type ChartLayout = 'single' | 'overlay' | 'split_panel';

interface ChartPlan {
  chart_type: ChartType;
  data_requirements: {
    symbols: string[];
    timeframe: string;
    indicators: IndicatorConfig[];
  };
  layout: ChartLayout;
  streaming: boolean;                  // indicators ≥ 3 || timeframe ≥ 1Y
}

/** 技术指标计算引擎 (纯计算, 无外部调用) */
// Source: apps/api/src/modules/chat/resolvers/chart-analysis-engine.ts

interface AnalysisEngineResult {
  series: ChartSeries[];               // 主数据系列 (OHLCV)
  overlays: ChartOverlay[];            // 叠加指标 (SMA, EMA, Bollinger)
  panels: ChartPanel[];                // 独立面板 (RSI, MACD, Volume)
  annotations?: ChartAnnotation[];     // 标注 (买卖信号, 关键事件)
}

interface ChartSeries {
  name: string;
  type: 'candlestick' | 'ohlc' | 'line';
  data: OHLCV[];
}

interface ChartOverlay {
  name: string;                        // e.g., 'SMA(20)'
  type: 'line';
  data: { timestamp: number; value: number }[];
  color?: string;
}

interface ChartPanel {
  name: string;                        // e.g., 'RSI(14)'
  type: 'line' | 'bar' | 'histogram';
  data: { timestamp: number; value: number }[];
  reference_lines?: { value: number; label: string }[];  // e.g., RSI 30/70
  height_ratio?: number;               // 面板高度比例 (默认 0.3)
}
```

### 4.8 AnalyticsResolver — 分析管线

```typescript
// Source: apps/api/src/modules/chat/resolvers/analytics.resolver.ts

/** 分析管线接口 */
interface IAnalysisPipeline {
  readonly id: string;                 // 'backtest' | 'risk_assessment' | ...
  readonly display_name: string;

  /** 检查是否能处理此指标请求 */
  canHandle(metric_type: string): boolean;

  /** 执行分析 (流式输出) */
  execute(config: Record<string, unknown>, ctx: ResolverContext): AsyncIterable<AnalysisUpdate>;
}

type AnalysisUpdate =
  | { phase: 'setup';    message: string }
  | { phase: 'running';  progress: number; partial_result?: Record<string, unknown> }
  | { phase: 'complete'; result: Record<string, unknown> };

/** 管线注册表 */
interface IAnalysisPipelineRegistry {
  register(pipeline: IAnalysisPipeline): void;
  getPipeline(id: string): IAnalysisPipeline | null;
  getPipelineForMetric(metric_type: string): IAnalysisPipeline | null;
  listPipelines(): string[];
}

// Source: apps/api/src/modules/chat/resolvers/analysis-pipelines/backtest.pipeline.ts

interface BacktestConfig {
  strategy_id: string;
  start_date: string;                  // YYYY-MM-DD
  end_date: string;
  initial_capital: number;
  benchmark?: string;                  // 'SPY' | 'QQQ' | ...
  rebalance_frequency?: 'daily' | 'weekly' | 'monthly';
  commission_rate?: number;            // 默认 0.001 (0.1%)
  slippage_rate?: number;              // 默认 0.0005
}

interface BacktestResult {
  // 核心指标
  total_return: number;
  annualized_return: number;
  sharpe_ratio: number;
  sortino_ratio: number;
  max_drawdown: number;
  max_drawdown_duration_days: number;
  win_rate: number;
  profit_factor: number;
  total_trades: number;

  // 时间序列 (图表用)
  equity_curve: TimeSeriesPoint[];
  drawdown_series: TimeSeriesPoint[];
  benchmark_curve?: TimeSeriesPoint[];

  // 交易明细
  trades: TradeRecord[];

  // 分段分析
  monthly_returns: Record<string, number>;  // 'YYYY-MM' → return%
  risk_metrics: {
    daily_var_95: number;              // Value at Risk (95%)
    daily_cvar_95: number;             // Conditional VaR
    beta: number;
    alpha: number;
    information_ratio: number;
  };
}

interface TimeSeriesPoint {
  timestamp: number;                   // epoch ms
  value: number;
}

interface TradeRecord {
  open_date: string;
  close_date: string;
  symbol: string;
  side: 'long' | 'short';
  entry_price: number;
  exit_price: number;
  quantity: number;
  pnl: number;
  pnl_pct: number;
  hold_days: number;
}
```

### 4.9 CompositeInferrer — 复合卡推断

```typescript
// Source: apps/api/src/modules/chat/pipeline/composite-inferrer.ts

interface CompositeInferRule {
  id: string;
  priority: number;                    // 高优先级先匹配

  /** 触发条件 */
  trigger: {
    intents?: string[];                // 特定意图 (OR 匹配)
    entity_pattern?: {
      min_tickers?: number;
      max_tickers?: number;
      has_relation?: string;           // 'compare_with' | 'benchmark_against'
      min_strategies?: number;
    };
    complexity_min?: number;           // 最低复杂度 (0~1)
    dialog_subtype?: string;           // 'rank_request' | 'tradeoff_analysis'
  };

  /** 生成 CompositeCardPlan */
  produce: (ctx: CompositeInferContext) => CompositeCardPlan;
}

interface CompositeInferContext {
  intent: string;
  entities: EntityAnnotation[];
  complexity: number;
  dialog_subtype: string;
  user_id: string;
}

/** 预置规则 ID 常量 */
const COMPOSITE_RULE_IDS = {
  MULTI_TICKER_COMPARE: 'multi_ticker_compare',
  STRATEGY_COMPARE_BACKTEST: 'strategy_compare_backtest',
  DASHBOARD_OVERVIEW: 'dashboard_overview',
  STRATEGY_DRILL_DOWN: 'strategy_drill_down',
  TIMELINE_REVIEW: 'timeline_review',
} as const;
```

### 4.10 前端复合卡片状态

```typescript
// Source: apps/web/src/lib/composite-card-renderer.ts

interface CompositeCardState {
  card_id: string;
  layout: CompositeLayout;
  slots: Map<string, SlotState>;
  overall_status: 'loading' | 'partial' | 'ready' | 'error';
}

interface SlotState {
  slot_id: string;
  card_type: string;
  position: SlotPosition;
  status: 'pending' | 'loading' | 'partial' | 'ready' | 'error';
  data: Record<string, unknown> | null;
  progress?: number;                   // 0~1 (partial 状态时)
  error?: string;
}

/** React hook */
function useCompositeCard(): {
  state: CompositeCardState | null;
  handleCompositeShell: (event: CompositeShellEvent) => void;
  handleSlotLoading: (event: SlotLoadingEvent) => void;
  handleSlotPartial: (event: SlotPartialEvent) => void;
  handleSlotReady: (event: SlotReadyEvent) => void;
  handleCardReady: () => void;
  handleCardError: (event: CardErrorEvent) => void;
  reset: () => void;
};
```

---

## 5. Constants

```typescript
// packages/config/src/constants.ts (新增)

// ── Card Pipeline V2 ──
export const FF_CARD_PIPELINE_V2 = 'ff_card_pipeline_v2';

// Orchestrator
export const CARD_ORCHESTRATOR_TIMEOUT_MS = 30_000;        // 单卡最大执行时间
export const COMPOSITE_CARD_TIMEOUT_MS = 60_000;           // 复合卡最大执行时间
export const COMPOSITE_MAX_SLOTS = 6;                      // 复合卡最大 slot 数

// FormCage
export const FORM_CAGE_TTL_MS = 30 * 60 * 1000;           // 30 分钟
export const FORM_CAGE_MAX_SNAPSHOTS = 10;                 // 历史快照上限
export const FORM_AUTO_SAVE_DEBOUNCE_MS = 5_000;           // 自动保存防抖
export const FORM_PUBLISHED_SEARCH_LIMIT = 20;             // 历史表单检索上限

// Chart
export const CHART_STREAMING_INDICATOR_THRESHOLD = 3;      // ≥3 指标启用流式
export const CHART_STREAMING_TIMEFRAME_THRESHOLD = '1Y';   // ≥1Y 启用流式

// Analytics
export const BACKTEST_MAX_YEARS = 5;                       // 最大回测年限
export const BACKTEST_DEFAULT_CAPITAL = 100_000;           // 默认初始资金
export const BACKTEST_DEFAULT_COMMISSION = 0.001;          // 默认佣金率
export const BACKTEST_PROGRESS_INTERVAL_MS = 500;          // 进度更新间隔

// Market Data Layer
export const MARKET_QUOTE_CACHE_TTL_S = 60;                // 行情缓存 TTL
export const MARKET_NEWS_CACHE_TTL_S = 300;                // 新闻缓存 TTL
export const MARKET_HISTORICAL_CACHE_TTL_S = 3600;         // 历史数据缓存 TTL
```

---

## 6. Container Injection

> **审计修正 H-2**: Container 是 **interface**, 非 object literal。
> 必须先修改 interface 定义, 再在 `createContainer()` 内 FF 控制实例化。

### 6.1 Interface 扩展

```typescript
// apps/api/src/container.ts — interface 定义扩展

export interface Container {
  // ... existing 30+ fields ...

  // ── Card Pipeline V2 (FF 控制, 全部 optional) ──
  cardOrchestrator?: CardOrchestrator;
  resolverRegistry?: ResolverRegistry;
  formStore?: IFormStore;
  marketDataLayer?: IMarketDataLayer;
}
```

### 6.2 createContainer() 内 FF 控制实例化

```typescript
// apps/api/src/container.ts — createContainer() 函数内

export function createContainer(env: Env, db: DatabaseClient): Container {
  // ... existing repos, services ...

  // ── Card Pipeline V2 (FF gated) ──
  let cardOrchestrator: CardOrchestrator | undefined;
  let resolverRegistry: ResolverRegistry | undefined;
  let formStore: IFormStore | undefined;
  let marketDataLayer: IMarketDataLayer | undefined;

  if (env.FF_CARD_PIPELINE_V2) {
    // FormStore: InMemory (dev) or DB (production)
    formStore = new DBFormStore(db);

    // MarketDataLayer: 封装现有 marketRepo + marketAdapters
    marketDataLayer = new DefaultMarketDataLayer(marketRepo, marketAdapters);

    // Resolver Registry
    resolverRegistry = new ResolverRegistry();
    resolverRegistry.register(new UserDataResolver(strategyRepo, dailyTaskRepo, goalRepo, portfolioRepo));
    resolverRegistry.register(new LiveFormResolver(formStore));
    resolverRegistry.register(new MarketDataResolverV2(marketDataLayer));
    resolverRegistry.register(new ChartResolver(ohlcvRepo, new AnalysisEngine()));  // 审计修正 M-3: 直接用 ohlcvRepo
    resolverRegistry.register(new AnalyticsResolver(pipelineRegistry));

    // Card Orchestrator
    cardOrchestrator = new CardOrchestrator(resolverRegistry);
  }

  return {
    // ... existing fields ...
    cardOrchestrator,
    resolverRegistry,
    formStore,
    marketDataLayer,
  };
}
```

---

## 7. SSE Event Protocol Extension

```typescript
// packages/streaming/src/types.ts (扩展)

/** 新增 SSE 事件类型 */
type CardSSEEvent =
  // 现有
  | { event: 'card_shell';  data: CardShell }
  | { event: 'card_data';   data: Record<string, unknown> }
  // 新增 — 复合卡片
  | { event: 'composite_shell'; data: { card_id: string; layout: CompositeLayout; slots: SlotPlaceholder[] } }
  | { event: 'slot_loading';    data: { card_id: string; slot_id: string } }
  | { event: 'slot_partial';    data: { card_id: string; slot_id: string; data: Record<string, unknown>; progress?: number } }
  | { event: 'slot_ready';      data: { card_id: string; slot_id: string; data: Record<string, unknown> } }
  // 新增 — 通用
  | { event: 'card_ready';      data: { card_id: string } }
  | { event: 'card_error';      data: { card_id: string; error: string; recoverable: boolean } };
```

---

## 8. Database Schema Changes

### 8.1 New Table: `form_cages`

> **审计修正 FIX-8**: 时间戳使用 `text` + `datetime('now')` 格式,
> 与现有 Drizzle schema 一致 (strategies, goals, tasks 等均使用此模式)。
> JSON 字段使用 `text(..., { mode: 'json' }).$type<T>()` 模式。

```typescript
// packages/domain/src/schema/form-cages.ts

import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

export const formCages = sqliteTable('form_cages', {
  id:             text('id').primaryKey().$defaultFn(createId),
  formType:       text('form_type').notNull(),
  cardId:         text('card_id').notNull(),
  sessionId:      text('session_id').notNull(),
  userId:         text('user_id').notNull().references(() => users.id),
  status:         text('status', { enum: ['caged', 'active', 'paused', 'published', 'expired'] })
                    .notNull().default('caged'),
  schemaJson:     text('schema_json', { mode: 'json' }).notNull()
                    .$type<Record<string, unknown>>(),
  draftJson:      text('draft_json', { mode: 'json' }).notNull().default('{}')
                    .$type<Record<string, unknown>>(),
  historyJson:    text('history_json', { mode: 'json' }).notNull().default('[]')
                    .$type<unknown[]>(),
  prefilledJson:  text('prefilled_json', { mode: 'json' }).notNull().default('{}')
                    .$type<Record<string, unknown>>(),
  ttlMs:          integer('ttl_ms').notNull(),
  createdAt:      text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt:      text('updated_at').notNull().default(sql`(datetime('now'))`),
}, (table) => [
  index('form_cages_user_status_idx').on(table.userId, table.status),
  index('form_cages_session_idx').on(table.sessionId),
  index('form_cages_created_idx').on(table.createdAt),
]);
```

### 8.2 Schema Export

```typescript
// packages/domain/src/schema/index.ts (新增导出)
export { formCages } from './form-cages.js';
```

---

## 9. API Endpoint Changes

### 9.1 New Endpoints (FormCage REST)

| Method | Path | Purpose | Sprint Task |
|--------|------|---------|-------------|
| `GET` | `/v3/chat/forms` | 列出当前 session 的所有 FormCage | CP-07 |
| `GET` | `/v3/chat/forms/:cage_id` | 获取单个 FormCage 详情 + draft | CP-07 |
| `PUT` | `/v3/chat/forms/:cage_id/draft` | 保存表单草稿 | CP-07 |
| `POST` | `/v3/chat/forms/:cage_id/publish` | 提交表单 → 创建实体 | CP-07 |
| `GET` | `/v3/chat/forms/history` | 检索用户历史已发布表单 | CP-07 |
| `POST` | `/v3/chat/forms/:cage_id/clone` | 从历史表单克隆新草稿 | CP-07 |

### 9.2 Modified Endpoints

| Method | Path | Change | Sprint Task |
|--------|------|--------|-------------|
| `POST` | `/v3/chat/stream` | 接入 CardOrchestrator, 新增 composite SSE events | CP-02 |

---

## 10. Dependency Graph

```
card-plan.ts ◄────── composite-inferrer.ts (前置拦截器, 审计修正 M-4)
     │                       │
     ▼                       │
card-orchestrator.ts ◄───────┘
     │
     ├── card-event.ts
     │
     ├── base-resolver.ts
     │     ├── user-data.resolver.ts ────▶ *Repository (已有)
     │     ├── live-form.resolver.ts ────▶ form-cage.ts ────▶ form-publisher.ts
     │     ├── market-data.resolver.ts ──▶ IMarketDataLayer (封装 market-data-resolver.ts, M7)
     │     ├── chart.resolver.ts ────────▶ chart-analysis-engine.ts
     │     │                                    └──▶ container.ohlcvRepo (审计修正 M-3, 已注入但未使用)
     │     └── analytics.resolver.ts ───▶ analysis-pipelines/
     │                                        └── backtest.pipeline.ts
     │                                              ├──▶ user-data.resolver.ts (策略数据)
     │                                              └──▶ market-data.resolver.ts (历史行情)
     │
     └── container.ts (M8) ── DI 注入, interface 扩展 (审计修正 H-2)

SSE 输出链 (审计修正 H-1):
card-orchestrator → CardEvent[] → BridgeResult.card_events (M5)
  → routes.ts streaming handler (M5b)
    → card-emitter.ts → SSEWriter(event, data)

前端:
CompositeLayout.tsx ◄── CardRenderer.tsx (M14, CARD_MAP 新增 composite 键)
CompositeSlot.tsx   ◄── CompositeLayout.tsx
composite-card-renderer.ts ◄── incremental-card-renderer.ts (M13)
```

---

## 11. Risk Assessment

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| Resolver 超时导致 SSE 挂起 | Medium | High | CARD_ORCHESTRATOR_TIMEOUT_MS 硬超时 + error card fallback |
| 复合卡片前端渲染性能 | Low | Medium | COMPOSITE_MAX_SLOTS=6 限制 + lazy render |
| FormCage 草稿数据丢失 | Low | High | DB 持久化 + auto_save + history snapshots |
| 现有 handler 迁移破坏兼容 | Medium | High | FF_CARD_PIPELINE_V2 开关 + handler 保留为薄代理 |
| BacktestPipeline 长时间计算 | Medium | Medium | BACKTEST_MAX_YEARS=5 限制 + 流式进度反馈 |
| MarketDataLayer API 限流 | High | Medium | 缓存 TTL + 降级到 mock + 队列限流 |
