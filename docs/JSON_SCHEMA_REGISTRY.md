# IntelliInvestment v3 — JSON Schema Registry

> 本文档是所有 JSON Schema 的注册中心索引。每个 schema 文件存放在 `packages/contracts/schemas/` 目录下。
>
> **原则：先定义 schema，再写 prompt、API、UI、DB。所有跨边界通信必须有 typed schema。**

> **关联文档**: [Charter §11](PROJECT_CHARTER_v3.md) · [GLOSSARY](GLOSSARY.md) · [SSOT Matrix](SSOT_MATRIX.md) · [Module Spec Index](modules/MODULE_SPEC_INDEX.md) · [ADR-003 Canonical Domain Model](adr/ADR-003-canonical-domain-model.md)

---

## 1. Schema 目录结构

```
packages/contracts/
├── schemas/
│   ├── api/                    # API request/response schemas
│   │   ├── envelope.schema.json
│   │   ├── error.schema.json
│   │   ├── pagination.schema.json
│   │   ├── memory-retrieval.schema.json
│   │   ├── conflict-pre-check-response.schema.json
│   │   └── ...per-endpoint schemas
│   ├── ai/                     # AI I/O schemas
│   │   ├── ai-request-envelope.schema.json
│   │   ├── ai-response-envelope.schema.json
│   │   ├── ai-error.schema.json
│   │   ├── strategy-generate-request.schema.json
│   │   ├── strategy-generate-response.schema.json
│   │   ├── task-generate-request.schema.json
│   │   ├── task-generate-response.schema.json
│   │   ├── report-generate-request.schema.json
│   │   ├── report-generate-response.schema.json
│   │   ├── market-interpret-request.schema.json
│   │   ├── market-interpret-response.schema.json
│   │   ├── chat-respond-request.schema.json
│   │   ├── chat-respond-response.schema.json
│   │   ├── card-data.schema.json
│   │   └── ...per-use-case schemas
│   ├── domain/                 # Domain entity schemas
│   │   ├── user.schema.json
│   │   ├── user-goal.schema.json
│   │   ├── strategy.schema.json
│   │   ├── strategy-version.schema.json
│   │   ├── tactic.schema.json
│   │   ├── task.schema.json
│   │   ├── daily-task.schema.json
│   │   ├── portfolio.schema.json
│   │   ├── position.schema.json
│   │   ├── execution-intent.schema.json
│   │   ├── order-request.schema.json
│   │   ├── order-result.schema.json
│   │   ├── market-snapshot.schema.json
│   │   ├── news-item.schema.json
│   │   ├── sentiment-snapshot.schema.json
│   │   ├── report.schema.json
│   │   ├── ai-run.schema.json
│   │   ├── audit-event.schema.json
│   │   ├── connector-account.schema.json
│   │   ├── connector-action.schema.json
│   │   ├── risk-evaluation.schema.json
│   │   ├── memory-event.schema.json
│   │   ├── user-memory-profile.schema.json
│   │   ├── predicted-conflict.schema.json
│   │   └── actionable-recommendation.schema.json
│   └── events/                 # Event payload schemas
│       ├── strategy-created.schema.json
│       ├── task-generated.schema.json
│       ├── portfolio-updated.schema.json
│       ├── execution-proposed.schema.json
│       ├── execution-approved.schema.json
│       └── ...per-event schemas
├── types/                      # Generated TypeScript types (from schemas)
│   └── index.ts
├── validators/                 # Runtime validators (compiled from schemas)
│   └── index.ts
└── package.json
```

---

## 2. Schema Registry Index

### 2.1 API Schemas

| Schema ID                  | 文件名                        | 用途                       | 状态   |
| -------------------------- | ----------------------------- | -------------------------- | ------ |
| `api.envelope`             | api/envelope.schema.json      | 统一 API 请求/响应信封     | ✅ 完成 |
| `api.error`                | api/error.schema.json         | 统一 API 错误格式          | ✅ 完成 |
| `api.pagination`           | api/pagination.schema.json    | 分页参数与响应格式         | ✅ 完成 |
| `api.personalized-ranking` | api/personalized-ranking.schema.json | 个性化排序请求/响应格式 | ✅ 完成 |
| `api.memory-retrieval`     | api/memory-retrieval.schema.json     | 记忆检索请求/响应格式   | ✅ 完成 |

### 2.2 AI Schemas

| Schema ID                          | 文件名                                     | 用途                         | 状态   |
| ---------------------------------- | ------------------------------------------ | ---------------------------- | ------ |
| `ai.request-envelope`              | ai/ai-request-envelope.schema.json         | AI 请求信封                  | ✅ 完成 |
| `ai.response-envelope`             | ai/ai-response-envelope.schema.json        | AI 响应信封                  | ✅ 完成 |
| `ai.error`                         | ai/ai-error.schema.json                    | AI 错误信封                  | ✅ 完成 |
| `ai.strategy-generate.request`     | ai/strategy-generate-request.schema.json   | 策略生成输入                 | ✅ 完成 |
| `ai.strategy-generate.response`    | ai/strategy-generate-response.schema.json  | 策略生成输出                 | ✅ 完成 |
| `ai.tactic-generate.request`       | ai/tactic-generate-request.schema.json     | 战术生成输入                 | ✅ 完成 |
| `ai.tactic-generate.response`      | ai/tactic-generate-response.schema.json    | 战术生成输出                 | ✅ 完成 |
| `ai.task-generate.request`         | ai/task-generate-request.schema.json       | 任务生成输入                 | ✅ 完成 |
| `ai.task-generate.response`        | ai/task-generate-response.schema.json      | 任务生成输出                 | ✅ 完成 |
| `ai.report-generate.request`       | ai/report-generate-request.schema.json     | 报告生成输入                 | ✅ 完成 |
| `ai.report-generate.response`      | ai/report-generate-response.schema.json    | 报告生成输出                 | ✅ 完成 |
| `ai.market-interpret.request`      | ai/market-interpret-request.schema.json    | 市场解读输入                 | ✅ 完成 |
| `ai.market-interpret.response`     | ai/market-interpret-response.schema.json   | 市场解读输出                 | ✅ 完成 |
| `ai.chat-respond.request`          | ai/chat-respond-request.schema.json        | Chat 响应规划输入            | ✅ 完成 |
| `ai.chat-respond.response`         | ai/chat-respond-response.schema.json       | Chat 响应规划输出（含 card_data） | ✅ 完成 |
| `ai.card-data`                     | ai/card-data.schema.json                   | Chat 结构化卡片数据（20 种 card_type） | ✅ 完成 |

### 2.3 Domain Entity Schemas

| Schema ID                  | 文件名                             | Canonical Owner              | 状态   |
| -------------------------- | ---------------------------------- | ---------------------------- | ------ |
| `domain.user`              | domain/user.schema.json            | Identity Module              | ✅ 完成 |
| `domain.user-goal`         | domain/user-goal.schema.json       | Strategy Module              | ✅ 完成 |
| `domain.strategy`          | domain/strategy.schema.json        | Strategy Module              | ✅ 完成 |
| `domain.strategy-version`  | domain/strategy-version.schema.json| Strategy Module              | ✅ 完成 |
| `domain.tactic`            | domain/tactic.schema.json          | Tactic & Task Module         | ✅ 完成 |
| `domain.task`              | domain/task.schema.json            | Tactic & Task Module         | ✅ 完成 |
| `domain.daily-task`        | domain/daily-task.schema.json      | Tactic & Task Module         | ✅ 完成 |
| `domain.portfolio`         | domain/portfolio.schema.json       | Portfolio Module             | ✅ 完成 |
| `domain.position`          | domain/position.schema.json        | Portfolio Module             | ✅ 完成 |
| `domain.execution-intent`  | domain/execution-intent.schema.json| Portfolio Module             | ✅ 完成 |
| `domain.order-request`     | domain/order-request.schema.json   | Portfolio Module             | ✅ 完成 |
| `domain.order-result`      | domain/order-result.schema.json    | Portfolio Module             | ✅ 完成 |
| `domain.market-snapshot`   | domain/market-snapshot.schema.json | Market Intelligence          | ✅ 完成 |
| `domain.news-item`         | domain/news-item.schema.json       | Market Intelligence          | ✅ 完成 |
| `domain.sentiment-snapshot`| domain/sentiment-snapshot.schema.json | Market Intelligence       | ✅ 完成 |
| `domain.report`            | domain/report.schema.json          | Reporting Module             | ✅ 完成 |
| `domain.ai-run`            | domain/ai-run.schema.json          | AI Orchestration             | ✅ 完成 |
| `domain.audit-event`       | domain/audit-event.schema.json     | Audit Module                 | ✅ 完成 |
| `domain.connector-account` | domain/connector-account.schema.json | Connector Hub              | ✅ 完成 |
| `domain.connector-action`  | domain/connector-action.schema.json  | Connector Hub              | ✅ 完成 |
| `domain.risk-evaluation`   | domain/risk-evaluation.schema.json   | Cross-cutting (CC-12)      | ✅ 完成 |
| `domain.user-behavior-event` | domain/user-behavior-event.schema.json | Community Module (CC-16) | ✅ 完成 |
| `domain.strategy-feature-vector` | domain/strategy-feature-vector.schema.json | Community Module (CC-16) | ✅ 完成 |
| `domain.user-preference-vector` | domain/user-preference-vector.schema.json | Cross-cutting (CC-16) | ✅ 完成 |
| `domain.memory-event`      | domain/memory-event.schema.json        | Cross-cutting (CC-17)    | ✅ 完成 |
| `domain.user-memory-profile` | domain/user-memory-profile.schema.json | Cross-cutting (CC-17)  | ✅ 完成 |
| `domain.predicted-conflict`  | domain/predicted-conflict.schema.json  | Strategy Module (CC-06)  | ✅ 完成 |
| `domain.actionable-recommendation` | domain/actionable-recommendation.schema.json | Reporting Module (CC-07) | ✅ 完成 |
| `api.conflict-pre-check-response` | api/conflict-pre-check-response.schema.json | Strategy Module (CC-06) | ✅ 完成 |
| `domain.technical-indicator` | domain/technical-indicator.schema.json | Market Intelligence | ✅ 完成 |

> **⚠️ 类型防御规则 (Type Coercion Rule)**：`domain.technical-indicator` schema 中 `value`、`macd.value`、`macd.signal`、`macd.histogram` 字段均为 `number | string` 联合类型。这是因为 DB 层（`text('indicator_data', { mode: 'json' }).$type<Record<string, unknown>>()`）无 schema 级类型保证，API 序列化后数值可能退化为 string。**前端消费端必须使用 `safeFixed()` 防御性格式化，禁止直接调用 `.toFixed()`。** 详见 GLOSSARY.md 市场数据术语节。

#### Data Architecture v0.2 — 新增 Domain Schemas

| Schema ID                    | 文件名 (Drizzle ORM)                        | Canonical Owner              | 状态   |
| ---------------------------- | -------------------------------------------- | ---------------------------- | ------ |
| `domain.ohlcv-bar`           | domain/schema/ohlcv.ts → ohlcvBars           | Market Intelligence          | ✅ 完成 |
| `domain.financial-statement` | domain/schema/financials.ts → financialStatements | Market Intelligence     | ✅ 完成 |
| `domain.company-profile`     | domain/schema/company-profiles.ts → companyProfiles | Market Intelligence   | ✅ 完成 |
| `domain.analyst-rating`      | domain/schema/analyst-ratings.ts → analystRatings | Market Intelligence     | ✅ 完成 |
| `domain.earnings-calendar`   | domain/schema/earnings-calendar.ts → earningsCalendar | Market Intelligence | ✅ 完成 |
| `domain.economic-indicator`  | domain/schema/economic-indicators.ts → economicIndicators | Market Intelligence | ✅ 完成 |
| `domain.domain-event`        | domain/schema/domain-events.ts → domainEvents | Audit & Ops                 | ✅ 完成 |
| `domain.portfolio-snapshot`  | domain/schema/portfolio-snapshots.ts → portfolioSnapshots | Portfolio Module  | ✅ 完成 |
| `domain.embedding`           | domain/schema/embeddings.ts → embeddings      | AI Orchestration            | ✅ 完成 |
| `domain.prompt-version`      | domain/schema/prompt-versions.ts → promptVersions | AI Orchestration        | ✅ 完成 |
| `domain.feature-flag`        | domain/schema/feature-flags.ts → featureFlags | Audit & Ops                 | ✅ 完成 |

### 2.4 Event Payload Schemas

| Schema ID                    | 文件名                                  | 触发模块                 | 状态   |
| ---------------------------- | --------------------------------------- | ------------------------ | ------ |
| `event.strategy-created`     | events/strategy-created.schema.json     | Strategy Module          | ✅ 完成 |
| `event.tactic-generated`     | events/tactic-generated.schema.json     | Tactic & Task Module     | ✅ 完成 |
| `event.task-generated`       | events/task-generated.schema.json       | Tactic & Task Module     | ✅ 完成 |
| `event.task-completed`       | events/task-completed.schema.json       | Tactic & Task Module     | ✅ 完成 |
| `event.portfolio-updated`    | events/portfolio-updated.schema.json    | Portfolio Module         | ✅ 完成 |
| `event.report-generated`     | events/report-generated.schema.json     | Reporting Module         | ✅ 完成 |
| `event.execution-proposed`   | events/execution-proposed.schema.json   | Portfolio Module         | ✅ 完成 |
| `event.execution-approved`   | events/execution-approved.schema.json   | Portfolio Module         | ✅ 完成 |
| `event.execution-submitted`  | events/execution-submitted.schema.json  | Portfolio Module         | ✅ 完成 |
| `event.connector-action-sent`| events/connector-action-sent.schema.json| Connector Hub            | ✅ 完成 |

#### Data Architecture v0.2 — 新增 Event Schemas

| Schema ID                      | 定义位置                                    | 触发模块               | 状态   |
| ------------------------------ | ------------------------------------------- | ---------------------- | ------ |
| `event.recommendation-served`  | domain/events/event-types.ts                | Chat / AI Orchestration | ✅ 完成 |
| `event.tool-invoked`           | domain/events/event-types.ts                | AI Orchestration       | ✅ 完成 |
| `event.market-ingested`        | domain/events/event-types.ts                | Market Intelligence    | ✅ 完成 |
| `event.portfolio-snapshot-taken` | domain/events/event-types.ts              | Portfolio Module       | ✅ 完成 |

---

## 3. Schema 编写规范

### 3.1 文件命名

- 使用 `kebab-case`
- 以 `.schema.json` 结尾
- 命名格式：`{domain}-{entity/action}.schema.json`

### 3.2 Schema 结构

所有 schema 使用 JSON Schema Draft 2020-12，包含以下必填字段：

```jsonc
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://intellinvest.dev/schemas/{category}/{name}.schema.json",
  "title": "Schema 标题",
  "description": "Schema 用途说明",
  "type": "object",
  "properties": { /* ... */ },
  "required": [ /* ... */ ],
  "additionalProperties": false
}
```

### 3.3 版本化

- Schema 通过 `schema_version` 字段（在 envelope 层）版本化
- 不在文件名中编码版本号
- Breaking change 通过 API 路径版本（`/v3/` → `/v4/`）隔离

### 3.4 类型生成

- 从 JSON Schema 自动生成 TypeScript 类型（`packages/contracts/types/`）
- 使用 `json-schema-to-typescript` 或类似工具
- CI 中验证 schema → type 一致性

### 3.5 运行时校验

- 使用 Ajv 编译 schema 为高性能 validator
- Validator 导出自 `packages/contracts/validators/`
- 所有 API 入口和 AI 出口必须执行 schema validation

---

## 4. 优先级排序

### Phase M0（Charter Rebaseline）

- `api.envelope`
- `api.error`
- `ai.request-envelope`
- `ai.response-envelope`
- `ai.error`

### Phase M1（Contract-first Foundation）

- 所有 `domain.*` schemas
- `ai.strategy-generate.*`
- `ai.task-generate.*`
- `api.pagination`

### Phase M2（Core Product Loop）

- `ai.report-generate.*`
- `ai.chat-respond.*`
- 核心 `event.*` schemas

### Phase M3+

- `ai.market-interpret.*`
- 剩余 `event.*` schemas
- Connector-specific schemas

---

## 5. 验证检查清单

在添加新 schema 时，必须确认：

- [ ] 文件放在正确的子目录下（api / ai / domain / events）
- [ ] 已在本文档中注册
- [ ] `$id` 与文件路径一致
- [ ] `additionalProperties: false`（除非有明确理由）
- [ ] 所有必填字段在 `required` 中声明
- [ ] TypeScript 类型已重新生成
- [ ] Ajv validator 已重新编译
- [ ] 关联的 API endpoint 或 AI use case 使用了此 schema
