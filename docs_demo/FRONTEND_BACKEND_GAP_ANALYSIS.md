# 前端-后端业务差异分析报告

> 最后更新: 2026-03-17
> 状态: v1.1 (代码审计修正)
> 对比范围: `docs_demo/` (前端实现) vs `docs/modules/` + `docs/cc/` (后端规范) + 实际代码审计
> 改进计划: [PROJECT_IMPROVEMENT_PLAN.md](../docs/PROJECT_IMPROVEMENT_PLAN.md)

---

## 0. 执行摘要

### 0.1 关键修正 (v1.1)

> ⚠️ **原始分析 (v1.0) 基于文档规范 (CC-18: 81 端点) 做对比。**
> **代码审计发现后端实际只实现了 23 个端点。前端 22 个 api-client 路由覆盖了已实现后端的 96%。**
> **真正的瓶颈是后端自身文档 vs 实现的差距 (28%)，而非前后端不对齐。**

| 维度 | 数值 |
|------|------|
| 后端文档定义端点 | 81 (CC-18) |
| 后端实际实现端点 | **23** |
| 前端 api-client 端点 | **22** |
| 前端↔已实现后端对齐率 | **96%** |
| 前端↔文档规范对齐率 | 27% |
| DB Schema 表数 | 20 (含未暴露路由的表) |

### 0.2 差异分类（对比文档规范）

| 类别 | 数量 | 严重度 |
|---|---|---|
| 🔴 API 路由缺失/不匹配 | 12 | Critical (多数因后端未实现) |
| 🟠 业务实体差异 | 8 | High |
| 🟡 交互流程差距 | 9 | Medium |
| 🔵 数据格式不一致 | 5 | Low |
| ✅ 已对齐 | 全部已实现端点 + Read Model 投影 | — |

---

## 1. API 路由差异（前端 api-client.ts vs 后端 CC-18 端点注册表）

### 1.1 前端调用但后端路径不同的端点

| 前端 api-client.ts 路由 | 后端 CC-18 定义路由 | 差异 | 优先级 |
|---|---|---|---|
| `POST /v3/identity/register` | `POST /api/v3/auth/register` | 路径前缀不同：`identity` vs `auth` | 🔴 P0 |
| `POST /v3/identity/login` | `POST /api/v3/auth/login` | 同上 | 🔴 P0 |
| `GET /v3/identity/me` | `GET /api/v3/users/me` | `identity/me` vs `users/me` | 🔴 P0 |
| `PATCH /v3/identity/me` | `PATCH /api/v3/users/me/profile` | 缺少 `/profile` 子路径 | 🔴 P0 |
| `POST /v3/strategies/{id}/activate` | `PATCH /api/v3/strategies/{id}/status` | POST vs PATCH，独立端点 vs 通用状态更新 | 🟠 P1 |
| `POST /v3/strategies/{id}/pause` | `PATCH /api/v3/strategies/{id}/status` | 同上 | 🟠 P1 |
| `POST /v3/tasks/daily/{id}/complete` | `PATCH /api/v3/tasks/daily/{id}/status` | 独立端点 vs 通用状态更新 body `{status:"completed"}` | 🟠 P1 |
| `POST /v3/tasks/daily/{id}/skip` | `PATCH /api/v3/tasks/daily/{id}/status` | 同上 body `{status:"skipped"}` | 🟠 P1 |
| `POST /v3/chat` | `POST /api/v3/chat/send` | 缺少 `/send` 子路径 | 🟠 P1 |
| `GET /v3/chat/stream` (URL only) | `POST /api/v3/ai/stream` | GET vs POST, `/chat/stream` vs `/ai/stream` | 🟠 P1 |

### 1.2 后端定义但前端未调用的端点（81 - 前端覆盖 ≈ 60+ 缺失）

| CC-18 端点 | 模块 | 前端状态 | 说明 |
|---|---|---|---|
| `POST /api/v3/auth/logout` | M-02 | ❌ 未调用 | 前端 Logout 仅清 localStorage |
| `POST /api/v3/auth/refresh` | M-02 | ❌ 未调用 | 无 refresh token 机制 |
| `POST /api/v3/auth/password/reset-request` | M-02 | ❌ 未调用 | 无密码重置流程 |
| `GET /api/v3/users/me/settings` | M-02 | ❌ 未调用 | Settings 页面使用 localStorage |
| `PATCH /api/v3/users/me/settings` | M-02 | ❌ 未调用 | 同上 |
| `POST /api/v3/users/me/export` | M-02 | ❌ 未调用 | GDPR 数据导出未实现 |
| `DELETE /api/v3/users/me` | M-02 | ❌ 未调用 | 删除账户仅 toast |
| `POST /api/v3/goals` | M-03 | ❌ 未调用 | 无 Goal 创建流程 |
| `GET /api/v3/goals` | M-03 | ❌ 未调用 | Dashboard 无 Goal 展示 |
| `POST /api/v3/goals/:id/strategy/generate` | M-03 | ❌ 未调用 | Generate Strategy 仅跳转 chat |
| `POST /api/v3/strategies/:id/revise` | M-03 | ❌ 未调用 | 无策略修订流程 |
| `POST /api/v3/strategies/import` | M-03 | ❌ 未调用 | 无策略导入 |
| `GET /api/v3/strategies/:id/versions` | M-03 | ❌ 未调用 | 策略详情页无版本历史 |
| `GET /api/v3/strategies/:id/tactics` | M-04 | ❌ 未调用 | 无 Tactic 展示 |
| `GET /api/v3/tasks/daily/history` | M-04 | ❌ 未调用 | 无历史任务查看 |
| `POST /api/v3/tasks/daily/:id/retry` | M-04 | ❌ 未调用 | 无失败任务重试 |
| `POST /api/v3/portfolios` | M-05 | ❌ 未调用 | 无组合创建 |
| `GET /api/v3/portfolios/:id/pnl` | M-05 | ❌ 未调用 | 盈亏数据使用 mock |
| `GET /api/v3/execution/pending` | M-05 | ❌ 未调用 | Conduct 页面使用 mock |
| `POST /api/v3/execution/:id/approve` | M-05 | ❌ 未调用 | Approve 按钮仅 toast |
| `POST /api/v3/execution/:id/reject` | M-05 | ❌ 未调用 | Reject 按钮仅 toast |
| `GET /api/v3/execution/history` | M-05 | ❌ 未调用 | Activity 页面使用 mock |
| `GET /api/v3/market/*` (6 端点) | M-06 | ❌ 全未调用 | Market 页面纯 mock |
| `POST /api/v3/reports/generate` | M-07 | ❌ 未调用 | Generate Report 仅 toast |
| `GET /api/v3/reports` | M-07 | ❌ 未调用 | Reports 列表使用 mock |
| `GET /api/v3/ai/usage` | M-08 | ❌ 未调用 | 无 Token 使用量展示 |
| `GET /api/v3/connectors` | M-09 | ❌ 未调用 | Connections 使用 mock |
| `POST /api/v3/connectors/register` | M-09 | ❌ 未调用 | Connect 按钮仅 toast |
| `GET /api/v3/community/strategies` | M-10 | ❌ 未调用 | Community 使用 mock |
| `POST /api/v3/community/publish` | M-10 | ❌ 未调用 | New Post 仅前端 |
| `GET /api/v3/chat/sessions` | BFF | ❌ 未调用 | Chat 会话列表使用 mock |

### 1.3 前端调用但后端无定义的端点

| 前端路由 | 说明 |
|---|---|
| `POST /v3/strategies` (create) | CC-18 无独立 create 端点（通过 Goal → generate 链路） |
| `POST /v3/strategies/generate` | CC-18 定义为 `POST /api/v3/goals/:goal_id/strategy/generate` |

---

## 2. 业务实体差异

### 2.1 Goal 实体

| 维度 | 后端规范 (M-03 + CC-06) | 前端实现 | 差距 |
|---|---|---|---|
| 存在性 | ✅ UserGoal 是策略的前置条件 | ⚠️ mockGoals 存在但无 UI 展示 | 前端跳过 Goal 直接展示 Strategy |
| 生命周期 | active → abandoned / achieved | 无状态管理 | Goal 状态机未实现 |
| 创建流程 | Goal → Strategy → Tactic → Task 链式生成 | 仅 Strategy 展示 | 断裂的 4 阶段流程 |

### 2.2 Tactic 实体

| 维度 | 后端规范 (M-04) | 前端实现 | 差距 |
|---|---|---|---|
| 存在性 | ✅ Strategy → Tactic → Task 三层结构 | ❌ 前端无 Tactic 概念 | 完全缺失 |
| 展示 | Tactic 应在 Strategy 详情页展示 | Strategy 详情页仅展示卡片 | 用户看不到战术层 |

### 2.3 Strategy 状态机

| 状态 | 后端定义 | 前端展示 | 差距 |
|---|---|---|---|
| `draft` | ✅ 初始状态 | ✅ 灰色徽章 | 对齐 |
| `active` | ✅ 激活（可生成任务） | ✅ 绿色徽章 | 对齐 |
| `paused` | ✅ 暂停（任务停止） | ✅ 橙色徽章 | 对齐 |
| `archived` | ✅ 归档（软删除） | ⚠️ 红色徽章但标记为 "archived" | 对齐但无归档操作按钮 |
| `generating` | ✅ AI 生成中（CC-06 §2） | ❌ 无展示 | 缺少生成中状态 UI |

### 2.4 DailyTask 状态机

| 状态 | 后端定义 (CC-06 §6) | 前端实现 (TaskTracker) | 差距 |
|---|---|---|---|
| `pending` | ✅ | ✅ | 对齐 |
| `in_progress` | ✅ | ❌ 无此状态 | 前端直接跳 pending → completed |
| `completed` | ✅ | ✅ (Done 按钮) | 对齐 |
| `skipped` | ✅ | ✅ (Skip 按钮) | 对齐 |
| `deferred` | ✅ (延后到次日) | ❌ 无此操作 | 缺少 Defer 功能 |
| `failed` | ✅ (交易执行失败) | ❌ 无此状态 | 缺少失败态展示 |
| `awaiting_approval` | ✅ (CC-08 §12.2) | ❌ 无此状态 | 缺少审批等待态 |

### 2.5 ExecutionIntent 实体

| 维度 | 后端规范 (CC-08) | 前端实现 (Conduct 页面) | 差距 |
|---|---|---|---|
| 数据源 | API `/execution/pending` | mockExecutionIntents | 纯 mock |
| 审批流程 | 5 阶段（Propose → Review → Policy → Submit → Result） | 单步 Approve/Reject + toast | 仅展示，无真实流程 |
| Policy Check | 风险/预算/合规三重校验 | 无 | 缺失 |
| 过期机制 | 24h 自动过期 | 无 | 缺失 |

### 2.6 Chat Session 实体

| 维度 | 后端规范 (CC-18 §4.10) | 前端实现 | 差距 |
|---|---|---|---|
| 会话列表 | `GET /chat/sessions` | 侧边栏硬编码 mock 会话列表 | 纯 mock |
| 消息历史 | `GET /chat/sessions/:id/messages` | 无持久化，页面刷新丢失 | 无 |
| 发送消息 | `POST /chat/send` → SSE 流式返回 | inline script 拼接 mock HTML 模板 | 完全不同的实现 |
| 意图路由 | CC-11 D1-D5 域路由 | 关键词匹配 → 模板选择 | 前端模拟后端 AI 行为 |

### 2.7 UserSettings 实体

| 维度 | 后端规范 (CC-18 §4.1) | 前端实现 (Settings 页面) | 差距 |
|---|---|---|---|
| 存储 | `GET/PATCH /users/me/settings` → 数据库 | localStorage + 自定义下拉 | 无服务端持久化 |
| 字段 | notification_preferences, memory_enabled, emotion_hints_enabled, theme, language | risk, horizon, approval, order, language, theme + 多个 toggle | 字段不完全对应 |
| 连接管理 | `GET/POST/DELETE /connectors` | mock IB/Alpaca 状态 | 无真实连接管理 |

### 2.8 Report 实体

| 维度 | 后端规范 (M-07 + CC-18 §4.6) | 前端实现 (Reports 页面) | 差距 |
|---|---|---|---|
| 生成 | `POST /reports/generate` → 异步 Job | Generate Report → toast "Coming soon" | 无真实生成 |
| 查看 | `GET /reports/:id` → AI 生成的报告内容 | 静态 mock 报告列表 | 纯 mock |
| 导出 | PDF / CSV / JSON | Export 按钮 → toast | 无真实导出 |

---

## 3. 交互流程差距

### 3.1 认证流程

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| JWT access_token (15min) + refresh_token (httpOnly cookie) | `localStorage['intellinvest_token']` 无过期 | Token 存储方式和刷新机制 |
| 注册 → 邮箱验证 → Onboarding | 无注册/登录页面 | 完全缺失 |
| 密码重置流程 | 无 | 完全缺失 |
| 会话撤销 | Settings "Revoke Session" → toast | 无真实 API |

### 3.2 Onboarding 流程 (CC-06 §2.6)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| 6 步引导（Profile → Risk → Goal → Strategy → 自动激活） | 无 | 完全缺失 |
| 首策略自动激活 + 链式生成 | 无 | 完全缺失 |

### 3.3 Strategy → Task 链式生成 (CC-06)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| Goal → Strategy → Tactic → Task → DailyTask 5 阶段 | Strategy 列表 + Task 列表（无因果关系） | 前端展示的 Task 与 Strategy 无关联 |
| 多步进度 UI："正在生成战术方案…" → "正在生成任务 (1/3)…" | 无生成进度展示 | 缺失 |
| 冲突检测（方向/重复/预算） | 无 | 缺失 |

### 3.4 交易执行审批 (CC-08)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| Human-in-the-Loop 强制审批 | Approve/Reject → toast | 无真实审批 |
| Policy Check（风险/预算/合规） | 无 | 缺失 |
| 订单提交到 Broker | 无 | 缺失 |
| 结果追踪（filled/partial/failed） | 无 | 缺失 |
| 内联审批（Task → Approve 无缝过渡） | 无 | 缺失 |
| Deep Link `/dashboard?approve={id}` | 无 | 缺失 |

### 3.5 Chat AI 流式响应 (ADR-007 + CC-18 §4.10)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| SSE (Server-Sent Events) 流式输出 | inline script 直接插入 mock HTML | 完全不同的技术方案 |
| `stream_start → chunk → section → stream_end` 事件协议 | 无 SSE 处理 | 缺失 |
| ChatAction 结构化操作按钮 | 20 个 HTML 模板（K线/OHLC 等）| 前端模拟，非真实 AI |
| 情绪检测 (CC-15) + 风险评估 (CC-12) | 无 | 缺失 |

### 3.6 社区交互 (M-10)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| 策略发布/评分/克隆/举报 | Like/Reply/Bookmark 按钮 → toggle 状态 | 前端是社交帖子，后端是策略社区 |
| ML 个性化排序 (CC-16) | Trending/Latest/Following tab | Tab 切换仅 CSS |
| 策略克隆 → 导入到个人 Workspace | 无 | 缺失 |

### 3.7 GDPR 合规 (CC-18 §4.1)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| `POST /users/me/export` 数据可携带权 | Settings "Export" → toast | 无真实导出 |
| `DELETE /users/me` 30 天冷静期 | Settings "Delete Account" → confirm modal → toast | 无真实删除 |
| 导出格式 JSON/CSV | 无 | 缺失 |

### 3.8 市场数据 (M-06)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| `GET /market/snapshot` 实时市场快照 | 静态 mock 数据 | 纯 mock |
| `GET /market/assets/:symbol/history` OHLCV 数据 | Chat 模板渲染的假图表 | 前端伪造图表 |
| `GET /market/news` 新闻列表 | Market 页面硬编码新闻 | 纯 mock |
| `GET /market/sentiment` 情绪快照 | 无 | 缺失 |

### 3.9 通知系统 (CC-14 + CC-03 §10)

| 后端规范 | 前端现状 | 差距 |
|---|---|---|
| 事件驱动通知（审批/报告/任务/交易） | DemoV1Layout 硬编码 5 条 mock 通知 | 纯 mock |
| In-app + Browser Push + Email 多渠道 | 仅 In-app 面板 | 单渠道 |
| Deep Link 跳转 | 通知无链接 | 缺失 |

---

## 4. 数据格式不一致

### 4.1 API 信封格式

| 维度 | 后端规范 (CC-04/CC-18) | 前端 api-client.ts | 一致性 |
|---|---|---|---|
| 信封结构 | `{ success, data, meta: { trace_id, timestamp, pagination } }` | `{ success, data, meta: { trace_id, timestamp, pagination? } }` | ✅ 基本一致 |
| 分页参数 | `page` + `page_size` | `page` + `pageSize` (camelCase) | ⚠️ 命名不一致 |
| 错误码 | `E1001`, `E2002`, etc. | 仅 `ApiError(status, code, message)` | ✅ 结构对齐 |

### 4.2 字段命名约定

| 后端约定 | 前端使用 | 差距 |
|---|---|---|
| `snake_case` (API response) | 混合使用 camelCase 和 snake_case | api-client 未做自动转换 |
| `user_id` | `userId` (mock-data) | ⚠️ mock 数据 camelCase，API 返回 snake_case |

### 4.3 Token 存储

| 后端规范 (M-01 §3) | 前端实现 | 差距 |
|---|---|---|
| **不**存 localStorage（M-01 Non-Responsibilities）| `localStorage['intellinvest_token']` | 🔴 直接违反 M-01 规范 |
| httpOnly cookie | 无 cookie 处理 | 安全降级 |

---

## 5. 前端-后端对齐度评分

| 业务域 | 后端端点数 | 前端覆盖数 | 覆盖率 | 实际可用 |
|---|---|---|---|---|
| M-02 Identity & Auth | 14 | 4 (register/login/me/updateProfile) | 29% | ❌ 仅 mock |
| M-03 Strategy (含 Goals) | 11 | 8 (goals×2 + strategies×6 含 activate/pause) | 73% | ⚠️ demo=true |
| M-04 Task | 9 | 4 (daily list/get/complete/skip) | 44% | ⚠️ demo=true |
| M-05 Portfolio & Execution | 11 | 4 (list/get/positions/sync) | 36% | ⚠️ demo=true |
| M-06 Market | 6 | 0 | 0% | ❌ 纯 mock |
| M-07 Reporting | 5 | 0 | 0% | ❌ 纯 mock |
| M-08 AI | 2 | 0 | 0% | ❌ 无展示 |
| M-09 Connector | 6 | 0 | 0% | ❌ 纯 mock |
| M-10 Community | 7 | 0 | 0% | ❌ 纯 mock |
| Chat & Streaming | 4 | 2 (send/streamUrl) | 50% | ⚠️ demo 模板 |
| **总计** | **81** | **22** | **27%** | — |

---

## 6. 合并建议（docs_demo → docs 正式结构）

### 6.1 文档合并映射

| docs_demo 文件 | 合并目标 | 操作 |
|---|---|---|
| `MODULE_SPEC.md` | `docs/modules/module-web-experience.md` §6.2+ | 追加前端模块清单作为实现附录 |
| `CC_SPEC.md` | 新建 `docs/cc/cc-frontend-component-contracts.md` (CC-19) | 注册为正式 CC 文档 |
| `TECH_SPEC.md` | `docs/TECH_SPEC_v3.md` 新增 §前端 | 或独立为 `docs/TECH_SPEC_FRONTEND.md` |
| `overview.md` | 保留在 `docs_demo/` | 作为 Demo 特有参考 |
| `components.md` | 保留在 `docs_demo/` | 作为 Demo 特有参考 |
| `pages-main.md` | 保留在 `docs_demo/` | 作为 Demo 特有参考 |
| `pages-chat.md` | 保留在 `docs_demo/` | 作为 Demo 特有参考 |
| `patterns.md` | 保留在 `docs_demo/` | 作为 Demo 特有参考 |

### 6.2 正式文档交叉引用更新

| 文件 | 需添加的引用 |
|---|---|
| `docs/modules/MODULE_SPEC_INDEX.md` | M-01 行添加 `docs_demo/MODULE_SPEC.md` 链接 |
| `docs/cc/CC_SPEC_INDEX.md` | 添加 CC-19 行 |
| `docs/modules/module-web-experience.md` | 添加 `docs_demo/` 交叉引用 |

### 6.3 优先修复项（API 对齐）

| 优先级 | 修复项 | 工作量 |
|---|---|---|
| P0 | api-client.ts 路由路径对齐 CC-18 | 0.5h |
| P0 | Token 存储改为 httpOnly cookie (或记录为已知 demo 限制) | 1h |
| P1 | Strategy activate/pause 改用 PATCH status 模式 | 0.5h |
| P1 | Task complete/skip 改用 PATCH status 模式 | 0.5h |
| P1 | Chat send 路径对齐 | 0.5h |
| P2 | 添加 Goal CRUD 调用 | 2h |
| P2 | 添加 Tactic 展示层 | 3h |
| P3 | DailyTask 添加 deferred/in_progress/failed 状态 | 2h |
| P3 | 添加 SSE 流式处理替代 mock 模板 | 4h |

---

## 7. 结论

DemoV1.1 前端是一个 **UI 验证原型**，其核心价值在于验证 **页面布局、交互模式、设计语言** 是否符合产品愿景。当前实现与后端规范的 **业务逻辑对齐度约 27%**（22/81 端点），这在 Demo 阶段是正常的。

**关键发现**:
1. **API 路径命名需统一** — `identity` vs `auth` vs `users`，独立动作端点 vs 通用 PATCH status
2. **Goal/Tactic 实体缺失** — 前端跳过了完整的 Goal → Strategy → Tactic → Task 链路
3. **交易审批是 mock** — CC-08 定义的 Human-in-the-Loop 5 阶段流程在前端仅为 Approve + toast
4. **Chat 实现根本不同** — 后端 SSE 流式 + AI 意图路由 vs 前端关键词匹配 + HTML 模板
5. **Token 存储违反规范** — M-01 明确要求不存 localStorage，但前端在用

**建议**:
- **保留 docs_demo/** 作为 Demo 阶段的 UI 骨架文档
- **创建 CC-19** 正式注册前端组件契约
- **api-client.ts 路由对齐** 作为 Phase 2 (API 集成) 的第一步
- **Goal/Tactic 层补全** 作为正式开发的核心任务
