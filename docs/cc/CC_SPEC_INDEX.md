# IntelliInvestment v3 — Communication & Control Spec Index

> 本文档是所有 C&C（Communication & Control）规格说明的索引。
> C&C 文档定义模块间的**命令、事件、状态转换、同步协议**，而不仅仅是"数据流图"。

### 关联文档

| 文档 | 路径 |
|------|------|
| Project Charter §14 | [PROJECT_CHARTER_v3.md](../project/PROJECT_CHARTER_v3.md) |
| GLOSSARY | [GLOSSARY.md](../GLOSSARY.md) |
| Module Spec Index | [MODULE_SPEC_INDEX.md](../modules/MODULE_SPEC_INDEX.md) |
| Alignment Analysis | [MODULE_CC_ALIGNMENT_ANALYSIS.md](../quality/MODULE_CC_ALIGNMENT_ANALYSIS.md) |

---

## 1. C&C 文档清单

| #     | 文档名                              | 内容                                   | 状态   |
| ----- | ----------------------------------- | -------------------------------------- | ------ |
| CC-01 | cc-system-context.md                | 系统上下文图，内外边界                 | 已写   |
| CC-02 | cc-command-taxonomy.md              | 全局命令分类与约束                     | 已写   |
| CC-03 | cc-event-taxonomy.md                | 全局事件分类与 payload 规范            | 已写   |
| CC-04 | cc-sync-protocols.md                | 模块间同步通信协议                     | 已写   |
| CC-05 | cc-ai-orchestration-flow.md         | AI 请求/响应生命周期                   | 已写   |
| CC-06 | cc-strategy-task-flow.md            | Strategy→Tactic→Task→DailyTask 生命周期 | 已写   |
| CC-07 | cc-report-generation-flow.md        | 报告生成流程                           | 已写   |
| CC-08 | cc-execution-approval-flow.md       | 交易执行审批流程                       | 已写   |
| CC-09 | cc-community-publication-flow.md    | 策略发布与排名流程                     | 已写   |
| CC-10 | cc-error-retry-idempotency.md       | 错误处理、重试、幂等性规范             | 已写   |
| CC-11 | cc-chat-intent-routing.md           | Chat 意图分类与业务域路由              | 已写   |
| CC-12 | cc-chat-risk-evaluation.md          | Chat D1 域跨切面风险评估标注           | 已写   |
| CC-13 | cc-chat-structured-output.md        | Chat 各域结构化输出与按钮协议          | 已写   |
| CC-14 | cc-notification-strategy.md         | 通知策略（push/email/in-app 频率与可配置性） | 已写   |
| CC-15 | cc-chat-emotion-adaptive.md         | Chat 用户情绪识别与自适应响应                | 已写   |
| CC-16 | cc-community-ml-ranking.md          | 策略社区 ML 个性化排序协议                   | 已写   |
| CC-17 | cc-user-memory-rag.md               | 用户记忆 RAG 协议（情绪+行为持久化与检索）   | 已写   |
| CC-18 | cc-api-endpoint-registry.md         | API 端点注册表与合约（77 端点完整目录）       | 已写   |
| CC-19 | [docs_demo/CC_SPEC.md](../../docs_demo/CC_SPEC.md) | 前端组件契约（Islands Props/Events/ARIA/动画） | 已写   |
| CC-20 | cc-chat-strategy-command.md | Chat→Strategy 命令桥接协议（意图检测/参数提取/自动创建 Goal/策略生成/可操作卡片） | 已写   |
| CC-21 | cc-market-data-governance.md | 市场数据 UI 组件渲染治理（字段归一化/内联回退/ErrorBoundary/缓存空值防护/安全属性访问） | 已写   |
| CC-22 | cc-task-generation-orchestration.md | 任务生成编排（多订阅者协调/去重/幂等性/版本变更刷新） | 已写   |
| CC-23 | cc-sensing-pipeline.md | 市场驱动感知管线（Sensor→Trigger→TaskGen 反馈环/触发条件/SLA） | 已写   |
| CC-24 | cc-notification-event-bridge.md | 通知事件桥接（全局事件消费→用户通知/SSE 推送/限流） | 已写   |
| CC-25 | cc-chat-domain-handler-contracts.md | Chat 领域 Handler 契约（Handler 清单/Repo 访问/技术债务迁移计划） | 已写   |

---

## 2. 命令分类（Command Taxonomy 摘要）

> 完整定义见 `cc-command-taxonomy.md`

| 命令类型   | 语义                         | 约束                                     |
| ---------- | ---------------------------- | ---------------------------------------- |
| **Query**    | 只读查询，无副作用           | 可缓存；幂等                             |
| **Generate** | 触发 AI 生成新内容           | 幂等（相同输入可安全重试）；需 trace_id  |
| **Update**   | 修改 canonical object        | 仅 owner module 可执行；需 audit event   |
| **Approve**  | 用户审批待执行动作           | 必须由 user actor 触发；不可自动化       |
| **Execute**  | 执行外部动作                 | 必须先有 Approve；需 audit event         |
| **Notify**   | 发送通知                     | 异步；幂等                               |
| **Sync**     | 同步外部数据到 canonical     | 幂等；冲突解决规则明确                   |

---

## 3. 事件分类（Event Taxonomy 摘要）

> 完整定义见 `cc-event-taxonomy.md`

### 3.1 事件命名规范

```
{domain}.{entity}.{past_tense_verb}

示例:
strategy.version.created
tactic.batch.generated
task.status.changed
portfolio.position.updated
report.version.generated
execution.intent.proposed
execution.order.approved
execution.order.submitted
execution.order.completed
connector.action.sent
connector.action.failed
market.snapshot.updated
sentiment.snapshot.updated
audit.event.recorded
```

### 3.2 事件 Payload 通用结构

```jsonc
{
  "event_id": "uuid",
  "event_type": "strategy.version.created",
  "timestamp": "ISO8601",
  "trace_id": "uuid",
  "actor_id": "user_id | system",
  "source_module": "strategy",
  "payload": { /* typed per event, see schema registry */ },
  "schema_version": "1.0.0"
}
```

### 3.3 事件消费规则

| 规则                                         | 说明                                   |
| -------------------------------------------- | -------------------------------------- |
| 消费方必须能处理重复事件（幂等）             | 事件可能重试                           |
| 消费方不依赖事件顺序                         | 除非显式声明有序通道                   |
| 事件只是通知，不是命令                       | 消费方自行决定是否响应                 |
| 事件 payload 是快照，不是引用               | 消费方不需要回查生产者获取数据         |

---

## 4. 核心流程摘要

### 4.1 Strategy → Task 生命周期（CC-06）

```
User sets goal
  │
  ▼
Strategy Module: create UserGoal
  │
  ▼
Strategy Module: call AI Orchestrator (strategy.generate)
  │
  ▼
AI Orchestrator: validate → call provider → validate output → return
  │
  ▼
Strategy Module: create StrategyVersion
  │ emit: strategy.version.created
  ▼
Tactic & Task Module: call AI Orchestrator (tactic.generate)
  │
  ▼
Tactic & Task Module: create Tactics
  │ emit: tactic.batch.generated
  ▼
Tactic & Task Module: call AI Orchestrator (task.generate)
  │
  ▼
Tactic & Task Module: create Tasks
  │ emit: task.batch.generated
  ▼
Tactic & Task Module: instantiate DailyTasks
  │ emit: daily-task.batch.created
  ▼
User executes daily tasks
  │ emit: task.status.changed
  ▼
Reporting Module: aggregate for report
```

### 4.2 AI Orchestration 流程（CC-05）

```
Business Module
  │
  │ AIRequest { use_case, context, expected_schema, trace_meta }
  ▼
AI Orchestrator
  ├─ 1. Validate AIRequest against input schema
  ├─ 2. Resolve prompt from Prompt Registry (by use_case + version)
  ├─ 3. Assemble full prompt (system + user + context + examples)
  ├─ 4. Select provider (by prompt meta.model_preference + availability)
  ├─ 5. Call provider adapter
  │     ├─ Success → raw response
  │     └─ Failure → retry (max 2) → fallback provider → AIError
  ├─ 6. Parse JSON from raw response
  │     ├─ Success → parsed object
  │     └─ Failure → attempt repair → fallback schema → AIError
  ├─ 7. Validate against output schema
  │     ├─ Success → typed output
  │     └─ Failure → fallback schema → AIError
  ├─ 8. Record AIRun (trace data)
  └─ 9. Return AIResponse<T>
```

### 4.3 Execution Approval 流程（CC-08）

```
System or AI proposes trade
  │
  ▼
Portfolio Module: create ExecutionIntent
  │ emit: execution.intent.proposed
  ▼
Web App: display approval UI to user
  │
  ├─ User approves
  │   │
  │   ▼
  │ Portfolio Module: policy check
  │   │
  │   ├─ Pass → create OrderRequest
  │   │   │ emit: execution.order.approved
  │   │   ▼
  │   │ Connector Hub: submit to Broker
  │   │   │ emit: execution.order.submitted
  │   │   ▼
  │   │ Broker returns result
  │   │   │
  │   │   ▼
  │   │ Portfolio Module: record OrderResult
  │   │   │ emit: execution.order.completed
  │   │   ▼
  │   │ Portfolio Module: update Position
  │   │   │ emit: portfolio.position.updated
  │   │
  │   └─ Fail → return policy violation to user
  │
  └─ User rejects
      │ emit: execution.intent.rejected
      ▼
    (no action)
```

### 4.4 Report Generation 流程（CC-07）

```
Trigger (scheduled or user request)
  │
  ▼
Reporting Module: gather inputs
  ├─ Read Portfolio (positions, P&L)
  ├─ Read Tasks (completion rates, deviations)
  ├─ Read MarketSnapshots (relevant period)
  └─ Read previous Report (for comparison)
  │
  ▼
Reporting Module: call AI Orchestrator (report.generate)
  │
  ▼
Reporting Module: create Report + ReportVersion
  │ emit: report.version.generated
  ▼
Web App: render Report UI
```

---

## 5. 跨模块通信协议

### 5.1 同步通信（Request-Response）

| 通信方式           | 适用场景                             |
| ------------------ | ------------------------------------ |
| 直接函数调用       | 同一进程内的 package 间调用          |
| HTTP API           | Web → API 层                         |
| Internal service   | API 层内模块间（通过 typed interface）|

### 5.2 异步通信（Event-Driven）

| 通信方式           | 适用场景                             | 实现                   |
| ------------------ | ------------------------------------ | ---------------------- |
| In-process events  | 初期简单场景                         | EventEmitter           |
| Queue-based        | 需要持久化和重试的场景               | 待 ADR 定义            |

### 5.3 通信约束

1. **所有跨模块调用必须通过 typed interface**，不允许直接数据库查询
2. **异步事件是通知而非命令**，消费方自行决定响应
3. **所有通信必须携带 trace_id**
4. **写操作必须幂等或有冲突检测**

---

## 6. 错误处理与重试（CC-10 摘要）

### 6.1 错误分类

| 错误类型             | 错误码 | 重试策略                 | 用户可见 |
| -------------------- | ------ | ------------------------ | -------- |
| 认证失败             | E1xxx  | 不重试，要求重新登录     | 是       |
| 输入校验失败         | E2xxx  | 不重试，返回校验错误     | 是       |
| 业务规则违反         | E3xxx  | 不重试，返回规则说明     | 是       |
| 外部服务失败         | E4xxx  | 指数退避重试（max 3）    | 是       |
| AI 平台失败          | E5xxx  | 重试 → fallback provider | 是       |
| 内部错误             | E9xxx  | 不重试，写入告警         | 模糊提示 |

### 6.2 幂等性要求

| 操作类型           | 幂等性要求                             |
| ------------------ | -------------------------------------- |
| Query              | 天然幂等                               |
| Generate           | 幂等（相同输入可安全重试）             |
| Update             | 基于版本号的乐观锁                     |
| Execute            | 基于 idempotency_key 去重              |
| Sync               | 基于 last_sync_at 的增量同步           |

---

## 7. 优先级

| Phase | 文档                                               |
| ----- | -------------------------------------------------- |
| M0    | CC-01 (system context), CC-02 (commands), CC-03 (events) |
| M1    | CC-05 (AI flow), CC-06 (strategy→task), CC-10 (error/retry) |
| M2    | CC-07 (report), CC-04 (sync protocols)             |
| M5    | CC-08 (execution approval), CC-09 (community publication) |
| M1    | CC-11 (chat intent routing), CC-12 (chat risk evaluation), CC-13 (chat structured output) |
| M2    | CC-14 (notification strategy), CC-15 (chat emotion adaptive) |
| M4    | CC-16 (community ML ranking)                               |
| M2    | CC-17 (user memory RAG)                                    |
| M1    | CC-18 (API endpoint registry)                              |
| M1    | CC-19 (frontend component contracts — docs_demo)           |
| M1    | CC-20 (chat strategy command)                              |
| M2    | CC-21 (market data governance)                             |
