# IntelliInvestment v3 — Allocation Spec Index

> 本文档是所有架构分配视图（Allocation Views）的索引。
> 分配视图定义模块到基础设施、代码包和团队的映射关系。

### 关联文档

| 文档 | 路径 |
|------|------|
| ADR-001 Deployment Topology | [ADR-001](../adr/ADR-001-deployment-topology.md) |
| Module Spec Index | [MODULE_SPEC_INDEX.md](../modules/MODULE_SPEC_INDEX.md) |
| Project Charter | [PROJECT_CHARTER_v3.md](../project/PROJECT_CHARTER_v3.md) |
| CC-01 System Context | [cc-system-context.md](../cc/cc-system-context.md) |

---

## 1. 分配文档清单

| # | 文档名 | 内容 | 状态 |
|---|--------|------|------|
| ALLOC-01 | alloc-deployment.md | 模块→基础设施部署映射 | 已写 |
| ALLOC-02 | alloc-implementation.md | 模块→代码包实现映射 | 已写 |
| ALLOC-03 | alloc-work-assignment.md | 模块→团队角色/阶段工作分配 | 已写 |

---

## 2. 三类分配视图摘要

### 2.1 Deployment Allocation（ALLOC-01）

回答：**模块部署在哪里？**

| 层级 | 基础设施 | 承载模块 |
|------|---------|---------|
| CDN + Edge | Cloudflare Pages + Workers | M-01 Web (SSG/SSR) |
| Runtime | Cloudflare Containers (Fastify) | M-02~M-16 全部后端模块 + Chat Bridge + Execution |
| Database | Neon PostgreSQL (prod) / SQLite (dev) | 全部模块持久化（~40 表） |
| External | AI Provider / Broker / Market / Messaging API | M-06, M-08, M-09 |

> 更新于 2026-03-25：新增 M-12~M-16，共 18 个运行时模块。

### 2.2 Implementation Allocation（ALLOC-02）

回答：**模块对应哪些代码？**

| 代码区域 | 路径 | 模块 |
|---------|------|------|
| Web App | `apps/web/` | M-01 |
| API Modules (Core) | `apps/api/src/modules/{name}/` | M-02~M-07, M-09~M-11 |
| API Modules (Extended) | `apps/api/src/modules/{name}/` | M-12 Admin, M-13 Conversation, M-14 Notification, M-15 Eval, M-16 Health |
| API Modules (Bridge) | `apps/api/src/modules/chat/` | M-08 AI 集成入口 (Chat Bridge) |
| API Modules (Split) | `apps/api/src/modules/execution/` | M-05 Execution（与 portfolio 分离） |
| AI Package | `packages/ai/` | M-08 核心 lib |
| Connectors | `packages/connectors/` | M-09 |
| Domain | `packages/domain/` | 共享（全部后端模块） |
| Contracts | `packages/contracts/` | 共享（全部模块） |
| Config | `packages/config/` | 共享（环境变量 + 业务常量 + SSOT 枚举） |
| Streaming | `packages/streaming/` | 共享（EventBus + StreamBus） |

### 2.3 Work Assignment Allocation（ALLOC-03）

回答：**模块由谁在何时交付？**

| Phase | 模块 | Owner |
|-------|------|-------|
| M1 | Identity, Strategy, Task, AI Orch | Backend Lead + AI Lead |
| M2 | Portfolio, Reporting, Web, Execution | Backend Lead + Frontend Lead |
| M3 | Market Intelligence | Data Lead |
| M4 | Community | Backend Lead |
| M5 | Connector Hub | Backend Lead |
| 全程 | Audit & Ops, Health | Backend Lead |
| v0.2 | Admin, Conversation, Notification | Backend Lead |
| 计划中 | Eval (CI 集成) | AI Lead |
