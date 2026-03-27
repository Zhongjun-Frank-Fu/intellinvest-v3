# Reports Gap Audit Report

**审计日期**: 2026-03-24
**状态**: MOSTLY STUB
**严重度**: HIGH

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `activeReports` | `reports.astro:5` | HARDCODED | 空数组 |
| `mockPerformanceHistory` | `reports.astro:6` | HARDCODED | 空数组 |
| `portfolios` | `reports.astro:9` | HARDCODED | 空数组 |
| Report templates | `reports.astro:11-16` | HARDCODED | 4 个静态模板定义 |
| Metrics cards | `reports.astro:18-23` | HARDCODED | 全部显示 "---" |
| Monthly returns | `metrics/return.astro:5-12` | HARDCODED | 6 个月假数据 |
| Stats cards | `metrics/return.astro:64-77` | HARDCODED | 假数值 |
| AI Analysis | `metrics/return.astro:87` | HARDCODED | 假文本 |
| 所有 metrics 子页面 | `metrics/*.astro` | HARDCODED | 全部为 demo 假数据 |

### (a) 数据库接入
- **ReportDetail.tsx**: 部分接入，但**使用 raw fetch 而非 api-client**（`fetch('http://localhost:3001/v3/reports/${id}')`），绕过了 auth cookie 处理
- **reports.astro**: 未接入
- **metrics 子页面**: 完全未接入

### (b) Interactive 特性
- reports.astro: 有导出按钮（CSV/JSON/PDF/Share）— 功能已实现但操作硬编码数据
- ReportDetail: 可折叠/展开、导出
- 报告生成: 仅通过 Chat intent (`/chat?intent=generate-report`) 间接触发

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 报告列表 | 后端 `GET /reports` 已存在 | **未调用** |
| 报告详情 | 后端 `GET /reports/:id` 已存在 | ReportDetail 用 raw fetch（需修复） |
| 报告生成 | 后端 `POST /reports/generate` 已存在 | **仅通过 Chat** |
| 指标计算 | **无专属端点** | **完全硬编码** |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 报告列表 | `GET /reports` | **存在但未调用** |
| 报告详情 | `GET /reports/:id` | **Raw fetch — 需改用 api-client** |
| 报告生成 | `POST /reports/generate` | **无直接 UI — 仅 Chat** |
| **指标计算端点** | **不存在** | **缺失 — 无 return/risk/sharpe/sector API** |
| 组合列表（报告筛选） | `GET /portfolios` | **未调用** |

### Backend → Frontend Gaps
| 后端端点 | 前端消费 | 状态 |
|----------|---------|------|
| `GET /reports` (routes.ts:21) | 无 | **闲置** |
| `POST /reports/generate` (routes.ts:48) | 无直接 UI | **仅 Chat 间接使用** |

---

## 关键 Bug

- **ReportDetail.tsx:40**: `fetch('http://localhost:3001/v3/reports/${id}')` — 硬编码 localhost URL，绕过 api-client auth wrapper，生产环境会失败

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | CRITICAL | ReportDetail 改用 `api.reports.get(id)` 替换 raw fetch | 修复 auth 和生产环境兼容性 |
| 2 | HIGH | reports.astro 接入 `api.reports.list()` 显示真实报告 | 报告列表真实化 |
| 3 | HIGH | 新建指标计算端点（return/risk/sharpe/sector） | metrics 子页面数据真实化 |
| 4 | MEDIUM | 增加"生成报告"按钮直接调用 `POST /reports/generate` | 不再仅依赖 Chat |
| 5 | MEDIUM | metrics 子页面改为从 API 获取指标数据 | 4 个指标页面真实化 |
