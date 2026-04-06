# Module: Market Intelligence (M-06)

> **关联文档**: [Charter §12.6](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-04 Sync Protocols](../cc/cc-sync-protocols.md) · [CC-05 AI Orchestration Flow](../cc/cc-ai-orchestration-flow.md) · [CC-07 Report Generation](../cc/cc-report-generation-flow.md) · [M-08 AI Orchestration](module-ai-orchestration.md) · [M-09 Connector Hub](module-connector-hub.md)

## 1. Purpose

采集、处理与供给市场数据、财经新闻与情绪信号，为策略生成、任务规划、报告与 AI Advisor 提供市场上下文。不做点位预测，做 **Market State Estimation**。

## 2. Responsibilities

- 维护多数据源 Adapter 层（Finnhub / FMP / TwelveData / AlphaVantage / StockTwits / Newsdata / MarketAux / Massive）并管理 failover 逻辑
- 通过 MarketAdapterManager 按优先级调度 8 个 adapter + 1 个 MockAdapter
- 3 级缓存: L1 内存 LRU (MarketCache) → L2 SQLite (upsert) → L3 外部 API
- 通过 RateTracker 追踪 8 个 provider 的免费层速率限制
- 定时从外部 API 拉取市场价格、指数、技术指标
- 定时从外部 API 拉取财经新闻
- 调用 AI Orchestrator 生成情绪分析（SentimentSnapshot）
- 调用 AI Orchestrator 生成市场状态解读（trend bias, volatility regime, key drivers）
- 维护 MarketSnapshot 时间序列
- 维护 NewsItem 存档
- 维护 StockQuotes / TechnicalIndicators / SectorPerformance / MarketMovers 缓存表
- 提供统一的市场上下文查询接口供其他模块消费
- 数据源健康监控与 fallback（3 次失败熔断 + 自动回切）

## 3. Non-Responsibilities

- **不**做个股点位预测
- **不**做高频实时行情（不是 tick-level 数据）
- **不**负责持仓管理（Portfolio Module 消费本模块的 current_price）
- **不**负责交易执行
- **不**负责报告生成（Reporting Module 消费本模块的 snapshot）
- **不**存储用户个人数据

## 4. Owned Canonical Objects

| Entity             | 描述                           | Schema                                    |
| ------------------ | ------------------------------ | ----------------------------------------- |
| MarketSnapshot     | 某时刻的市场状态快照           | domain/market-snapshot.schema.json        |
| NewsItem           | 单条财经新闻                   | domain/news-item.schema.json              |
| SentimentSnapshot  | 市场情绪量化快照               | domain/sentiment-snapshot.schema.json     |
| StockQuote         | 逐 symbol 缓存报价 (upsert)   | domain/schema/market.ts → stockQuotes     |
| TechnicalIndicator | 逐 symbol 技术指标 (upsert)    | domain/schema/market.ts → technicalIndicators |
| SectorPerformance  | 每日板块表现快照               | domain/schema/market.ts → sectorPerformance |
| MarketMover        | 每日涨跌榜快照                 | domain/schema/market.ts → marketMovers    |

### Data Architecture v0.2 — 新增 Canonical Objects (Layer A)

| Entity               | 描述                                       | Schema                                         |
| -------------------- | ------------------------------------------ | ---------------------------------------------- |
| OhlcvBar             | 历史 OHLCV 价格数据 (daily/weekly/monthly) | domain/schema/ohlcv.ts → ohlcvBars             |
| FinancialStatement   | 财务报表 (损益/资产负债/现金流)            | domain/schema/financials.ts → financialStatements |
| CompanyProfile       | 公司基本信息 (行业/CEO/员工数等)           | domain/schema/company-profiles.ts → companyProfiles |
| AnalystRating        | 分析师评级与目标价                         | domain/schema/analyst-ratings.ts → analystRatings |
| EarningsCalendarEntry| 盈利发布日历                               | domain/schema/earnings-calendar.ts → earningsCalendar |
| EconomicIndicator    | 宏观经济指标 (CPI/GDP/利率等)              | domain/schema/economic-indicators.ts → economicIndicators |

**新增 Raw API 类型** (`packages/connectors/src/market-data-types.ts`):
`RawOHLCV`, `RawFinancialStatement`, `RawCompanyProfile`, `RawAnalystRating`, `RawEarningsEvent`, `RawEconomicIndicator`

**新增 Repository**:
`OhlcvRepository`, `FinancialsRepository`, `CompanyProfileRepository`, `AnalystRatingRepository`, `EarningsCalendarRepository`, `EconomicIndicatorRepository`

**新增 API Endpoints**:
- `GET /market/ohlcv/:symbol?from=&to=&timeframe=`
- `GET /market/financials/:symbol?type=&period=`
- `GET /market/profile/:symbol`
- `GET /market/ratings/:symbol`
- `GET /market/earnings?from=&to=&symbol=`
- `GET /market/economic-indicators?name=`

## 5. Read Models / Projections

| Projection            | 数据来源                           | 消费方                       |
| --------------------- | ---------------------------------- | ---------------------------- |
| CurrentMarketState    | Latest MarketSnapshot + SentimentSnapshot | Dashboard, AI Advisor   |
| NewsFeed              | NewsItem (sorted by published_at)  | Web App, Chat                |
| MarketTrendView       | MarketSnapshot 时间序列           | Dashboard (chart)            |
| AssetQuote            | MarketSnapshot.indices / external  | Portfolio Module (PnL calc)  |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command                | Input Schema                          | Output Schema         | 前置条件           |
| ---------------------- | ------------------------------------- | --------------------- | ------------------ |
| syncMarketData         | { symbols[]?, date? }                 | MarketSnapshot        | 系统或用户触发     |
| syncNews               | { keywords[]?, date_range? }          | NewsItem[]            | 系统或用户触发     |
| generateSentiment      | { date }                              | SentimentSnapshot     | 有足够 NewsItem    |
| generateMarketInterpretation | { date }                        | MarketSnapshot (enriched) | 有 snapshot 数据 |

### 6.2 Queries (读操作)

| Query                      | Input                        | Output Schema            | 缓存策略     |
| -------------------------- | ---------------------------- | ------------------------ | ------------ |
| getLatestSnapshot          | { }                          | MarketSnapshot (含 `is_stale`, `data_age_minutes`) | TTL 5min |
| getSnapshotByDate          | { date }                     | MarketSnapshot           | 长 TTL       |
| getSnapshotRange           | { start_date, end_date }     | MarketSnapshot[]         | 长 TTL       |
| getLatestSentiment         | { }                          | SentimentSnapshot        | TTL 15min    |
| getNews                    | { date_range?, symbols[]?, limit? } | NewsItem[]        | TTL 5min     |
| getCurrentMarketState      | { }                          | MarketState (composite)  | TTL 5min     |
| getAssetQuote              | { symbol }                   | AssetQuote               | TTL 1min     |
| getAssetQuotes             | { symbols[] }                | AssetQuote[]             | TTL 1min     |

### 6.3 Events (发出的事件)

| Event                          | Payload Schema                          | 触发条件             |
| ------------------------------ | --------------------------------------- | -------------------- |
| market.snapshot.updated        | { snapshot_id, date, trend_bias, volatility } | 市场数据更新  |
| market.news.ingested           | { date, items_count, sources[] }        | 新闻入库             |
| sentiment.snapshot.updated     | { snapshot_id, date, sentiment_regime } | 情绪数据更新         |
| market.data-source.unhealthy   | { source_name, error, last_success_at } | 数据源异常           |

## 7. Inbound Dependencies

| 依赖模块            | 依赖内容                       | 通信方式       |
| ------------------- | ------------------------------ | -------------- |
| AI Orchestration    | 情绪分析、市场解读 AI 能力     | 同步调用       |
| (外部) Market Data API | 价格、指数、技术指标数据    | HTTP (API Key) |
| (外部) News API     | 财经新闻数据                   | HTTP (API Key) |

> **Note**: 市场数据 API 是无状态的公共 API（仅需 API Key 鉴权），不经过 Connector Hub。Connector Hub 负责有状态连接（Broker OAuth、邮件等）。M-06 内部通过 Data Source Adapter 管理多数据源 failover。

## 8. Outbound Dependencies

| 目标模块           | 提供内容                           | 通信方式       |
| ------------------ | ---------------------------------- | -------------- |
| Strategy           | MarketSnapshot（策略生成时）       | 同步查询       |
| Task               | MarketSnapshot（任务生成时）       | 同步查询       |
| Portfolio           | AssetQuote（PnL 计算）            | 同步查询       |
| Reporting          | MarketSnapshot + Sentiment         | 同步查询       |
| Dashboard          | CurrentMarketState (read model)    | 同步查询       |
| Audit & Ops        | AuditEvent                         | 事件写入       |

## 9. State Machine

本模块的实体无复杂状态机。MarketSnapshot / NewsItem / SentimentSnapshot 均为**追加型**数据，创建后不可修改。

### 数据刷新节奏

```
Market Data Sync:
    Trading hours (US):  每 15 min
    Off-hours:           每 60 min
    Weekend:             不拉取

News Sync:
    Trading hours:       每 30 min
    Off-hours:           每 120 min

Sentiment Generation:
    每日 1 次（收盘后）
    可由用户手动触发
```

## 10. Data Integrity

### 10.1 NewsItem 去重策略

同一条新闻可能在不同 sync 批次或不同来源中重复出现。系统必须在写入前去重。

| 去重维度 | 机制 | 说明 |
|----------|------|------|
| URL 精确匹配 | DB unique constraint on `source_url` | 主去重手段，同 URL 直接跳过 |
| 内容相似度 | title 标准化后 hash 比较（lowercase + trim + remove punctuation） | 辅助去重，不同源对同一事件的报道 |
| 时间窗口 | 同一 `title_hash` 在 24h 内只保留最早一条 | 防止同主题新闻泛滥 |

```typescript
// 去重伪代码
async function deduplicateNews(items: RawNewsItem[]): Promise<RawNewsItem[]> {
  const unique: RawNewsItem[] = [];
  for (const item of items) {
    // 1. URL 精确去重
    const existsByUrl = await db.query('SELECT 1 FROM news_items WHERE source_url = $1', [item.url]);
    if (existsByUrl) continue;

    // 2. title hash 近似去重（24h 窗口）
    const titleHash = hashNormalized(item.title);
    const existsByTitle = await db.query(
      'SELECT 1 FROM news_items WHERE title_hash = $1 AND published_at > NOW() - INTERVAL \'24h\'',
      [titleHash]
    );
    if (existsByTitle) continue;

    unique.push(item);
  }
  return unique;
}
```

**批量写入策略**：去重后的 NewsItem 使用 `INSERT ... ON CONFLICT (source_url) DO NOTHING` 批量写入（单次 sync 最大 100 条），部分写入失败不回滚已成功条目，失败条目记录 warn 日志。

### 10.2 Stale 数据容忍策略

当数据源不可用导致 `is_stale = true` 时，消费方必须按以下策略降级：

| 消费场景 | 最大容忍时间 | 超限行为 |
|----------|-------------|----------|
| Dashboard 市场展示 | 4 小时 | 显示 stale 警告条 + 最后更新时间，数据正常展示 |
| AI 策略生成 (strategy.generate) | 2 小时 | 拒绝生成，返回 E4032 + 提示"市场数据过旧" |
| AI 情绪分析 (market.sentiment) | 4 小时 | 跳过本次生成，不产出 SentimentSnapshot |
| Portfolio PnL 计算 | 8 小时 | 使用最近有效价格 + `degraded: true` 标记 |
| 报告生成 | 4 小时 | 降级为 minimal 报告 + stale 标记 |
| Chat AI 上下文 | 4 小时 | 使用 stale 数据 + 在 ChatContext 中标记 `market_stale: true`，AI 在回复中提示用户 |

**系统级告警**：当 `data_age_minutes > 60` 触发 warn，`> 240` (4h) 触发 critical。

### 10.3 Sentiment Generation 补偿策略

Sentiment Generation 每日收盘后触发一次，如失败需有明确补偿：

```
Sentiment Generation Schedule:
    Primary:    收盘后 30min (US market: 16:30 ET)
    Retry 1:    失败后 60min 自动重试
    Retry 2:    失败后 120min 自动重试（最终重试）
    Manual:     用户或 admin 可手动触发（不受 schedule 限制）

    连续 3 日 sentiment 缺失 → Critical 告警
    Scheduler: Cloudflare Cron Trigger
```

---

## 11. Data Source Adapter 规范

### 11.1 Adapter Interface

所有市场数据源和新闻源必须实现统一的 Adapter 接口：

```typescript
interface MarketDataAdapter {
  readonly name: string;           // e.g. "alpha_vantage", "yahoo_finance"
  readonly priority: number;       // failover 优先级（1 = 最高）

  fetchSnapshot(symbols: string[], date?: string): Promise<RawMarketData>;
  fetchQuote(symbol: string): Promise<RawQuote>;
  healthCheck(): Promise<{ healthy: boolean; latency_ms: number }>;
}

interface NewsAdapter {
  readonly name: string;           // e.g. "newsapi", "finnhub_news"
  readonly priority: number;

  fetchNews(params: { keywords?: string[]; date_range?: DateRange; limit?: number }): Promise<RawNewsItem[]>;
  healthCheck(): Promise<{ healthy: boolean; latency_ms: number }>;
}
```

### 11.2 Failover 规则

| 规则 | 说明 |
|------|------|
| 优先级顺序 | 按 `priority` 升序尝试（1 先于 2） |
| 切换条件 | 连接超时 / HTTP 5xx / 3 次连续失败 → 切换到下一优先级 |
| 回复条件 | 低优先级源成功 10 次后，尝试回切主源（healthCheck 通过则恢复） |
| 并行探测 | 每 5 分钟对所有 adapter 执行 healthCheck，更新可用状态 |
| 全部不可用 | 发出 `market.data-source.unhealthy` 事件，使用 stale 数据（见 §10.2） |

### 11.3 当前数据源配置 (updated 2026-03-22)

| 能力 | P1 (主) | P2 (备选) | P3 (末选) | P99 (Mock) |
|------|---------|-----------|-----------|------------|
| 报价 (Quote) | Finnhub (60/min) | TwelveData (800/day), FMP (300/day) | Massive/Polygon (5/min) | MockMarketDataAdapter |
| 技术指标 (Indicators) | TwelveData (SMA/RSI/MACD/BB) | — | — | MockTechnicalIndicatorAdapter |
| 板块表现 (Sectors) | FMP | AlphaVantage (25/day) | — | MockMarketDataAdapter |
| 涨跌榜 (Movers) | FMP | AlphaVantage | — | MockMarketDataAdapter |
| 新闻 (News) | Newsdata (200/day) | Finnhub | MarketAux (100/day) | MockNewsDataAdapter |
| 社交情绪 (Sentiment) | Finnhub (Reddit+Twitter) | StockTwits (免费无 key) | — | MockSocialSentimentAdapter |

**实现文件**: `packages/connectors/src/` — 8 适配器 + 1 Mock + Manager + Factory + Types

**缓存层级 (L1→L2→L3)**:

| 层级 | 位置 | TTL | 实现 |
|------|------|-----|------|
| L1 | 内存 LRU (MarketCache, max 500) | Quote 60s, Index 5min, Indicator 30min, News 30min, Sector 24h, Mover 24h, Sentiment 15min | `apps/api/src/utils/market-cache.ts` |
| L2 | SQLite (Drizzle upsert) | 无 TTL，覆盖写入 | `packages/domain/src/repositories/market.repository.ts` |
| L3 | 外部 API | 按 provider 限流 | `packages/connectors/src/*-adapter.ts` |

**速率限制**: `apps/api/src/utils/rate-tracker.ts` — 8 provider 滑动窗口追踪

---

## 12. Security Rules

| 规则 | 说明 |
|------|------|
| API Key 存储 | 环境变量（Cloudflare Secrets），不硬编码、不写入日志 |
| API Key 轮换 | 每 90 天轮换一次；支持双 Key 平滑切换（新旧并行 24h） |
| 输入参数校验 | `symbols[]` 仅允许 `^[A-Z0-9.]{1,10}$`；`keywords[]` 最大 10 个、每个最长 50 字符 |
| NewsItem 内容清洗 | 入库前 strip HTML tags + DOMPurify 过滤；不存储原始 HTML |
| 请求频率保护 | 对外部 API 调用遵守 provider 速率限制；内部 API Key 用量计数，超 80% 额度 warn |
| 数据隔离 | MarketSnapshot / NewsItem 为系统级公共数据，不含用户 PII；SentimentSnapshot 同理 |
| 日志脱敏 | API Key 在日志中显示为 `***{last4}`；完整 API 响应 body 不写入日志 |

---

## 13. Error Modes

| 错误场景                         | 错误码   | 处理策略                             |
| -------------------------------- | -------- | ------------------------------------ |
| 主数据源 API 超时                | E4030    | Fallback 到备选数据源                |
| 主数据源 API 限流                | E4031    | 指数退避 + 降频                      |
| 所有数据源不可用                 | E4032    | 保留最近有效 snapshot，标记 `is_stale = true`；消费方通过 `getLatestSnapshot` 返回值中的 `is_stale` 和 `data_age_minutes` 判断数据新鲜度 |
| 新闻 API 返回空结果              | (正常)   | 正常处理，不生成 sentiment           |
| AI 情绪分析失败                  | E5030    | 跳过本次 sentiment，下次重试         |
| AI 市场解读失败                  | E5031    | 返回无 AI 解读的 raw snapshot        |
| 数据格式变更（API breaking change）| E4033  | 告警 + 人工介入                      |

## 14. Quality Constraints

- **新鲜度**：交易时段内 MarketSnapshot 延迟 < 15min；AssetQuote 延迟 < 5min
- **可靠性**：单数据源故障不影响服务；至少 2 个市场数据源
- **存储**：MarketSnapshot 保留 2 年；NewsItem 保留 1 年；可配置
- **性能**：getLatestSnapshot < 50ms p95；getAssetQuote < 100ms p95
- **批量限制**：getAssetQuotes `symbols[]` 最大 50 个；超出返回 E2010 + 建议分批查询
- **成本**：监控 API 调用次数，避免超出免费/付费额度
- **可测试性**：
  - 单元测试：MarketSnapshot 聚合逻辑、SentimentSnapshot 评分算法、stale 判定规则
  - 数据源 Mock：提供 `MockMarketDataAdapter` + `MockNewsAdapter`，返回可控的市场/新闻数据
  - Failover 测试：模拟主数据源 503 → 验证自动切换备用数据源 + degraded flag
  - 缓存测试：验证 getLatestSnapshot 缓存命中/未命中/过期行为
  - 批量限制测试：验证 getAssetQuotes 超过 50 symbols 返回 E2010
  - Fixture：`packages/testing/fixtures/market.ts` 提供 MarketSnapshot + NewsItem + AssetQuote 样本数据

## 15. 跨模块接口契约

### 15.1 消费方定制查询视图（MOD-006）

不同消费方对市场数据的需求差异显著。M-06 通过分层查询接口避免消费方获取不必要的数据：

| 消费方 | 使用接口 | 返回内容 | 不包含 |
|--------|----------|----------|--------|
| Strategy (M-03) | `getCurrentMarketState` | trend_bias, volatility_regime, sentiment, key_drivers | raw 价格数据、NewsItem 明细 |
| Task (M-04) | `getCurrentMarketState` | 同上 | 同上 |
| Portfolio (M-05) | `getAssetQuote(s)` | symbol, price, change_pct, updated_at | 趋势分析、情绪数据 |
| Reporting (M-07) | `getSnapshotRange` + `getLatestSentiment` | 完整 snapshot 时间序列 + sentiment | 实时报价 |
| Dashboard (M-01) | `getCurrentMarketState` | 完整 composite view | raw 历史数据 |
| AI Chat (M-08) | `getCurrentMarketState` | 同 Dashboard | 同 Dashboard |

> **设计原则**：消费方调用 M-06 的 public query 接口获取数据，不直接读取 M-06 的数据库表。接口返回的 projection 已针对消费场景裁剪，遵循最小数据暴露原则。

### 15.2 Stale 数据运行时强制（MOD-013）

§10.2 的 stale 容忍策略必须在运行时强制执行，不能仅作为文档约定：

```typescript
// packages/domain/src/market/stale-policy.ts
interface StalePolicyConfig {
  consumer: string;            // e.g. "strategy.generate"
  max_age_minutes: number;     // 最大容忍时间
  on_stale: 'reject' | 'degrade' | 'warn';
  error_code?: string;         // on_stale=reject 时的错误码
}

const STALE_POLICIES: StalePolicyConfig[] = [
  { consumer: 'strategy.generate', max_age_minutes: 120, on_stale: 'reject', error_code: 'E4032' },
  { consumer: 'market.sentiment',  max_age_minutes: 240, on_stale: 'degrade' },
  { consumer: 'portfolio.pnl',     max_age_minutes: 480, on_stale: 'degrade' },
  { consumer: 'report.generate',   max_age_minutes: 240, on_stale: 'degrade' },
  { consumer: 'chat.respond',      max_age_minutes: 240, on_stale: 'warn' },
  { consumer: 'dashboard.display', max_age_minutes: 240, on_stale: 'warn' },
];
```

**执行位置**：M-06 的每个 public query 方法在返回数据前检查 `data_age_minutes`，根据调用方声明的 `consumer` 参数应用对应策略。调用方不传 `consumer` 时，返回数据但附带 `is_stale` + `data_age_minutes`，由调用方自行决策。

## 16. Open Questions

- [x] 主数据源选型？— **已决定 (2026-03-22)**：Finnhub(P1 报价/情绪) + FMP(P1 板块/涨跌榜) + TwelveData(P1 指标) + AlphaVantage(P2 备选) + Newsdata(P1 新闻) + StockTwits(P2 情绪) + MarketAux(P3 新闻) + Massive/Polygon(P3 报价) = $19/mo
- [ ] 是否需要 WebSocket 实时行情？— v3 初期不需要，定时轮询足够
- [x] 情绪分析的数据范围？— **已实现 (2026-03-22)**：Finnhub Reddit+Twitter 情绪 + StockTwits bullish/bearish ratio
- [x] 市场状态输出格式？— 已确认 { trend_bias, volatility_regime, sentiment_regime, confidence_band, key_drivers }（见 [CC-05 §5](../cc/cc-ai-orchestration-flow.md) market.interpret use case）
- [x] 是否需要技术指标（MA, RSI 等）计算？— **已实现 (2026-03-22)**：TwelveData 提供 SMA20/50/200, RSI14, MACD+histogram, Bollinger Bands
- [x] 新数据源接入 checklist？— **已标准化 (2026-03-22)**：实现 MarketDataAdapter/TechnicalIndicatorAdapter/NewsAdapter/SocialSentimentAdapter 接口 → 注册到 MarketAdapterFactory → 配置 env var → 设置 RateTracker 限制 → healthCheck 集成
