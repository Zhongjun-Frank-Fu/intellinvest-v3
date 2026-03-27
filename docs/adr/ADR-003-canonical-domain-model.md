# ADR-003: Canonical Domain Model

| 字段     | 值                                    |
| -------- | ------------------------------------- |
| 状态     | Proposed                              |
| 日期     | 2026-03-11                            |
| 决策人   | Tech Lead / Backend Lead              |
| 关联     | PROJECT_CHARTER_v3.md §6, SSOT_MATRIX.md, GLOSSARY.md |

---

## 1. 背景

v2 的领域模型存在以下问题：

1. **实体边界模糊** — `InvestmentPlan` 同时承担了 strategy、tactic、task 三层语义
2. **版本化缺失** — 策略修改直接覆盖，无法回溯历史版本
3. **状态机不明确** — Task 的生命周期状态散落在业务代码中，没有统一定义
4. **AI 产物未建模** — prompt、AI 运行记录没有对应实体，无法追溯
5. **执行链不完整** — 从"AI 建议"到"用户审批"到"Broker 执行"缺乏中间实体

v3 需要一个清晰的、面向领域的 canonical domain model。

---

## 2. 决策

采用以下领域模型作为系统的 canonical data model。所有模块、API、UI、AI 契约必须基于此模型。

---

## 3. 领域划分（Bounded Contexts）

```
┌─────────────────────────────────────────────────────────────────┐
│                        Identity Context                         │
│  User · UserProfile                                             │
├─────────────────────────────────────────────────────────────────┤
│                       Planning Context                          │
│  UserGoal · Strategy · StrategyVersion                          │
├─────────────────────────────────────────────────────────────────┤
│                      Execution Context                          │
│  Tactic · Task · DailyTask · TaskExecutionLog                   │
├─────────────────────────────────────────────────────────────────┤
│                      Portfolio Context                          │
│  Portfolio · Position · ExecutionIntent · OrderRequest           │
│  OrderResult                                                    │
├─────────────────────────────────────────────────────────────────┤
│                   Market Intelligence Context                   │
│  MarketSnapshot · NewsItem · SentimentSnapshot                  │
├─────────────────────────────────────────────────────────────────┤
│                      Reporting Context                          │
│  Report · ReportVersion                                         │
├─────────────────────────────────────────────────────────────────┤
│                     AI Platform Context                         │
│  PromptSpec · AIRun                                             │
├─────────────────────────────────────────────────────────────────┤
│                     Connector Context                           │
│  ConnectorAccount · ConnectorAction                             │
├─────────────────────────────────────────────────────────────────┤
│                    Community Context                            │
│  PublishedStrategy · StrategyReview · CloneRecord               │
├─────────────────────────────────────────────────────────────────┤
│                       Audit Context                             │
│  AuditEvent                                                     │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. 实体详细定义

### 4.1 Identity Context

#### User

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      | 系统唯一标识             |
| email             | string      | unique, not null        | 登录邮箱                 |
| password_hash     | string      | not null                | Argon2 hash              |
| display_name      | string      | not null                | 显示名称                 |
| status            | enum        | active/suspended/deleted | 账户状态                 |
| onboarding_status | enum        | pending/in_progress/completed | 引导状态             |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### UserProfile

| 字段                | 类型        | 约束           | 说明                     |
| ------------------- | ----------- | -------------- | ------------------------ |
| id                  | UUID v7     | PK             |                          |
| user_id             | UUID v7     | FK → User, unique | 一对一                |
| risk_tolerance      | enum        | low/moderate/high/aggressive | 风险承受能力     |
| investment_horizon  | enum        | short/medium/long | 投资期限              |
| monthly_budget      | decimal     | >= 0           | 每月可投资金额           |
| experience_level    | enum        | beginner/intermediate/advanced | 经验水平         |
| preferred_assets    | string[]    | optional       | 偏好资产类型             |
| updated_at          | timestamp   | not null       |                          |

---

### 4.2 Planning Context

#### UserGoal

| 字段              | 类型        | 约束               | 说明                     |
| ----------------- | ----------- | ------------------ | ------------------------ |
| id                | UUID v7     | PK                 |                          |
| user_id           | UUID v7     | FK → User          |                          |
| title             | string      | not null           | 目标标题                 |
| description       | string      | optional           | 目标描述                 |
| target_amount     | decimal     | optional           | 目标金额                 |
| target_date       | date        | optional           | 目标日期                 |
| priority          | integer     | 1-5                | 优先级                   |
| status            | enum        | active/achieved/abandoned | 目标状态            |
| created_at        | timestamp   | not null           |                          |
| updated_at        | timestamp   | not null           |                          |

#### Strategy

| 字段              | 类型        | 约束               | 说明                     |
| ----------------- | ----------- | ------------------ | ------------------------ |
| id                | UUID v7     | PK                 |                          |
| user_id           | UUID v7     | FK → User          |                          |
| goal_id           | UUID v7     | FK → UserGoal      |                          |
| name              | string      | not null           | 策略名称                 |
| current_version   | integer     | not null           | 当前版本号               |
| status            | enum        | draft/active/paused/archived | 策略状态          |
| created_at        | timestamp   | not null           |                          |
| updated_at        | timestamp   | not null           |                          |

#### StrategyVersion

| 字段              | 类型        | 约束               | 说明                     |
| ----------------- | ----------- | ------------------ | ------------------------ |
| id                | UUID v7     | PK                 |                          |
| strategy_id       | UUID v7     | FK → Strategy      |                          |
| version           | integer     | not null           | 版本号（auto-increment） |
| methodology       | string      | not null           | 投资方法论描述           |
| asset_allocation  | jsonb       | not null           | 资产配置方案             |
| risk_parameters   | jsonb       | not null           | 风险参数                 |
| constraints       | jsonb       | optional           | 约束条件                 |
| rationale         | string      | optional           | AI 生成的推理说明        |
| ai_run_id         | UUID v7     | FK → AIRun, optional | 关联的 AI 运行记录     |
| change_reason     | string      | optional           | 版本变更原因             |
| created_at        | timestamp   | not null           | 创建即不可变             |

**不可变性约束**：StrategyVersion 一旦创建不可修改。修改策略 = 创建新 StrategyVersion。

---

### 4.3 Execution Context

#### Tactic

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| strategy_version_id | UUID v7   | FK → StrategyVersion    |                          |
| title             | string      | not null                | 战术标题                 |
| description       | string      | not null                | 战术描述                 |
| action_type       | enum        | buy/sell/hold/rebalance/monitor/research | 动作类型 |
| target_asset      | string      | optional                | 目标资产                 |
| frequency         | enum        | once/daily/weekly/monthly/quarterly | 执行频率       |
| parameters        | jsonb       | optional                | 战术参数（金额、百分比等）|
| priority          | integer     | 1-5                     | 优先级                   |
| status            | enum        | active/paused/completed/cancelled | 状态            |
| ai_run_id         | UUID v7     | FK → AIRun, optional    | 关联 AI 运行             |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### Task

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| tactic_id         | UUID v7     | FK → Tactic             |                          |
| title             | string      | not null                | 任务标题                 |
| description       | string      | optional                | 任务描述                 |
| action_type       | enum        | buy/sell/hold/rebalance/monitor/research/alert | 动作类型 |
| target_asset      | string      | optional                | 目标资产                 |
| target_quantity   | decimal     | optional                | 目标数量/金额            |
| due_date          | date        | optional                | 截止日期                 |
| status            | enum        | pending/active/completed/skipped/cancelled | 状态    |
| ai_run_id         | UUID v7     | FK → AIRun, optional    |                          |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### DailyTask

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| task_id           | UUID v7     | FK → Task               |                          |
| scheduled_date    | date        | not null                | 计划执行日期             |
| category          | enum        | must/should/optional    | 优先分类                 |
| status            | enum        | pending/in_progress/completed/skipped/deferred | 状态 |
| completion_note   | string      | optional                | 完成备注                 |
| completed_at      | timestamp   | optional                |                          |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### TaskExecutionLog

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| daily_task_id     | UUID v7     | FK → DailyTask          |                          |
| action_taken      | string      | not null                | 实际执行的动作描述       |
| outcome           | enum        | success/partial/failed/skipped | 结果              |
| actual_quantity   | decimal     | optional                | 实际执行数量             |
| actual_price      | decimal     | optional                | 实际执行价格             |
| deviation_note    | string      | optional                | 偏差说明                 |
| order_result_id   | UUID v7     | FK → OrderResult, optional | 关联交易结果          |
| created_at        | timestamp   | not null                |                          |

---

### 4.4 Portfolio Context

#### Portfolio

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| user_id           | UUID v7     | FK → User               |                          |
| connector_account_id | UUID v7  | FK → ConnectorAccount, optional | 关联 Broker 账户 |
| name              | string      | not null                | 组合名称                 |
| portfolio_type    | enum        | live/paper/mock         | 组合类型                 |
| base_currency     | string      | default "USD"           | 基础货币                 |
| status            | enum        | active/archived         | 状态                     |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### Position

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| portfolio_id      | UUID v7     | FK → Portfolio          |                          |
| symbol            | string      | not null                | 资产代码                 |
| asset_type        | enum        | stock/etf/bond/crypto/cash | 资产类型              |
| quantity          | decimal     | not null                | 持有数量                 |
| cost_basis        | decimal     | not null                | 成本基准                 |
| current_price     | decimal     | optional                | 最新价格（快照）         |
| market_value      | decimal     | optional                | 当前市值（计算值）       |
| unrealized_pnl    | decimal     | optional                | 未实现盈亏（计算值）     |
| last_synced_at    | timestamp   | optional                | 最后同步时间             |
| updated_at        | timestamp   | not null                |                          |

#### ExecutionIntent

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| user_id           | UUID v7     | FK → User               |                          |
| portfolio_id      | UUID v7     | FK → Portfolio          |                          |
| daily_task_id     | UUID v7     | FK → DailyTask, optional | 关联的每日任务          |
| intent_type       | enum        | buy/sell/rebalance      | 意图类型                 |
| symbol            | string      | not null                | 目标资产                 |
| quantity          | decimal     | not null                | 建议数量                 |
| rationale         | string      | optional                | 建议理由                 |
| risk_level        | enum        | low/medium/high         | 风险等级                 |
| risk_warnings     | string[]    | optional                | 风险警告                 |
| status            | enum        | proposed/approved/rejected/expired | 状态           |
| proposed_by       | enum        | ai/user/system          | 提议来源                 |
| ai_run_id         | UUID v7     | FK → AIRun, optional    | 关联 AI 运行             |
| expires_at        | timestamp   | optional                | 意图过期时间             |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### OrderRequest

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| execution_intent_id | UUID v7   | FK → ExecutionIntent    |                          |
| portfolio_id      | UUID v7     | FK → Portfolio          |                          |
| order_type        | enum        | market/limit/stop       | 订单类型                 |
| side              | enum        | buy/sell                | 买卖方向                 |
| symbol            | string      | not null                | 资产代码                 |
| quantity          | decimal     | not null                | 数量                     |
| limit_price       | decimal     | optional                | 限价（limit order）      |
| time_in_force     | enum        | day/gtc/ioc             | 有效期                   |
| idempotency_key   | string      | unique                  | 幂等键                   |
| approved_by       | UUID v7     | FK → User               | 审批人                   |
| approved_at       | timestamp   | not null                | 审批时间                 |
| status            | enum        | pending/submitted/filled/partial/cancelled/failed | 状态 |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### OrderResult

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| order_request_id  | UUID v7     | FK → OrderRequest       |                          |
| external_order_id | string      | optional                | Broker 端订单 ID         |
| filled_quantity   | decimal     | not null                | 成交数量                 |
| filled_price      | decimal     | not null                | 成交均价                 |
| commission        | decimal     | optional                | 佣金                     |
| status            | enum        | filled/partial/cancelled/rejected | 结果状态        |
| raw_response      | jsonb       | optional                | Broker 原始响应          |
| completed_at      | timestamp   | not null                |                          |
| created_at        | timestamp   | not null                |                          |

---

### 4.5 Market Intelligence Context

#### MarketSnapshot

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| snapshot_date     | date        | not null                | 快照日期                 |
| snapshot_time     | timestamp   | not null                | 精确时间                 |
| indices           | jsonb       | not null                | 主要指数数据             |
| trend_bias        | enum        | bullish/neutral/bearish | 趋势偏向                 |
| volatility_regime | enum        | low/normal/high/extreme | 波动状态                 |
| key_drivers       | string[]    | optional                | 关键驱动因素             |
| source            | string      | not null                | 数据源标识               |
| created_at        | timestamp   | not null                |                          |

#### NewsItem

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| title             | string      | not null                | 标题                     |
| summary           | string      | optional                | 摘要                     |
| source_name       | string      | not null                | 来源名称                 |
| source_url        | string      | not null                | 原文链接                 |
| published_at      | timestamp   | not null                | 发布时间                 |
| relevance_score   | decimal     | 0-1                     | 相关性评分               |
| symbols           | string[]    | optional                | 相关资产代码             |
| sentiment         | enum        | positive/neutral/negative | 情绪标签               |
| created_at        | timestamp   | not null                |                          |

#### SentimentSnapshot

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| snapshot_date     | date        | not null                | 快照日期                 |
| sentiment_regime  | enum        | fear/neutral/greed      | 情绪状态                 |
| fear_greed_index  | integer     | 0-100                   | 恐贪指数                 |
| confidence        | decimal     | 0-1                     | 置信度                   |
| data_sources      | string[]    | not null                | 数据来源列表             |
| ai_run_id         | UUID v7     | FK → AIRun, optional    |                          |
| created_at        | timestamp   | not null                |                          |

---

### 4.6 Reporting Context

#### Report

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| user_id           | UUID v7     | FK → User               |                          |
| report_type       | enum        | daily/weekly/monthly/strategy_review | 报告类型      |
| period_start      | date        | not null                | 报告期起始               |
| period_end        | date        | not null                | 报告期结束               |
| current_version   | integer     | not null                | 当前版本号               |
| status            | enum        | generating/ready/failed | 状态                     |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### ReportVersion

| 字段                | 类型        | 约束                    | 说明                     |
| ------------------- | ----------- | ----------------------- | ------------------------ |
| id                  | UUID v7     | PK                      |                          |
| report_id           | UUID v7     | FK → Report             |                          |
| version             | integer     | not null                | 版本号                   |
| content             | jsonb       | not null                | 结构化报告内容           |
| summary             | string      | not null                | 报告摘要                 |
| recommendations     | jsonb       | optional                | 调优建议                 |
| input_snapshot      | jsonb       | not null                | 生成时的输入快照（可追溯）|
| ai_run_id           | UUID v7     | FK → AIRun              | 关联 AI 运行             |
| created_at          | timestamp   | not null                |                          |

---

### 4.7 AI Platform Context

#### PromptSpec

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| prompt_id         | string      | PK                      | 唯一标识（如 strategy-generate）|
| version           | string      | PK (compound)           | semver                   |
| use_case          | string      | not null                | AI use case 名称         |
| description       | string      | not null                | 用途描述                 |
| system_template   | text        | not null                | system prompt 模板       |
| user_template     | text        | not null                | user prompt 模板         |
| model_preference  | string[]    | not null                | 模型偏好列表             |
| temperature       | decimal     | 0-2                     | 温度参数                 |
| max_tokens        | integer     | not null                | 最大 token              |
| input_schema_ref  | string      | not null                | 输入 schema 引用         |
| output_schema_ref | string      | not null                | 输出 schema 引用         |
| is_active         | boolean     | default true            | 是否启用                 |
| created_at        | timestamp   | not null                |                          |

#### AIRun

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| trace_id          | UUID v7     | not null, indexed       | 链路追踪 ID             |
| use_case          | string      | not null                | AI use case              |
| prompt_id         | string      | not null                | 使用的 prompt            |
| prompt_version    | string      | not null                | 使用的 prompt 版本       |
| provider_id       | string      | not null                | 使用的 provider          |
| model_id          | string      | not null                | 使用的模型               |
| input_hash        | string      | not null                | 输入 hash（不存原文）    |
| output_valid      | boolean     | not null                | 输出是否合规             |
| fallback_used     | boolean     | default false           | 是否使用 fallback        |
| latency_ms        | integer     | not null                | 延迟毫秒                 |
| token_input       | integer     | not null                | 输入 token               |
| token_output      | integer     | not null                | 输出 token               |
| error_message     | string      | optional                | 错误信息                 |
| created_at        | timestamp   | not null                |                          |

---

### 4.8 Connector Context

#### ConnectorAccount

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| user_id           | UUID v7     | FK → User               |                          |
| connector_type    | enum        | broker/email/messaging  | 连接器类型               |
| provider_name     | string      | not null                | 供应商名称（alpaca, gmail 等）|
| status            | enum        | connected/disconnected/error | 连接状态             |
| credentials_ref   | string      | not null                | 密钥引用（不存明文）     |
| metadata          | jsonb       | optional                | 连接器元数据             |
| last_synced_at    | timestamp   | optional                |                          |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

#### ConnectorAction

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| connector_account_id | UUID v7  | FK → ConnectorAccount   |                          |
| action_type       | enum        | send_order/send_email/send_message/sync_data | 动作类型 |
| payload           | jsonb       | not null                | 动作参数                 |
| status            | enum        | pending/submitted/success/failed | 执行状态          |
| result            | jsonb       | optional                | 执行结果                 |
| error_message     | string      | optional                | 错误信息                 |
| idempotency_key   | string      | unique                  | 幂等键                   |
| trace_id          | UUID v7     | not null                | 链路追踪                 |
| created_at        | timestamp   | not null                |                          |
| updated_at        | timestamp   | not null                |                          |

---

### 4.9 Community Context

#### PublishedStrategy

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| strategy_version_id | UUID v7   | FK → StrategyVersion    | 发布的策略版本           |
| author_id         | UUID v7     | FK → User               | 作者                     |
| title             | string      | not null                | 发布标题                 |
| description       | string      | not null                | 策略描述                 |
| tags              | string[]    | optional                | 标签                     |
| visibility        | enum        | public/unlisted         | 可见性                   |
| clone_count       | integer     | default 0               | 被克隆次数               |
| rating_avg        | decimal     | optional                | 平均评分                 |
| rating_count      | integer     | default 0               | 评分次数                 |
| status            | enum        | active/removed          | 状态                     |
| published_at      | timestamp   | not null                |                          |

#### CloneRecord

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| source_published_id | UUID v7   | FK → PublishedStrategy  | 来源                     |
| target_strategy_id  | UUID v7   | FK → Strategy           | 克隆生成的策略           |
| cloned_by         | UUID v7     | FK → User               | 克隆者                   |
| created_at        | timestamp   | not null                |                          |

---

### 4.10 Audit Context

#### AuditEvent

| 字段              | 类型        | 约束                    | 说明                     |
| ----------------- | ----------- | ----------------------- | ------------------------ |
| id                | UUID v7     | PK                      |                          |
| trace_id          | UUID v7     | not null, indexed       | 链路追踪 ID             |
| actor_id          | string      | not null                | user_id 或 "system"     |
| actor_type        | enum        | user/system/ai          | 行为主体类型             |
| module            | string      | not null                | 来源模块                 |
| action            | string      | not null                | 动作名称                 |
| entity_type       | string      | not null                | 操作的实体类型           |
| entity_id         | UUID v7     | not null                | 操作的实体 ID            |
| before_snapshot   | jsonb       | optional                | 变更前快照               |
| after_snapshot    | jsonb       | optional                | 变更后快照               |
| metadata          | jsonb       | optional                | 附加元数据               |
| created_at        | timestamp   | not null                | 不可修改                 |

**不可变性约束**：AuditEvent 一旦创建，不可修改、不可删除。

---

## 5. 实体关系总图

```
User ──1:1──> UserProfile
User ──1:N──> UserGoal
User ──1:N──> Portfolio
User ──1:N──> ConnectorAccount

UserGoal ──1:N──> Strategy
Strategy ──1:N──> StrategyVersion (immutable)
StrategyVersion ──1:N──> Tactic
Tactic ──1:N──> Task
Task ──1:N──> DailyTask
DailyTask ──1:N──> TaskExecutionLog

Portfolio ──1:N──> Position
Portfolio ──0:1──> ConnectorAccount

ExecutionIntent ──1:1──> OrderRequest (on approve)
OrderRequest ──1:1──> OrderResult (on complete)
TaskExecutionLog ──0:1──> OrderResult

Report ──1:N──> ReportVersion (immutable)
ReportVersion ──M:1──> AIRun

StrategyVersion ──0:1──> AIRun
Tactic ──0:1──> AIRun
SentimentSnapshot ──0:1──> AIRun

PublishedStrategy ──M:1──> StrategyVersion
CloneRecord ──M:1──> PublishedStrategy
CloneRecord ──M:1──> Strategy

ConnectorAccount ──1:N──> ConnectorAction
```

---

## 6. 与 v2 的迁移映射

| v2 实体             | v3 对应                                    | 变更说明                       |
| ------------------- | ------------------------------------------ | ------------------------------ |
| User                | User + UserProfile                         | 拆分凭证与偏好                 |
| Preference          | UserProfile                                | 合并到 profile                 |
| InvestmentPlan      | StrategyVersion + Tactic + Task            | 拆分为三层                     |
| DailyPlan           | DailyTask (批量)                           | 日计划 = DailyTask 集合        |
| ChecklistItem       | DailyTask                                  | 重命名，增加状态机             |
| Execution           | ExecutionIntent + OrderRequest + OrderResult| 拆分为三阶段                   |
| PortfolioSnapshot   | Portfolio + Position                       | 分离容器与持仓                 |
| ChatSession/Message | (保留为交互记录，非 canonical)             | 降级为 read model              |
| StrategyTemplate    | (合并到 Community PublishedStrategy)       | 预置模板 = 系统发布的策略      |
| MockExecution 等    | (测试 fixture，不入 domain model)          | 移至 packages/testing          |

---

## 7. 考虑过的替代方案

### 7.1 Event Sourcing

- **排除理由**：初期复杂度过高；CRUD + audit log 已满足可追溯需求；可在 M6 hardening 阶段重新评估

### 7.2 单一 Plan 实体（保持 v2 结构）

- **排除理由**：Strategy/Tactic/Task 三层语义不同，混在一个表里导致职责不清、查询复杂

### 7.3 NoSQL / Document Store

- **排除理由**：关系型数据（用户→策略→任务→执行）天然适合 RDBMS；jsonb 字段已覆盖半结构化需求
