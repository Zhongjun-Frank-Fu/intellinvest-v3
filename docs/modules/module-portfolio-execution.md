# Module: Portfolio & Execution (M-05)

> **关联文档**: [Charter §12.5](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-05 AI Orchestration Flow](../cc/cc-ai-orchestration-flow.md) · [CC-07 Report Generation](../cc/cc-report-generation-flow.md) · [CC-08 Execution Approval Flow](../cc/cc-execution-approval-flow.md) · [M-02 Identity](module-identity-access.md) · [M-04 Task](module-tactic-task.md) · [M-06 Market](module-market-intelligence.md) · [M-09 Connector Hub](module-connector-hub.md)

> **实现说明（v0.2）**: 本模块在代码层面已拆分为两个独立的 API 模块：
> - **Portfolio Module** (`apps/api/src/modules/portfolio/`) — 14 端点，管理投资组合与持仓
> - **Execution Module** (`apps/api/src/modules/execution/`) — 7 端点，管理交易意图审批与执行
>
> 两者共享本 spec 文档的领域模型定义，但拥有独立的 routes.ts、独立的端点前缀（`/v3/portfolio` vs `/v3/execution`）。

## 1. Purpose

管理用户投资组合的完整生命周期，包括账户建模、持仓追踪、交易意图提出、用户审批、订单执行与结果记录。确保所有资金相关动作经过 Human-in-the-Loop 审批。

## 2. Responsibilities

- Portfolio 容器的创建与状态管理
- Position 持仓的记录与更新（手动输入 + Broker 同步）
- ExecutionIntent 的创建（AI 建议 / 系统建议 / 用户发起）
- 交易意图的 policy check（风险校验、预算校验、合规校验）
- 用户审批流程管理（propose → approve / reject）
- OrderRequest 的创建与提交（通过 Connector Hub）
- OrderResult 的接收与持仓更新
- 持仓快照与 P&L 计算
- 手动输入与 Broker 数据的冲突合并

## 3. Non-Responsibilities

- **不**负责 Broker API 通信（由 Connector Hub 负责适配）
- **不**负责策略与任务管理（由 Strategy / Task Module 负责）
- **不**负责市场数据采集（从 Market Intelligence 读取）
- **不**负责报告生成（由 Reporting Module 消费持仓数据）
- **不**负责 AI 调用（通过 AI Orchestrator 间接使用）
- **不**自动执行交易——所有执行必须有用户 Approve

## 4. Owned Canonical Objects

| Entity           | 描述                               | Schema                                  |
| ---------------- | ---------------------------------- | --------------------------------------- |
| Portfolio        | 投资组合容器                       | domain/portfolio.schema.json            |
| Position         | 单个持仓记录                       | domain/position.schema.json             |
| ExecutionIntent  | 交易意图（待审批）                 | domain/execution-intent.schema.json     |
| OrderRequest     | 经审批的订单请求                   | domain/order-request.schema.json        |
| OrderResult      | Broker 返回的执行结果              | domain/order-result.schema.json         |

## 5. Read Models / Projections

| Projection           | 数据来源                             | 消费方               |
| -------------------- | ------------------------------------ | -------------------- |
| PortfolioSummary     | Portfolio + Position + MarketSnapshot | Dashboard, Web App  |
| PositionPnL          | Position + current_price (market)    | Dashboard, Reporting |
| PendingApprovals     | ExecutionIntent (status=proposed)    | Web App              |
| OrderHistory         | OrderRequest + OrderResult           | Web App, Reporting   |
| HoldingsBreakdown    | Position (grouped by asset_type)     | Dashboard            |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command                | Input Schema                                    | Output Schema       | 前置条件                       |
| ---------------------- | ----------------------------------------------- | ------------------- | ------------------------------ |
| createPortfolio        | { name, portfolio_type, connector_account_id? }  | Portfolio           | 已认证                         |
| addPosition            | { portfolio_id, symbol, quantity, cost_basis }   | Position            | Portfolio 属于当前用户         |
| updatePosition         | { position_id, quantity?, cost_basis? }          | Position            | Position 属于当前用户          |
| removePosition         | { position_id }                                  | void                | Position 属于当前用户          |
| proposeExecution       | { portfolio_id, intent_type, symbol, quantity, rationale?, daily_task_id? } | ExecutionIntent | 已认证        |
| approveExecution       | { execution_intent_id }                          | OrderRequest        | Intent status=proposed; **user actor only** |
| rejectExecution        | { execution_intent_id, reason? }                 | ExecutionIntent     | Intent status=proposed         |
| recordOrderResult      | { order_request_id, filled_quantity, filled_price, status, ... } | OrderResult | 内部调用（Connector Hub 回调） |
| syncPositions          | { portfolio_id }                                 | Position[]          | Portfolio 有 connector_account |
| archivePortfolio       | { portfolio_id }                                 | Portfolio           | 无 pending intents             |

### 6.2 Queries (读操作)

| Query                  | Input                    | Output Schema              | 缓存策略   |
| ---------------------- | ------------------------ | -------------------------- | ---------- |
| listPortfolios         | { user_id }              | Portfolio[]                | 短 TTL     |
| getPortfolio           | { portfolio_id }         | Portfolio + Position[]     | 短 TTL     |
| getPosition            | { position_id }          | Position                   | 短 TTL     |
| getPortfolioSummary    | { portfolio_id }         | PortfolioSummary           | 短 TTL     |
| listPendingApprovals   | { user_id }              | ExecutionIntent[]          | 无缓存     |
| countPendingApprovals  | { user_id }              | { count: number }          | 无缓存     |
| getExecutionIntent     | { intent_id }            | ExecutionIntent            | 无缓存     |
| getOrderHistory        | { portfolio_id, range? } | (OrderRequest+OrderResult)[] | 短 TTL   |
| getPortfolioPnL        | { portfolio_id, period_start, period_end } | PortfolioPnL       | 短 TTL   |

> **PortfolioPnL 结构**（供 Reporting Module 消费，见 CC-07 §3.1）：
>
> ```typescript
> interface PortfolioPnL {
>   portfolio_id: string;
>   period: { start: string; end: string };
>   total_return: string;        // decimal string，期间总收益
>   total_return_pct: string;    // decimal string，期间收益率
>   realized_pnl: string;       // decimal string，已实现盈亏
>   unrealized_pnl: string;     // decimal string，未实现盈亏
> }
> ```
>
> **计算逻辑**：基于 `Position` 持仓变动 + `OrderResult` 成交记录 + `MarketSnapshot` 当前市价，在 period 范围内计算。`realized_pnl` 来自已成交订单的 `(filled_price - cost_basis) × filled_quantity`；`unrealized_pnl` 来自持仓的 `(current_price - cost_basis) × quantity`。

### 6.3 Events (发出的事件)

| Event                          | Payload Schema                          | 触发条件             |
| ------------------------------ | --------------------------------------- | -------------------- |
| portfolio.created              | { portfolio_id, user_id, type }         | 新组合创建           |
| portfolio.position.updated     | { portfolio_id, position_id, symbol, change_type } | 持仓变更  |
| portfolio.synced               | { portfolio_id, positions_count, sync_source } | Broker 同步完成 |
| execution.intent.proposed      | { intent_id, user_id, symbol, quantity, proposed_by } | 交易意图提出 |
| execution.intent.expired       | { intent_id }                           | 意图超时             |
| execution.order.approved       | { order_request_id, intent_id, approved_by } | 用户审批通过    |
| execution.order.rejected       | { intent_id, user_id, reason }          | 用户拒绝             |

> **注意**：`execution.order.submitted`、`execution.order.completed`、`execution.order.failed` 由 Connector Hub (M-09) 生产，Portfolio Module 作为消费者接收这些事件来更新 OrderRequest 状态和 Position。

## 7. Inbound Dependencies

| 依赖模块            | 依赖内容                               | 通信方式       |
| ------------------- | -------------------------------------- | -------------- |
| Identity & Access   | UserContext                            | 请求 middleware |
| Market Intelligence | current_price（计算市值/PnL）          | 同步查询       |
| Connector Hub       | Broker 数据同步、订单提交              | 同步调用       |
| Task Module         | daily_task_id 关联（可选）             | 参数传递       |
| AI Orchestration    | 交易建议生成（通过 Task 或直接）       | 间接           |

## 8. Outbound Dependencies

| 目标模块           | 提供内容                           | 通信方式       |
| ------------------ | ---------------------------------- | -------------- |
| Strategy           | Position[]（策略生成时当前持仓）   | 同步查询       |
| Reporting          | 持仓数据、交易历史、P&L            | 同步查询       |
| Task Module        | OrderResult → TaskExecutionLog 关联 | 事件           |
| Dashboard          | PortfolioSummary (read model)      | 同步查询       |
| Audit & Ops        | AuditEvent                         | 事件写入       |

## 9. State Machine

### Portfolio.status

```
    active ──archive──> archived
```

### ExecutionIntent.status

```
    proposed ──approve──> approved ──(internal)──> (creates OrderRequest)
       │
       ├──reject──> rejected
       │
       └──(timeout)──> expired
```

### OrderRequest.status

```
    pending ──submit──> submitted ──fill──> filled
                           │                  │
                           ├──partial──> partial_filled
                           │
                           ├──cancel──> cancelled
                           │
                           └──fail──> failed
```

### 审批流程状态图

```
AI/System/User proposes
        │
        ▼
  ExecutionIntent (proposed)
        │
   ┌────┼─────────────┐
   │    │             │
   ▼    ▼             ▼
approve reject      expire
   │    │             │
   ▼    ▼             ▼
OrderRequest  (end)   (end)
(pending)
   │
   ▼ policy check
   ├─ pass → submit to Broker
   │           │
   │           ▼
   │     OrderResult
   │     (filled/partial/failed)
   │           │
   │           ▼
   │     Update Position
   │
   └─ fail → return policy violation
```

## 10. Error Modes

| 错误场景                         | 错误码   | 处理策略                             |
| -------------------------------- | -------- | ------------------------------------ |
| Portfolio 不属于当前用户         | E1010    | 返回 403                             |
| Intent 已过期                    | E3020    | 返回 409，建议重新提出               |
| Policy check 失败（超预算）      | E3021    | 返回 422 + 违反的 policy 详情        |
| Policy check 失败（高风险）      | E3022    | 返回 422 + 风险警告                  |
| Broker 提交失败                  | E4020    | 重试 → 标记 OrderRequest failed      |
| Broker 部分成交                  | (正常)   | 记录 partial_filled，更新部分持仓    |
| 同步冲突（Broker vs 手动）       | E3023    | Broker 为权威，手动标记 user_override |
| 审批超时（Intent expired）       | (自动)   | 定时任务清理，发出 intent.expired 事件 |

## 11. Quality Constraints

- **性能**：持仓查询 < 100ms p95；审批操作 < 200ms p95
- **安全**：所有交易链路必须有 approval event；Approve 命令仅 user actor 可触发
- **一致性**：OrderRequest 与 Position 更新在同一事务中
- **幂等**：OrderRequest 基于 idempotency_key 去重
- **可追溯**：每个 OrderResult 可追溯到 ExecutionIntent → DailyTask → Task → Tactic → Strategy
- **可测试性**：
  - 单元测试：PolicyRule 引擎（position_limit、daily_loss_limit、concentration_limit 规则验证）
  - 幂等性测试：重复 approveExecution 验证 idempotency_key 去重
  - 集成测试：完整 Saga 流程 proposeExecution → approve → submitOrder → recordResult
  - Broker Mock：提供 `MockBrokerAdapter` 模拟成功/失败/超时/部分成交场景
  - 安全测试：验证 actor_type=system 无法触发 approveExecution（E1012）
  - Fixture：`packages/testing/fixtures/portfolio.ts` 提供 Portfolio + Position + ExecutionIntent 各状态数据

## 12. 安全加固规范

### 12.1 审批操作身份验证

`approveExecution` 命令是最高风险操作（直接触发真实交易），需多层身份校验：

| 校验层 | 规则 | 错误码 |
|--------|------|--------|
| 认证层 | 必须有效 JWT（标准 middleware） | E1001 |
| 所有权 | `ExecutionIntent.user_id === actor_id`（审批者必须是 intent 的所属用户） | E1010 |
| Actor 类型 | 仅 `actor_type: 'user'` 可审批（系统/AI/Admin 不可代审批） | E1012 |
| Intent 状态 | `status === 'proposed'`（防止重复审批） | E3020 |

```typescript
// apps/api/modules/portfolio/approve-execution.ts
async function approveExecution(intentId: string, actor: ActorContext): Promise<OrderRequest> {
  // 1. Actor 类型检查
  if (actor.type !== 'user') {
    throw new AppError({ code: 'E1012', message: 'Only user can approve execution' });
  }

  // 2. 获取 intent 并验证所有权
  const intent = await getExecutionIntent(intentId);
  if (intent.user_id !== actor.id) {
    throw new AppError({ code: 'E1010', message: 'Intent does not belong to current user' });
  }

  // 3. 状态检查
  if (intent.status !== 'proposed') {
    throw new AppError({ code: 'E3020', message: 'Intent is not in proposed state' });
  }

  // 4. 执行审批...
}
```

### 12.2 Policy 规则集中定义

所有 `proposeExecution` 的 policy check 规则**必须**集中定义，禁止分散在多处硬编码：

| Policy 类型 | 规则 | 来源 |
|-------------|------|------|
| 预算检查 | `order_total ≤ available_balance` | Portfolio.available_balance |
| 单笔限额 | `order_total ≤ max_single_order`（默认 $50,000） | 配置表 |
| 日限额 | `daily_order_total + order_total ≤ daily_limit`（默认 $100,000） | 配置表 |
| 持仓集中度 | 单个标的不超过组合 40% | 配置表 |
| 风险等级 | 标的风险等级不超过用户 risk_tolerance | UserProfile.risk_tolerance |

**实现方式**：

```typescript
// packages/domain/src/policy/execution-policy.ts
interface PolicyRule {
  type: string;
  check: (context: PolicyCheckContext) => PolicyResult;
  severity: 'block' | 'warn';
}

// 所有规则注册到统一的 PolicyEngine
const executionPolicies: PolicyRule[] = [
  budgetPolicy,
  singleOrderLimitPolicy,
  dailyLimitPolicy,
  concentrationPolicy,
  riskTolerancePolicy,
];

// PolicyEngine 串行执行所有规则，收集 violations
function checkPolicies(ctx: PolicyCheckContext): PolicyViolation[] {
  return executionPolicies.flatMap(policy => {
    const result = policy.check(ctx);
    return result.passed ? [] : [result.violation];
  });
}
```

### 12.3 Policy 版本化与审计（MOD-005）

Policy 规则集（§12.2）需支持版本化管理和变更审计，避免硬编码修改无迹可查：

| 关注点 | 规则 | 说明 |
|--------|------|------|
| 版本化 | 每次 policy 参数变更创建新版本 | `policy_version_id` + `effective_from` + `changed_by` + `change_reason` |
| 审计追踪 | 每次 policy check 记录使用的 policy 版本 | ExecutionIntent 记录 `policy_version_id`，可追溯审批时适用的规则 |
| 生效策略 | 新版本立即生效，不影响已 proposed 的 Intent | 已 proposed 的 Intent 审批时仍使用 propose 时的 policy 版本 |
| 回滚 | 支持回退到上一版本 | 回退 = 创建新版本（内容复制旧版本），保持不可变性 |

```typescript
// packages/domain/src/policy/policy-version.ts
interface PolicyVersion {
  id: string;
  version_number: number;
  effective_from: string;       // ISO 8601
  changed_by: string;           // admin user_id
  change_reason: string;
  rules: PolicyRuleConfig[];    // 参数化规则配置
  status: 'active' | 'superseded';
}

interface PolicyRuleConfig {
  type: string;                  // e.g. "single_order_limit"
  params: Record<string, unknown>; // e.g. { max_amount: 50000 }
  severity: 'block' | 'warn';
}
```

**存储**：`policy_versions` 表，`status=active` 的版本最多一条（通过 DB 约束）。变更记录写入 AuditEvent。

### 12.4 Partial Fill 原子性

当 Broker 返回 `partial_filled` 时，`OrderRequest` 状态更新和 `Position` 持仓更新**必须**在同一数据库事务中完成：

| 操作 | 原子性要求 | 说明 |
|------|-----------|------|
| OrderRequest.status → partial_filled | 事务内 | 记录已成交数量 |
| Position.quantity += filled_quantity | 事务内 | 更新持仓 |
| Position.cost_basis 加权更新 | 事务内 | `(old_basis * old_qty + filled_price * filled_qty) / new_qty` |
| AuditEvent 写入 | 事务外（best-effort） | 事务成功后异步写入 |

```typescript
// apps/api/modules/portfolio/record-order-result.ts
async function recordPartialFill(orderResult: OrderResult): Promise<void> {
  await db.transaction(async (tx) => {
    // 1. 更新 OrderRequest
    await tx.update(orderRequests)
      .set({ status: 'partial_filled', filled_quantity: orderResult.filled_quantity })
      .where(eq(orderRequests.id, orderResult.order_request_id));

    // 2. 更新 Position（原子）
    const position = await tx.query.positions.findFirst({
      where: eq(positions.id, orderResult.position_id),
    });
    const newQty = position.quantity + orderResult.filled_quantity;
    const newBasis = (position.cost_basis * position.quantity + orderResult.filled_price * orderResult.filled_quantity) / newQty;

    await tx.update(positions)
      .set({ quantity: newQty, cost_basis: newBasis })
      .where(eq(positions.id, orderResult.position_id));
  });

  // 3. 事务外：异步审计
  emitAuditEvent('execution.order.partial_filled', { ... });
}
```

---

## 14. Open Questions

- [ ] Intent 过期时间默认多久？— 建议 24h，可配置
- [ ] 是否支持批量审批？— 建议 v3 初期不支持，逐个审批更安全
- [ ] 手动输入的 Position 是否需要审批？— 不需要，审批仅针对 Broker 执行
- [ ] Portfolio 是否支持多币种？— v3 初期 USD only，base_currency 字段预留
- [ ] 是否需要止损 / 止盈自动触发 Intent？— 建议 M4 阶段实现，初期手动
