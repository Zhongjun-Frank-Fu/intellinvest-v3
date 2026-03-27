# Market Gap Audit Report

**审计日期**: 2026-03-24
**状态**: MOSTLY COMPLETE (partial mock fallback)
**严重度**: LOW-MEDIUM

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `mockMarketLeaders` | `market.astro:4` | HARDCODED | 从 mock-data 导入 |
| Fallback mock data | `MarketDashboard.tsx:124-138` | FALLBACK | API 失败时回退到 mock |
| Hardcoded API URL | `MarketMovers.tsx:3` | HARDCODED | `http://localhost:3001/v3/market` |

### (a) 数据库接入
- **MarketDashboard**: 已接入 — 调用 `/snapshot`, `/news`, `/sentiment`, `/sentiment/history`
- **MarketMovers**: 已接入 — 调用 `/movers?type=gainer|loser`
- **Mock fallback**: API 失败时降级到 mock 数据（合理的容错设计）

### (b) Interactive 特性
- **全部为只读展示**。Market 数据无用户写入操作（符合预期 — 公共市场数据）
- Tab 切换、搜索、过滤均为前端本地状态

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 市场快照 | 是 | `GET /market/snapshot` 已接入 |
| 新闻 | 是 | `GET /market/news` 已接入 |
| 情绪指标 | 是 | `GET /market/sentiment` 已接入 |
| 涨跌排名 | 是 | `GET /market/movers` 已接入 |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 快照 | `GET /market/snapshot` | **已连接** |
| 新闻 | `GET /market/news` | **已连接** |
| 情绪 | `GET /market/sentiment` | **已连接** |
| 涨跌排名 | `GET /market/movers` | **已连接** |

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `GET /market/quote/:symbol` (routes.ts:106) | 内部使用 | **无直接前端调用** |
| `GET /market/quotes?symbols=` (routes.ts:152) | 无 | **闲置** |
| `GET /market/indicators/:symbol` (routes.ts:205) | 无（TechnicalIndicators 可能需要） | **闲置** |
| `GET /market/state` (routes.ts:323) | 无 | **闲置** |

---

## 关键 Bug

- **MarketMovers.tsx:3**: `http://localhost:3001/v3/market` — 硬编码 localhost URL，应使用 api-client

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | MEDIUM | MarketMovers 改用 api-client 替换硬编码 URL | 生产环境兼容 |
| 2 | LOW | market.astro 移除 mockMarketLeaders，改用 API | 消除 mock 依赖 |
| 3 | LOW | TechnicalIndicators 接入 `/market/indicators/:symbol` | 技术指标真实化 |
| 4 | LOW | 接入 `/market/state` 显示开盘/收盘状态 | 增强市场概览 |
