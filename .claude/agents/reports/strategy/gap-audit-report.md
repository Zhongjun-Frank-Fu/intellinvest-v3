# Strategy Gap Audit Report

**审计日期**: 2026-03-24
**状态**: MOSTLY COMPLETE (metrics gap)
**严重度**: MEDIUM

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `IS_NEW_USER` | `strategies.astro:5` | HARDCODED | `= true` |
| `DEMO_METRICS` | `StrategyManager.tsx:75-92` | HARDCODED | 策略绩效指标 (return, sharpe, drawdown, alpha) |
| `MOCK_GOALS/STRATEGIES` | `StrategyManager.tsx:82-92` | HARDCODED | demo 模式假数据 |
| `mockStrategies/Goals/Tactics` | `strategies/[id].astro:5-6` | HARDCODED | SSG 用 mock 数据预渲染 |
| Performance metrics | `strategies/[id].astro:76-93` | HARDCODED | `+14.2%`, `1.38`, `-8.5%` 等 |
| StrategyGallery strategies | `StrategyGallery.tsx:17-21` | HARDCODED | 3 个 demo 策略 |

### (a) 数据库接入
- **核心 CRUD 已接入**: StrategyManager 调用 `api.strategies.list/create/generate/activate/pause`
- **Detail 页面未接入**: `strategies/[id].astro` 使用 `getStaticPaths()` + mock 数据预渲染，**不从 API 获取实时数据**
- **绩效指标未接入**: `DEMO_METRICS` TODO: "will be replaced by API data in Part D"

### (b) Interactive 特性
- StrategyManager: 完全交互（CRUD + AI 生成）
- StrategyDetail: 显示为主，有编辑入口
- StrategyPortfolioLink: 使用 localStorage + custom events 做双向同步
- TacticList: 从 API 获取战术列表

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 策略列表 | 是 | `api.strategies.list()` |
| 策略 CRUD | 是 | 完整 API 链 |
| AI 生成策略 | 是 | `api.strategies.generate()` |
| 战术列表 | 是 | `api.strategies.tactics()` |
| **绩效指标** | **否** | **HARDCODED — Part D TODO** |
| **Detail 页面数据** | **否** | **SSG mock 数据 — 不获取实时 API** |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 策略列表 | `GET /strategies` | **已连接** |
| 创建策略 | `POST /strategies` | **已连接** |
| AI 生成 | `POST /strategies/generate` | **已连接** |
| 激活/暂停 | `PATCH /strategies/:id/activate\|pause` | **已连接** |
| 战术列表 | `GET /strategies/:id/tactics` | **已连接** |
| **策略绩效指标** | **无专属端点** | **缺失 — DEMO_METRICS 硬编码** |
| **Detail 实时数据** | `GET /strategies/:id` 存在 | **存在但 [id].astro 不调用** |

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `POST /strategies/:id/evaluate` | 无前端调用 | **闲置** |
| `GET /strategies/:id` | [id].astro 用 SSG mock 而非运行时获取 | **未正确使用** |

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | HIGH | `strategies/[id].astro` 从 SSG+mock 迁移为运行时 API 获取 | Detail 页面显示真实数据 |
| 2 | HIGH | 实现 Part D: 用 API 替换 `DEMO_METRICS` 硬编码 | 策略绩效展示真实数据 |
| 3 | MEDIUM | StrategyGallery 改为调用 community API | 浏览真实社区策略 |
| 4 | LOW | StrategyPortfolioLink 从 localStorage 迁移到 API | 跨设备同步 |
