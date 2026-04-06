# CC-02: Command Taxonomy

> **关联文档**: [Charter §14.1](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [CC-03 Event Taxonomy](cc-event-taxonomy.md) · [CC-10 Error Retry](cc-error-retry-idempotency.md) · [Module Spec Index](../modules/MODULE_SPEC_INDEX.md)

> 本文档定义系统中所有命令类型的分类、语义约束与执行规则。

---

## 1. 命令类型定义

### 1.1 Query（只读查询）

| 属性       | 约束                                     |
| ---------- | ---------------------------------------- |
| 语义       | 只读，无副作用                           |
| 幂等性     | 天然幂等（多次调用结果相同）             |
| 缓存       | 可缓存（根据 TTL 策略）                 |
| 审计       | 不需要 AuditEvent（读不改数据）          |
| 认证       | 需要（除 public 页面外）                 |
| trace_id   | 可选                                     |

**示例**：
```
getStrategy(strategy_id) → Strategy + StrategyVersion
getDailyTasks(user_id, date) → DailyTask[]
getPortfolio(portfolio_id) → Portfolio + Position[]
getMarketSnapshot(date) → MarketSnapshot
getLatestSnapshot() → MarketSnapshot (含 is_stale, data_age_minutes)
getSnapshotRange(start_date, end_date) → MarketSnapshot[]
getLatestSentiment() → SentimentSnapshot
getNews(date_range?, symbols?, limit?) → NewsItem[]
getCurrentMarketState() → MarketState (composite)
getAssetQuote(symbol) → AssetQuote
getAssetQuotes(symbols[]) → AssetQuote[] (max 50 symbols)
browseStrategies(sort_by?, tags?, search?, limit?, offset?) → PublishedStrategy[]
getPublishedStrategy(published_strategy_id) → PublishedStrategy + StrategyReview[]
getLeaderboard(period?, limit?) → LeaderboardEntry[]
getMyPublished(user_id) → PublishedStrategy[]
getCloneHistory(user_id) → CloneRecord[]
getReviewsForStrategy(published_strategy_id, limit?) → StrategyReview[]
```

---

### 1.2 Generate（AI 生成）

| 属性       | 约束                                     |
| ---------- | ---------------------------------------- |
| 语义       | 触发 AI 生成新内容并持久化               |
| 幂等性     | 幂等（相同输入可安全重试，生成新版本而非覆盖）|
| 缓存       | 不可缓存                                 |
| 审计       | 必须写入 AuditEvent                      |
| 认证       | 需要                                     |
| trace_id   | 必须                                     |
| AI 约束    | 必须通过 AI Orchestrator 调用            |

**示例**：
```
generateStrategy(goal_id) → Strategy + StrategyVersion    [创建新版本]
generateTactics(strategy_version_id) → Tactic[]           [基于策略生成]
generateTasks(tactic_id) → Task[]                          [基于战术生成]
generateReport(user_id, period) → Report + ReportVersion   [基于数据生成]
generateDailyTasks(user_id, date) → DailyTask[]           [规则实例化，非 AI]
generateSentiment(date) → SentimentSnapshot                [基于 NewsItem[] AI 分析]
generateMarketInterpretation(date) → MarketSnapshot (enriched) [基于 snapshot + news AI 解读]
reviseStrategy(strategy_id) → Strategy + StrategyVersion      [基于现有策略生成新版本]
retryTaskGeneration(tactic_id) → Task[]                        [重试失败的任务生成]
```

**幂等性说明**：重复调用 `generateStrategy(goal_id)` 会创建新的 StrategyVersion，而非覆盖旧版本。因此是安全可重试的。

---

### 1.3 Update（修改 Canonical Object）

| 属性       | 约束                                     |
| ---------- | ---------------------------------------- |
| 语义       | 修改一个 canonical object 的状态或数据   |
| 幂等性     | 基于版本号的乐观锁（optimistic locking）|
| 缓存       | 不可缓存                                 |
| 审计       | 必须写入 AuditEvent（含 before/after snapshot）|
| 认证       | 需要                                     |
| 授权       | 仅 canonical owner module 可执行         |
| trace_id   | 必须                                     |

**示例**：
```
updateProfile(fields) → UserProfile                [Identity Module]
updateDailyTaskStatus(id, status) → DailyTask      [Task Module]
updateTacticStatus(id, status) → Tactic            [Task Module]
updatePosition(id, fields) → Position              [Portfolio Module]
activateStrategy(strategy_id, auto_activate?: boolean, force?: boolean) → Strategy  [Strategy Module]
publishStrategy(strategy_version_id, title, description, tags) → PublishedStrategy   [Community Module]
unpublishStrategy(published_strategy_id) → PublishedStrategy                        [Community Module]
reviewStrategy(published_strategy_id, rating, comment?) → StrategyReview            [Community Module]
updateReview(review_id, rating?, comment?) → StrategyReview                         [Community Module]
deleteReview(review_id) → void                                                       [Community Module]
cloneStrategy(published_strategy_id, goal_id) → CloneRecord + Strategy              [Community Module]
reportStrategy(published_strategy_id, reason) → void                                [Community Module]
importStrategy(source_published_strategy_id, goal_id) → Strategy                    [Community Module]
createGoal(user_id, title, description) → UserGoal                                   [Strategy Module]
updateGoal(goal_id, fields) → UserGoal                                               [Strategy Module]
abandonGoal(goal_id) → UserGoal                                                      [Strategy Module]
achieveGoal(goal_id) → UserGoal                                                      [Strategy Module]
pauseStrategy(strategy_id) → Strategy                                                [Strategy Module]
archiveStrategy(strategy_id) → Strategy                                              [Strategy Module]
updateTaskStatus(task_id, status) → Task                                             [Task Module]
logTaskExecution(daily_task_id, execution_data) → TaskExecutionLog                   [Task Module]
patchDailyPlan(user_id, date, operations) → DailyTask[]                              [Task Module]
resolveConflict(user_id, date, resolution) → DailyTask[]                             [Task Module]
proposeExecution(portfolio_id, symbol, quantity, intent_type, rationale) → ExecutionIntent [Portfolio Module]
recordOrderResult(order_request_id, result) → OrderResult                            [Portfolio Module]
archivePortfolio(portfolio_id) → Portfolio                                           [Portfolio Module]
```

**乐观锁**：Update 操作应携带 `expected_version`，如果服务端版本不匹配则返回 409 Conflict。

---

### 1.4 Approve（用户审批）

| 属性       | 约束                                     |
| ---------- | ---------------------------------------- |
| 语义       | 用户审批一个待执行的动作                 |
| 幂等性     | 幂等（对同一 intent 重复 approve 无副作用）|
| 缓存       | 不可缓存                                 |
| 审计       | 必须写入 AuditEvent                      |
| 认证       | 需要                                     |
| 授权       | **必须由 user actor 触发，不可自动化**   |
| trace_id   | 必须                                     |

**示例**：
```
approveExecution(execution_intent_id) → OrderRequest
rejectExecution(execution_intent_id) → ExecutionIntent (status=rejected)
```

**关键约束**：Approve 命令**绝不可**由系统自动触发。即使 AI 推荐"立即执行"，也必须经过用户确认。

---

### 1.5 Execute（执行外部动作）

| 属性       | 约束                                     |
| ---------- | ---------------------------------------- |
| 语义       | 向外部系统发送不可逆的动作               |
| 幂等性     | 基于 idempotency_key 去重                |
| 缓存       | 不可缓存                                 |
| 审计       | 必须写入 AuditEvent                      |
| 认证       | 需要                                     |
| 前置条件   | **必须先有对应的 Approve**               |
| trace_id   | 必须                                     |

**示例**：
```
submitOrder(order_request_id) → OrderResult           [需先 approveExecution]
sendNotification(action) → ConnectorAction             [需先 approve 或 policy check]
syncBrokerPositions(connector_account_id) → Position[]  [sync 除外]
```

**idempotency_key**：每个 Execute 操作必须携带唯一的 idempotency_key。外部系统如果支持幂等（如 Alpaca），则传递此 key；如不支持，则在 Connector Hub 层做去重。

> **注意（MOD-106）**：Execute 是逻辑命令类型，定义"向外部系统发送不可逆动作"的语义约束。对于**金融交易执行**，其物理实现为多阶段 Saga 流程（Intent → Approval → PolicyCheck → OrderSubmission → ResultRecording），完整流程定义见 [CC-08 Execution Approval Flow](cc-execution-approval-flow.md)。本节定义 Execute 的通用约束（幂等性、审计、前置条件），CC-08 定义金融交易的具体编排。

---

### 1.6 Notify（发送通知）

| 属性       | 约束                                     |
| ---------- | ---------------------------------------- |
| 语义       | 向用户发送通知（非业务状态变更）         |
| 幂等性     | 幂等（重复发送无副作用，但可能打扰用户）|
| 缓存       | 不可缓存                                 |
| 审计       | 可选                                     |
| 认证       | 系统级（不需要用户认证，由系统触发）     |
| trace_id   | 可选                                     |

**示例**：
```
notifyTaskDue(user_id, daily_task_id) → Notification
notifyReportReady(user_id, report_id) → Notification
notifyPriceAlert(user_id, symbol, price) → Notification
```

---

### 1.7 Sync（同步外部数据）

| 属性       | 约束                                     |
| ---------- | ---------------------------------------- |
| 语义       | 从外部系统拉取数据到 canonical store     |
| 幂等性     | 基于 last_sync_at 的增量同步             |
| 缓存       | 不可缓存                                 |
| 审计       | 必须写入 AuditEvent                      |
| 认证       | 系统级或用户触发                         |
| 冲突解决   | Broker 数据为权威，手动输入标记 override |
| trace_id   | 必须                                     |

**示例**：
```
syncBrokerPositions(connector_account_id) → Position[]
syncMarketData(symbols, date) → MarketSnapshot
syncNews(keywords, date_range) → NewsItem[]
```

---

## 2. 命令路由矩阵

| 命令类型     | 调用入口                         | 执行者                     |
| ------------ | -------------------------------- | -------------------------- |
| Query        | Web App, Chat, API               | 对应 Module 的 query handler |
| Generate     | Web App, Chat, Scheduler         | 对应 Module → AI Orchestrator |
| Update       | Web App, Chat, API               | Canonical owner module     |
| Approve      | Web App **only**                 | Portfolio & Execution Module |
| Execute      | System (post-approve)            | Connector Hub Module       |
| Notify       | System (event-driven)            | Connector Hub / Web App    |
| Sync         | Scheduler, User trigger          | Connector Hub → Target Module |

---

## 3. 命令信封（Command Envelope）

所有命令（Query 除外）必须包含以下信封：

```typescript
interface CommandEnvelope<T> {
  command_id: string;        // 命令唯一 ID (UUID v7)
  command_type: CommandType; // query | generate | update | approve | execute | notify | sync
  actor_id: string;          // user_id 或 "system"
  trace_id: string;          // 链路追踪 ID
  timestamp: string;         // ISO8601
  idempotency_key?: string;  // Execute 类型必填
  expected_version?: number; // Update 类型可选（乐观锁）
  payload: T;                // typed per command
}
```

---

## 4. 命令→事件映射规则

每个成功执行的写入命令应发出对应事件：

| 命令类型     | 发出事件                       | 事件时机               |
| ------------ | ------------------------------ | ---------------------- |
| Generate     | `{entity}.generated`           | 持久化完成后           |
| Update       | `{entity}.{field}.changed`     | 持久化完成后           |
| Approve      | `execution.order.approved`     | 审批完成后             |
| Execute      | `execution.order.submitted`    | 提交外部系统后         |
| Sync         | `{entity}.synced`              | 同步完成后             |
| Notify       | (可选) `notification.sent`     | 发送后                 |

---

## 5. 错误处理通则

| 错误类型               | HTTP 状态码 | 重试策略               |
| ---------------------- | ----------- | ---------------------- |
| 认证失败               | 401         | 不重试，刷新 token     |
| 授权失败               | 403         | 不重试                 |
| 输入校验失败           | 422         | 不重试，修正输入       |
| 资源不存在             | 404         | 不重试                 |
| 版本冲突（乐观锁）     | 409         | 重新获取 → 重试       |
| 业务规则违反           | 422         | 不重试                 |
| 外部服务失败           | 502/503     | 指数退避重试           |
| 内部错误               | 500         | 不重试，写入告警       |
