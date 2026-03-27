# Execution Gap Audit Report

**审计日期**: 2026-03-24
**状态**: MOSTLY COMPLETE (IS_NEW_USER gate)
**严重度**: MEDIUM

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `IS_NEW_USER` | `execution.astro:4` | HARDCODED | 从 mock-data 导入，`= true` |
| EmptyState 分支 | `execution.astro:9-18` | CONDITIONAL | IS_NEW_USER=true → 显示空状态，隐藏真实数据 |
| `demo={true}` | `execution.astro:21` | HARDCODED | ConductDashboard 收到 demo=true |

### (a) 数据库接入
- **ConductDashboard**: 已接入 — `api.execution.pending()`, `api.execution.history()`
- **但被 IS_NEW_USER=true 阻塞**: 由于 `IS_NEW_USER` 硬编码为 `true`，EmptyState 始终显示，ConductDashboard 不渲染

### (b) Interactive 特性
- ConductDashboard: Approve/Reject/Execute All 按钮均调用 API
- **但当前不可见** — 被 IS_NEW_USER 分支隐藏

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 待审批列表 | 是 | `api.execution.pending()` 已接入 |
| 执行历史 | 是 | `api.execution.history()` 已接入 |
| 审批操作 | 是 | `approve/reject` 已接入 |
| **全部被 IS_NEW_USER 阻塞** | — | **ConductDashboard 不渲染** |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 待审批 | `GET /execution/pending` | **已连接（但被隐藏）** |
| 历史 | `GET /execution/history` | **已连接（但被隐藏）** |
| 审批 | `POST /execution/:id/approve` | **已连接（但被隐藏）** |
| 拒绝 | `POST /execution/:id/reject` | **已连接（但被隐藏）** |

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `GET /execution/:id` (routes.ts:104) | 无 | **闲置** |
| `POST /execution/:id/risk-check` (routes.ts:239) | 无 | **闲置** |
| `POST /execution` 创建 intent (routes.ts:36) | 无（来自 Chat） | **仅 Chat 间接** |

---

## Activity 页面

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `activeAuditEvents` | `activity.astro` | HARDCODED | 空数组（IS_NEW_USER 分支） |

Activity 页面同样被 IS_NEW_USER=true 阻塞，显示空状态。

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | HIGH | 用 auth 状态替换 `IS_NEW_USER = true` | 解除 ConductDashboard 渲染阻塞 |
| 2 | MEDIUM | 移除 `demo={true}` 硬编码 | ConductDashboard 使用真实模式 |
| 3 | LOW | 接入 `GET /execution/:id` 用于详情视图 | 单条执行详情 |
| 4 | LOW | 接入 risk-check 端点 | 审批前风险评估 |
