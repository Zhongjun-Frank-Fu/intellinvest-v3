# FEAT-15: Card Pipeline V2 — Workflow Design

| Field | Value |
|-------|-------|
| Status | Draft |
| Date | 2026-04-05 |
| Author | AI Architect |
| Version | 1.1.0 |
| Audit | [FEAT-15_ARCHITECTURE_AUDIT.md](FEAT-15_ARCHITECTURE_AUDIT.md) — 3 HIGH + 4 MEDIUM 已修正 |
| Related | [FEAT-7 Strategy Bridge](FEAT7_SPRINT_PLAN.md) · [FEAT-10 Report Bridge](FEAT10_WORKFLOW_DESIGN.md) · [CLAUDE.md](../CLAUDE.md) |

---

## 1. Problem Analysis: Current Gap

### 1.1 Current State

```
Intent Detection                  Card Rendering
┌──────────────────────────┐    ┌──────────────────────────┐
│ Message Decomposer (L3)  │    │ CardShell (Two-Phase)    │
│   → Intent + Entity      │    │   Phase 1: shell_data    │
│                          │    │   Phase 2: card_data     │
│ CTIE v1 (Single Card)   │    │                          │
│   → card_type inference  │    │ CardRenderer.tsx          │
│   → confidence score     │    │   → 47 card components   │
│                          │    │   → 95 registered types  │
│ CFC (Field Collector)   │    │                          │
│   → Phase 1 + Phase 2   │    │ IncrementalCardRenderer  │
│   → prefill form fields  │    │   → single card stream   │
└──────────┬───────────────┘    └──────────────────────────┘
           │
           ▼
┌──────────────────────────┐
│ HSM Session Router       │
│   → Flow dispatch        │
│   → entry_action         │     Problems:
│   → Direct CardShell     │     1. 无统一 Resolver 层 — 每个 handler 自行获取数据、构建卡片
│     emit                 │     2. 表单无独立生命周期 — pending_form 仅记录 offered 状态
└──────────────────────────┘     3. 无复合卡片支持 — 一次意图只能产出一张卡片
                                 4. 图表与分析无专用管线 — 混在 AI 流式响应中
                                 5. 用户数据查询散落在各 handler — 无统一 Probe 层
```

### 1.2 What Exists (Reusable)

| Component | File | Status |
|-----------|------|--------|
| CTIE v1 (Card Type Inferrer) | `apps/api/src/modules/chat/hsm/card-type-inferrer.ts` | 保留, 扩展复合推断 |
| CFC (Card Field Collector) | `apps/api/src/modules/chat/hsm/card-field-collector.ts` | 保留, 表单预填 |
| Card Expectations Registry | `apps/api/src/modules/chat/hsm/card-expectations.ts` | 保留, 扩展新卡片类型 |
| CardShell Two-Phase Protocol | `apps/api/src/modules/chat/card-entity.ts` | 保留, 扩展 Composite |
| Market Data Resolver | `apps/api/src/modules/chat/market-data-resolver.ts` | 保留, 封装进 MK Resolver |
| IncrementalCardRenderer | `apps/web/src/lib/incremental-card-renderer.ts` | 保留, 扩展 Composite |
| CardRenderer + 47 Components | `apps/web/src/islands/cards/` | 保留, 新增 Composite Layout |
| 7 个 Flow Definitions | `apps/api/src/modules/chat/hsm/flows/` | 保留, entry_action 改为调用 Orchestrator |
| Session Router (system/user entry) | `apps/api/src/modules/chat/hsm/session-router.ts` | 保留, 接入 CardPlan |
| 6 个 Handler (strategy/goal/task/report/market/portfolio) | `apps/api/src/modules/chat/` | 保留, 逻辑迁入 Resolver |

### 1.3 Target State

```
用户消息
  │
  ▼
┌──────────────────────────────────────────────────┐
│  L3: Message Decomposer (已有, 不改)              │
│  → IntentDetected + EntityAnnotation + Complexity │
└──────────────────┬───────────────────────────────┘
                   │
                   ▼
┌──────────────────────────────────────────────────┐
│  CTIE v2: Card Type Inference Engine              │
│  ┌──────────────┐  ┌───────────────────────────┐ │
│  │ 单卡推断(已有)│  │ 复合卡推断(新增)           │ │
│  │ → score()    │  │ → CompositeInferRule[]    │ │
│  └──────┬───────┘  └──────────┬────────────────┘ │
│         └──────────┬──────────┘                   │
│                    ▼                              │
│              CardPlan                             │
│         (Single | Composite)                      │
└──────────────────┬───────────────────────────────┘
                   │
                   ▼
┌──────────────────────────────────────────────────┐
│  Card Orchestrator (新增核心)                      │
│  ─ 解析 CardPlan                                  │
│  ─ 单卡: 直接派发到对应 Resolver                   │
│  ─ 复合卡: 按 merge_strategy 并行/串行调度         │
│  ─ 输出: AsyncIterable<CardEvent>                 │
└──┬──────┬──────┬──────┬──────┬───────────────────┘
   │      │      │      │      │
   ▼      ▼      ▼      ▼      ▼
  UD     LF     MK     CH     AN    ← 5 种 Resolver
   │      │      │      │      │
   └──────┴──────┴──────┴──────┘
                 │
                 ▼
┌──────────────────────────────────────────────────┐
│  Card Emitter (统一输出层)                         │
│  ─ 位置: routes.ts streaming handler 内           │
│    (非 bridge 内部, bridge 返回 BridgeResult)      │
│  ─ CardEvent → SSEWriter(event, data) 调用         │
│  ─ 单卡: shell → loading → ready                  │
│  ─ 复合卡: composite_shell → slot_loading          │
│           → slot_partial → slot_ready → card_ready │
└──────────────────────────────────────────────────┘
```

---

## 2. Five Base Resolver Types

### 2.1 UserDataResolver (UD)

**职责**: 查询已存在的用户数据 — Strategy, Task, Tactic, Goal, Portfolio

**触发意图**: `list-strategies`, `view-strategy`, `list-tasks`, `show-tactics`, `goal-progress`, `portfolio-review` 等

**管线流程**:

```
IntentDetected (e.g., 'list-strategies')
  │
  ▼
UserDataProbe
  ├── 确定查询 Scope (strategy | task | tactic | goal | portfolio)
  ├── 从 EntityAnnotation 提取 filter (strategy_id, date_range, status)
  ├── 调用对应 Repository Service
  └── 数据裁剪 & 排序
  │
  ▼
CardShell 发射 (带 skeleton placeholder)
  │
  ▼
数据 Transform → field mapping
  │
  ▼
CardReady 发射
```

**关键设计要点**:
- `UserDataProbe` 在发射 CardShell 之前执行查询, 确认数据存在性
- 根据结果数量动态决定 card_type: 多条 → `*_list` 型, 单条 → `*_detail` 型
- 复用现有 Repository 层, 不新建数据访问逻辑

### 2.2 LiveFormResolver (LF)

**职责**: 创建新数据的表单 — Strategy, Task, Goal 等结构化输入

**触发意图**: `generate-strategy`, `set-goal`, `generate-tasks`, `create-tactic`, `edit-strategy` 等

**三阶段生命周期**:

```
阶段 (a): Cage — 表单隔离容器
┌─────────────────────────────────────────────┐
│ 意图识别后, 创建 FormCage                     │
│ ├── cage_id (cuid2)                          │
│ ├── form_type: strategy_setup_form           │
│ ├── schema: 从 CardExpectation 派生字段定义   │
│ ├── prefilled: CFC Phase1+2 预填数据          │
│ ├── status: 'caged'                          │
│ └── ttl_ms: 30 min (可配置)                   │
│                                              │
│ → 发射 CardShell (form + prefilled data)     │
└─────────────────────────────────────────────┘
                   │
                   ▼
阶段 (b): Active — 用户编辑
┌─────────────────────────────────────────────┐
│ 前端表单交互                                  │
│ ├── save_draft() → 自动保存草稿               │
│ ├── load_draft() → 恢复上次编辑               │
│ ├── list_forms() → 查看 session 内所有表单    │
│ ├── search_published() → 检索历史已提交表单   │
│ └── clone_from() → 从历史表单创建新草稿       │
│                                              │
│ 数据持久化: FormStore (session 级 + 用户级)   │
└─────────────────────────────────────────────┘
                   │
                   ▼
阶段 (c): Published — 提交 & 固化
┌─────────────────────────────────────────────┐
│ FormPublisher                                │
│ ├── validate() → 校验 required fields        │
│ ├── 调用对应 Service 创建实体                 │
│ │   (strategyService / goalService / ...)    │
│ ├── 发射 domain event                        │
│ │   (StrategyCreated / GoalCreated / ...)    │
│ ├── 更新 cage status → 'published'           │
│ └── 返回创建结果 → 更新卡片为"已提交"状态     │
└─────────────────────────────────────────────┘
```

**关键设计要点**:
- FormCage 替代现有 `SessionState.pending_form`, 向下兼容
- Cage 有 TTL, 超时自动过期 → 'expired' 状态
- FormStore 支持跨 session 检索, 实现"调用存储空间中历史表单"需求
- 前端在 Chat 范围内可进行表单操作 (保存/恢复/查阅), 数据持久化到 DB

### 2.3 MarketDataResolver (MK)

**职责**: 实时市场数据查询 — 股票行情, 行业概览, 新闻, 情绪

**触发意图**: `analyze-stock`, `market-analysis`, `sector-overview`, `compare-stocks`, `news-impact` 等

**管线流程**:

```
IntentDetected (e.g., 'analyze-stock')
  │
  ▼
SymbolExtractor
  ├── 从 EntityAnnotation 提取 tickers
  ├── 隐式映射 (大盘 → SPY, 纳指 → QQQ)
  └── 验证 symbol 有效性
  │
  ▼
MarketDataLayer (新增抽象层)
  ├── Router: 根据数据类型选择 API pipeline
  │   ├── quote       → FMP (primary) / TwelveData (fallback)
  │   ├── historical  → TwelveData (primary) / FMP (fallback)
  │   ├── news        → Finnhub (primary) / FMP (fallback)
  │   ├── sentiment   → StockTwits (primary) / null
  │   └── fundamentals→ FMP (primary) / null
  │
  ├── Adapter: 调用具体 API
  ├── Normalizer: 统一数据格式
  └── Cache: L2 DB Cache (TTL 60s)
  │
  ▼
CardShell 发射
  │
  ▼
数据注入 (含 degradation metadata) → CardReady
```

**关键设计要点**:
- 在现有 `market-data-resolver.ts` 基础上封装 `MarketDataLayer`
- 利用已决定的 FMP+TwelveData+Finnhub+Alpaca+StockTwits 技术栈
- 多类型数据请求: 一次意图可能需要 quote + news + sentiment
- Response metadata 遵循 T-008 pattern (`degraded`, `data_source`, `data_age_ms`)

### 2.4 ChartResolver (CH)

**职责**: 图表数据准备与技术指标计算

**触发意图**: `show-chart`, `technical-analysis`, `price-history`, `compare-performance` 等

**管线流程**:

```
IntentDetected (e.g., 'show-chart')
  │
  ▼
ChartTypeClassifier
  ├── 从 intent + entity 推断图表类型
  │   (candlestick | ohlc | line | area | bar | heatmap)
  ├── 确定布局模式 (single | overlay | split_panel)
  └── 判断是否需要流式分析 (streaming: boolean)
  │
  ├──────────────────────────────────────┐
  │ 简单模式 (streaming: false)          │ 复杂模式 (streaming: true)
  ▼                                      ▼
DataFetcher                         StreamingChartPipeline
  ├── 复用 MarketDataLayer           ├── 数据分块获取
  │   获取 OHLCV 数据                │   AsyncIterable<ChartPartialUpdate>
  ├── AnalysisEngine                 ├── 指标逐步计算
  │   计算技术指标                    │   { phase: 'data' | 'indicator' | 'annotation' }
  │   (RSI, MACD, SMA, Bollinger)   ├── 流式推送 partial chart data
  └── ChartDataFormatter             └── { phase: 'complete' }
      格式化为前端图表库格式
  │                                      │
  ▼                                      ▼
CardShell(chart) → CardReady        CardShell(chart) → SlotPartial... → CardReady
```

**关键设计要点**:
- 简单图表 (单标的 K线) 直接内嵌数据到卡片, 走标准 Two-Phase
- 复杂分析 (多指标叠加, 长周期回测图) 走 `StreamingChartPipeline`, 流式渐进渲染
- `AnalysisEngine` 为纯计算层, 不调用外部 API, 输入 OHLCV 输出指标序列
- 前端图表组件已有 (CandlestickChartCard 等), 只需对接数据格式

### 2.5 AnalyticsResolver (AN)

**职责**: 分析指标计算 — 回测, 风险评估, 绩效归因, 策略评分

**触发意图**: `run-backtest`, `risk-assessment`, `performance-review`, `strategy-score` 等

**管线流程**:

```
LLM 输出 / Intent 触发
  │
  ▼
MetricParser
  ├── 从 LLM 输出提取指标定义 (结构化)
  ├── 或从 intent 直接映射 (run-backtest → BacktestPipeline)
  └── 返回 MetricRequest[] (指标类型 + 参数 + 数据依赖)
  │
  ▼
AnalysisPipelineRegistry
  ├── 路由到对应 Pipeline
  │   ├── backtest          (初始实现)
  │   ├── risk_assessment   (后续扩展)
  │   ├── performance_attribution (后续扩展)
  │   └── scenario_analysis (后续扩展)
  │
  ▼ (以 Backtest Pipeline 为例)
┌─────────────────────────────────────────────┐
│ BacktestPipeline (AsyncIterable)            │
│                                              │
│ 1. 加载策略配置 (UD: strategy data)          │
│ 2. 获取历史行情 (MK: historical OHLCV)      │
│ 3. 模拟交易执行                              │
│    ├── 逐日遍历                              │
│    ├── 应用策略规则                           │
│    ├── 记录交易 + 净值                       │
│    └── 流式输出进度                           │
│ 4. 计算汇总指标                              │
│    ├── total_return, annualized_return       │
│    ├── sharpe_ratio, max_drawdown            │
│    ├── win_rate, profit_factor               │
│    └── monthly_returns, risk_metrics         │
│ 5. 输出结果                                  │
│    ├── equity_curve (时间序列 → 图表)        │
│    ├── drawdown_series                       │
│    ├── benchmark_curve (对比基准)             │
│    └── trades (交易明细)                      │
└─────────────────────────────────────────────┘
  │
  ▼
CardShell(backtest_result) → 流式进度 → CardReady
```

**关键设计要点**:
- `AnalysisPipelineRegistry` 采用插件模式, 初始只实现 `backtest`
- 后续新增 Pipeline 只需 register, 不改 Resolver 核心
- BacktestPipeline 可复用 UD (获取策略) 和 MK (获取行情) 的能力
- 流式输出: `{ phase: 'setup' | 'running' | 'complete', progress: 0~1 }`

---

## 3. Composite Card Orchestration

### 3.1 复合卡片触发条件

复合卡片在以下场景自动触发:

| 场景 | 触发条件 | 布局 | Resolver 组合 |
|------|---------|------|--------------|
| 多标的对比 | ≥2 tickers + `compare_with` 关系 | `comparison` | MK + MK |
| 策略对比回测 | `compare-strategies` + ≥2 strategies | `comparison` | UD + AN |
| 仪表盘概览 | `portfolio-overview` / `dashboard` | `dashboard` | UD + UD + MK |
| 策略详情+回测 | `view-strategy` + `with_backtest` | `drill_down` | UD + AN |
| 时间线报告 | `monthly-review` + multi-period | `timeline` | AN + AN + AN |

### 3.2 编排策略 (Merge Strategy)

```
parallel (默认)
┌─────────┬─────────┐
│ Slot A  │ Slot B  │  同时启动, 谁先完成谁先渲染
│  (MK)   │  (MK)   │  适用: 独立数据源的并列对比
└─────────┴─────────┘

sequential
┌─────────┐
│ Slot A  │  → 完成后 →  ┌─────────┐
│  (UD)   │              │ Slot B  │
└─────────┘              │  (UD)   │
                         └─────────┘
  适用: 有依赖但不共享数据的顺序展示

waterfall
┌─────────┐
│ Slot A  │  → output 作为 input →  ┌─────────┐
│  (UD)   │                          │ Slot B  │
└─────────┘                          │  (AN)   │
                                     └─────────┘
  适用: 后一步依赖前一步的数据 (如: 先获取策略, 再跑回测)
```

### 3.3 复合卡片 SSE 事件流

```
服务端                                          客户端
  │                                               │
  │── SSE: composite_shell ─────────────────────▶ │
  │   { layout: 'comparison',                     │ 渲染布局骨架
  │     slots: [                                  │ + slot skeleton
  │       { slot_id: 'a', position: {col:0} },    │
  │       { slot_id: 'b', position: {col:1} }     │
  │     ] }                                       │
  │                                               │
  │── SSE: slot_loading ('a') ──────────────────▶ │ slot_a spinner
  │── SSE: slot_loading ('b') ──────────────────▶ │ slot_b spinner
  │                                               │
  │── SSE: slot_partial ('a', 40%) ─────────────▶ │ slot_a 渐进填充
  │── SSE: slot_ready ('b') ────────────────────▶ │ slot_b 完整渲染
  │── SSE: slot_ready ('a') ────────────────────▶ │ slot_a 完整渲染
  │                                               │
  │── SSE: card_ready ──────────────────────────▶ │ 移除所有 loading
```

---

## 4. Integration with Existing HSM

### 4.1 接入点

> **审计修正 (H-1, M-1)**: SSE 由 `routes.ts` streaming handler 发射, 非 bridge 内部。
> Bridge 返回 `BridgeResult`, 扩展 `card_events?: CardEvent[]` 字段。
> `entry_action` 返回 `PageResult` (含 `cards?: CardDirective[]`), Orchestrator 输出需转换。

```
现有管线:                           新增接入点:

Session Router
  → Flow Registry
    → Page Engine
      → entry_action               ← (改) 内部调用 CardOrchestrator
        │                               收集 CardEvent[], 转换为 CardDirective[]
        │                               放入 PageResult.cards[]
        ▼
      → 返回 PageResult             ← 保持现有返回类型不变
        │
        ▼
streaming-hsm-bridge.ts
  → 接收 PageResult
  → 构建 BridgeResult               ← (改) 扩展: card_events?: CardEvent[]
        │                               单卡: card_events = [shell, card_ready]
        │                               复合卡: card_events = [composite_shell, slot_*, card_ready]
        ▼
routes.ts streaming handler
  → SSEWriter                       ← (改) 消费 BridgeResult.card_events
    ├─ 现有: emitCardShell(sse, shell)         → 保留
    └─ 新增: emitCardEvents(sse, card_events)  → CardEmitter 逐个发射
```

### 4.2 向下兼容策略

| 现有组件 | 兼容方式 |
|---------|---------|
| `pending_form` in SessionState | FormCage 内部维护, 对外暴露相同接口 |
| 单卡 CardShell emit | SingleCardPlan 走 Resolver 后, 转换为 CardDirective 放入 PageResult.cards[] |
| `INTENT_CARD_EXPECTATIONS` | 保留作为 Resolver 的输入参考, 不删除; 扩展 `form_fields?: FormFieldDef[]` |
| 现有 handler (strategy-handler 等) | 逻辑逐步迁入 Resolver, handler 作为薄代理转发 |
| 前端 CardRenderer.tsx | 新增 CompositeLayout 分支 (CARD_MAP 新增 composite 键), 不影响现有 card_type 渲染 |
| `BridgeResult` 结构 | 扩展 optional `card_events` 字段, 不改现有 `card_shell` / `card_data` 字段 |

### 4.3 Feature Flag 控制

```typescript
// packages/config/src/constants.ts
export const FF_CARD_PIPELINE_V2 = 'ff_card_pipeline_v2';

// 启用时: intent → CTIE v2 → CardOrchestrator → Resolver
//         → CardEvent[] 放入 BridgeResult.card_events
//         → routes.ts 消费 card_events 发射 SSE
// 禁用时: intent → 现有 handler → 直接 CardShell emit (原有路径)
```

---

## 5. Data Flow Summary

### 5.1 单卡完整路径 (以 `analyze-stock` 为例)

```
"帮我分析 AAPL 的走势"
  │
  ├── L3 Decomposer: intent=analyze-stock, entity=[AAPL:ticker:subject]
  ├── CTIE v2: SingleCardPlan { resolver: 'MK', card_type: 'stock_analysis', params: { symbol: 'AAPL' } }
  ├── CardOrchestrator: dispatch to MarketDataResolver
  │     ├── SymbolExtractor: ['AAPL']
  │     ├── MarketDataLayer.resolve({ symbols: ['AAPL'], data_types: ['quote','news'] })
  │     │     ├── FMP: quote data ✓
  │     │     └── Finnhub: news data ✓
  │     └── Transform to StockAnalysisData
  ├── CardEmitter:
  │     ├── SSE: shell { card_type: 'stock_analysis', status: 'shell' }
  │     ├── SSE: card_data { symbol: 'AAPL', price: 185.2, ... }
  │     └── SSE: card_ready
  └── 前端: CardRenderer → StockAnalysisCard 渲染完成
```

### 5.2 复合卡完整路径 (以 `compare-strategies` 为例)

```
"对比我的成长策略和收入策略的回测表现"
  │
  ├── L3 Decomposer: intent=compare-strategies, entity=[成长策略, 收入策略]
  ├── CTIE v2: CompositeCardPlan {
  │     layout: 'comparison',
  │     merge_strategy: 'waterfall',
  │     slots: [
  │       { slot_id: 'data_0', resolver: 'UD', card_type: 'strategy_detail', params: { name: '成长策略' } },
  │       { slot_id: 'data_1', resolver: 'UD', card_type: 'strategy_detail', params: { name: '收入策略' } },
  │       { slot_id: 'bt_0', resolver: 'AN', card_type: 'backtest_result', depends_on: ['data_0'] },
  │       { slot_id: 'bt_1', resolver: 'AN', card_type: 'backtest_result', depends_on: ['data_1'] },
  │     ]
  │   }
  ├── CardOrchestrator:
  │     ├── Phase 1 (parallel): UD(data_0) + UD(data_1)
  │     ├── Phase 2 (waterfall): AN(bt_0, input=data_0.result) + AN(bt_1, input=data_1.result)
  │     └── 合流: 4 个 slot 全部 ready
  ├── CardEmitter:
  │     ├── SSE: composite_shell { layout: 'comparison', slots: [...] }
  │     ├── SSE: slot_ready('data_0') → 左列策略详情
  │     ├── SSE: slot_ready('data_1') → 右列策略详情
  │     ├── SSE: slot_partial('bt_0', progress: 0.5) → 左列回测进度
  │     ├── SSE: slot_ready('bt_0') → 左列回测结果
  │     ├── SSE: slot_ready('bt_1') → 右列回测结果
  │     └── SSE: card_ready
  └── 前端: CompositeLayout(comparison) → 2列布局完整渲染
```

### 5.3 表单卡完整路径 (以 `generate-strategy` 为例)

```
"我想创建一个保守型策略"
  │
  ├── L3 Decomposer: intent=generate-strategy, slots: { risk_tolerance: 'conservative' }
  ├── CTIE v2: SingleCardPlan { resolver: 'LF', card_type: 'strategy_setup_form' }
  ├── CardOrchestrator: dispatch to LiveFormResolver
  │     ├── 创建 FormCage { form_type: 'strategy_setup_form', ttl: 30min }
  │     ├── CFC Phase1 预填: { risk_tolerance: 'conservative' (conf: 0.9) }
  │     ├── FormStore.save_draft(cage_id, prefilled)
  │     └── 发射 CardShell(form) + prefilled data
  │
  ├── [用户在前端填写表单...]
  │     ├── 自动保存: FormStore.save_draft() (每 5s debounce)
  │     ├── 查阅历史: FormStore.search_published(user_id, 'strategy_setup_form')
  │     └── 从历史克隆: FormStore.clone_from(source_form_id)
  │
  ├── [用户点击提交]
  │     ├── FormPublisher.validate(cage) → 校验 required fields
  │     ├── strategyService.create(validated_data) → Strategy 实体
  │     ├── eventBus.publish(StrategyCreated)
  │     ├── cage.status → 'published'
  │     └── 卡片更新为"已提交 ✓"状态
  └── 完成
```

---

## 6. Error Handling & Degradation

### 6.1 Resolver 级降级

| Resolver | 降级策略 |
|----------|---------|
| UD | 数据库查询失败 → 返回 error card + 重试按钮 |
| LF | FormCage TTL 过期 → 提示用户重新开始, 保留草稿 |
| MK | API 超时 → L2 cache fallback → mock data (最终降级) |
| CH | 数据不足 → 降级为简化图表 (line 替代 candlestick) |
| AN | 计算超时 → 返回已完成部分 + "分析未完成"提示 |

### 6.2 复合卡片部分失败

```
CompositeCardPlan (4 slots)
  ├── slot_a: UD → ✓ ready
  ├── slot_b: UD → ✓ ready
  ├── slot_c: AN → ✗ error (计算超时)
  └── slot_d: AN → ✓ ready

→ 输出: card_ready (partial)
   slot_c 显示 error placeholder + 重试按钮
   其余 slot 正常渲染
```

---

## 7. Open Questions

| # | 问题 | 影响 | 建议 |
|---|------|------|------|
| OQ-1 | FormCage 草稿存储位置: SessionStore (内存) vs DB? | LF 持久化策略 | DB (跨 session 需求), SessionStore 做热缓存 |
| OQ-2 | 复合卡片最大 slot 数量限制? | 前端渲染性能 | 建议 max 6 slots, 超过时降级为分页 |
| OQ-3 | StreamingChartPipeline 的触发阈值? | CH 简单/复杂模式切换 | 建议: indicators ≥ 3 或 timeframe ≥ 1Y 时启用 |
| OQ-4 | BacktestPipeline 的最大回测时间窗口? | AN 计算性能 | 建议: 初始限制 5Y, 后续根据性能调整 |
| OQ-5 | 复合卡片是否需要独立的 ADR? | 架构文档治理 | 建议创建 ADR-010 记录复合卡片架构决策 |
