# Changelog — 2026-03-22

> 今日变更总结文档。涵盖后端 API、前端页面/组件、共享包、文档所有变更。

---

## 一、后端 API 变更 (`apps/api/`)

### 1.1 Market 模块 — 7 个新端点

| 端点 | 方法 | 描述 | 缓存策略 |
|------|------|------|----------|
| `/v3/market/quote/:symbol` | GET | 单股实时报价 | L1 60s → L2 SQLite → L3 API |
| `/v3/market/quotes?symbols=` | GET | 批量报价 (最多 50) | L1 60s → L2 → L3 |
| `/v3/market/indicators/:symbol` | GET | 技术指标 (SMA/RSI/MACD/BB) | L1 30min → L2 → L3 |
| `/v3/market/sectors` | GET | 板块表现 | L1 24h → L2 → L3 |
| `/v3/market/movers?type=` | GET | 涨跌幅排行 | L1 24h → L2 → L3 |
| `/v3/market/state` | GET | 综合市场状态 | 组合调用 |
| (已有 `/snapshot`, `/news`, `/sentiment`) | — | 3 级缓存回退 + stale 标记 | — |

### 1.2 Task 模块 — 4 个新端点

| 端点 | 方法 | 描述 |
|------|------|------|
| `/v3/task/daily/upcoming?days=N` | GET | 未来 N 天任务 (max 30) |
| `/v3/task/daily/stats?start=&end=` | GET | 按状态/类型统计 |
| `/v3/task/daily/generate?strategy_id=` | POST | 手动触发任务生成 |
| `/v3/task/daily` | POST | 创建用户自定义任务 |

### 1.3 新工具类

| 文件 | 类/函数 | 描述 |
|------|---------|------|
| `utils/market-cache.ts` | `MarketCache` | L1 内存 LRU 缓存，TTL 预设，max 500 条 |
| `utils/rate-tracker.ts` | `RateTracker` | 8 个 provider 免费层速率追踪 |

### 1.4 Task 生成引擎

| 文件 | 描述 |
|------|------|
| `services/task-generator.ts` | 纯函数：频率驱动 (daily/weekly/monthly/quarterly/once) |
| `services/task-generation-orchestrator.ts` | DB 包装器：获取活跃策略 → 调用生成器 → 批量插入 |
| `events/task-subscribers.ts` | 事件级联：strategy.activated → 触发生成；strategy.archived/paused → 取消任务 |

### 1.5 DI 容器更新 (`container.ts`)

- 注入 `MarketAdapterManager` (所有 provider)
- 注入 `BrokerAdapter` (Alpaca / mock)
- AI Orchestrator 优雅降级（无 key → 返回 503）

---

## 二、共享包变更 (`packages/`)

### 2.1 `packages/connectors/` — 8 + 1 市场数据适配器

| 适配器 | 优先级 | 能力 | 免费层限制 |
|--------|--------|------|-----------|
| `FinnhubMarketDataAdapter` | P1 报价 | 报价、新闻、情绪 | 60/min |
| `FmpMarketDataAdapter` | P1 备选 | 报价、指数、板块、涨跌榜、新闻 | 300/day |
| `TwelveDataIndicatorAdapter` | P1 指标 | SMA/RSI/MACD/BB | 800/day |
| `AlphaVantageMarketDataAdapter` | P2 板块 | 板块、涨跌榜 (仅) | 25/day |
| `StockTwitsSentimentAdapter` | P2 情绪 | 社交情绪 | 免费无 key |
| `NewsdataNewsAdapter` | P1 新闻 | 通用新闻 | 200/day |
| `MarketAuxNewsAdapter` | P3 新闻 | 实体级新闻+情绪 | 100/day |
| `MassiveMarketDataAdapter` | P3 报价 | 延迟报价 (Polygon) | 5/min |
| `MockMarketDataAdapter` | P99 | 全功能模拟 | 无限 |

**架构模式：**
- `MarketAdapterManager`: 优先级排序 + 健康追踪 + 3 次失败熔断
- `MarketAdapterFactory`: 按环境变量自动配置 provider 链
- 4 个适配器接口: `MarketData`, `TechnicalIndicator`, `News`, `SocialSentiment`
- `RawQuote`, `RawMarketData`, `RawSectorPerformance`, `RawMover`, `RawTechnicalIndicators`, `RawNewsItem`, `RawSocialSentiment` 类型定义

### 2.2 `packages/domain/` — 4 张新表 + Repository 扩展

| 表名 | 描述 | 唯一约束 |
|------|------|----------|
| `stockQuotes` | 逐 symbol 缓存报价 | symbol (upsert) |
| `technicalIndicators` | 逐 symbol 缓存指标 | symbol (upsert) |
| `sectorPerformance` | 每日板块快照 | — |
| `marketMovers` | 每日涨跌榜快照 | — |

**MarketRepository 新方法：**
- `upsertQuote()`, `upsertQuotes()`, `getQuote()`, `getQuotes()`
- `upsertIndicators()`, `getIndicators()`
- `insertSectorPerformance()`, `getLatestSectorPerformance()`
- `insertMovers()`, `getLatestMovers(type?)`

### 2.3 `packages/config/` — 新常量 + 环境变量

**Task 生成常量：**
- `TASK_GENERATE_MAX_PER_TACTIC = 10`
- `TASK_GENERATE_MAX_TOTAL = 50`
- `TASK_UPCOMING_DAYS = 7`

**环境变量扩展：**
- `MARKET_DATA_PROVIDER` 枚举
- 8 个 provider API key 变量
- `BROKER_PROVIDER` (alpaca / mock)

---

## 三、前端变更 (`apps/web/`)

### 3.1 新 React Islands (10 个市场组件)

| 组件 | 描述 | 关键特性 |
|------|------|----------|
| `MarketDashboard` | 市场概览主容器 | 指数行情 + 涨跌榜 + 板块 + 新闻 + 情绪 |
| `HeroCarousel` | 5 张轮播英雄图 | 8s 自动轮播、悬停暂停 |
| `MarketMovers` | 涨跌幅卡片 | Gainers/Losers 切换、5min 自动刷新 |
| `MoversDetail` | 涨跌榜详情表 | 排序(变幅/量/价)、AI 分析 CTA |
| `NewsDetail` | 分页新闻流 | 情绪筛选、分布条、分页 |
| `SectorHeatmap` | 板块热力图 | Top4 大卡 + 其余小卡、颜色渐变 |
| `SectorsDetail` | 板块列表 | 3 列卡片、排序、深度分析链接 |
| `SectorDeepDive` | 单板块分析 | 持仓列表、动量条、相关新闻 |
| `StockDetail` | 个股详情 | 报价 + 日内范围 + 关键统计 + 技术指标 + 相关新闻 |
| `StockQuoteSearch` | 报价搜索小组件 | 输入验证、结果卡片、AI 分析 CTA |
| `TechnicalIndicators` | 技术指标小组件 | 5 股票快速切换、RSI 仪表盘、MACD 信号 |

### 3.2 更新的 React Islands (6 个)

| 组件 | 变更内容 |
|------|---------|
| `PortfolioManager` | 实时同步 (localStorage + DOM events)；表单验证 |
| `StrategyDetail` | 性能图表、战术分解 |
| `StrategyManager` | 卡片网格、状态徽章、AI CTA |
| `StrategyPortfolioLink` | 双向链接：策略↔组合；跨 tab 同步 |
| `GoalManager` | CRUD + 状态管理 |
| `ReportDetail` | 指标网格 + 图表 + 可折叠章节 + 导出按钮 |
| `TaskManager` | 当前/即将/库 三标签 |

### 3.3 新 Astro 页面 (5 个市场页)

| 页面 | 描述 |
|------|------|
| `market.astro` | 市场仪表板主页 |
| `market/movers.astro` | 涨跌榜详情页 |
| `market/news.astro` | 新闻详情页 |
| `market/sectors.astro` | 板块详情页 |
| `market/stock.astro` | 个股详情页 |

### 3.4 更新的 Astro 页面 (12 个)

| 页面 | 变更内容 |
|------|---------|
| `dashboard.astro` | 新用户/老用户双路径；Getting Started 清单 (6 步骤) |
| `portfolio.astro` | 新用户选择界面 (券商连接 vs 模拟交易) |
| `strategies.astro` | StrategyManager island 集成 |
| `strategies/[id].astro` | StrategyPortfolioLink + 性能图表 + 战术区 |
| `goals.astro` | GoalManager island 集成 |
| `tasks.astro` | 4 统计卡 + TaskManager + 侧栏摘要 |
| `tasks/detail.astro` | 任务详情 + 关联策略 |
| `reports.astro` | 性能图表 + 模板画廊 + 指标仪表板 |
| `reports/detail.astro` | ReportDetail island |
| `chat/emotion.astro` | 情绪自适应 Chat 演示 |
| `chat/portfolio.astro` | 组合分析 Chat 演示 |
| `chat/risk.astro` | 风险评估 Chat 演示 |
| `chat/trade.astro` | 交易执行 Chat 演示 |

### 3.5 Library 更新

| 文件 | 变更 |
|------|------|
| `api-client.ts` | 新增 Market 模块 (quote/quotes/indicators/sectors/movers/state) |
| `mock-data.ts` | 新增 mockStockQuotes, mockTechnicalIndicators, mockMarketMoversData, mockSectorPerformanceData, mockMarketLeaders, mockReportDetails |

---

## 四、文档变更

### 4.1 新文档 (4 个)

| 文档 | 类型 | 描述 |
|------|------|------|
| `HARDWIRED_MOCK_DATA.md` | 注册表 | Mock 数据占位符追踪 (HW-001: PortfolioManager 自动生成) |
| `VIEW_TRANSITIONS_SCRIPT_GUIDE.md` | 指南 | Astro 5.5 View Transitions 脚本执行问题 + 3 种解决方案 |
| `cc/cc-market-data-governance.md` | CC-20 | 市场 UI 组件强制规则 (6 条)：字段归一化、内联回退、ErrorBoundary |
| `ux/BIT15-reports-dashboard.md` | UX 规范 | 报告仪表板 IA + 组件 + Chat 集成 |

### 4.2 配置变更

| 文件 | 变更 |
|------|------|
| `CLAUDE.md` | 前端环境隔离规则、导航完整性规则、设计上下文 |
| `.claude/agents/` | 2 个 agent 更新 (animation-consistency-checker, demo-track-isolator) |
| `.claude/skills/` | 4 个 skill 更新 (animation-audit, cache-nuke, dual-screenshot, preview-verify) |

---

## 五、架构亮点

1. **3 级缓存 (L1→L2→L3)**：内存 LRU (TTL 预设) → SQLite 持久化 → 外部 API；失败时返回 stale 数据
2. **优先级故障转移**：8 适配器按优先级排序，3 次失败触发熔断
3. **速率限制追踪**：每 provider 滑动窗口，自动重置
4. **纯函数任务生成**：零 I/O、频率驱动、可测试
5. **事件级联**：策略状态变更自动取消/生成任务
6. **跨 Tab 同步**：StrategyPortfolioLink 使用 localStorage + DOM events + storage events
7. **双轨隔离**：Production (`/`) vs Demo (`/demov1.1-*`) 完全独立

---

## 六、影响矩阵

| 文档类别 | 需同步文档 | 同步原因 |
|----------|-----------|---------|
| Sprint | SPRINT_PLAN.md | FEAT-6 完成 → FEAT-8 (Market Data Integration) 新增 |
| Status | IMPLEMENTATION_STATUS.md | 新端点 (+11)、新组件 (+10)、新表 (+4)、新适配器 (+8) |
| Module | modules/M-07 market | 市场模块架构大幅扩展 |
| Module | modules/M-10 task | 任务生成引擎新增 |
| CC | cc/ 相关 | CC-20 已创建；CC-05, CC-11 可能需交叉引用 |
| Tech | TECH_SPEC_v3.md | 市场数据架构、缓存策略 |
| SSOT | SSOT_MATRIX.md | 新数据域 (stockQuotes, indicators, sectors, movers) |
