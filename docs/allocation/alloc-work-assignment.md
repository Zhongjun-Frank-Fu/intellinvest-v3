# ALLOC-03: Work Assignment Allocation — 工作分配视图

> **关联文档**: [MODULE_SPEC_INDEX §1/§6](../modules/MODULE_SPEC_INDEX.md) · [PROJECT_CHARTER](../project/PROJECT_CHARTER_v3.md) · [CC_SPEC_INDEX §7](../cc/CC_SPEC_INDEX.md) · [ALLOCATION_SPEC_INDEX](ALLOCATION_SPEC_INDEX.md)

> 本文档定义 IntelliInvestment v3 各模块到团队角色和开发阶段的工作分配。权威模块 Owner 和 Phase 见 MODULE_SPEC_INDEX §1/§6，本文档扩展至角色职责、阶段定义、交付依赖和协作点。

---

## 1. 角色定义

| 角色 | 职责范围 | 主要模块 |
|------|---------|---------|
| **Frontend Lead** | Web UI 框架、页面渲染、React Islands、UX 交互、前端状态管理 | M-01 |
| **Backend Lead** | API 设计与实现、业务逻辑、数据模型、模块间通信、数据库 schema | M-02, M-03, M-04, M-05, M-07, M-09, M-10, M-11 |
| **Data Lead** | 市场数据采集、数据管线、定时任务、外部数据源适配 | M-06 |
| **AI Lead** | AI Orchestrator、Provider Adapter、Prompt 工程、Schema 验证、评估体系 | M-08 |

**共同职责**：
- 所有角色共同维护 `packages/contracts/`（类型定义）
- Code Review 遵循模块 Owner 原则——跨模块 PR 需要两个 Owner 审查
- 架构文档更新由变更发起者负责

---

## 2. 模块 → 角色 → 阶段 三维映射

| 模块 | Owner | Phase | 前置依赖 | 关键交付物 |
|------|-------|-------|---------|-----------|
| M-02 Identity & Access | Backend Lead | M1 | — | Auth API (register/login/refresh), JWT 中间件, UserProfile CRUD |
| M-08 AI Orchestration | AI Lead | M1 | — | Provider Adapter (OpenAI+Anthropic), Prompt Registry, AIRun trace |
| M-03 Strategy | Backend Lead | M1 | M-02 (auth), M-08 (AI) | Strategy/Goal CRUD, AI 生成 StrategyVersion (SSE) |
| M-04 Tactic & Task | Backend Lead | M1 | M-03 (strategy), M-08 (AI) | Tactic/Task 生成, DailyTask 实例化, Cron 调度 |
| M-05 Portfolio & Execution | Backend Lead | M2 | M-02, M-09 (broker) | Portfolio CRUD, ExecutionIntent 审批流, Position 更新 |
| M-07 Reporting | Backend Lead | M2 | M-03, M-04, M-05, M-08 | 报告生成 (AI), ReportVersion 管理 |
| M-01 Web Experience | Frontend Lead | M2 | M-02 (auth API), M-03~04 (strategy/task API) | Astro Shell, 10 页面, React Islands |
| M-06 Market Intelligence | Data Lead | M3 | M-09 (data source adapter) | 市场快照采集, 新闻聚合, 情绪快照 |
| M-10 Community | Backend Lead | M4 | M-03, M-02 | 策略发布, 排名投影, 克隆机制 |
| M-09 Connector Hub | Backend Lead | M5 | M-02, M-05 | Broker Adapter (Alpaca), Messaging Adapter |
| M-11 Audit & Ops | Backend Lead | 全程 | — | AuditEvent 写入, DomainEvent 持久化, 可观测性 |
| M-12 Admin | Backend Lead | v0.2 | M-02 (auth), M-08 (prompts) | FeatureFlag CRUD, PromptVersion 管理, 灰度控制 |
| M-13 Conversation | Backend Lead | v0.2 | M-02 (auth), M-08 (chat) | 会话 CRUD, 消息分页, 归档/删除 |
| M-14 Notification | Backend Lead | v0.2 | M-02 (auth), M-11 (events) | 通知列表/标记已读, SSE 实时推送, 事件→通知桥接 |
| M-15 Eval | AI Lead | 计划中 | M-08 (AI), M-12 (prompts) | 评估数据集, Rubric 评分, CI 集成 (GitHub Actions) |
| M-16 Health | Backend Lead | 全程 | — | Liveness/readiness 探针 |
| Chat Bridge | AI Lead | M1 | M-08 (AI lib) | Goal/Strategy/Task/Portfolio/Report domain handlers, SSE streaming |
| Execution | Backend Lead | M2 | M-05a (portfolio) | ExecutionIntent 审批, OrderRequest 提交 |

---

## 3. 阶段定义与里程碑

### Phase M1 — 核心引擎

| 属性 | 定义 |
|------|------|
| **范围** | M-02 Identity + M-03 Strategy + M-04 Task + M-08 AI |
| **入口条件** | 架构文档完成，JSON Schema 注册表就绪 |
| **出口条件** | 用户可注册/登录；可通过 API 创建目标、生成策略、生成任务；AI 调用链路通 |
| **关键风险** | AI Provider 集成稳定性；Prompt 质量 |

### Phase M2 — 用户闭环

| 属性 | 定义 |
|------|------|
| **范围** | M-05 Portfolio + M-07 Reporting + M-01 Web |
| **入口条件** | M1 出口条件达成 |
| **出口条件** | 端到端用户流程可用（目标→策略→任务→执行→报告→UI 展示） |
| **关键风险** | 前后端接口对齐；Broker Paper Trading 集成 |

### Phase M3 — 数据层

| 属性 | 定义 |
|------|------|
| **范围** | M-06 Market Intelligence |
| **入口条件** | M-09 Connector 基础适配器就绪 |
| **出口条件** | 市场快照定时采集、新闻聚合、情绪分析可用 |
| **关键风险** | 外部数据源 API 稳定性和配额 |

### Phase M4 — 社区

| 属性 | 定义 |
|------|------|
| **范围** | M-10 Community |
| **入口条件** | M-03 Strategy + M-02 Identity 稳定 |
| **出口条件** | 策略发布、排名、克隆功能可用 |
| **关键风险** | 排名公平性；防刷机制 |

### Phase M5 — 外部连接

| 属性 | 定义 |
|------|------|
| **范围** | M-09 Connector Hub（完整功能） |
| **入口条件** | M-05 Portfolio 审批流稳定 |
| **出口条件** | Broker 实盘适配、消息通知（Email/WhatsApp）可用 |
| **关键风险** | Broker API 合规要求；OAuth2 授权流 |

### Phase v0.2 — 数据架构升级（Data Architecture v0.2）

| 属性 | 定义 |
|------|------|
| **范围** | M-12 Admin + M-13 Conversation + M-14 Notification + Layer A/B/E 扩展 |
| **入口条件** | M1+M2 核心模块稳定；五层数据模型定义完成 |
| **出口条件** | 控制面 API 可用（flags/prompts）；通知 SSE 可用；审计链路端到端；SSOT 枚举集中化 |
| **关键风险** | 前端 mock→API 迁移的回归风险；事件订阅者并发冲突 |
| **状态** | ✅ **已交付** (2026-03-25) |

---

## 4. 模块间交付依赖图

```
M-02 Identity ──────────────────────────────────────┐
      │                                              │
      ▼                                              │
M-08 AI Orch ─────┐                                  │
      │           │                                  │
      ▼           ▼                                  │
M-03 Strategy ──► M-04 Task                          │
      │              │                               │
      │              │                               │
      ▼              ▼                               ▼
M-10 Community   M-07 Reporting ◄──── M-05 Portfolio ◄── M-09 Connector
                      │                    │
                      ▼                    ▼
                 M-01 Web (消费全部 API)
                      │
                      ▼
                 M-06 Market (独立数据管线，M-09 适配器)

── M-11 Audit (全程，被所有模块写入) ──
```

**关键路径**：M-02 → M-08 → M-03 → M-04 → M-05 → M-07 → M-01

**可并行路径**：
- M-02 和 M-08 可并行（无互相依赖）
- M-06 在 M-09 基础适配器就绪后可独立进行
- M-10 在 M-03 稳定后可独立进行
- M-01 前端可在 M1 API 稳定后即开始，与 M2 后端并行

---

## 5. 跨角色协作点

| 协作点 | 涉及角色 | 协作内容 | 对齐时机 |
|--------|---------|---------|---------|
| API 合约对齐 | Frontend Lead ↔ Backend Lead | `packages/contracts/` 类型定义、API 请求/响应格式 | M2 开始前 |
| Prompt 集成 | AI Lead ↔ Backend Lead | PromptSpec 定义、AIRequest/AIResponse 类型、use_case 枚举 | M1 期间 |
| Broker 适配 | Backend Lead ↔ Data Lead | ConnectorAccount 模型、Broker Adapter 接口 | M3/M5 |
| UI 数据需求 | Frontend Lead ↔ All | Read Model / Projection 定义、分页约定、SSE 事件格式 | M2 期间 |
| Schema 治理 | All | JSON Schema 变更需更新 `JSON_SCHEMA_REGISTRY.md` + `packages/contracts/` | 全程 |
| Code Review | All | 跨模块 PR 需两个 Owner 审查；`packages/contracts/` 变更需全员通知 | 全程 |

---

## 6. 新模块引入流程

当需要新增 M-12+ 模块时，按以下流程执行：

### 6.1 准入条件

新增模块必须满足以下至少一条：
- 新业务域（不属于现有 M-01~M-11 的职责范围）
- 现有模块拆分（模块 canonical objects > 5 或职责过重）
- 外部集成新增（新 Provider 类型不适合放入 M-09 Connector Hub）

### 6.2 引入步骤

| 步骤 | 动作 | 产出 | 审查 |
|------|------|------|------|
| 1 | 撰写 Module Proposal（用途、Owned entities、依赖关系） | 提案文档 | Tech Lead 审查 |
| 2 | 确定 Owner 角色和 Phase | ALLOC-03 §2 新增行 | 团队对齐 |
| 3 | 创建 Module Spec（按 MODULE_SPEC_INDEX §4 模板） | `modules/module-{name}.md` | Module Owner |
| 4 | 更新 MODULE_SPEC_INDEX §1/§2/§6 | 清单、依赖矩阵、Phase | Tech Lead |
| 5 | 更新 ALLOC-02 §2（代码路径） | Implementation mapping | Module Owner |
| 6 | 更新 CC-18 §4（API 端点） | 新端点注册 | Module Owner + Frontend Lead |
| 7 | 注册 JSON Schema | `JSON_SCHEMA_REGISTRY.md` | Module Owner |
| 8 | 创建代码目录 `apps/api/modules/{name}/` | 代码骨架 | Module Owner |
| 9 | 更新 README.md 统计 + GOVERNANCE.md 变更日志 | 治理更新 | Module Owner |

### 6.3 命名规则

- 模块编号：`M-{NN}`（两位数字，从 M-12 开始递增）
- Spec 文件名：`module-{kebab-name}.md`
- 代码目录：`apps/api/modules/{kebab-name}/`
- 模块 Owner 必须在 §1 角色定义中已有的角色中指定
