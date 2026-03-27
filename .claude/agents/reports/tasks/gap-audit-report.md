# Tasks Gap Audit Report

**审计日期**: 2026-03-24
**状态**: PARTIALLY WIRED
**严重度**: HIGH

---

## 1. Hardwired Data 检查

| 数据项 | 位置 | 状态 | 详情 |
|--------|------|------|------|
| 统计计数 | `tasks.astro:6-10` | HARDCODED | `pendingCount=0, completedCount=0` 等全部为零 |
| 类别计数 | `tasks.astro:11-19` | HARDCODED | 7 个 action type 全部 `count: 0` |
| 任务详情 | `tasks/detail.astro:6-18` | HARDCODED | 整个 task 对象是占位符 |
| 策略映射 | `tasks/detail.astro:36-42` | HARDCODED | tactic→strategy 名称映射 |
| Demo tasks | `TaskManager.tsx:80-86` | HARDCODED | `buildDemoTasks()` 返回空数组 |
| Demo maps | `TaskManager.tsx:64-78` | HARDCODED | strategy/tactic 名称映射 |
| Calendar | `TaskCalendar.tsx:22-81` | HARDCODED | `seededRandom()` 生成假任务 |

### (a) 数据库接入
- **TaskTracker**: 已接入 `api.tasks.daily()` — 唯一正确连接的组件
- **TaskManager**: useEffect (line 211-214) **不调用 API**，仅 `setLoading(false)`
- **TaskCalendar**: 完全用随机生成的假数据
- **tasks.astro**: 统计数据全部硬编码

### (b) Interactive 特性
- **TaskTracker**: 完全交互（Complete/Skip 按钮调用 API）
- **TaskManager**: 有过滤/分组 UI，但 Complete/Skip 按钮**不调用 API**
- **TaskCalendar**: 可选日期但数据是假的
- **tasks/detail.astro**: Done/Skip 按钮仅弹 toast，**不调用 API**

---

## 2. 数据库更新能力

| 数据 | 可否从后台更新 | 现状 |
|------|---------------|------|
| 任务列表 | 后端 `GET /daily` 已存在 | TaskTracker 已接入；TaskManager 未接入 |
| 任务统计 | 后端 `GET /daily/stats` 已存在 | **未调用** |
| 待办任务 | 后端 `GET /daily/upcoming` 已存在 | **未调用** |
| 完成/跳过 | 后端 `PATCH /daily/:id/complete\|skip` | TaskTracker 已接入；其余未接入 |
| 手动创建 | 后端 `POST /daily` 已存在 | **无创建 UI** |
| 生成任务 | 后端 `POST /daily/generate` 已存在 | **无触发 UI** |

---

## 3. 前后端 Gap

### Frontend → Backend Gaps
| 前端需求 | 后端端点 | 状态 |
|----------|---------|------|
| TaskTracker 任务列表 | `GET /daily` | **已连接** |
| TaskTracker Complete/Skip | `PATCH /daily/:id/complete\|skip` | **已连接** |
| TaskManager 任务列表 | `GET /daily` | **未连接 — useEffect 空** |
| 任务统计卡片 | `GET /daily/stats` | **未连接 — 硬编码零值** |
| Upcoming 任务 | `GET /daily/upcoming` | **未连接** |
| 任务详情页 | `GET /daily/:id` | **未连接 — 硬编码占位符** |
| 手动创建任务 | `POST /daily` | **无 UI** |
| 生成任务 | `POST /daily/generate` | **无 UI（仅 Chat intent）** |

### Backend → Frontend Gaps
| 后端端点 | 实现状态 | 前端消费 | 状态 |
|----------|---------|---------|------|
| `GET /daily/stats` | 完整 (routes.ts:136) | 无 | **闲置** |
| `GET /daily/upcoming` | 完整 (routes.ts:117) | 无 | **闲置** |
| `POST /daily/generate` | 完整 (routes.ts:170) | 无直接 UI | **仅通过 Chat** |
| `POST /daily` | 完整 (routes.ts:185) | 无创建表单 | **闲置** |

---

## 行动项

| # | 优先级 | 行动 | 预计影响 |
|---|--------|------|---------|
| 1 | HIGH | TaskManager.tsx useEffect 接入 `api.tasks.daily()` | 显示真实任务数据 |
| 2 | HIGH | tasks.astro 统计卡片调用 `GET /daily/stats` | 显示真实计数 |
| 3 | HIGH | tasks/detail.astro 改为从 `GET /daily/:id` 获取数据 | 任务详情真实化 |
| 4 | MEDIUM | TaskCalendar 改为从 `GET /daily/upcoming` 获取数据 | 日历显示真实数据 |
| 5 | MEDIUM | TaskManager Complete/Skip 接入 API | 操作持久化 |
| 6 | LOW | 增加手动创建任务 UI | 消费 `POST /daily` |
