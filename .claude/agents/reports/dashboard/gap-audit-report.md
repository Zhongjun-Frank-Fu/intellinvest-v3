# Dashboard Gap Audit Report

**审计日期**: 2026-03-24
**状态**: INCOMPLETE STUB
**严重度**: HIGH

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `IS_NEW_USER` | `dashboard.astro:5` | HARDCODED | `= true`，应从 auth 状态读取 |
| `activeUser` | `dashboard.astro:6` | HARDCODED | `{ display_name: 'User' }` |
| `stats` | `dashboard.astro:7` | HARDCODED | `totalValue: '$0', dayChange: '$0'` 全部零值 |
| `tasks` | `dashboard.astro:8` | HARDCODED | 空数组 `[]` |
| `intents` | `dashboard.astro:9` | HARDCODED | 空数组 `[]` |
| `pendingIntents` | `dashboard.astro:10` | HARDCODED | 空数组 `[]` |
| Getting Started steps | `dashboard.astro:14-21` | HARDCODED | 所有 `done: false` |
| Quick Actions | `dashboard.astro:24-29` | HARDCODED | 静态链接 |

### (a) 数据库接入
- **未接入**。Dashboard 无任何 API 调用，无 `api-client.ts` 引用。
- TODO 注释 (line 4): "Replace with DashboardStats island that fetches from multiple APIs"

### (b) Interactive 特性
- **仅 DOM 操作**。Skip/Done 按钮 (lines 245-300) 仅操作前端 DOM，不调用后端 API。
- 无表单、无数据提交、无状态持久化。

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 用户统计 (totalValue, dayChange) | 需新建聚合端点 | 全部硬编码为零 |
| 活跃任务 | 后端 `GET /tasks/daily` 已存在 | 未调用 |
| 待审批 intents | 后端 `GET /execution/pending` 已存在 | 未调用 |
| 目标/策略/组合计数 | 各模块 list 端点已存在 | 未调用 |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 仪表盘统计聚合 | 无专属端点 | **需新建 `GET /v3/dashboard/stats`** |
| 任务列表 | `GET /v3/tasks/daily` | **已存在但未调用** |
| 待审批列表 | `GET /v3/execution/pending` | **已存在但未调用** |
| 用户 onboarding 状态 | 需 auth 模块支持 | **IS_NEW_USER 应从 API 读取** |

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `GET /execution/pending` | Dashboard 未调用 | **闲置** |
| `GET /tasks/daily` | Dashboard 未调用 | **闲置** |
| Goals/Strategies/Portfolios list | Dashboard 未聚合调用 | **闲置** |

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | HIGH | 创建 `DashboardStats` React Island，调用多个 API 聚合数据 | 解决全部硬编码问题 |
| 2 | HIGH | 用 auth 状态替换 `IS_NEW_USER = true` | 解决新用户/回访用户分支 |
| 3 | MEDIUM | 新建 `GET /v3/dashboard/stats` 聚合端点 | 为 DashboardStats 提供后端支持 |
| 4 | LOW | Getting Started 步骤改为从 API 读取完成状态 | 动态追踪 onboarding 进度 |
