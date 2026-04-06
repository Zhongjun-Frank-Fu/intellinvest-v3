# CC-03: Event Taxonomy

> **关联文档**: [Charter §14.2](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [CC-02 Command Taxonomy](cc-command-taxonomy.md) · [CC-10 Error Retry](cc-error-retry-idempotency.md) · [Module Spec Index](../modules/MODULE_SPEC_INDEX.md)
>
> **实现规格**: TECH_SPEC_v3.md §12（EventBus 接口、DomainEvent 信封、双实现切换）

> 本文档定义系统中所有事件的分类、命名规范、payload 结构与消费规则。

---

## 1. 事件命名规范

### 1.1 命名格式

```
{domain}.{entity}.{past_tense_verb}
```

- **domain**：领域名称（strategy, task, portfolio, market, report, execution, connector, community, audit, ai, user, chat）
- **entity**：实体名称（version, batch, status, order, snapshot, action, run）
- **verb**：过去时态动词（created, generated, changed, updated, proposed, approved, submitted, completed, failed, sent）

### 1.2 命名示例

```
strategy.version.created       ✅ 正确
strategy.created               ✅ 正确（entity = strategy itself）
strategyCreated                ❌ 错误（应用 dot notation）
strategy.version.create        ❌ 错误（应用过去时）
STRATEGY_VERSION_CREATED       ❌ 错误（应用 lowercase dot notation）
```

---

## 2. 全局事件注册表

### 2.1 Strategy Domain

| Event                        | 生产者           | Payload 关键字段                           | 触发条件 | 实现状态 |
| ---------------------------- | ---------------- | ------------------------------------------ | -------- | -------- |
| `goal.created`               | Strategy Module  | goal_id, user_id, title                    | 新目标创建 | 计划中 |
| `goal.updated`               | Strategy Module  | goal_id, user_id, changes                  | 目标修改 | ✅ 已实现 |
| `goal.deleted`               | Strategy Module  | goal_id, user_id                           | 目标删除 | ✅ 已实现 |
| `goal.status.changed`        | Strategy Module  | goal_id, old_status, new_status            | 目标状态变更 | 计划中 |
| `strategy.created`           | Strategy Module  | strategy_id, goal_id, user_id, version_id  | 新策略创建 | ✅ 已实现 |
| `strategy.version.created`   | Strategy Module  | strategy_id, new_version_id, old_version_id, version | 新版本创建 | ✅ 已实现 |
| `strategy.activated`         | Strategy Module  | strategy_id, user_id                       | 策略激活 | ✅ 已实现 |
| `strategy.paused`            | Strategy Module  | strategy_id, previous_status               | 策略暂停 | ✅ 已实现 |
| `strategy.archived`          | Strategy Module  | strategy_id, user_id                       | 策略归档 | ✅ 已实现 |
| `strategy.updated`           | Strategy Module  | strategy_id, user_id                       | 策略修改 | ✅ 已实现 |
| `strategy.deleted`           | Strategy Module  | strategy_id, user_id                       | 策略删除 | ✅ 已实现 |
| `strategy.refined`           | Strategy Module  | strategy_id, version_id, from_version, to_version, ai_run_id | AI 精炼 | ✅ 已实现 |
| `strategy.evaluated`         | Strategy Module  | strategy_id, fitness_score, ai_run_id      | 适配度评估 | ✅ 已实现 |
| `strategy.tasks_generated`   | Strategy Module  | strategy_id, tactic_id, count              | 策略级批量任务生成 | ✅ 已实现 |
| `strategy.status.changed`    | Strategy Module  | strategy_id, old_status, new_status        | 策略状态变更（通用） | 计划中 |

### 2.2 Task Domain

| Event                            | 生产者           | Payload 关键字段                           | 触发条件 | 实现状态 |
| -------------------------------- | ---------------- | ------------------------------------------ | -------- | -------- |
| `tactic.created`                 | Strategy Module  | tactic_id, strategy_id, action_type        | 新战术创建 | ✅ 已实现 |
| `tactic.updated`                 | Strategy Module  | tactic_id, changes                         | 战术修改 | ✅ 已实现 |
| `tactic.deleted`                 | Strategy Module  | tactic_id, strategy_id                     | 战术删除 | ✅ 已实现 |
| `tactic.refined`                 | Strategy Module  | tactic_id, ai_run_id                       | AI 精炼战术 | ✅ 已实现 |
| `tactic.tasks_regenerated`       | Strategy Module  | tactic_id, count                           | 战术级任务重新生成 | ✅ 已实现 |
| `task.generated`                 | Task Module      | user_id, strategy_id, tasks_created, trigger | 任务生成完成 | ✅ 已实现 |
| `task.completed`                 | Task Module      | task_id, user_id                           | 任务完成 | ✅ 已实现 |
| `task.skipped`                   | Task Module      | task_id, user_id                           | 任务跳过 | ✅ 已实现 |
| `task.batch_created`             | Task Module      | user_id, count, strategy_id                | 批量任务创建 | ✅ 已实现 |
| `tactic.batch.generated`         | Task Module      | strategy_version_id, tactic_ids[], count   | AI 生成 Tactic | 计划中 |
| `tactic.status.changed`          | Task Module      | tactic_id, old_status, new_status          | 战术状态变更 | 计划中 |
| `task.status.changed`            | Task Module      | task_id, old_status, new_status            | 任务状态变更 | 计划中 |
| `daily-task.batch.created`       | Task Module      | user_id, date, count                       | 每日任务实例化 | 计划中 |
| `daily-task.status.changed`      | Task Module      | daily_task_id, old_status, new_status      | 每日任务状态变更 | 计划中 |
| `daily-task.conflict.detected`   | Task Module      | user_id, date, conflicts[]                 | 检测到跨策略冲突 | 计划中 |
| `daily-task.conflict.resolved`   | Task Module      | user_id, date, resolution_type             | 冲突已解决 | 计划中 |
| `tactic.generation.failed`       | Task Module      | strategy_version_id, error_code            | Tactic 生成失败 | 计划中 |

### 2.3 Portfolio Domain

| Event                          | 生产者            | Payload 关键字段                          | 触发条件 | 实现状态 |
| ------------------------------ | ----------------- | ----------------------------------------- | -------- | -------- |
| `portfolio.created`            | Portfolio Module  | portfolio_id, user_id, type               | 新组合创建 | ✅ 已实现 |
| `portfolio.updated`            | Portfolio Module  | portfolio_id, user_id                     | 组合修改 | ✅ 已实现 |
| `portfolio.deleted`            | Portfolio Module  | portfolio_id, user_id                     | 组合删除 | ✅ 已实现 |
| `portfolio.position_added`     | Portfolio Module  | portfolio_id, symbol, quantity, asset_type | 新增持仓 | ✅ 已实现 |
| `portfolio.position_removed`   | Portfolio Module  | portfolio_id, position_id, symbol         | 移除持仓 | ✅ 已实现 |
| `portfolio.linked`             | Portfolio Module  | portfolio_id, strategy_id                 | 关联策略 | ✅ 已实现 |
| `portfolio.unlinked`           | Portfolio Module  | portfolio_id, strategy_id                 | 取消关联 | ✅ 已实现 |
| `portfolio.sync_requested`     | Portfolio Module  | portfolio_id                              | 请求同步 | ✅ 已实现 |
| `portfolio.synced`             | Portfolio Module  | portfolio_id, positions_count, sync_source | 同步完成 | 计划中 |
| `portfolio.snapshot.taken`     | Portfolio Module  | portfolio_id, snapshot_date, total_value  | 每日快照 | 计划中 |

### 2.4 Execution Domain

| Event                          | 生产者            | Payload 关键字段                          | 触发条件             |
| ------------------------------ | ----------------- | ----------------------------------------- | -------------------- |
| `execution.proposed`           | Execution Module  | intent_id, user_id, symbol, quantity, proposed_by | 交易意图提出  |
| `execution.approved`           | Execution Module  | intent_id, user_id, approved_by           | 用户审批通过         |
| `execution.rejected`           | Execution Module  | intent_id, user_id, reason                | 用户拒绝             |
| `execution.filled`             | Execution Module  | intent_id, filled_quantity, filled_price   | 订单成交             |
| `execution.intent.expired`     | Execution Module  | intent_id                                 | 意图过期（计划中）   |
| `execution.order.submitted`    | Connector Hub     | order_request_id, external_order_id       | 提交至 Broker（计划中） |
| `execution.order.failed`       | Connector Hub     | order_request_id, error_message           | 订单失败（计划中）   |

> **命名说明（v0.2 对齐）**: 代码实现采用简化命名 `execution.{proposed|approved|rejected|filled}`，省略了 `intent/order` 中间层。原 spec 中的 `execution.intent.*` / `execution.order.*` 保留为计划中的细粒度事件。

### 2.5 Market Domain

| Event                          | 生产者            | Payload 关键字段                          | 触发条件             |
| ------------------------------ | ----------------- | ----------------------------------------- | -------------------- |
| `market.snapshot.updated`      | Market Intel.     | snapshot_id, date, trend_bias, volatility  | 市场数据更新        |
| `market.news.ingested`         | Market Intel.     | date, items_count, sources[]              | 新闻数据入库         |
| `sentiment.snapshot.updated`   | Market Intel.     | snapshot_id, date, sentiment_regime       | 情绪数据更新         |
| `market.regime.changed`        | Market Intel.     | old_regime, new_regime, volatility_index  | 市场体制变更 | ✅ 已实现 |
| `market.data-source.unhealthy` | Market Intel.     | source_name, error, last_success_at       | 数据源不可用 | 计划中 |
| `market.ingested`              | Market Intel.     | source, symbols[], data_type, record_count | 市场数据批量入库 | 计划中 |

### 2.6 Reporting Domain

| Event                          | 生产者            | Payload 关键字段                          | 触发条件             |
| ------------------------------ | ----------------- | ----------------------------------------- | -------------------- |
| `report.generated`             | Reporting Module  | report_id, type, user_id                  | 报告生成完成 | ✅ 已实现 |
| `report.generation.started`    | Reporting Module  | report_id, type, period_start, period_end | 开始生成报告 | 计划中 |
| `report.version.generated`     | Reporting Module  | report_id, version, ai_run_id             | 报告版本生成完成 | 计划中 |
| `report.generation.failed`     | Reporting Module  | report_id, error_code, error_message      | 报告生成失败 | 计划中 |

### 2.7 AI Domain

| Event                          | 生产者             | Payload 关键字段                          | 触发条件             |
| ------------------------------ | ------------------ | ----------------------------------------- | -------------------- |
| `ai.run.completed`             | AI Orchestration   | run_id, use_case, latency_ms, output_valid | AI 调用成功         |
| `ai.run.failed`                | AI Orchestration   | run_id, use_case, error_code, fallback_used | AI 调用失败        |
| `ai.provider.unhealthy`        | AI Orchestration   | provider_id, error, last_success_at       | Provider 异常        |
| `ai.prompt.registered`         | AI Orchestration   | prompt_id, version, use_case              | 新 prompt 注册       |
| `recommendation.served`        | Chat / AI Orch.    | trace_id, user_id, intent, ai_run_id, card_type | AI 投资建议已推送给用户 (v0.2) |
| `tool.invoked`                 | AI Orchestration   | trace_id, tool_name, input_summary, latency_ms | AI 工具调用记录 (v0.2) |
| `portfolio.snapshot.taken`     | Portfolio Module   | portfolio_id, snapshot_date, total_value   | 每日投资组合快照完成 (v0.2) |

### 2.8 Connector Domain

| Event                          | 生产者            | Payload 关键字段                          | 触发条件             |
| ------------------------------ | ----------------- | ----------------------------------------- | -------------------- |
| `connector.registered`           | Connector Hub   | connector_id, user_id, type               | 连接器注册 | ✅ 已实现 |
| `connector.connected`            | Connector Hub   | connector_id, user_id                     | 连接建立 | ✅ 已实现 |
| `connector.disconnected`         | Connector Hub   | connector_id, user_id                     | 连接断开 | ✅ 已实现 |
| `connector.deleted`              | Connector Hub   | connector_id, user_id                     | 连接器删除 | ✅ 已实现 |
| `connector.account.error`        | Connector Hub   | connector_account_id, error_code          | 连接异常 | 计划中 |
| `connector.action.submitted`     | Connector Hub   | action_id, action_type, provider_name     | 外部动作已提交 | 计划中 |
| `connector.action.succeeded`     | Connector Hub   | action_id, action_type, result_summary    | 外部动作成功 | 计划中 |
| `connector.action.failed`        | Connector Hub   | action_id, action_type, error_message     | 外部动作失败 | 计划中 |
| `connector.sync.completed`       | Connector Hub   | connector_account_id, sync_type           | 数据同步完成 | 计划中 |

### 2.9 Identity Domain

| Event                          | 生产者            | Payload 关键字段                          | 触发条件             |
| ------------------------------ | ----------------- | ----------------------------------------- | -------------------- |
| `user.registered`                | Identity Module   | user_id, email                            | 新用户注册           |
| `user.logged_in`                 | Identity Module   | user_id                                   | 用户登录             |
| `user.logged_out`                | Identity Module   | user_id                                   | 用户登出             |
| `user.profile.updated`          | Identity Module   | user_id, changed_fields[]                 | 偏好更新             |
| `user.password.changed`         | Identity Module   | user_id                                   | 密码修改（含重置）   |
| `user.password_reset.requested` | Identity Module   | user_id, email                            | 请求密码重置         |
| `user.onboarding.completed`     | Identity Module   | user_id                                   | 引导完成             |
| `user.status.changed`           | Identity Module   | user_id, old_status, new_status           | 账户状态变更         |

### 2.10 Community Domain

| Event                            | 生产者            | Payload 关键字段                          | 触发条件             |
| -------------------------------- | ----------------- | ----------------------------------------- | -------------------- |
| `community.strategy_published`   | Community Module  | published_strategy_id, author_id, title   | 策略发布 | ✅ 已实现 |
| `community.strategy_unlisted`    | Community Module  | published_strategy_id, author_id          | 策略下架 | ✅ 已实现 |
| `community.strategy_cloned`      | Community Module  | clone_record_id, source_id, cloned_by     | 策略被克隆 | ✅ 已实现 |
| `community.review_added`         | Community Module  | review_id, published_strategy_id, rating  | 策略被评价 | ✅ 已实现 |
| `community.strategy.reported`    | Community Module  | published_strategy_id, reporter_id, reason | 策略被举报 | 计划中 |

> **命名说明（v0.2 对齐）**: 代码采用下划线命名 `community.strategy_published` 而非点分命名 `community.strategy.published`。两种形式均有效，保持代码一致性优先。

### 2.11 Chat Domain

| Event                            | 生产者            | Payload 关键字段                          | 触发条件             |
| -------------------------------- | ----------------- | ----------------------------------------- | -------------------- |
| `chat.message.sent`              | Chat BFF          | message_id, session_id, user_id, content_length | 用户发送消息     |
| `chat.message.received`          | Chat BFF          | message_id, session_id, ai_run_id, has_actions | AI 响应完成        |
| `chat.action.proposed`           | Chat BFF          | action_id, session_id, action_type, user_id | AI 提出可操作建议   |
| `chat.action.confirmed`          | Chat BFF          | action_id, session_id, action_type, result | 用户确认执行 action |
| `chat.action.dismissed`          | Chat BFF          | action_id, session_id, action_type        | 用户忽略 action      |
| `chat.session.created`           | Chat BFF          | session_id, user_id                       | 新会话创建           |
| `chat.session.cleared`           | Chat BFF          | session_id, user_id, message_count        | 用户清除会话         |

### 2.12 Audit & Ops Domain

| Event                            | 生产者            | Payload 关键字段                          | 触发条件             |
| -------------------------------- | ----------------- | ----------------------------------------- | -------------------- |
| `audit.api_request`              | Audit & Ops       | method, url, status_code, user_id, latency_ms | API 请求审计 | ✅ 已实现 |
| `audit.event.recorded`           | Audit & Ops       | event_id, module, action, entity_type     | 审计事件记录 | 计划中 |
| `ops.alert.triggered`            | Audit & Ops       | alert_rule_id, metric, current_value, threshold | 运维告警触发 | 计划中 |
| `ops.alert.resolved`             | Audit & Ops       | alert_rule_id, metric, resolved_at        | 运维告警解除 | 计划中 |
| `ops.health.degraded`            | Audit & Ops       | component, status, details                | 系统健康降级 | 计划中 |

---

## 3. 事件 Payload 通用结构

```typescript
interface DomainEvent<T> {
  /** 事件唯一 ID */
  event_id: string;           // UUID v7

  /** 事件类型（dot notation） */
  event_type: string;         // e.g. "strategy.version.created"

  /** 事件发生时间 */
  timestamp: string;          // ISO8601

  /** 链路追踪 ID */
  trace_id: string;           // UUID

  /** 行为主体 */
  actor_id: string;           // user_id 或 "system"
  actor_type: 'user' | 'system' | 'ai';

  /** 来源模块 */
  source_module: string;      // e.g. "strategy", "task", "portfolio"

  /** typed payload */
  payload: T;

  /** schema 版本 */
  schema_version: string;     // e.g. "1.0.0"
}
```

### 3.1 CloudEvents 标准映射

当事件需要跨系统传输（Webhook 推送、外部消息队列、M5+ 事件总线迁移）时，DomainEvent 按以下规则映射到 [CloudEvents v1.0](https://cloudevents.io/) 规范：

| DomainEvent 字段 | CloudEvents 属性 | 转换规则 |
|------------------|-----------------|---------|
| `event_id` | `id` | 直接映射（UUID v7） |
| `event_type` | `type` | 前缀 `dev.intellinvest.` + event_type（如 `dev.intellinvest.strategy.version.created`） |
| `timestamp` | `time` | 直接映射（RFC 3339 / ISO 8601） |
| `source_module` | `source` | 格式 `/intellinvest/{source_module}`（如 `/intellinvest/strategy`） |
| `schema_version` | `dataschemaversion`（扩展） | 直接映射 |
| `trace_id` | `traceparent`（扩展） | W3C Trace Context 格式（见 M-11 §13.2） |
| `actor_id` + `actor_type` | `subject` | 格式 `{actor_type}:{actor_id}` |
| `payload` | `data` | 直接映射 |
| — | `specversion` | 固定 `1.0` |
| — | `datacontenttype` | 固定 `application/json` |

**v3 立场**：内部 EventBus 使用 DomainEvent 原生格式；仅在 Webhook 推送（CC-18 §9）和外部集成场景中转换为 CloudEvents。M5+ 若迁移到外部消息队列（Kafka/NATS），全面采用 CloudEvents 信封。

#### 3.1.1 Webhook 推送安全约束

| 约束 | 规则 | 说明 |
|------|------|------|
| trace_id 脱敏 | Webhook 推送中 `traceparent` 扩展字段**不包含**内部 trace_id | 防止内部链路信息泄露给外部系统 |
| trace_id 替代 | 使用独立的 `webhook_delivery_id` 作为 Webhook 链路标识 | 外部方用此 ID 关联请求 |
| actor_id 脱敏 | `subject` 字段使用哈希值 `user:{hash(actor_id)}` | 不暴露真实 user_id 给外部 |
| payload 最小化 | 仅包含外部方需要的业务数据，排除内部 metadata | 如 `source_module`、`schema_version` 不推送 |
| 签名强制 | 所有 Webhook 推送必须附带 HMAC-SHA256 签名（CC-18 §5.2） | — |

---

## 4. 消费规则

### 4.1 必须遵守

| 规则                                     | 说明                                   |
| ---------------------------------------- | -------------------------------------- |
| 消费方必须处理重复事件（幂等）           | 事件可能因重试或网络问题重复到达       |
| 消费方不得依赖事件顺序                   | 除非在同一有序通道中                   |
| 事件是通知，不是命令                     | 消费方自行决定是否和如何响应           |
| 事件 payload 是快照                      | 消费方不需要回查生产者获取完整数据     |
| 消费方失败不影响生产者                   | 事件发出后生产者不关心消费结果         |
| 消费方建议维护去重窗口                   | 基于 `event_id` 去重，窗口 ≥ 5 分钟    |

### 4.1.1 事件去重规范

| 层级 | 去重机制 | 窗口 | 存储 |
|------|---------|------|------|
| EventBus（生产侧） | 发布前按 `event_id` 检查（Set） | 5 分钟 | 内存 Set（单实例）；多实例用 KV |
| 消费方（消费侧） | 处理前按 `event_id` 查重 | ≥ 5 分钟 | 各消费方自行维护（内存或数据库 unique 约束） |
| Webhook 推送（外部） | 按 `event_id`（CloudEvents `id`）去重 | 由接收方决定 | 接收方负责 |

**去重窗口选择依据**：
- 最长重试周期 = 3 次 × 指数退避（1s + 2s + 4s）≈ 7s；保守取 5 分钟覆盖网络抖动和延迟重试
- 超过去重窗口的重复事件视为异常，记录 warning 日志但仍交给消费方幂等处理

### 4.2 事件消费关系

| 事件                           | 消费者                               | 消费动作                     |
| ------------------------------ | ------------------------------------ | ---------------------------- |
| strategy.version.created       | Task Module                          | 可触发 tactic 重新生成       |
| strategy.status.changed        | Task Module                          | 策略激活时触发 tactic 生成（需 status=active + 有未处理的 version） |
| strategy.version.created       | Reporting Module                     | 记录策略变更用于报告         |
| strategy.version.created       | Community Module                     | 标记该策略已发布的 PublishedStrategy 为 is_outdated=true（CF-03：源策略已有新版本，社区发布内容可能过时） |
| strategy.status.changed        | Community Module                     | 当 new_status=archived 时：标记该策略已发布的 PublishedStrategy 为 source_archived=true（QS-F4F1-02：源策略已终止，社区应提示作者处理） |
| tactic.batch.generated         | Task Module                          | 可触发 task 生成             |
| execution.order.completed      | Portfolio Module                     | 更新 Position                |
| execution.order.completed      | Task Module                          | 更新 TaskExecutionLog        |
| market.snapshot.updated        | Dashboard (read model)               | 刷新市场展示                 |
| market.news.ingested           | Audit & Ops                          | 记录新闻入库审计             |
| market.news.ingested           | Market Intelligence (self)           | 评估是否触发 sentiment generation（当日新闻达阈值） |
| sentiment.snapshot.updated     | Dashboard (read model)               | 刷新情绪指标展示             |
| sentiment.snapshot.updated     | Audit & Ops                          | 记录情绪快照审计             |
| market.data-source.unhealthy   | Audit & Ops                          | 触发运维告警（数据源故障）   |
| report.version.generated       | Web App                              | 通知用户报告就绪             |
| ai.run.failed                  | Audit & Ops                          | 记录告警                     |
| ai.provider.unhealthy          | Audit & Ops                          | 触发运维告警                 |
| connector.action.failed        | Audit & Ops                          | 记录告警                     |
| chat.action.confirmed          | 目标模块（Task/Portfolio/Strategy）  | 执行对应命令：task_modify → Task Module, trade_propose → Portfolio Module, strategy_revise/goal_create/strategy_generate → Strategy Module |
| chat.message.sent              | Audit & Ops                          | 记录用户 AI 交互             |
| community.strategy.published   | Audit & Ops                          | 记录发布审计事件             |
| community.strategy.unpublished | Audit & Ops                          | 记录下架审计事件             |
| community.strategy.cloned      | Audit & Ops                          | 记录克隆审计事件             |
| community.strategy.cloned      | Community Module (self)              | 递增 source PublishedStrategy.clone_count |
| community.strategy.reviewed    | Audit & Ops                          | 记录评价审计事件             |
| community.strategy.reviewed    | Community Module (self)              | 更新 PublishedStrategy.rating_avg / rating_count |
| community.strategy.reported    | Audit & Ops                          | 记录举报审计事件 + 触发运维告警 |
| community.strategy.reported    | Community Module (self)              | 累计举报计数，达阈值自动下架（见 [M-10 §11.2](../modules/module-community.md)） |

---

## 5. 事件存储与传输

### 5.1 EventBus 抽象层

所有模块通过统一的 `IEventBus` 接口发布和订阅事件，底层传输可切换而不影响业务代码。

```typescript
// packages/domain/src/events/event-bus.ts
interface IEventBus {
  /** 发布事件（fire-and-forget，不阻塞调用方） */
  publish(event: DomainEvent): Promise<void>;
  /** 订阅特定事件类型 */
  subscribe(eventType: string, handler: EventHandler): void;
  /** 取消订阅 */
  unsubscribe(eventType: string, handler: EventHandler): void;
}

type EventHandler = (event: DomainEvent) => Promise<void>;
```

**实现切换策略**：

| 阶段 | IEventBus 实现 | 包路径 | 说明 |
|------|---------------|--------|------|
| M1-M2 | `InProcessEventBus` | `packages/domain/src/events/in-process-bus.ts` | 基于 Node.js EventEmitter |
| M5+ | `QueueEventBus` | `packages/domain/src/events/queue-bus.ts` | 基于 Cloudflare Queues（ADR-005 §5） |

**切换机制**：通过工厂函数 + 环境变量 `EVENT_BUS_IMPL=in-process|queue` 控制。业务模块仅依赖 `IEventBus` 接口。

### 5.2 初期实现（M1-M2）— InProcessEventBus

| 特性       | 实现方式                     |
| ---------- | ---------------------------- |
| 传输       | In-process EventEmitter（通过 IEventBus 接口） |
| 持久化     | 写入 AuditEvent 表           |
| 重试       | 应用层捕获异常后重试         |
| 顺序保证   | 同一进程内保证               |
| 跨实例     | 不支持（单实例假设）         |

### 5.3 未来演进（M5+）— QueueEventBus

| 特性       | 候选实现                     |
| ---------- | ---------------------------- |
| 传输       | Cloudflare Queues（ADR-005 §5）|
| 持久化     | Event Store（待 ADR）        |
| 重试       | Dead letter queue + retry    |
| 顺序保证   | Per-partition ordering       |
| 跨实例     | 支持（Queue 级别 fan-out）   |

### 5.4 EventBus 可观测性

| 指标 | 采集方式 | 告警阈值 |
|------|----------|----------|
| 事件发布速率 | EventBus 内部计数器 | 无（仅监控） |
| 事件处理延迟 p95 | handler 耗时测量 | > 500ms (warn) |
| handler 失败率 | 异常捕获计数 | > 5% (alert) |
| 未消费事件积压 | Queue depth（M5+） | > 1000 (warn) |

---

## 6. 事件版本化

事件 schema 通过 `schema_version` 字段版本化：

| 版本升级类型     | 处理方式                       |
| ---------------- | ------------------------------ |
| 新增可选字段     | 向后兼容，消费方忽略未知字段   |
| 修改字段类型     | Breaking change，升级 event_type 名称 |
| 删除字段         | Breaking change，升级 event_type 名称 |

### 6.1 Schema 演进规则

**兼容性变更（Non-breaking）**：
- 新增可选字段 — 消费方必须容忍未知字段
- 新增枚举值 — 消费方必须处理 `unknown` 值（不可用 exhaustive switch）
- 新增新事件类型 — 无影响

**破坏性变更（Breaking）**：
- 修改字段类型 / 删除字段 / 修改字段语义 → 必须创建新 event_type（如 `strategy.version.created.v2`）

**弃用时间线**：

| 阶段 | 动作 | 时长 |
|------|------|------|
| 标记弃用 | 旧 event_type 标注 `@deprecated`，新旧并发 | 立即 |
| 双写期 | 发布方同时发出旧版和新版事件 | ≥ 2 个发布周期 |
| 迁移期 | 消费方迁移到新版事件 | ≥ 1 个发布周期 |
| 移除旧版 | 停止发出旧版事件 | 双写期 + 迁移期结束 |

**Migration 工具链**（与 ADR-004 §2.3 Drizzle Kit 对齐）：

| 层级 | 工具 | 说明 |
|------|------|------|
| 数据库 Schema | Drizzle Kit | `drizzle-kit generate` → SQL migration |
| JSON Schema | `packages/contracts/schemas/` | 手动更新 + CI 验证向后兼容 |
| Event Schema | `schema_version` 字段 | 版本号递增 + 双写期 |
| API Schema | CC-18 §2 版本策略 | URL path 版本 `/api/v3/` |

---

## 7. 审计事件特殊规则

AuditEvent 不是普通的领域事件，而是所有事件和命令的审计记录：

| 规则                         | 说明                           |
| ---------------------------- | ------------------------------ |
| 所有写入命令必须生成 AuditEvent | 包括 Generate, Update, Approve, Execute, Sync |
| AuditEvent 不可删除          | immutable append-only          |
| AuditEvent 包含 before/after | Update 类型必须记录变更前后快照 |
| AuditEvent 不触发其他事件    | 避免无限递归                   |

---

## 8. 事件安全规范

### 8.1 事件处理器权限验证

| 规则 | 说明 |
|------|------|
| actor_id 重新验证 | 事件处理器在执行写操作前，**必须**重新验证 `actor_id` 对目标资源的权限 |
| 原因 | 事件异步处理期间，用户权限可能已变更（被封禁、角色变更） |
| 实现 | 处理器调用 `assertOwnership(event.actor_id, resource.user_id)` |
| 例外 | `actor_type: 'system'` 的事件跳过权限检查（系统级操作） |

### 8.2 金融事件去重增强

金融类事件（`execution.*`）的去重窗口必须大于通用事件：

| 事件类型 | 去重窗口 | 原因 |
|----------|---------|------|
| `execution.order.*` | **30 分钟** | Broker 回调可能延迟；重复执行导致双重下单 |
| `execution.intent.*` | **15 分钟** | 意图审批流程可能跨多次交互 |
| 其他事件 | 5 分钟（§4.1.1） | 通用去重窗口 |

### 8.3 消费者审计要求

| 规则 | 说明 |
|------|------|
| 处理结果记录 | 消费方处理事件后，**必须**记录处理结果到日志（success/skip/error） |
| 跳过原因 | 因去重或前置条件不满足跳过的事件，记录 `event_id` + 跳过原因 |
| 错误上报 | 处理失败的事件 `event_id` + `error_code` 必须写入 AuditEvent（`event_type: event.handler.failed`） |
| 延迟监控 | 事件从发布到消费完成的延迟纳入 OTEL metric（`event.handler.duration`，按 `event_type` 分组） |

### 8.4 跨聚合事件顺序保障

| 场景 | 顺序保障 | 实现方式 |
|------|---------|---------|
| 同一实体事件 | **因果顺序** | 事件 payload 含 `version` 或 `sequence_number`；消费方检查版本连续性 |
| 跨实体事件 | **无顺序保障** | 消费方必须容忍乱序；通过 `timestamp` 判断时序 |
| Saga 内事件 | **因果顺序** | Saga orchestrator 按步骤顺序发布；消费方按 `saga_step` 处理 |

---

## 9. 事件 Schema 契约注册表

> **覆盖 MOD-002, MOD-206**: 所有已发布事件的 payload schema 在此冻结，变更必须遵循 §6 版本化规则。

### 9.1 Schema 契约原则

| 原则 | 说明 |
|------|------|
| **Schema 即契约** | §2 全局事件注册表中的 Payload 关键字段定义构成事件 schema 契约；消费方可依赖这些字段的存在性和类型 |
| **生产者保证** | 事件生产者**必须**发布符合注册 schema 的 payload；不得私自新增必填字段或删除已有字段 |
| **消费者容忍** | 消费方**必须**忽略未知字段（forward-compatible），**必须**处理可选字段缺失 |
| **变更流程** | 任何 schema 变更须更新 `packages/contracts/schemas/events/` 对应 JSON Schema → CI 自动检查向后兼容 |
| **订阅者声明** | 每个事件的消费者在 §4.2 事件消费关系中显式列出；新增消费者须更新此表 |

### 9.2 Schema 验证实现

```typescript
// packages/contracts/src/events/validate-event.ts
import Ajv from 'ajv';
import { eventSchemas } from './schemas'; // JSON Schema per event_type

const ajv = new Ajv({ allErrors: true, removeAdditional: false });

export function validateEventPayload(event: DomainEvent): void {
  const schema = eventSchemas[event.event_type];
  if (!schema) {
    throw new Error(`No schema registered for event: ${event.event_type}`);
  }
  const validate = ajv.compile(schema);
  if (!validate(event.payload)) {
    logger.error('Event schema validation failed', {
      event_type: event.event_type,
      event_id: event.event_id,
      errors: validate.errors,
    });
    // 生产环境不阻塞发布，仅告警；CI 阶段阻塞
    if (process.env.NODE_ENV !== 'production') {
      throw new Error(`Event schema validation failed: ${JSON.stringify(validate.errors)}`);
    }
  }
}
```

### 9.3 Schema 文件约定

```
packages/contracts/schemas/events/
  ├── strategy.version.created.v1.json
  ├── strategy.status.changed.v1.json
  ├── execution.order.completed.v1.json
  ├── community.strategy.published.v1.json
  └── ...（每个 §2 注册表中的事件类型对应一个 schema 文件）
```

**CI 检查规则**：
- `schema:check` — 验证所有 schema 文件语法正确
- `schema:compat` — 验证新版 schema 向后兼容旧版（使用 `json-schema-diff`）
- **Breaking change 阻塞 merge**；Non-breaking change 允许但必须更新 `schema_version`

---

## 10. 事件→通知触发映射（SSOT）

> **覆盖 MOD-103, MOD-108**: 本节是事件触发通知的**唯一权威来源**。[CC-14 Notification Strategy](cc-notification-strategy.md) 仅定义通知的投递方式（渠道、频率、模板），不重复定义触发条件。

### 10.1 通知触发规则

| 事件 | 通知接收者 | 通知类型 | 优先级 | 合并策略 |
|------|-----------|---------|--------|---------|
| `execution.intent.proposed` | intent.user_id | 审批提醒 | high | 不合并（每笔独立） |
| `execution.order.completed` | order.user_id | 交易完成 | high | 同一分钟内的同资产订单合并 |
| `execution.order.failed` | order.user_id | 交易失败 | high | 不合并 |
| `report.version.generated` | report.user_id | 报告就绪 | medium | 同类型报告合并 |
| `daily-task.batch.created` | batch.user_id | 每日任务 | medium | 每日仅一条 |
| `community.strategy.cloned` | strategy.author_id | 策略被克隆 | low | 1 小时窗口合并 |
| `community.strategy.reviewed` | strategy.author_id | 新评价 | low | 1 小时窗口合并 |
| `community.strategy.reported` | ops_team | 举报告警 | high | 不合并 |
| `connector.account.disconnected` | account.user_id | 连接断开 | high | 不合并 |
| `user.password.changed` | user_id | 安全通知 | high | 不合并 |

### 10.2 未绑定通知的事件

以下事件**不触发用户通知**（仅供内部消费或审计）：

- `strategy.version.created` — 用户自行触发，无需通知
- `market.snapshot.updated` — 高频事件，通过 Dashboard 实时显示
- `ai.run.*` — 系统内部事件
- `audit.event.recorded` — 仅审计用途
- `ops.alert.*` — 运维通知走独立渠道（非用户通知）

### 10.3 新增事件通知检查清单

新增事件时必须完成：

1. ✅ 在 §2 全局事件注册表中注册事件
2. ✅ 在 §9.3 创建 JSON Schema 文件
3. ✅ 在 §4.2 事件消费关系中声明消费者
4. ✅ 在 §10.1 决定是否触发通知（是 → 添加行；否 → 添加到 §10.2）
5. ✅ 如触发通知 → 在 CC-14 中定义投递模板和渠道配置
