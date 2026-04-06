# IntelliInvestment v3 — Module Spec Index

> 本文档是所有模块规格说明的索引。每个模块有独立的 spec 文件，遵循统一模板。

### 关联文档

| 文档 | 路径 |
|------|------|
| Project Charter §12 | [PROJECT_CHARTER_v3.md](../project/PROJECT_CHARTER_v3.md) |
| GLOSSARY | [GLOSSARY.md](../GLOSSARY.md) |
| SSOT Matrix | [SSOT_MATRIX.md](../project/SSOT_MATRIX.md) |
| CC Spec Index | [CC_SPEC_INDEX.md](../cc/CC_SPEC_INDEX.md) |
| Alignment Analysis | [MODULE_CC_ALIGNMENT_ANALYSIS.md](../quality/MODULE_CC_ALIGNMENT_ANALYSIS.md) |

---

## 1. 模块清单

| #     | 模块名                    | Spec 文件                              | Owner        | 状态   |
| ----- | ------------------------- | -------------------------------------- | ------------ | ------ |
| M-01  | Web Experience (Core)     | module-web-experience.md               | Frontend Lead | 已写   |
| M-01b | ↳ Chat System Spec        | module-web-experience-chat-spec.md     | AI Lead       | 拆分   |
| M-01c | ↳ UI Patterns Library     | module-web-experience-ui-patterns.md   | Frontend Lead | 拆分   |
| M-01d | ↳ Pages & Feature Specs   | module-web-experience-pages-features.md | Frontend Lead | 拆分   |
| M-01e | ↳ Notifications & Onboarding | module-web-experience-notifications.md | Frontend Lead | 拆分   |
|       | ↳ DemoV1.1 前端实现       | [MODULE_SPEC](../../docs_demo/MODULE_SPEC.md) · [CC_SPEC](../../docs_demo/CC_SPEC.md) · [TECH_SPEC](../../docs_demo/TECH_SPEC.md) | Frontend Lead | 已写   |
| M-02  | Identity & Access         | module-identity-access.md              | Backend Lead  | 已写   |
| M-03  | Strategy                  | module-strategy.md                     | Backend Lead  | 已写   |
| M-04  | Tactic & Task             | module-tactic-task.md                  | Backend Lead  | 已写   |
| M-05  | Portfolio & Execution     | module-portfolio-execution.md          | Backend Lead  | 已写   |
| M-06  | Market Intelligence       | module-market-intelligence.md          | Data Lead     | 已写   |
| M-07  | Reporting                 | module-reporting.md                    | Backend Lead  | 已写   |
| M-08  | AI Orchestration          | module-ai-orchestration.md             | AI Lead       | 已写   |
| M-09  | Connector Hub             | module-connector-hub.md                | Backend Lead  | 已写   |
| M-10  | Community                 | module-community.md                    | Backend Lead  | 已写   |
| M-11  | Audit & Ops               | module-audit-ops.md                    | Backend Lead  | 已写   |
|       | ↳ Chat→Strategy Bridge    | module-chat-strategy-bridge.md         | AI Lead       | 已写   |
| M-12  | Admin / Control Plane     | module-admin.md                        | Backend Lead  | 已写   |
| M-13  | Conversation              | module-conversation.md                 | Backend Lead  | 已写   |
| M-14  | Notification              | module-notification.md                 | Backend Lead  | 已写   |
| M-15  | Eval                      | module-eval.md                         | AI Lead       | 已写   |
| M-16  | Health                    | module-health.md                       | Backend Lead  | 已写   |

---

## 2. 模块依赖矩阵

```
                  读取方向 →
写入方 ↓     Web  IdAcc  Strat  Task  Port  Mkt   Rpt   AI    Conn  Comm  Audit  Conv  Notif  Admin
──────────────────────────────────────────────────────────────────────────────────────────────────────
Web           -     R      R      R     R     R     R     -     -     R     -     R      R      -
IdAcc         -     -      -      -     -     -     -     -     -     -     W     -      -      -
Strategy      -     R      -      -     R     R     -     R     -     -     W     -      -      -
Task          -     R      R      -     R     R     -     R     -     -     W     -      W      -
Portfolio     -     R      R      -     -     R     -     -     R     -     W     -      -      -
Market        -     -      -      -     -     -     -     R     R     -     W     -      -      -
Reporting     -     R      R      R     R     R     -     R     -     -     W     -      -      -
Chat/AI       -     R      R!     R!    R!    R!    R!    R     -     R     W     R!     W!     -
Connector     -     R      -      -     -     -     -     -     -     -     W     -      -      -
Community     -     R      R      -     -     -     R     -     -     -     W     -      -      -
Audit         -     -      -      -     -     -     -     -     -     -     -     -      -      -
Conv          -     R      -      -     -     -     -     -     -     -     W     -      -      -
Notif         -     R      -      -     -     -     -     -     -     -     W     -      -      -
Admin         -     -      -      -     -     -     -     -     -     -     W     -      -      -

R = 读取（通过 public contract 接口）
R! = 读取（直接 repo 访问，绕过 public contract — 已知技术债务，见 CC-25）
W = 写入审计事件
W! = 写入（直接 repo 调用，非审计 — 已知技术债务，见 CC-25）
E = 事件消费（订阅 domain event）
J = Shared DB JOIN（过渡方案，见 M-07 §12.1）
- = 无直接依赖
```

**依赖类型说明（MOD-016）**：

| 类型 | 符号 | 通信方式 | 耦合度 | 说明 |
|------|------|---------|--------|------|
| 同步查询 | R | 函数调用（进程内）/ HTTP（拆分后） | 中 | 消费方依赖提供方的 query 接口 |
| 事件消费 | E | EventEmitter（进程内）/ Queue（拆分后） | 低 | 消费方订阅事件，不直接调用提供方 |
| 审计写入 | W | fire-and-forget | 极低 | 所有模块单向写入 M-11 |
| Shared DB JOIN | J | SQL JOIN | 高 | **过渡方案**，目标迁移为 R 或 E |

**关键规则：**
- 所有模块只能通过**公开 contract** 读取其他模块的数据
- 所有模块向 Audit Module **写入**审计事件
- Web Experience 是纯消费方，不拥有任何 canonical data
- AI Orchestration 是纯工具模块，被其他业务模块调用
- 模块间依赖必须形成 **DAG**（有向无环图）——当前 M-07↔M-10 的 J 依赖是已知违规，通过 M-07 §12.1 的过渡方案管理

---

## 3. 模块与 Package 映射

| 模块                    | 代码位置                               |
| ----------------------- | -------------------------------------- |
| Web Experience          | apps/web/                              |
| Identity & Access       | apps/api/modules/identity/             |
| Strategy                | apps/api/modules/strategy/ + packages/domain/ |
| Tactic & Task           | apps/api/modules/task/ + packages/domain/ |
| Portfolio               | apps/api/modules/portfolio/ + packages/domain/ |
| Execution               | apps/api/modules/execution/ + packages/domain/ |
| Market Intelligence     | apps/api/modules/market/ + packages/domain/ |
| Reporting               | apps/api/modules/report/ + packages/domain/ |
| AI Orchestration        | packages/ai/ + apps/api/modules/chat/ (integration entry) |
| Connector Hub           | packages/connectors/ + apps/api/modules/connector/ |
| Community               | apps/api/modules/community/ + packages/domain/ |
| Audit & Ops             | apps/api/modules/audit/ + packages/domain/ |
| Admin / Control Plane   | apps/api/modules/admin/                |
| Conversation            | apps/api/modules/conversation/         |
| Notification            | apps/api/modules/notification/         |
| Eval                    | apps/api/modules/eval/                 |
| Health                  | apps/api/modules/health/               |

---

## 4. 模块 Spec 统一模板

每个模块 spec 文件必须遵循以下结构：

```markdown
# Module: {ModuleName}

## 1. Purpose
> 一句话描述模块存在的理由。

## 2. Responsibilities
- 列出模块负责的具体事项

## 3. Non-Responsibilities
- 明确列出模块不负责的事项（防止职责蔓延）

## 4. Owned Canonical Objects
| Entity | 描述 | Schema |
| ------ | ---- | ------ |
| ...    | ...  | $ref   |

## 5. Read Models / Projections
| Projection | 数据来源 | 消费方 |
| ---------- | -------- | ------ |
| ...        | ...      | ...    |

## 6. Public Contracts
### 6.1 Commands (写操作)
| Command | Input Schema | Output Schema | 前置条件 |
| ------- | ------------ | ------------- | -------- |
| ...     | ...          | ...           | ...      |

### 6.2 Queries (读操作)
| Query | Input | Output Schema | 缓存策略 |
| ----- | ----- | ------------- | -------- |
| ...   | ...   | ...           | ...      |

### 6.3 Events (发出的事件)
| Event | Payload Schema | 触发条件 |
| ----- | -------------- | -------- |
| ...   | ...            | ...      |

## 7. Inbound Dependencies
| 依赖模块 | 依赖内容 | 通信方式 |
| -------- | -------- | -------- |
| ...      | ...      | ...      |

## 8. Outbound Dependencies
| 目标模块 | 提供内容 | 通信方式 |
| -------- | -------- | -------- |
| ...      | ...      | ...      |

## 9. State Machine
> 描述核心实体的状态转换（如 Task 的 pending → active → completed → archived）

## 10. Error Modes
| 错误场景 | 错误码 | 处理策略 |
| -------- | ------ | -------- |
| ...      | ...    | ...      |

## 11. Quality Constraints
- 性能要求
- 可用性要求
- 安全要求

## 12. Open Questions
- [ ] 待决定的事项
```

---

## 5. 模块摘要

### M-01: Web Experience

- **Purpose**: 提供用户界面框架，渲染页面，管理 UI 状态
- **Key**: Astro shell + React islands；不拥有任何 canonical data
- **Pages**: Landing, Education, Dashboard, Chat, Strategy Workspace, Task Tracker, Portfolio, Reports, Community, Settings

### M-02: Identity & Access

- **Purpose**: 管理用户身份、认证、授权、会话
- **Owns**: User, UserProfile
- **Key**: JWT 认证；用户隔离；会话边界

### M-03: Strategy

- **Purpose**: 管理用户目标到投资策略的完整生命周期
- **Owns**: Strategy, StrategyVersion, UserGoal
- **Key**: 每次修改创建新 StrategyVersion；策略不可变（只能创建新版本）

### M-04: Tactic & Task

- **Purpose**: 将策略拆分为可操作的战术和任务，管理每日执行
- **Owns**: Tactic, Task, DailyTask, TaskExecutionLog
- **Key**: AI 生成 + 用户修改；冲突检测；日程实例化

### M-05: Portfolio & Execution

- **Purpose**: 管理用户持仓（Portfolio Module）与交易意图审批执行（Execution Module）
- **Owns**: Portfolio, Position, ExecutionIntent, OrderRequest, OrderResult
- **Key**: Human-in-the-loop 审批；Broker 适配
- **实现说明**: 代码层面已拆分为两个独立模块 `modules/portfolio/`（14 端点）和 `modules/execution/`（7 端点），共享 M-05 spec

### M-06: Market Intelligence

- **Purpose**: 采集与处理市场数据、新闻、情绪信号
- **Owns**: MarketSnapshot, NewsItem, SentimentSnapshot
- **Key**: 定时拉取；market state estimation（不做点位预测）

### M-07: Reporting

- **Purpose**: 生成结构化报告与策略调优建议
- **Owns**: Report, ReportVersion
- **Key**: 基于 Portfolio + Task + Market + AIRun 生成；可追溯输入

### M-08: AI Orchestration

- **Purpose**: 提供统一的 AI 调用平台能力
- **Owns**: PromptSpec, AIRun
- **Key**: Provider abstraction；prompt registry；schema enforcement；trace
- **实现说明**: 核心 lib 在 `packages/ai/`，AI 集成入口在 `modules/chat/`（25 端点，含 goal/strategy/task/portfolio/report 领域 handler）。Chat 模块是 AI 能力与业务领域的桥接层

### M-09: Connector Hub

- **Purpose**: 统一管理所有外部服务连接与动作
- **Owns**: ConnectorAccount, ConnectorAction
- **Key**: 适配器模式；所有外部动作需用户审批

### M-10: Community

- **Purpose**: 策略工坊，支持策略分享、排名、克隆
- **Owns**: 策略发布记录、排名投影、克隆关系
- **Key**: 排名是投影不是事实源；防刷机制

### M-11: Audit & Ops

- **Purpose**: 记录所有系统操作的审计轨迹，提供可观测性
- **Owns**: AuditEvent, DomainEvent
- **Key**: 只写不删；所有模块向此模块写入；trace_id 贯穿

### M-12: Admin / Control Plane

- **Purpose**: 管理系统控制面数据（特性开关、Prompt 版本、路由规则）
- **Owns**: FeatureFlag, PromptVersion
- **Key**: Layer E (Operational/Config)；版本化；可回滚；严格权限
- **Endpoints**: `GET/PUT /v3/admin/flags/:key` · `GET/POST /v3/admin/prompts/*` · `POST /v3/admin/prompts/:id/activate/:version`

### M-13: Conversation

- **Purpose**: 管理 Chat 会话历史和消息线程，独立于 Chat 流式处理
- **Owns**: Conversation, ConversationMessage
- **Key**: CRUD for conversation state；消息分页；归档/删除
- **Endpoints**: `POST /v3/conversation` · `GET /v3/conversation` · `GET/PATCH/DELETE /v3/conversation/:id` · `GET /v3/conversation/:id/messages`

### M-14: Notification

- **Purpose**: 发送和管理用户通知（站内信、SSE 推送）
- **Owns**: Notification
- **Key**: 列表/未读计数/标记已读/全部已读/SSE 流
- **Endpoints**: `GET /v3/notification` · `GET /v3/notification/unread-count` · `PATCH /v3/notification/:id/read` · `PATCH /v3/notification/read-all` · `GET /v3/notification/stream`

### M-15: Eval

- **Purpose**: AI 输出质量评估框架（Prompt 评分、A/B 测试、回归检测）
- **Owns**: EvalRun, EvalResult
- **Key**: Python runner 写入，API 只读查询；当前仅框架代码，无公开路由

### M-16: Health

- **Purpose**: 系统健康检查与就绪探针
- **Key**: Liveness / readiness 端点；无自有数据

---

## 6. 优先级

| Phase | 模块                                     |
| ----- | ---------------------------------------- |
| M1    | Identity, Strategy, Task, AI Orch        |
| M2    | Portfolio, Reporting, Web Experience     |
| M3    | Market Intelligence                      |
| M4    | Community                                |
| M5    | Connector Hub                            |
| 全程  | Audit & Ops                              |

---

## 7. 容量指标概览

> 各模块 spec §11 Quality Constraints 应定义本模块的具体容量指标。本表为跨模块概览。

| 模块 | 并发用户 (v3) | 日均请求量 | 数据增长/月 | 关键性能约束 |
|------|-------------|-----------|------------|-------------|
| M-01 Web | ≤ 100 | ≤ 30,000 页面渲染 | — (无自有数据) | LCP < 2.5s, FID < 100ms |
| M-02 Identity | ≤ 100 | ≤ 5,000 | 约 100 条用户记录 | Auth API p95 < 100ms |
| M-03 Strategy | ≤ 50 | ≤ 3,000 | 约 500 StrategyVersions | Generate SSE < 30s |
| M-04 Task | ≤ 50 | ≤ 5,000 | 约 3,000 DailyTasks | CRUD p95 < 200ms |
| M-05 Portfolio | ≤ 30 | ≤ 2,000 | 约 1,000 OrderRequests | Approve p95 < 500ms (含 Broker) |
| M-06 Market | ≤ 50 | ≤ 1,000 | 约 2,000 snapshots | 快照延迟 < 15min |
| M-07 Reporting | ≤ 20 | ≤ 500 | 约 200 ReportVersions | 生成 < 60s |
| M-08 AI | ≤ 30 (并发 AI 请求) | ≤ 500 AI 调用 | 约 500 AIRun 记录 | LLM p95 < 30s |
| M-09 Connector | ≤ 20 | ≤ 1,000 | 约 200 ConnectorActions | Broker API < 10s |
| M-10 Community | ≤ 50 | ≤ 3,000 | 约 500 publications | 列表 p95 < 200ms |
| M-11 Audit | N/A (被动写入) | ≤ 10,000 写入 | 约 30,000 AuditEvents | Fire-and-forget < 50ms |
| M-12 Admin | ≤ 5 (管理员) | ≤ 100 | 约 50 flags + 200 versions | CRUD p95 < 50ms |
| M-13 Conversation | ≤ 50 | ≤ 5,000 | 约 5,000 messages/月 | List p95 < 100ms |
| M-14 Notification | ≤ 100 | ≤ 10,000 | 约 10,000 notifications/月 | SSE < 1s 延迟 |
| M-15 Eval | ≤ 5 (CI/CD) | ≤ 100 | 约 500 eval runs/月 | 批处理，无实时 SLA |
| M-16 Health | N/A | ≤ 1,000 (探针) | — | p95 < 10ms |

> 注：以上为 v3 初期（≤ 100 用户）基线。扩缩触发条件见 ALLOC-01 §8。
