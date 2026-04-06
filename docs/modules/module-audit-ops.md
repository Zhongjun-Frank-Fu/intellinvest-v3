# Module: Audit & Ops (M-11)

> **关联文档**: [Charter §12.11](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-10 Error Retry Idempotency](../cc/cc-error-retry-idempotency.md) · All Module Specs (all modules emit AuditEvent)

## 1. Purpose

提供不可变的审计日志记录、系统可观测性（日志 / 指标 / 链路追踪）与运维告警能力，确保所有关键操作可追溯、系统健康可监控。

## 2. Responsibilities

- AuditEvent 的接收与持久化（不可变 append-only）
- 审计日志查询与导出
- 系统日志的统一收集与结构化
- 关键指标采集（API 延迟、错误率、AI 调用次数、token 用量）
- trace_id 链路追踪支持
- 运维告警规则配置与触发
- 系统健康检查端点
- 数据保留策略执行（过期数据归档 / 清理）

## 3. Non-Responsibilities

- **不**做业务逻辑判断（纯基础设施）
- **不**修改或删除审计事件（不可变性约束）
- **不**负责业务错误处理（各模块自行处理）
- **不**负责 AI 调用追踪的业务含义（AI Orchestration 记录 AIRun，本模块存储 AuditEvent）
- **不**负责用户通知（通知由业务模块或 Connector Hub 发送）
- **不**拥有其他模块的 domain data

## 4. Owned Canonical Objects

| Entity       | 描述                       | Schema                          |
| ------------ | -------------------------- | ------------------------------- |
| AuditEvent   | 不可变审计事件记录         | domain/audit-event.schema.json  |

### Data Architecture v0.2 — 新增 Canonical Objects

| Entity        | 描述                                                 | Schema                                        |
| ------------- | ---------------------------------------------------- | --------------------------------------------- |
| DomainEvent   | 持久化领域事件 (Layer B, append-only, 3 时间戳)      | domain/schema/domain-events.ts → domainEvents |
| FeatureFlag   | 动态特性开关 (Layer E, global/user scope)            | domain/schema/feature-flags.ts → featureFlags |

**事件持久化策略**:
- `PersistingEventBus` 替代原 `InProcessEventBus`，先持久化再分发
- 每个事件包含 `occurred_at` (发生时间)、`recorded_at` (记录时间)、`processed_at` (处理完成时间)
- 持久化失败不阻塞事件分发 (graceful degradation)
- 新增事件常量: `EVENT_TYPES` (30+ 枚举值)

**新增 Repository**: `EventRepository`, `FeatureFlagRepository`

## 5. Read Models / Projections

| Projection            | 数据来源                          | 消费方                   |
| --------------------- | --------------------------------- | ------------------------ |
| AuditTrail            | AuditEvent (by entity / user)     | Admin UI, Compliance     |
| SystemMetrics         | 运行时指标采集                    | Ops Dashboard            |
| ErrorRateView         | AuditEvent (error type)           | Ops Dashboard            |
| AIUsageSummary        | AuditEvent (module=ai) + AIRun    | Cost Dashboard           |
| TraceView             | AuditEvent (by trace_id)          | Debug / Troubleshooting  |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command              | Input Schema                                    | Output Schema   | 前置条件           |
| -------------------- | ----------------------------------------------- | --------------- | ------------------ |
| recordAuditEvent     | AuditEvent                                      | AuditEvent      | 内部调用           |
| batchRecordEvents    | AuditEvent[]                                    | AuditEvent[]    | 内部调用           |
| configureAlert       | { name, condition, threshold, channel }         | AlertRule       | Admin 权限         |
| updateAlertRule      | { rule_id, condition?, threshold?, enabled? }   | AlertRule       | Admin 权限         |

### 6.2 Queries (读操作)

| Query                  | Input                                    | Output Schema        | 缓存策略   |
| ---------------------- | ---------------------------------------- | -------------------- | ---------- |
| queryAuditEvents       | { entity_type?, entity_id?, actor_id?, module?, date_range?, limit? } | AuditEvent[] | 无缓存 |
| getAuditEvent          | { event_id }                             | AuditEvent           | 不可变     |
| getTraceEvents         | { trace_id }                             | AuditEvent[]         | 无缓存     |
| getSystemHealth        | { }                                      | HealthStatus         | 短 TTL     |
| getMetrics             | { metric_name, date_range, granularity } | MetricDataPoint[]    | 短 TTL     |
| getAlertRules          | { }                                      | AlertRule[]          | 短 TTL     |
| getActiveAlerts        | { }                                      | Alert[]              | 无缓存     |

### 6.3 Events (发出的事件)

| Event                          | Payload Schema                              | 触发条件             |
| ------------------------------ | ------------------------------------------- | -------------------- |
| audit.event.recorded           | { event_id, module, action, entity_type }   | 审计事件记录成功     |
| ops.alert.triggered            | { alert_rule_id, metric, current_value, threshold } | 指标超阈值   |
| ops.alert.resolved             | { alert_rule_id, metric, resolved_at }      | 告警恢复             |
| ops.health.degraded            | { component, status, details }              | 组件健康降级         |

## 7. Inbound Dependencies

| 依赖模块             | 依赖内容                         | 通信方式       |
| -------------------- | -------------------------------- | -------------- |
| Identity & Access    | AuditEvent 写入                  | 事件写入       |
| Strategy             | AuditEvent 写入                  | 事件写入       |
| Tactic & Task        | AuditEvent 写入                  | 事件写入       |
| Portfolio & Execution| AuditEvent 写入                  | 事件写入       |
| Market Intelligence  | AuditEvent 写入                  | 事件写入       |
| Reporting            | AuditEvent 写入                  | 事件写入       |
| AI Orchestration     | AuditEvent 写入                  | 事件写入       |
| Connector Hub        | AuditEvent 写入                  | 事件写入       |
| Community            | AuditEvent 写入                  | 事件写入       |

> 所有模块向 Audit & Ops 写入审计事件。本模块是全系统的审计汇聚点。

## 8. Outbound Dependencies

| 目标模块           | 提供内容                           | 通信方式       |
| ------------------ | ---------------------------------- | -------------- |
| (无业务模块)       | Audit & Ops 不向业务模块推送数据   | -              |
| (外部) 告警渠道    | 告警通知（Email / Slack / PagerDuty）| HTTP         |
| (外部) 日志存储    | 日志归档（可选 S3 / R2）           | HTTP           |

## 9. State Machine

### AuditEvent

```
    AuditEvent 无状态机。
    一旦创建即不可变（immutable），不可修改、不可删除。
```

### AlertRule.status

```
    active ──disable──> inactive ──enable──> active
```

### Alert.status

```
    triggered ──resolve──> resolved
    triggered ──acknowledge──> acknowledged ──resolve──> resolved
```

## 10. Error Modes

| 错误场景                         | 错误码   | 处理策略                             |
| -------------------------------- | -------- | ------------------------------------ |
| 审计事件写入失败                 | E9001    | 重试 (max 3) → 写入本地 fallback 日志 |
| 审计存储空间不足                 | E9002    | 触发紧急告警 + 启动归档              |
| 指标采集超时                     | E9003    | 跳过本次采集，下次重试               |
| 告警渠道不可达                   | E9004    | 重试 → fallback 渠道 → 本地日志记录 |
| trace_id 缺失                    | (降级)   | 生成 orphan trace_id，标记 warning   |
| 查询结果集过大                   | E9005    | 强制分页，返回 partial + 提示缩小范围 |

## 11. Quality Constraints

- **不可变性**：AuditEvent 一旦创建，绝不允许修改或删除
- **性能**：recordAuditEvent < 10ms p95（异步写入）；queryAuditEvents < 200ms p95
- **可靠性**：审计写入失败不得阻塞业务流程（fire-and-forget + fallback）
- **覆盖率**：所有 Command 类操作必须产生 AuditEvent
- **保留策略**：AuditEvent 保留 2 年；系统日志保留 90 天；指标保留 1 年
- **链路完整性**：同一业务流程的所有 AuditEvent 共享 trace_id
- **告警及时性**：告警从触发到通知 < 60s
- **可测试性**：
  - 单元测试：AlertRule 匹配逻辑、AuditEvent 序列化/反序列化、trace_id 关联查询
  - Fallback 测试：模拟 DB 写入失败 → 验证 fallback 本地日志 + 补偿回补机制
  - 不可变性测试：验证 AuditEvent 表无 UPDATE/DELETE 权限（DB 层约束）
  - 性能测试：验证 recordAuditEvent < 10ms p95（fire-and-forget 异步路径）
  - 覆盖率测试：遍历所有 Command 类型 → 验证每种均产生 AuditEvent
  - Fixture：`packages/testing/fixtures/audit.ts` 提供 AuditEvent 样本（各 command_type）

## 12. Audit Reconciliation（审计补偿机制）

### 12.1 问题背景

当审计事件写入数据库失败时（E9001），系统回退到本地 fallback 日志文件。但从 fallback 日志回补到审计数据库的机制此前未显式定义。

### 12.2 AuditReconciliationWorker

```
AuditReconciliationWorker（定时任务，每 15 分钟执行一次）
    │
    ├─ 1. 扫描 fallback 日志目录
    │     路径: {data_dir}/audit-fallback/*.jsonl
    │     文件命名: audit-fallback-{date}-{seq}.jsonl
    │
    ├─ 2. 逐行解析 AuditEvent JSON
    │     ├─ 校验 event_id 格式
    │     └─ 跳过已存在的 event_id（幂等：SELECT EXISTS）
    │
    ├─ 3. 批量写入数据库
    │     ├─ batchRecordEvents（batch size: 100）
    │     ├─ 成功 → 标记该 fallback 文件为已处理（rename → .done）
    │     └─ 失败 → 保留文件，下次重试；连续 3 次失败 → 触发 ops.alert.triggered
    │
    ├─ 4. 清理已处理文件
    │     .done 文件保留 7 天后删除
    │
    └─ 5. 指标上报
          audit.reconciliation.processed_count  — 本次回补条数
          audit.reconciliation.pending_files    — 待处理文件数
          audit.reconciliation.failure_count    — 回补失败次数
```

### 12.3 Fallback 日志格式

```jsonc
// audit-fallback-2026-03-13-001.jsonl（每行一个 AuditEvent JSON）
{"event_id":"...","event_type":"...","timestamp":"...","trace_id":"...","actor_id":"...","module":"...","action":"...","payload":{...}}
{"event_id":"...","event_type":"...","timestamp":"...","trace_id":"...","actor_id":"...","module":"...","action":"...","payload":{...}}
```

### 12.4 保障与约束

| 约束 | 说明 |
|------|------|
| 幂等性 | 按 event_id 去重，重复写入无副作用 |
| 顺序性 | 回补不保证严格时序，但 AuditEvent 自带 timestamp 字段 |
| 数据完整性 | Fallback 文件使用 fsync 刷盘，防止进程崩溃丢失 |
| 告警 | pending_files > 0 持续 1 小时 → ops.alert.triggered |
| 容量 | 单文件上限 10MB，超出则滚动到新文件 |

---

## 13. OpenTelemetry 可观测性集成规范

### 13.1 OTEL SDK 初始化

```typescript
// 所有 Cloudflare Container 实例在启动时初始化 OTEL SDK
const otelConfig = {
  service_name: "intellinvest-api",
  service_version: process.env.APP_VERSION,    // e.g. "3.0.0"
  deployment_environment: process.env.NODE_ENV, // dev | staging | prod
  exporter: {
    protocol: "otlp/http",                     // OTLP over HTTP (Cloudflare 兼容)
    endpoint: process.env.OTEL_EXPORTER_ENDPOINT,
    headers: { "Authorization": "Bearer ${OTEL_API_KEY}" }
  }
};
```

### 13.2 W3C Trace Context 传播

| 阶段 | 行为 |
|------|------|
| HTTP 入口 | 读取 `traceparent` header（W3C Trace Context）；缺失时生成新 trace |
| 模块间调用 | 通过 AsyncLocalStorage 传播 `traceparent` |
| 外部 API 调用 | 写入 `traceparent` header（AI Provider / Broker API） |
| DomainEvent | `trace_id` 字段对应 W3C trace-id（32 hex chars） |
| AuditEvent | 从当前 span context 读取 `trace_id` + `span_id` |

**traceparent 格式**：`{version}-{trace-id}-{parent-id}-{trace-flags}`
```
示例：00-4bf92f3577b86cd3a2b7c14f10e6e5b0-00f067aa0ba902b7-01
```

> **兼容性**：现有 `X-Trace-Id` header（CC-04 §6）继续支持，服务端优先读取 `traceparent`，缺失则降级读取 `X-Trace-Id`；响应始终返回两者。

### 13.3 Span 命名规范

| 场景 | Span 名称格式 | 示例 |
|------|--------------|------|
| HTTP 请求 | `{method} {route}` | `POST /api/v3/strategies` |
| 模块间调用 | `{module}.{operation}` | `strategy.generate` |
| 数据库查询 | `db.{operation} {table}` | `db.select strategies` |
| AI 调用 | `ai.{provider}.{model}` | `ai.anthropic.claude-sonnet` |
| 外部 API | `ext.{service}.{operation}` | `ext.broker.submit_order` |
| 事件发布 | `event.publish {event_type}` | `event.publish strategy.version.created` |

### 13.4 Metric 指标规范

| 指标名 | 类型 | 单位 | 属性 | 说明 |
|--------|------|------|------|------|
| `http.server.request.duration` | Histogram | ms | method, route, status_code | API 延迟 |
| `http.server.active_requests` | UpDownCounter | 1 | — | 当前并发请求 |
| `ai.request.duration` | Histogram | ms | provider, model, use_case | AI 调用延迟 |
| `ai.request.tokens` | Counter | 1 | provider, model, token_type(input/output) | Token 用量 |
| `db.query.duration` | Histogram | ms | operation, table | 数据库延迟 |
| `event.publish.count` | Counter | 1 | event_type, source_module | 事件发布数 |
| `audit.reconciliation.pending` | Gauge | 1 | — | 待回补文件数 |

**属性基数控制**：
- `route` 使用参数化路径（`/api/v3/strategies/:id`），不使用实际 ID
- `status_code` 仅保留 2xx/4xx/5xx 分组，不记录具体码
- 禁止将 `user_id`、`trace_id` 作为 metric 属性（基数爆炸）

### 13.5 导出与后端

| 环境 | 导出方式 | 后端 |
|------|----------|------|
| Production | OTLP/HTTP → Collector | Grafana Cloud（或 Cloudflare Analytics Engine） |
| Staging | OTLP/HTTP → Collector | 同 prod（独立 dataset） |
| Development | Console exporter | 终端输出 |

### 13.6 告警集成

M-11 告警规则（§2）基于 OTEL metric 触发：

| 告警 | 基于指标 | 阈值 |
|------|----------|------|
| API 延迟 | `http.server.request.duration` p95 | > 500ms 持续 5min |
| 错误率 | `http.server.request.duration` status_code=5xx 比率 | > 5% 持续 3min |
| AI 超时 | `ai.request.duration` p95 | > 30s 持续 3min |
| 审计回补积压 | `audit.reconciliation.pending` | > 0 持续 1h |

---

## 14. 跨模块接口契约

### 14.1 AuditEvent 投递保证（MOD-010）

所有模块向 M-11 写入 AuditEvent 时的投递语义和失败处理规则：

| 属性 | 规则 | 说明 |
|------|------|------|
| 投递语义 | **at-most-once**（fire-and-forget） | 审计写入失败不阻塞业务流程 |
| 补偿机制 | Fallback 日志 → AuditReconciliationWorker 回补（§12） | 最终达到 at-least-once |
| 幂等性 | 按 `event_id` 去重 | 回补时重复写入无副作用 |
| 时序保证 | 无严格时序保证 | AuditEvent 自带 `timestamp`，查询时按 timestamp 排序 |
| 调用方式 | 异步（不 await 写入结果） | `recordAuditEvent` 返回 void，错误在内部处理 |

```typescript
// packages/contracts/src/audit-contract.ts
interface AuditContract {
  /**
   * 写入审计事件（fire-and-forget）。
   * 调用方不应 await 此方法的结果，也不应依赖写入成功。
   * 失败时内部自动降级到 fallback 日志。
   */
  recordAuditEvent(event: AuditEvent): void;
}
```

**调用方约束**：
- 业务模块在 Command 执行**成功后**发送 AuditEvent，不在事务内发送
- AuditEvent 的 `payload` 不包含完整实体快照（避免过大），仅包含变更摘要
- 敏感字段（密码、token）禁止出现在 AuditEvent 中

### 14.2 模块可观测性契约（MOD-211）

每个业务模块必须满足的最低可观测性要求，确保 M-11 能提供全系统视图：

| 要求 | 标准 | 验证方式 |
|------|------|---------|
| **AuditEvent 覆盖** | 所有 Command 操作必须产生 AuditEvent | CI 检查：每个 command handler 调用 `recordAuditEvent` |
| **trace_id 传播** | 所有模块间同步调用必须传播 trace_id | 中间件自动注入（§13.2 W3C Trace Context） |
| **错误码标准化** | 所有错误返回 CC-10 定义的错误码 | TypeScript 类型约束 |
| **Health Check** | 每个模块暴露 `healthCheck()` 方法 | M-11 `getSystemHealth` 聚合调用 |
| **Metric 上报** | 使用 §13.4 定义的标准 metric 名称 | OTEL SDK 自动采集（HTTP/DB 层） |

```typescript
// packages/contracts/src/observable-module-contract.ts
interface ObservableModule {
  /** 模块标识 */
  readonly moduleName: string;

  /** 健康检查 */
  healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'down';
    details?: Record<string, unknown>;
  }>;
}
```

**M-11 聚合**：`getSystemHealth` 并行调用所有模块的 `healthCheck()`，超时 3s 视为 `down`。

## 15. Open Questions

- [ ] 审计日志存储选型？— SQLite (dev) / PostgreSQL (prod)，超期数据归档到 R2
- [ ] 是否需要 Admin UI？— 建议 M3 阶段简易版本
- [ ] 告警渠道优先级？— 建议初期 Email only，M3 加 Slack
- [ ] 是否需要 SIEM 集成？— v3 初期不需要
- [ ] AuditEvent 是否需要加密存储？— 建议敏感字段（before/after_snapshot）加密
- [ ] 指标采集方案？— 建议 Cloudflare Analytics Engine 或自建简易 metrics table
