# Portfolio Gap Audit Report

**审计日期**: 2026-03-24
**状态**: MOSTLY COMPLETE (Astro page gap)
**严重度**: MEDIUM

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `IS_NEW_USER` | `portfolio.astro:8` | HARDCODED | `= true` |
| `activeStats` | `portfolio.astro:9` | HARDCODED | 全部零值 |
| `activePositions` | `portfolio.astro:10` | HARDCODED | 空数组 |
| Portfolio tabs | `portfolio.astro:44-52` | HARDCODED | 空数组 |

### (a) 数据库接入
- **PortfolioChart**: 已接入 `api.portfolio.list()` + `api.portfolio.positions()`
- **PortfolioManager**: 已接入完整 CRUD（15,401 行，功能丰富）
- **portfolio.astro Astro 层**: **未接入** — 统计和 positions 硬编码

### (b) Interactive 特性
- **PortfolioManager**: 完全交互（创建/更新/删除组合、增减持仓、链接策略）
- **PortfolioChart**: 展示为主
- **portfolio.astro**: Paper/Broker 模式切换（仅 UI）

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 组合列表 | 是 | PortfolioManager 已接入 |
| 持仓 CRUD | 是 | PortfolioManager 已接入 |
| 策略链接 | 是 | linkStrategy/unlinkStrategy 已接入 |
| **快照** | 后端已存在 | **未调用** |
| **同步** | 后端已存在 | **未调用** |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 组合 CRUD | 全部端点 | **已连接** |
| 持仓 CRUD | 全部端点 | **已连接** |
| 策略链接 | link/unlink | **已连接** |
| Astro 页面统计 | 需聚合 | **未连接（硬编码）** |

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `GET /:id/snapshots` (routes.ts:509) | 无 | **闲置** |
| `GET /:id/snapshots/latest` (routes.ts:521) | 无 | **闲置** |
| `POST /:id/sync` (routes.ts:486) | 无 | **闲置** |

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | MEDIUM | portfolio.astro 统计改为 Islands 客户端获取 | Astro 层数据真实化 |
| 2 | MEDIUM | 接入 snapshots 端点用于趋势图 | PortfolioChart 数据丰富 |
| 3 | LOW | 增加 Sync 按钮调用 `POST /:id/sync` | 支持券商数据同步 |
