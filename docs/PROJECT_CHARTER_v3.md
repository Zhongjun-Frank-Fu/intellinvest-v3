# IntelliInvestment v3 — Project Charter

## 0. 文档控制

| 字段       | 值                          |
| ---------- | --------------------------- |
| 文档名     | PROJECT_CHARTER_v3.md       |
| 状态       | Draft                       |
| 版本       | 0.2.0                       |
| 创建日期   | 2026-03-11                  |
| 最后更新   | 2026-03-12                  |
| 所有人     | Product Owner / Tech Lead / AI Lead / Data Lead |

### 关联文档

| 文档                              | 路径                                            | 状态     |
| --------------------------------- | ----------------------------------------------- | -------- |
| GLOSSARY.md                       | [docs/GLOSSARY.md](GLOSSARY.md)                 | ✅ 已写  |
| SSOT_MATRIX.md                    | [docs/SSOT_MATRIX.md](SSOT_MATRIX.md)           | ✅ 已写  |
| MODULE_SPEC_INDEX.md              | [docs/modules/MODULE_SPEC_INDEX.md](modules/MODULE_SPEC_INDEX.md) | ✅ 已写  |
| CC_SPEC_INDEX.md                  | [docs/cc/CC_SPEC_INDEX.md](cc/CC_SPEC_INDEX.md) | ✅ 已写  |
| JSON_SCHEMA_REGISTRY.md           | [docs/JSON_SCHEMA_REGISTRY.md](JSON_SCHEMA_REGISTRY.md) | ✅ 已写  |
| QUALITY_ATTRIBUTE_REQUIREMENTS.md | [docs/QUALITY_ATTRIBUTE_REQUIREMENTS.md](QUALITY_ATTRIBUTE_REQUIREMENTS.md) | ✅ 已写  |
| TESTING_STRATEGY.md               | [docs/TESTING_STRATEGY.md](TESTING_STRATEGY.md) | ✅ 已写  |
| MODULE_CC_ALIGNMENT_ANALYSIS.md   | [docs/MODULE_CC_ALIGNMENT_ANALYSIS.md](MODULE_CC_ALIGNMENT_ANALYSIS.md) | ✅ 已写  |
| QAR_GAP_ANALYSIS.md               | [docs/QAR_GAP_ANALYSIS.md](QAR_GAP_ANALYSIS.md) | ✅ 已写  |
| QAR_IMPROVEMENT_PLAN.md           | [docs/QAR_IMPROVEMENT_PLAN.md](QAR_IMPROVEMENT_PLAN.md) | ✅ 已写  |
| FRONTEND_UX_OPTIMIZATION_ANALYSIS.md | [docs/FRONTEND_UX_OPTIMIZATION_ANALYSIS.md](FRONTEND_UX_OPTIMIZATION_ANALYSIS.md) | ✅ 已写  |
| ADR Index                         | [docs/adr/](adr/)                               | ✅ 已写  |
| TECH_SPEC_v3.md                   | [docs/TECH_SPEC_v3.md](TECH_SPEC_v3.md)         | ✅ 已写  |
| ALLOCATION_SPEC_INDEX.md          | docs/allocation/ALLOCATION_SPEC_INDEX.md        | ✅ 已写  |

---

## 1. 执行摘要

### 1.1 项目使命

将财务管理知识、投资策略执行与用户追踪，打包为一个 AI 驱动的投资辅助平台。

### 1.2 项目目标

1. 帮助用户把目标转为 **Strategy**
2. 把 Strategy 拆成 **Tactics**
3. 把 Tactics 拆成 **executable Tasks / DailyTasks**
4. 跟踪执行与结果
5. 生成复盘、周报、月报与调优建议
6. 在用户批准下连接外部接口执行提醒或交易动作
7. 提供可复用、可分享、可排名的策略社区

### 1.3 项目非目标

- **不**承诺"精准预测"个股点位
- **不**提供无人工批准的全自动真实交易
- **不**在 v3 初期做复杂社交关系链
- **不**在 v3 初期做高频量化基础设施
- **不**把 AI chatbot 作为唯一入口；chat 只是入口之一

### 1.4 与 v2 的关键差异

| 维度             | v2 现状                        | v3 目标                                |
| ---------------- | ------------------------------ | -------------------------------------- |
| 架构中心         | 以页面 / WP 为中心             | 以领域对象 / 模块边界为中心            |
| 事实源           | 多处冗余，Dashboard 也写数据   | SSOT Matrix 严格定义唯一 canonical owner |
| AI 集成          | 直接调用 OpenAI SDK            | AI Orchestrator + Prompt Registry      |
| 技术栈           | FastAPI + React + Vite         | Astro + React + Fastify + pnpm monorepo |
| 部署             | Docker Compose                 | Cloudflare Pages/Workers + container origin |
| 契约             | Pydantic schema (后端内部)     | Contract-first JSON Schema (跨层共享)  |

---

## 2. 愿景、用户与核心使用场景

### 2.1 目标用户

| 用户类型         | 特征                                     |
| ---------------- | ---------------------------------------- |
| 投资新手         | 需要引导，从零开始建立投资计划           |
| 有经验但缺系统性 | 有理财经验但缺乏系统执行与复盘能力       |
| 任务驱动型       | 需要每日任务追踪、定期复盘、策略微调     |
| 策略参考型       | 希望参考他人策略模板、排名、回测结果     |

### 2.2 核心 Jobs To Be Done

1. 我想把一个财务目标变成可执行计划
2. 我想知道今天该做什么
3. 我想记录/导入我的交易与持仓
4. 我想看 AI 对我的结果做出的解释与建议
5. 我想查询市场信息、新闻与情绪
6. 我想参考、克隆、改写其他人的策略
7. 我想在批准后执行某个交易或提醒动作

---

## 3. 产品范围（Scope）

### 3.1 In Scope

1. AI Advisor — 目标理解、风险评估、建议生成
2. Strategy → Tactic → Task → DailyTask 分解
3. 用户数据导入 / API 拉取 / 手动补录
4. 报告系统（日报 / 周报 / 月报 / 调整建议）
5. AI Chatbot 统一交互入口
6. 社区策略工坊（分享 / 排名 / 参考 / 克隆）
7. 外部接口连接（Broker / Gmail / Messaging / Market Data / News）
8. 用户批准后的执行流

### 3.2 Out of Scope

- 全自动无人审批真实资金交易
- 复杂社交 feed 算法
- 自研高频撮合引擎
- 初期多券商深度支持
- 初期全量移动端原生 App

---

## 4. 核心原则（必须遵守）

### P1 — Single Source of Truth

每一类事实只允许一个 canonical owner。所有 projection / cache / read model 必须声明其上游事实源。详见 `SSOT_MATRIX.md`。

### P2 — Principle of Least Astonishment

相同行为在不同入口（chat / dashboard / report / automation）下的结果必须一致。

### P3 — Minimal Package Principle

包按**责任边界**拆分，不按页面或临时需求拆分。每个 package 有明确的 owner module。

### P4 — Minimal Unit Principle

每个模块只负责一个主职责；复杂能力通过**编排**而不是隐式耦合实现。

### P5 — Contract-First

先定义 JSON contract，再写 prompt、API、UI、DB。所有跨边界通信必须有 typed schema。

### P6 — Human-in-the-Loop for Money Movement

任何真实交易相关动作都必须经过平台校验与用户批准。

### P7 — Auditability First

所有策略变更、任务生成、报告生成、执行建议、外部动作必须可追溯。每个变更需关联 trace_id。

---

## 5. 核心能力地图（Capability Map）

### 5.1 Capability A — AI Advisor

| 能力         | 描述                                 |
| ------------ | ------------------------------------ |
| 目标理解     | 解析用户财务目标，提取约束与偏好     |
| 风险偏好理解 | 评估用户风险承受能力                 |
| 市场状态解释 | 解读当前市场趋势、波动、情绪         |
| 用户建议生成 | 基于上下文生成个性化投资建议         |

### 5.2 Capability B — Strategy Decomposition & Tracking

| 能力             | 描述                                     |
| ---------------- | ---------------------------------------- |
| Goal intake      | 接收并结构化用户目标                     |
| Strategy gen     | 生成投资策略（含风险、期限、资产配置）   |
| Tactic gen       | 将策略拆分为可操作的战术                 |
| Task gen         | 将战术拆分为具体任务                     |
| DailyTask sched  | 将任务实例化为每日可执行项               |
| Task tracking    | 跟踪任务完成状态、偏差、调整             |

### 5.3 Capability C — Data Ingestion & Reporting

| 能力               | 描述                                   |
| ------------------ | -------------------------------------- |
| 用户手动输入       | 支持手动录入交易与持仓                 |
| Broker/API 自动读取 | 通过 API 自动拉取账户数据             |
| 持仓与交易归档     | 历史数据归档与版本化                   |
| 日/周/月报告       | 定期生成结构化报告                     |
| 策略调优报告       | 基于执行结果生成策略优化建议           |

### 5.4 Capability D — AI Chatbot

Chatbot 是**交互入口**，不是业务引擎。它通过调用 Strategy Engine / Task Engine / Report Engine / Market Intelligence 等真正的业务引擎来完成工作。

| 能力             | 实现方式                         |
| ---------------- | -------------------------------- |
| 策略修改         | 调用 Strategy Module API         |
| 数据更新         | 调用 Portfolio Module API        |
| 市场与新闻查询   | 调用 Market Intelligence API     |
| 个人进度查询     | 调用 Task Module API             |
| 计划与报告联动   | 调用 Reporting Module API        |

### 5.5 Capability E — Community Strategy Workshop

| 能力                 | 描述                                 |
| -------------------- | ------------------------------------ |
| 策略发布             | 用户可发布策略供社区参考             |
| 策略描述与署名       | 策略附带作者与描述信息               |
| 排名                 | 按评分/人气/回测/收益排名            |
| 参考/克隆/对比       | 用户可克隆他人策略并自定义           |

### 5.6 Capability F — External Action & Execution

| 能力             | 描述                                     |
| ---------------- | ---------------------------------------- |
| 外部提醒         | 发送价格提醒、任务提醒                   |
| 外部消息发送     | 通过 Gmail / WhatsApp 等发送通知         |
| Broker 执行建议  | 生成交易建议并提交至 Broker              |
| 用户批准后执行   | 所有外部动作必须经用户审批               |

---

## 6. 领域模型（Canonical Domain Model）

### 6.1 核心实体

```
┌─────────────────────────────────────────────────────────────┐
│                     User Domain                             │
│  User · UserProfile · UserGoal · ConnectorAccount           │
├─────────────────────────────────────────────────────────────┤
│                   Strategy Domain                           │
│  Strategy · StrategyVersion · Tactic · Task · DailyTask     │
│  TaskExecutionLog · TaskDeviation                           │
├─────────────────────────────────────────────────────────────┤
│                  Portfolio Domain                           │
│  Portfolio · Position · ExecutionIntent · OrderRequest       │
│  OrderResult                                                │
├─────────────────────────────────────────────────────────────┤
│               Market Intelligence Domain                    │
│  MarketSnapshot · NewsItem · SentimentSnapshot              │
├─────────────────────────────────────────────────────────────┤
│                   Reporting Domain                          │
│  Report · ReportVersion                                     │
├─────────────────────────────────────────────────────────────┤
│                   Community Domain                          │
│  PublishedStrategy · StrategyReview · CloneRecord           │
├─────────────────────────────────────────────────────────────┤
│                   AI Platform Domain                        │
│  PromptSpec · AIRun · AuditEvent                            │
├─────────────────────────────────────────────────────────────┤
│                  Connector Domain                           │
│  ConnectorAction                                            │
└─────────────────────────────────────────────────────────────┘
```

### 6.2 核心关系

```
User ──1:N──> UserGoal
UserGoal ──1:N──> StrategyVersion
StrategyVersion ──1:N──> Tactic
Tactic ──1:N──> Task
Task ──1:N──> DailyTask

User ──1:N──> Portfolio
Portfolio ──1:N──> Position

DailyTask ──1:N──> TaskExecutionLog
DailyTask + TaskExecutionLog ──投影──> TaskDeviation（供 Reporting 消费）

Report ──M:N──> Portfolio（多 Portfolio 聚合，见 CC-07 §3.1）
Report ──M:1──> StrategyVersion
Report ──M:N──> MarketSnapshot
Report ──M:N──> AIRun

ExecutionIntent ──1:1──> OrderRequest ──1:1──> OrderResult

StrategyVersion ──发布──> PublishedStrategy
PublishedStrategy ──1:N──> StrategyReview
PublishedStrategy ──克隆──> CloneRecord ──创建──> new Strategy

ChatSession = interaction record, NOT canonical business object
ChatContext = BFF 组装的上下文投影（见 CC-05 §8.1），NOT fact source
Dashboard = read model / projection, NOT fact source
Leaderboard = projection, NOT strategy source
PortfolioPnL = read model（M-05 计算），NOT fact source
```

---

## 7. 单一事实源矩阵（SSOT Matrix）

> 完整版见 `docs/SSOT_MATRIX.md`。此处为摘要。

### 7.1 Canonical Owners

| 事实域                   | Canonical Owner              |
| ------------------------ | ---------------------------- |
| 用户身份                 | Identity Module              |
| 用户目标与偏好           | User Planning Module         |
| 当前有效策略             | Strategy Module              |
| 当前有效战术             | Tactic Module                |
| 当前有效任务 / 每日任务  | Task Module                  |
| 任务偏差记录             | Task Module                  |
| 持仓 / 订单事实         | Portfolio & Execution Module |
| 市场与新闻快照           | Market Intelligence Module   |
| 报告事实                 | Reporting Module             |
| 社区策略发布 / 评价 / 克隆 | Community Module           |
| Prompt 定义              | Prompt Registry              |
| AI 运行记录              | AI Orchestration Module      |
| 外部动作记录             | Connector Hub                |
| 审计记录                 | Audit Module                 |

### 7.2 Read Models（仅投影，不是事实源）

| 投影             | 上游事实源                                                     |
| ---------------- | -------------------------------------------------------------- |
| Dashboard        | Portfolio + Task + Strategy + Market                           |
| Chat Session     | 各业务 Module 的 API 结果                                      |
| ChatContext      | M-02 UserProfile + M-03 Strategies + M-04 DailyTasks + M-05 Portfolio + M-06 Market（见 CC-05 §8.1） |
| PortfolioPnL     | Position + OrderResult + MarketSnapshot（M-05 计算，见 CC-07 §3.1） |
| Leaderboard      | Community Module + Strategy + Report                           |
| Report UI        | Reporting Module                                               |

---

## 8. 系统上下文与边界

### 8.1 外部系统

```
┌───────────────────────────────────────────────────┐
│              IntelliInvestment Platform            │
│                                                   │
│  ┌─────────┐  ┌─────────┐  ┌──────────────────┐  │
│  │ Web App │  │ API/BFF │  │ AI Orchestrator  │  │
│  └────┬────┘  └────┬────┘  └────────┬─────────┘  │
│       │            │               │              │
├───────┼────────────┼───────────────┼──────────────┤
        │            │               │
   ┌────▼────┐  ┌────▼────┐   ┌─────▼──────┐
   │Cloudflare│  │ Broker  │   │LLM Provider│
   │Pages/CDN │  │  APIs   │   │(OpenAI etc)│
   └─────────┘  └─────────┘   └────────────┘
                ┌─────────┐   ┌────────────┐
                │Market   │   │ Messaging  │
                │Data APIs│   │ APIs       │
                └─────────┘   └────────────┘
                ┌─────────┐
                │News APIs│
                └─────────┘
```

### 8.2 内部边界

| 边界                     | 职责                                   |
| ------------------------ | -------------------------------------- |
| Web App                  | 页面框架、路由、UI 交互                |
| API / BFF                | 请求路由、认证、contract enforcement   |
| AI Orchestrator          | provider adapter、prompt、schema       |
| Strategy Engine          | 目标→策略 生命周期                     |
| Task Engine              | 策略→任务 拆分与调度                   |
| Reporting Engine         | 复盘、报告、调优建议                   |
| Market Intelligence      | 市场数据、新闻、情绪                   |
| Portfolio / Execution    | 持仓、订单、执行审批                   |
| Connector Hub            | 外部 API 统一适配                      |
| Community Hub            | 策略工坊、排名、克隆                   |
| Audit & Observability    | 日志、审计、指标                       |

---

## 9. 目标技术路线

### 9.1 Repo & Package Strategy

```
intellinvest-v3/                # pnpm workspace monorepo
├── apps/
│   ├── web/                    # Astro + React islands
│   └── api/                    # Fastify API server
├── packages/
│   ├── domain/                 # 领域实体、值对象、枚举
│   ├── contracts/              # JSON Schema、TypeScript 类型、validators
│   ├── ui/                     # 共享 React 组件库
│   ├── ai/                     # AI Orchestrator、Prompt Registry
│   ├── connectors/             # 外部 API adapter
│   ├── config/                 # 环境配置、feature flags
│   └── testing/                # 测试工具、fixtures、mock factories
├── docs/                       # 所有文档
├── pnpm-workspace.yaml
├── package.json
└── turbo.json
```

### 9.2 Deployment Strategy

| 层               | 技术选型                             | 备注                           |
| ---------------- | ------------------------------------ | ------------------------------ |
| Frontend         | Astro + React islands                | @astrojs/cloudflare adapter    |
| Edge Layer       | Cloudflare Pages / Workers           | SSR + prerender 混合           |
| API Layer        | Fastify                              | 容器式运行                     |
| API Hosting      | Cloudflare Containers (Beta)         | 短期过渡方案                   |
| Database (dev)   | SQLite                               | 本地开发用（见 ADR-004）       |
| Database (prod)  | Neon Serverless PostgreSQL           | Drizzle ORM 统一抽象（见 ADR-004） |
| Queue / Cache    | Cloudflare Queues + KV               | 见 ADR-005                     |

详见 `docs/adr/ADR-001-deployment-topology.md`。

### 9.3 Frontend Rendering Strategy

| 页面类型                       | 渲染策略        |
| ------------------------------ | --------------- |
| Marketing / Education pages    | Prerender / SSG |
| App shell / Dashboard          | SSR + hydration |
| Chat / Portfolio / Reports     | Dynamic (CSR)   |
| React islands                  | 仅交互区域      |

---

## 10. AI 平台约束

### 10.1 AI Provider Abstraction

AI 调用**不得**散落在业务模块中。统一通过 AI Gateway / Orchestrator 调度。详见 `docs/adr/ADR-002-ai-platform-boundary.md`。

### 10.2 Prompt Registry

所有 prompt 必须：
- 版本化（semver）
- 命名化（唯一 prompt_id）
- 可测试（有 evaluation hook）
- 可回滚（保留历史版本）

### 10.3 JSON I/O Contracts

所有 AI 输入输出必须用 schema 定义：

| Schema 类型       | 职责                           |
| ----------------- | ------------------------------ |
| Request Schema    | 定义 AI 输入结构               |
| Response Schema   | 定义 AI 期望输出结构           |
| Validation Schema | 运行时校验 AI 输出             |
| Fallback Schema   | AI 输出不合规时的降级结构      |
| Error Schema      | AI 调用失败时的错误结构        |

### 10.4 AI Use Cases

| Use Case                       | 输入                           | 输出                     |
| ------------------------------ | ------------------------------ | ------------------------ |
| strategy.generate              | goal + preferences + market    | StrategyVersion          |
| tactic.generate                | strategy + market              | Tactic[]                 |
| task.generate                  | tactic + portfolio             | Task[]                   |
| report.generate                | portfolio + tasks + market     | Report                   |
| market.interpret               | market_data + news             | MarketInterpretation     |
| community.summarize            | strategy + performance         | StrategySummary          |
| chat.respond                   | session + context              | ChatResponse             |

---

## 11. 统一 JSON 契约要求

### 11.1 API Envelope

```jsonc
{
  "request_id": "uuid",
  "actor_id": "user_id | system",
  "session_id": "uuid | null",
  "timestamp": "ISO8601",
  "schema_version": "1.0.0",
  "payload": { /* typed per endpoint */ }
}
```

### 11.2 AI Request Envelope

```jsonc
{
  "use_case": "strategy.generate",
  "user_context": { /* UserProfile subset */ },
  "portfolio_context": { /* Portfolio snapshot */ },
  "market_context": { /* MarketSnapshot subset */ },
  "constraints": { /* risk limits, time horizon */ },
  "expected_schema": "strategy_response_v1",
  "trace_meta": {
    "trace_id": "uuid",
    "parent_span_id": "uuid | null",
    "prompt_version": "1.2.0"
  }
}
```

### 11.3 AI Response Envelope

```jsonc
{
  "output": { /* typed per use case */ },
  "rationale_summary": "string",
  "warnings": ["string"],
  "confidence": 0.85,
  "recommended_actions": [{ "type": "string", "params": {} }],
  "schema_version": "1.0.0",
  "trace_meta": {
    "trace_id": "uuid",
    "model_id": "string",
    "prompt_version": "1.2.0",
    "latency_ms": 1200,
    "token_usage": { "input": 500, "output": 300 }
  }
}
```

### 11.4 Validation Rules

1. Invalid JSON **一律不可**直入业务层
2. Schema mismatch 必须触发 fallback
3. 关键业务对象必须经 typed parser + validator
4. 所有 validation failure 必须写入 audit log

---

## 12. 模块定义（顶层）

> 每个模块的详细 spec 见 `docs/modules/` 目录。

| #     | 模块                        | 主职责                                   |
| ----- | --------------------------- | ---------------------------------------- |
| 12.1  | Web Experience              | 页面框架、路由、状态展示、UI 交互        |
| 12.2  | Identity & Access           | 认证、授权、会话边界、用户隔离           |
| 12.3  | Strategy                    | 目标到策略的生命周期管理                 |
| 12.4  | Tactic & Task               | 策略拆分、任务拆分、日程实例化、状态机、偏差记录（TaskDeviation） |
| 12.5  | Portfolio & Execution       | 账户、持仓、订单建议、执行审批与结果记录 |
| 12.6  | Market Intelligence         | 市场数据、新闻数据、情绪数据、市场解释   |
| 12.7  | Reporting                   | 复盘、周报、月报、策略调优建议           |
| 12.8  | AI Orchestration            | Provider adapter、prompt registry、schema enforcement、AI trace |
| 12.9  | Connector Hub               | Gmail / WhatsApp / Broker 的统一动作接口 |
| 12.10 | Community                   | 策略工坊（PublishedStrategy、StrategyReview、CloneRecord）、排行、克隆 |
| 12.11 | Audit & Ops                 | 日志、告警、审计、指标、变更记录         |

---

## 13. 前端模块定义

### 13.1 页面层

| 页面                 | 渲染策略 | 数据源                       |
| -------------------- | -------- | ---------------------------- |
| Landing              | SSG      | 静态内容                     |
| Education Hub        | SSG      | Markdown / CMS               |
| Dashboard            | SSR      | Portfolio + Task + Strategy  |
| Chat                 | CSR      | Chat API + 各 Module API     |
| Strategy Workspace   | SSR      | Strategy Module              |
| Task Tracker         | SSR      | Task Module                  |
| Portfolio            | SSR      | Portfolio Module             |
| Reports              | SSR      | Reporting Module             |
| Community Workshop   | SSR      | Community Module             |
| Settings             | CSR      | Identity Module              |

### 13.2 前端状态原则

1. **业务真相来自服务层** — 前端不拥有 canonical data
2. **本地 store 只做 UI state / cache / optimistic state**
3. **不允许前端私自拼装 canonical objects**
4. **所有写操作必须通过 API，不能只改本地 state**

### 13.3 设计原则

- 内容优先
- 功能分层
- 卡片组件统一
- 数据密度受控
- 风险动作高可见
- 人工批准链路明确

---

## 14. 通信与控制原则（C&C Charter Level）

### 14.1 命令类型

| 命令     | 语义                     | 示例                         |
| -------- | ------------------------ | ---------------------------- |
| Query    | 只读查询                 | getStrategy, getPortfolio    |
| Generate | 触发 AI 生成             | generateStrategy, generateReport |
| Update   | 修改 canonical object    | updateTask, updatePosition   |
| Approve  | 用户审批                 | approveExecution             |
| Execute  | 执行外部动作             | submitOrder, sendNotification |
| Notify   | 发送通知                 | notifyUser                   |
| Sync     | 同步外部数据             | syncBrokerPositions          |

### 14.2 事件类型

```
strategy.created        tactic.generated       task.generated
task.completed          portfolio.updated      report.generated
execution.proposed      execution.approved     execution.submitted
execution.completed     connector.action.sent  connector.action.failed
market.snapshot.updated  sentiment.updated      audit.event.recorded
```

### 14.3 边界要求

1. 所有跨模块通信需定义 contract
2. **不允许**跨模块直接读写对方 persistence
3. 只允许通过 service / event / contract 交互

---

## 15. 数据与存储原则（Allocation Charter Level）

### 15.1 数据分类

| 分类                     | 示例                                   | 存储要求     |
| ------------------------ | -------------------------------------- | ------------ |
| Canonical transactional  | Strategy, Task, Position, Order        | ACID、持久化 |
| Derived analytics        | Dashboard metrics, Leaderboard         | 可重建       |
| AI trace data            | Prompt I/O, model response, latency   | 可追溯       |
| External snapshot         | Market data, News                     | 时间戳版本化 |
| Audit data               | 所有变更记录                           | 不可篡改     |

### 15.2 存储原则

1. Canonical data 与 projection **分离**
2. 用户可编辑数据与外部拉取数据**分离**
3. 热路径 read model 与冷路径审计模型**分离**

### 15.3 数据保留与可追溯

- 每次策略变更可回溯
- 每次报告生成可追溯输入（portfolio + market + prompt version）
- 每次执行建议可追溯到上游 prompt / market data / user approval

---

## 16. 安全、风控与合规

| 规则                         | 说明                                   |
| ---------------------------- | -------------------------------------- |
| 双重确认                     | 用户资金相关动作必须双重确认           |
| Policy check                 | 所有外部执行都必须经过 policy check    |
| 高风险 warning               | 高风险建议必须显示 warning             |
| 审计不可删                   | 审计日志不可静默删除                   |
| Secrets 隔离                 | Secrets 不进入前端                     |
| Provider key 管理            | Provider key 统一由 server side 管理   |

---

## 17. 质量属性与验收标准

### 17.1 Usability

- 用户能在一次 onboarding 内完成 goal → strategy → task 生成
- 关键操作路径不超过 3 步

### 17.2 Modifiability

- 新增一个 LLM provider 不应影响业务模块
- 新增一个 connector 不应改动 strategy / report 核心

### 17.3 Reliability

- 所有任务生成与报告生成必须幂等或可重建
- 外部 API 失败必须有 fallback / retry / user-visible state

### 17.4 Performance

- 非 AI 查询接口：< 200ms p95
- AI 生成接口：先返回 streaming / 阶段状态，最终结构化结果 < 15s

### 17.5 Security

- 认证与授权边界清晰
- 所有交易执行链路必须有 approval event

### 17.6 Observability

- 每个请求、AI 运行、执行动作都有 trace_id
- 关键指标：request latency, AI latency, error rate, approval rate

---

## 18. 项目治理

| 角色             | 职责                               |
| ---------------- | ---------------------------------- |
| Product Owner    | 范围与优先级                       |
| Tech Lead        | 架构与约束                         |
| AI Lead          | prompt / schema / provider         |
| Data Lead        | market / news / model / research   |
| Frontend Lead    | web shell 与 design system         |
| Backend Lead     | service boundary 与 contract enforcement |

---

## 19. 风险与假设

| 风险                           | 缓解策略                             |
| ------------------------------ | ------------------------------------ |
| 外部 API 稳定性不受控         | Fallback + retry + circuit breaker   |
| AI 输出稳定性需要 schema guard | Strict validation + fallback schema  |
| 财经数据授权成本可能变化       | Provider abstraction + 备选数据源    |
| 社区排名规则需防刷             | Rate limiting + anomaly detection    |
| Cloudflare 部署受平台能力影响  | 容器化备选方案                       |

---

## 20. 里程碑

| 里程碑 | 名称                           | 核心交付物                             | 状态 |
| ------ | ------------------------------ | -------------------------------------- | ---- |
| M0     | Charter & SSOT Rebaseline      | Charter, SSOT Matrix, ADRs, Glossary   | ✅ 完成 |
| M1     | Contract-first Monorepo        | Monorepo, contracts, domain, schema registry | ✅ 完成（2026-03-17 确认） |
| M2     | Core Product Loop              | Strategy → Task → Report 核心闭环      | ✅ 完成（60+ 端点, 12 模块, 全栈对接） |
| M3     | Market Intelligence + Advisor  | Market/News ingestion, AI Advisor      | ✅ 完成（5 market 端点 + 11 AI prompts） |
| M4     | Community Workshop             | 策略发布、排名、克隆                   | ✅ 完成（7 community 端点） |
| M5     | Approved Execution Flow        | Broker adapter, approval flow          | ⚠️ 基本完成（执行审批已实现，真实Broker接口待接入） |
| M6     | Hardening & Launch             | SLO/SLA, security, observability       | ⚠️ 进行中（安全Headers✅, E2E测试🔲, 性能基线🔲） |

---

## 21. 必须交付的配套文档

| 文档                     | 路径                               | 目标阶段 | 状态     |
| ------------------------ | ---------------------------------- | -------- | -------- |
| ADR Index (5 篇)        | docs/adr/                          | M0       | ✅ 已写  |
| Module Spec Index        | docs/modules/MODULE_SPEC_INDEX.md  | M0       | ✅ 已写  |
| Module Specs (11 篇)    | docs/modules/module-*.md           | M0       | ✅ 已写  |
| C&C Spec Index           | docs/cc/CC_SPEC_INDEX.md           | M0       | ✅ 已写  |
| C&C Specs (10 篇)       | docs/cc/cc-*.md                    | M0–M5    | ✅ 已写  |
| JSON Schema Registry     | docs/JSON_SCHEMA_REGISTRY.md       | M0       | ✅ 已写  |
| Glossary                 | docs/GLOSSARY.md                   | M0       | ✅ 已写  |
| SSOT Matrix              | docs/SSOT_MATRIX.md                | M0       | ✅ 已写  |
| Quality Attributes (QAR) | docs/QUALITY_ATTRIBUTE_REQUIREMENTS.md | M0   | ✅ 已写  |
| Testing Strategy         | docs/TESTING_STRATEGY.md           | M0       | ✅ 已写  |
| Alignment Analysis       | docs/MODULE_CC_ALIGNMENT_ANALYSIS.md | M0     | ✅ 已写  |
| QAR Gap Analysis         | docs/QAR_GAP_ANALYSIS.md           | M0       | ✅ 已写  |
| QAR Improvement Plan     | docs/QAR_IMPROVEMENT_PLAN.md       | M0       | ✅ 已写  |
| Frontend UX Analysis     | docs/FRONTEND_UX_OPTIMIZATION_ANALYSIS.md | M0 | ✅ 已写  |
| Prompt Registry          | (code) packages/ai/prompts/        | M1       | ✅ 已实现（11 个 PromptSpec） |
| Allocation Spec Index    | docs/allocation/                   | M1       | ✅ 已写  |
| TECH_SPEC_v3.md          | docs/TECH_SPEC_v3.md               | M1       | ✅ 已写  |
| Performance Verification | docs/PERFORMANCE_VERIFICATION.md   | M1       | ✅ 已写  |

---

## 22. 附录

### 22.1 Naming Conventions

| 类型             | 约定             | 示例                         |
| ---------------- | ---------------- | ---------------------------- |
| 领域实体         | PascalCase       | StrategyVersion, DailyTask   |
| Package 名       | kebab-case       | packages/ai, packages/domain |
| API path         | kebab-case       | /api/v3/daily-tasks          |
| Event name       | dot.separated    | strategy.created             |
| Schema file      | kebab-case       | strategy-response.schema.json |
| ADR file         | ADR-NNN-title    | ADR-001-deployment-topology  |

### 22.2 ID Conventions

- 所有实体使用 UUID v7（时间排序友好）
- 外部系统 ID 存为 `external_id` 字段，不替代内部 ID

### 22.3 Versioning Conventions

- API: path-based (`/api/v3/`)
- Schema: semver in `schema_version` field
- Strategy: `StrategyVersion` entity with auto-increment version number
- Prompt: semver in Prompt Registry

### 22.4 Error Code Conventions

```
E1xxx — Authentication / Authorization
E2xxx — Validation / Contract violation
E3xxx — Business rule violation
E4xxx — External service failure
E5xxx — AI platform failure
E9xxx — Internal / unexpected
```
