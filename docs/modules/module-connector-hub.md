# Module: Connector Hub (M-09)

> **关联文档**: [Charter §12.9](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-04 Sync Protocols](../cc/cc-sync-protocols.md) · [CC-08 Execution Approval Flow](../cc/cc-execution-approval-flow.md) · [CC-10 Error Retry Idempotency](../cc/cc-error-retry-idempotency.md) · [M-05 Portfolio](module-portfolio-execution.md) · [M-06 Market](module-market-intelligence.md)

## 1. Purpose

提供统一的外部服务适配层，将 Broker、邮件、消息等外部 API 差异封装为标准化 ConnectorAction 接口，使业务模块无需关心具体 provider 协议。

## 2. Responsibilities

- ConnectorAccount 的注册、认证、状态管理（连接 / 断开 / 错误）
- 统一的 ConnectorAction 执行接口（send_order / send_email / send_message / sync_data）
- Provider Adapter 层维护（Alpaca / Gmail / WhatsApp / 未来扩展）
- 凭证安全管理（仅存引用，不存明文密钥）
- 动作幂等性保障（idempotency_key 去重）
- 动作状态追踪（pending → submitted → success / failed）
- 动作重试与 fallback 逻辑
- Provider 健康监控与告警
- OAuth 流程协调（Broker / Gmail 等的授权回调）

## 3. Non-Responsibilities

- **不**决定何时执行交易（由 Portfolio & Execution Module 决定）
- **不**决定何时发送通知（由业务模块决定触发时机）
- **不**拥有持仓或订单数据（Portfolio Module 拥有）
- **不**拥有市场数据（Market Intelligence 负责）
- **不**存储用户密码或明文密钥（仅存 credentials_ref）
- **不**做业务逻辑判断（纯基础设施层）

## 4. Owned Canonical Objects

| Entity           | 描述                       | Schema                                |
| ---------------- | -------------------------- | ------------------------------------- |
| ConnectorAccount | 外部服务连接账户           | domain/connector-account.schema.json  |
| ConnectorAction  | 外部动作执行记录           | domain/connector-action.schema.json   |

## 5. Read Models / Projections

| Projection              | 数据来源                            | 消费方               |
| ----------------------- | ----------------------------------- | -------------------- |
| UserConnections         | ConnectorAccount (by user_id)       | Settings Page        |
| ConnectionHealth        | ConnectorAccount.status + last_sync | Dashboard            |
| ActionHistory           | ConnectorAction (sorted by date)    | Settings Page        |
| ProviderStatus          | 运行时健康检查                      | Audit & Ops          |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command                | Input Schema                                    | Output Schema         | 前置条件                       |
| ---------------------- | ----------------------------------------------- | --------------------- | ------------------------------ |
| registerConnector      | { connector_type, provider_name, auth_params }  | ConnectorAccount      | 已认证                         |
| disconnectConnector    | { connector_account_id }                        | ConnectorAccount      | 属于当前用户                   |
| reconnectConnector     | { connector_account_id, auth_params }           | ConnectorAccount      | 状态为 disconnected / error    |
| executeAction          | { connector_account_id, action_type, payload, idempotency_key } | ConnectorAction | ConnectorAccount connected |
| syncData               | { connector_account_id, sync_type }             | SyncResult            | ConnectorAccount connected     |
| handleOAuthCallback    | { provider_name, code, state }                  | ConnectorAccount      | 有效的 OAuth state             |

### 6.2 Queries (读操作)

| Query                    | Input                          | Output Schema            | 缓存策略   |
| ------------------------ | ------------------------------ | ------------------------ | ---------- |
| listConnectors           | { user_id }                    | ConnectorAccount[]       | 短 TTL     |
| getConnector             | { connector_account_id }       | ConnectorAccount         | 短 TTL     |
| getActionStatus          | { action_id }                  | ConnectorAction          | 无缓存     |
| listActions              | { connector_account_id, limit? } | ConnectorAction[]      | 短 TTL     |
| getSupportedProviders    | { connector_type? }            | ProviderInfo[]           | 长 TTL     |

### 6.3 Events (发出的事件)

| Event                            | Payload Schema                                  | 触发条件             |
| -------------------------------- | ----------------------------------------------- | -------------------- |
| connector.account.connected      | { connector_account_id, provider_name, type }   | 连接成功             |
| connector.account.disconnected   | { connector_account_id, reason }                | 断开连接             |
| connector.account.error          | { connector_account_id, error_code, error_message } | 连接异常         |
| connector.action.submitted       | { action_id, action_type, provider_name }       | 动作已提交           |
| connector.action.succeeded       | { action_id, action_type, result_summary }      | 动作执行成功         |
| connector.action.failed          | { action_id, action_type, error_code, error_message } | 动作执行失败   |
| connector.sync.completed         | { connector_account_id, sync_type, records_count } | 数据同步完成      |
| execution.order.submitted        | { order_request_id, external_order_id } | 订单已提交至 Broker |
| execution.order.completed        | { order_request_id, filled_quantity, filled_price } | 订单成交完成 |
| execution.order.failed           | { order_request_id, error_message } | 订单执行失败       |

## 7. Inbound Dependencies

| 依赖模块            | 依赖内容                               | 通信方式       |
| ------------------- | -------------------------------------- | -------------- |
| Identity & Access   | UserContext                            | 请求 middleware |
| Portfolio           | executeAction (send_order)             | 同步调用       |
| Portfolio           | syncData (Broker 持仓同步)             | 同步调用       |
| Task Module         | executeAction (send_email / send_message) | 同步调用    |
| Reporting           | `report.version.generated` 事件（报告就绪通知触发） | 事件消费 |

## 8. Outbound Dependencies

| 目标模块           | 提供内容                           | 通信方式       |
| ------------------ | ---------------------------------- | -------------- |
| Portfolio          | OrderResult (via callback)         | 事件回调       |
| Audit & Ops        | AuditEvent                         | 事件写入       |
| (外部) Broker API  | 订单提交 / 持仓查询                | HTTP           |
| (外部) Gmail API   | 邮件发送                           | HTTP           |
| (外部) WhatsApp API| 消息发送                           | HTTP           |

## 9. State Machine

### ConnectorAccount.status

```
    disconnected ──connect──> connected
                                  │
                                  ├──(error)──> error ──reconnect──> connected
                                  │                       │
                                  │                       └──disconnect──> disconnected
                                  │
                                  └──disconnect──> disconnected
```

### ConnectorAction.status

```
    pending ──submit──> submitted ──success──> success
                            │
                            └──fail──> failed ──retry──> pending
                                                          (max 3 retries)
```

## 10. Error Modes

| 错误场景                         | 错误码   | 处理策略                             |
| -------------------------------- | -------- | ------------------------------------ |
| Provider 认证失败                | E4010    | 标记 error，通知用户重新授权         |
| Provider API 超时                | E4011    | 重试 (max 3, 指数退避)              |
| Provider API 限流                | E4012    | 指数退避 + 降频                      |
| Provider API 格式变更            | E4013    | 告警 + 人工介入                      |
| 幂等键冲突                       | (正常)   | 返回已有 action 结果                 |
| OAuth state 无效                 | E4014    | 返回 401，用户重新发起授权           |
| 凭证过期                         | E4015    | 标记 error，触发 refresh token 或通知用户 |
| 不支持的 provider                | E4016    | 返回 422 + 支持的 provider 列表     |

## 11. Quality Constraints

- **性能**：executeAction 自身开销 < 100ms（不含外部 API 延迟）
- **安全**：凭证仅存引用（credentials_ref），实际密钥存于 Secrets Manager
- **幂等**：所有 action 必须基于 idempotency_key 去重
- **可追溯**：每个 ConnectorAction 携带 trace_id
- **可靠性**：单 provider 故障不影响其他 provider；重试策略为指数退避
- **隔离**：每个 Provider Adapter 独立，新增 provider 不影响已有逻辑
- **可测试性**：
  - 单元测试：AdapterRegistry 注册/查找/健康检查逻辑
  - Adapter Mock：每个 Provider 类型提供 `MockAdapter`（Broker/Market/News/Notification）
  - 幂等性测试：重复 executeAction 验证 idempotency_key 去重
  - 重试测试：模拟外部 API 连续失败 → 验证指数退避 + circuit breaker open
  - 凭证测试：验证 credentials_ref 解引用流程，确保明文密钥不出现在日志/响应中
  - Fixture：`packages/testing/fixtures/connectors.ts` 提供 ConnectorAccount + ConnectorAction 样本

## 12. Adapter 注册与扩展机制

### 12.1 Provider Adapter 接口规范

所有第三方 Provider Adapter 必须实现统一接口：

```typescript
interface ProviderAdapter {
  /** Adapter 元数据 */
  readonly metadata: {
    provider_name: string;          // e.g. "alpaca", "gmail", "alpha_vantage"
    connector_type: 'broker' | 'notification' | 'data_source';
    version: string;                // semver, e.g. "1.0.0"
    supported_actions: string[];    // e.g. ["send_order", "get_positions", "cancel_order"]
    auth_method: 'oauth2' | 'api_key' | 'basic';
    rate_limits: { requests_per_minute: number; burst: number };
  };

  /** 认证 */
  authenticate(params: AuthParams): Promise<ProviderCredentials>;
  refreshCredentials(credentials_ref: string): Promise<ProviderCredentials>;
  validateCredentials(credentials_ref: string): Promise<boolean>;

  /** 操作执行 */
  executeAction(action: ConnectorAction): Promise<ActionResult>;

  /** 健康检查 */
  healthCheck(): Promise<{ status: 'healthy' | 'degraded' | 'down'; latency_ms: number }>;
}
```

### 12.2 Adapter 注册流程

```
1. 开发 ProviderAdapter 实现（packages/connectors/adapters/{provider}/)
2. 注册到 AdapterRegistry（启动时自动扫描或显式注册）
3. 配置环境变量（API key / OAuth client_id 等）
4. 在 getSupportedProviders() 中自动出现

AdapterRegistry
  ├─ register(adapter: ProviderAdapter)     → 启动时注册
  ├─ get(provider_name: string)             → 按名称获取
  ├─ list()                                 → 列出所有已注册 adapter
  └─ healthCheckAll()                       → 批量健康检查
```

### 12.3 新增 Provider 检查清单

| 步骤 | 内容 | 验证方式 |
|------|------|---------|
| 1 | 实现 ProviderAdapter 接口 | TypeScript 编译通过 |
| 2 | 编写集成测试（sandbox/mock） | CI 通过 |
| 3 | 配置 credentials 存储 | Cloudflare Secrets 验证 |
| 4 | 添加错误码映射 | CC-10 错误码表更新 |
| 5 | 注册到 AdapterRegistry | getSupportedProviders() 列出 |
| 6 | 更新 CC-18 端点文档 | 新增 provider 出现在文档中 |

---

## 13. 跨模块接口契约

### 13.1 Adapter 能力发现契约（MOD-008）

业务模块在调用 `executeAction` 前需确认目标 provider 是否支持所需操作。M-09 通过 `getSupportedProviders` 暴露能力发现接口：

```typescript
// packages/contracts/src/connector-capability-contract.ts
interface ConnectorCapabilityContract {
  /** 查询某类连接器支持的 provider 及其能力 */
  getSupportedProviders(type?: ConnectorType): ProviderInfo[];

  /** 查询某 provider 是否支持特定 action */
  supportsAction(providerName: string, actionType: string): boolean;
}

interface ProviderInfo {
  provider_name: string;
  connector_type: 'broker' | 'notification' | 'data_source';
  supported_actions: string[];
  auth_method: 'oauth2' | 'api_key' | 'basic';
  status: 'available' | 'deprecated' | 'beta';
}
```

**调用方约束**：业务模块应在启动时缓存 `getSupportedProviders` 结果（长 TTL），不在每次 `executeAction` 前查询。

### 13.2 系统健康检查契约（MOD-019）

M-09 向 M-11 Audit & Ops 暴露 provider 健康状态，供系统级健康检查聚合：

```typescript
// packages/contracts/src/health-check-contract.ts
interface HealthCheckContract {
  /** 返回所有 provider 的健康状态 */
  getProviderHealthStatus(): Promise<ProviderHealthStatus[]>;
}

interface ProviderHealthStatus {
  provider_name: string;
  status: 'healthy' | 'degraded' | 'down';
  latency_ms: number;
  last_success_at: string;      // ISO 8601
  last_failure_at?: string;
  consecutive_failures: number;
}
```

**M-11 集成**：M-11 `getSystemHealth` 聚合所有模块的健康状态时，调用 M-09 `getProviderHealthStatus` 获取外部服务层面的健康信息。任何 provider `status=down` 触发 `ops.health.degraded` 事件。

## 14. 外部 API 成本预算

> **覆盖 QAR**: QA-11（成本效率）— M-09 管理的外部 API 调用成本控制

### 14.1 API 调用预算

| Provider 类型 | API | 免费额度 | 付费费率 | 月度预算上限 |
|---------------|-----|----------|----------|-------------|
| Broker (Alpaca) | 交易下单 | 无限（佣金制） | $0 / 调用 | N/A |
| Broker (Alpaca) | 账户/持仓查询 | 200 次/min | $0 / 调用 | N/A |
| Market Data | 实时行情 | 取决于 provider | ~$0.001 / 调用 | $50/月 |
| Market Data | 历史数据 | 取决于 provider | ~$0.005 / 调用 | $30/月 |
| News | 新闻抓取 | 取决于 provider | ~$0.002 / 调用 | $20/月 |
| Notification | 邮件 (SendGrid) | 100 封/天 | $0.001 / 封 | $10/月 |

### 14.2 调用频率控制

| 操作 | 最大频率 | 控制方式 |
|------|---------|----------|
| syncBrokerPositions | 1 次/5min/账户 | Scheduler 控制 |
| syncMarketData | 1 次/15min（交易时段）| Scheduler 控制 |
| syncNews | 1 次/30min | Scheduler 控制 |
| 用户触发的手动 sync | 1 次/min/用户 | Rate limiter |

### 14.3 成本告警

| 指标 | 告警阈值 | 危急阈值 | 响应 |
|------|----------|----------|------|
| 月度 Market Data API 费用 | > $40 (80%) | > $47.5 (95%) | 降低 sync 频率 |
| 月度 News API 费用 | > $16 (80%) | > $19 (95%) | 降低 sync 频率 |
| 单日 API 调用异常峰值 | > 日均 2x | > 日均 5x | 检查是否有重复调用 |

## 15. Open Questions

- [ ] Broker 选型？— Alpaca (paper + live) 初期，后续可加 Interactive Brokers
- [ ] Gmail / WhatsApp 是否在 M1 阶段实现？— 建议 M3 阶段，M1 仅 Broker
- [ ] OAuth token 刷新策略？— 建议定期刷新 + 失败时触发
- [ ] 是否需要 webhook 接收 Broker 的推送通知？— 建议 M2 阶段评估
- [ ] 凭证存储方案？— Cloudflare Secrets 或 KV encrypted，待 ADR
