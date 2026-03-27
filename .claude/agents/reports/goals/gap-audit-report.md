# Goals Gap Audit Report

**审计日期**: 2026-03-24
**状态**: COMPLETE & LIVE
**严重度**: LOW

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| `IS_NEW_USER` | `goals.astro:4` | HARDCODED | 从 `mock-data.ts` 导入，控制 `demo` prop |
| `QUICK_TEMPLATES` | `GoalManager.tsx:68-73` | HARDCODED | 目标快速模板（可接受，属于 UI 常量） |
| `MOCK_GOALS` | `GoalManager.tsx:75-78` | HARDCODED | demo 模式下的假数据（标记为 @deprecated） |

### (a) 数据库接入
- **已接入**。GoalManager 完整调用 `api.goals.list/create/update/delete`。
- API Client 映射:
  - `goals.list()` → `GET /strategies/goals`
  - `goals.create()` → `POST /strategies/goals`
  - `goals.update()` → `PATCH /strategies/goals/:id`
  - `goals.delete()` → `DELETE /strategies/goals/:id`

### (b) Interactive 特性
- **完全交互**。CRUD 表单、状态切换 (active/achieved/abandoned)、删除确认。
- `navigateToChat()` 函数链接到 `/chat?intent=set-goal&goal_id=...`。

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 目标列表 | 是 | 实时从 API 获取 |
| 目标 CRUD | 是 | 完整 API 调用链 |
| 目标状态 | 是 | `api.goals.update(id, { status })` |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| 目标列表 | `GET /strategies/goals` | **已连接** |
| 创建目标 | `POST /strategies/goals` | **已连接** |
| 更新目标 | `PATCH /strategies/goals/:id` | **已连接** |
| 删除目标 | `DELETE /strategies/goals/:id` | **已连接** |

### Backend → Frontend Gaps
无。所有端点均被前端消费。

---

## 残留问题

| # | 优先级 | 问题 | 详情 |
|---|--------|------|------|
| 1 | LOW | `demo` prop 标记为 @deprecated 但仍在使用 | `goals.astro:9` 仍传递 `demo={IS_NEW_USER}` |
| 2 | LOW | `MOCK_GOALS` 数组仍存在 | GoalManager.tsx:75-78，demo 模式才用 |
| 3 | LOW | `IS_NEW_USER` 从 mock-data.ts 导入 | 应改为 auth 状态检查 |
