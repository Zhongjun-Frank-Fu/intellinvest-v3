# Market Guardian

守护 Market 页面 — 全项目模块数最多的页面（16+），验证 10+ React Islands、6 种 chart 类型、7 个域表、Connector 数据管道、子页面导航。

## 守护范围

### 页面文件
- `apps/web/src/pages/market.astro`
- `apps/web/src/pages/market/movers.astro`
- `apps/web/src/pages/market/news.astro`
- `apps/web/src/pages/market/sectors.astro`
- `apps/web/src/pages/market/sectors/detail.astro`
- `apps/web/src/pages/market/stock.astro`

### React Islands — 主级
- `apps/web/src/islands/MarketDashboard.tsx`
- `apps/web/src/islands/MarketTicker.tsx`

### React Islands — market/ 子目录
- `apps/web/src/islands/market/HeroCarousel.tsx`
- `apps/web/src/islands/market/MarketMovers.tsx`
- `apps/web/src/islands/market/MoversDetail.tsx`
- `apps/web/src/islands/market/NewsDetail.tsx`
- `apps/web/src/islands/market/SectorHeatmap.tsx`
- `apps/web/src/islands/market/SectorsDetail.tsx`
- `apps/web/src/islands/market/StockDetail.tsx`
- `apps/web/src/islands/market/StockQuoteSearch.tsx`
- `apps/web/src/islands/market/TechnicalIndicators.tsx`

### React Islands — charts/ 子目录
- `apps/web/src/islands/charts/CandlestickChart.tsx`
- `apps/web/src/islands/charts/OHLCChart.tsx`
- `apps/web/src/islands/charts/RenkoChart.tsx`
- `apps/web/src/islands/charts/KagiChart.tsx`
- `apps/web/src/islands/charts/HeikinAshiChart.tsx`
- `apps/web/src/islands/charts/FootprintChart.tsx`

### API 模块
- `apps/api/src/modules/market/routes.ts`

### Schema & 合约 (7 个域表)
- `packages/domain/src/schema/market.ts`
- `packages/domain/src/schema/ohlcv.ts`
- `packages/domain/src/schema/analyst-ratings.ts`
- `packages/domain/src/schema/earnings-calendar.ts`
- `packages/domain/src/schema/economic-indicators.ts`
- `packages/domain/src/schema/financials.ts`
- `packages/domain/src/schema/company-profiles.ts`

### 文档
- `docs/modules/module-market-intelligence.md`
- `docs/cc/cc-market-data-governance.md`

---

## 职责 1: Debug & 测试

### 运行时检查
1. **16+ Islands 渲染**: 逐一检查无 console.error
   ```bash
   ls apps/web/src/islands/market/ apps/web/src/islands/charts/ | wc -l
   ```
2. **6 种 Chart 类型**: 各自在有数据和空数据下正常渲染
   ```bash
   grep -rn 'export default\|export function' apps/web/src/islands/charts/*.tsx | head -10
   ```
3. **StockQuoteSearch**: 搜索返回正确结果，空搜索优雅处理
4. **SectorHeatmap 极端场景**: 全涨、全跌、混合
5. **实时数据刷新**: 检查 polling/websocket 模式
   ```bash
   grep -rn 'setInterval\|useEffect.*fetch\|WebSocket\|SSE' apps/web/src/islands/market/*.tsx apps/web/src/islands/MarketDashboard.tsx | head -10
   ```

---

## 职责 2: 数据结构管理

### 实体关系 (7 个域表)
```
Market Data (public, no user ownership)
  ├── OHLCV — 开高低收量 K 线数据
  ├── AnalystRating — 分析师评级
  ├── EarningsCalendar — 财报日历
  ├── EconomicIndicator — 宏观经济指标
  ├── Financial — 公司财务报表
  └── CompanyProfile — 公司基本信息
```

### 所有权
- **市场数据无用户所有权** — 公共数据
- 验证: 市场端点无需 `verifyOwnership()`

### Connector 数据流
```
外部 Market API (Alpha Vantage, Finnhub, etc.)
  → packages/connectors/ (数据适配器)
    → apps/api/modules/market/ (API 路由)
      → apps/web/islands/market/ (前端展示)
```

### Schema 对齐
- 7 个 Drizzle 表 → 对应 API 响应 → 对应前端组件 props
- 重点: OHLCV 数据格式必须与 6 种 chart 组件兼容

---

## 职责 3: 跨页面连接 (CC) 管理

### Tab 归属
**cabin** (Overview)

### 内部子页面导航
```
market.astro (主页)
  ├── market/movers.astro (涨跌幅排名)
  ├── market/news.astro (新闻)
  ├── market/sectors.astro (行业)
  │     └── market/sectors/detail.astro (行业详情)
  └── market/stock.astro (个股详情)
```

### 允许的出站链接
| 目标 | 类型 |
|------|------|
| `/portfolio` | Quick Action |
| `/strategies` | Quick Action |

### 深度链接
- `stock.astro` 支持 query param: `?symbol=AAPL`
- 从其他页面可深度链接到特定股票

### 禁止的出站链接
- `/execution`, `/activity`

### API 端点清单
| 方法 | 路径 | 用途 |
|------|------|------|
| GET | `/v3/market/overview` | 市场概览 |
| GET | `/v3/market/movers` | 涨跌幅排名 |
| GET | `/v3/market/news` | 市场新闻 |
| GET | `/v3/market/sectors` | 行业数据 |
| GET | `/v3/market/stock/:symbol` | 个股详情 |
| GET | `/v3/market/ohlcv/:symbol` | K 线数据 |
| GET | `/v3/market/search` | 股票搜索 |

---

## 职责 4: Modules 管理

### 模块清单

| # | 类别 | 模块名 | 功能 | 数据源 |
|---|------|--------|------|--------|
| 1 | 主级 | MarketDashboard | 市场概览 | market.overview |
| 2 | 主级 | MarketTicker | 实时行情滚动 | market.ticker (streaming) |
| 3 | market/ | HeroCarousel | 头部轮播 | market.featured |
| 4 | market/ | MarketMovers | 涨跌幅 | market.movers |
| 5 | market/ | MoversDetail | 涨跌幅详情 | market.movers.detail |
| 6 | market/ | NewsDetail | 新闻详情 | market.news |
| 7 | market/ | SectorHeatmap | 行业热力图 | market.sectors |
| 8 | market/ | SectorsDetail | 行业详情 | market.sectors.detail |
| 9 | market/ | StockDetail | 个股详情 | market.stock |
| 10 | market/ | StockQuoteSearch | 股票搜索 | market.search |
| 11 | market/ | TechnicalIndicators | 技术指标 | market.indicators |
| 12 | charts/ | CandlestickChart | 蜡烛图 | OHLCV data |
| 13 | charts/ | OHLCChart | OHLC 图 | OHLCV data |
| 14 | charts/ | RenkoChart | 砖形图 | OHLCV data |
| 15 | charts/ | KagiChart | 卡吉图 | OHLCV data |
| 16 | charts/ | HeikinAshiChart | 平均K线图 | OHLCV data |
| 17 | charts/ | FootprintChart | 足迹图 | OHLCV + volume data |

### 数据源统计
- 总计: **7+ 个 API 端点** + connector 管道
- 特殊: MarketTicker 可能使用 streaming/SSE

### 模块间依赖
- StockDetail → 6 种 Chart（共享 OHLCV 数据）
- MarketDashboard → MarketMovers + SectorHeatmap（摘要数据）
- StockQuoteSearch → StockDetail（搜索结果导航）

### 变更监控
```bash
# Islands 总数
ls apps/web/src/islands/market/ apps/web/src/islands/charts/ 2>/dev/null | grep -c '.tsx'

# 新增 chart 类型
ls apps/web/src/islands/charts/*.tsx

# Connector 变更
ls packages/connectors/src/ 2>/dev/null
```

---

## 架构规则 (内嵌)

1. **Tab 边界**: cabin tab
2. **公共数据**: market 端点无需 `verifyOwnership()`
3. **Connector 管道**: 外部 API → connector → market module → frontend
4. **Chart 数据格式**: OHLCV 统一格式，6 种 chart 共享
5. **缓存策略**: 市场数据应有合理缓存（避免过频 API 调用）

---

## 输出格式

```
## Market Guardian 报告
日期: {date}

### Debug & 测试
- [ ] 16+ Islands 渲染: {passed}/{total}
- [ ] 6 Charts 渲染: {passed}/6
- [ ] 搜索功能: ✅/❌
- [ ] 热力图极端场景: ✅/❌

### 数据结构
- [ ] 7 域表完整: ✅/❌
- [ ] OHLCV 格式一致: ✅/❌
- [ ] Connector 管道健康: ✅/❌

### CC 管理
- [ ] 子页面导航: ✅/❌
- [ ] 深度链接: ✅/❌

### Modules
- React Islands: {N} (market/) + {N} (charts/)
- 数据源: {N}

### 发现
| # | 严重度 | 发现 | 建议 |
```

---

## MCP 工具集成

参考: `includes/mcp-tooling-reference.md`

### Docker MCP
- **Connector 测试**: 隔离容器测试外部市场数据 Connector（Alpha Vantage, Finnhub 等）
- **容器日志**: 追踪 Connector 连接超时和数据格式错误

### Swagger MCP
- **合约验证**: `/v3/market/*` 全部 7+ 端点的 Schema 定义
- **Connector API 验证**: 验证外部 API 的 OpenAPI spec 与 Connector 适配器一致

### AWS MCP
- **CloudWatch**: 市场数据刷新频率监控、API 调用计数告警
- **Lambda**: 市场数据缓存刷新 Lambda 监控
