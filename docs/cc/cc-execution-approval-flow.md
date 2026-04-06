# CC-08: Execution Approval Flow

> **关联文档**: [Charter §5.6](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [M-05 Portfolio & Execution](../modules/module-portfolio-execution.md) · [M-09 Connector Hub](../modules/module-connector-hub.md) · [CC-10 Error Retry](cc-error-retry-idempotency.md)

> 本文档定义交易执行的完整审批流程，从意图提出到订单完成，确保所有资金相关动作经过 Human-in-the-Loop 审批。

---

## 1. 核心原则

| 原则                                     | 说明                                     |
| ---------------------------------------- | ---------------------------------------- |
| **Human-in-the-Loop**                    | 所有交易必须经过用户明确审批             |
| **Approve 不可自动化**                   | 即使 AI 推荐"立即执行"，也必须用户确认  |
| **审批链可追溯**                         | 每笔交易可追溯到 Intent → Approve → Order → Result |
| **Policy 先于 Execute**                  | 审批后仍需通过 policy check 才能提交     |
| **幂等执行**                             | 基于 idempotency_key 防止重复下单        |

---

## 2. 端到端流程

```
┌──────────────────────────────────────────────────────────────────┐
│  Phase 1: Intent Proposal                                        │
│                                                                  │
│  AI / System / User → proposeExecution → ExecutionIntent         │
│  emit: execution.intent.proposed                                 │
└──────────────────────────┬───────────────────────────────────────┘
                           │
┌──────────────────────────▼───────────────────────────────────────┐
│  Phase 2: User Review & Decision                                 │
│                                                                  │
│  Web App 展示 PendingApprovals                                   │
│  用户选择：                                                      │
│    ├─ Approve → Phase 3                                          │
│    ├─ Reject  → Phase 2a (结束)                                  │
│    └─ Ignore  → Phase 2b (超时过期)                              │
└──────────────────────────┬───────────────────────────────────────┘
                           │ (Approve)
┌──────────────────────────▼───────────────────────────────────────┐
│  Phase 3: Policy Check                                           │
│                                                                  │
│  ├─ 风险校验                                                     │
│  ├─ 预算校验                                                     │
│  ├─ 合规校验                                                     │
│  ├─ Pass → Phase 4                                               │
│  └─ Fail → 返回 policy violation 详情                            │
└──────────────────────────┬───────────────────────────────────────┘
                           │ (Pass)
┌──────────────────────────▼───────────────────────────────────────┐
│  Phase 4: Order Submission                                       │
│                                                                  │
│  创建 OrderRequest → Connector Hub → Broker API                  │
│  emit: execution.order.submitted                                 │
└──────────────────────────┬───────────────────────────────────────┘
                           │
┌──────────────────────────▼───────────────────────────────────────┐
│  Phase 5: Result Recording                                       │
│                                                                  │
│  Broker 返回结果 → recordOrderResult → 更新 Position             │
│  emit: execution.order.completed / failed                        │
└──────────────────────────────────────────────────────────────────┘
```

---

## 3. Phase 1: Intent Proposal

### 3.1 意图来源

| 来源         | proposed_by | 场景                                   |
| ------------ | ----------- | -------------------------------------- |
| AI 建议      | "ai"        | Task 执行时 AI 建议交易                |
| 系统规则     | "system"    | 止损/止盈触发（未来 M4）              |
| 用户发起     | "user"      | 用户直接提出交易意图                   |

### 3.2 流程步骤

```
来源方
    │
    │ proposeExecution {
    │   portfolio_id,
    │   intent_type: "buy" | "sell",
    │   symbol: "SPY",
    │   quantity: 10,
    │   rationale: "Based on weekly accumulation plan",
    │   daily_task_id?: "xxx"  // 关联 Task（可选）
    │ }
    ▼
Portfolio Module
    │
    ├─ 1. 校验 Portfolio 属于当前用户
    │
    ├─ 2. 创建 ExecutionIntent
    │     status: "proposed"
    │     proposed_at: now()
    │     expires_at: now() + 24h (可配置)
    │
    ├─ 3. emit: execution.intent.proposed
    │     { intent_id, user_id, symbol, quantity, proposed_by }
    │
    └─ 4. 返回 ExecutionIntent 给用户
```

### 3.3 ExecutionIntent 有效期

```
ExecutionIntent (proposed)
    │
    ├─ 24h 内：用户可以 approve 或 reject
    │
    └─ 超过 24h：
        │
        ├─ 定时任务检测过期 intent
        ├─ 更新 status → "expired"
        ├─ emit: execution.intent.expired
        └─ 用户需重新 propose
```

---

## 4. Phase 2: User Decision

### 4.1 审批界面

```
Web App (Dashboard / SmartDock / Task Tracker inline)
    │
    ├─ 基础信息：
    │   ├─ symbol + quantity + intent_type (buy/sell)
    │   ├─ 当前价格（实时）+ "as of HH:MM" 时间戳
    │   ├─ 预估总额
    │   ├─ rationale（AI/系统提出的理由）
    │   ├─ 关联的 DailyTask（如有）
    │   ├─ 当前持仓情况
    │   └─ 过期时间倒计时
    │
    ├─ 决策辅助信息（增强）：
    │   ├─ 5 日价格迷你图（sparkline）
    │   ├─ 组合影响预览："交易后 SPY 占比 25%（当前 20%）"
    │   ├─ 风险指标 badge："Within policy limits ✅" 或 "Near concentration limit ⚠️"
    │   └─ 市场数据陈旧警告（如价格 > 5min 未更新）
    │
    └─ 用户操作：
        ├─ [Approve] → Phase 3
        ├─ [Reject]  → Phase 2a（含快捷拒绝理由下拉）
        └─ (不操作)  → Phase 2b (超时)
```

### 4.1a 快捷拒绝理由

```
Reject 下拉选项：
  - "Price too high / too low"
  - "Want to wait for better entry"
  - "Changed investment plan"
  - "Insufficient conviction"
  - "Other..." → 自由文本输入
```

### 4.2 Phase 2a: Reject

```
User clicks [Reject]
    │
    │ rejectExecution { execution_intent_id, reason? }
    ▼
Portfolio Module
    │
    ├─ 更新 ExecutionIntent.status → "rejected"
    ├─ 记录 rejection_reason
    ├─ emit: execution.order.rejected
    │   { intent_id, user_id, reason }
    │
    └─ 写入 AuditEvent
        { action: "reject_execution", before: proposed, after: rejected }
```

### 4.3 Phase 2b: Expire

```
Scheduler (每 15 min)
    │
    ├─ 查找 status=proposed 且 expires_at < now() 的 intents
    │
    ├─ 批量更新 status → "expired"
    │
    ├─ emit: execution.intent.expired (per intent)
    │
    └─ 写入 AuditEvent (per intent)
```

---

## 5. Phase 3: Policy Check

### 5.1 校验流程

```
approveExecution { execution_intent_id }
    │
    ├─ 0. 校验调用者是 user actor（不可为 system/ai）
    │     ├─ 非 user → 返回 403 (Approve 仅用户可触发)
    │
    ├─ 1. 校验 intent.status == "proposed"
    │     ├─ expired → 返回 E3020 (intent expired)
    │     ├─ rejected → 返回 409 (already rejected)
    │
    ├─ 2. 更新 intent.status → "approved"
    │
    ▼
Policy Check Pipeline
    │
    ├─ 2a. Risk Check
    │      ├─ 单笔金额 > 账户净值 20% → E3022 (high risk)
    │      ├─ 单一持仓占比 > 30%       → E3022 (concentration risk)
    │      └─ pass
    │
    ├─ 2b. Budget Check
    │      ├─ 可用资金不足             → E3021 (insufficient funds)
    │      └─ pass
    │
    ├─ 2c. Compliance Check
    │      ├─ 是否在禁止交易名单中     → E3021 (restricted symbol)
    │      ├─ 当日交易次数限制         → E3021 (day trade limit)
    │      └─ pass
    │
    ├─ All Pass → 创建 OrderRequest
    │
    └─ Any Fail → 返回 policy violation 详情
                  intent.status 回退为 "proposed"
                  （用户可修改后重新 approve）
```

### 5.2 Policy Check 结果

```typescript
interface PolicyCheckResult {
  passed: boolean;
  violations: PolicyViolation[];
}

interface PolicyViolation {
  policy_type: 'risk' | 'budget' | 'compliance';
  error_code: string;
  message: string;
  details: Record<string, unknown>;
  severity: 'block' | 'warn';
}
```

---

## 6. Phase 4: Order Submission

### 6.1 创建 OrderRequest

```
Policy Check 通过
    │
    ▼
Portfolio Module
    │
    ├─ 创建 OrderRequest
    │   ├─ status: "pending"
    │   ├─ idempotency_key: UUID v7
    │   ├─ intent_id: 关联 ExecutionIntent
    │   ├─ symbol, quantity, order_type, side
    │   └─ created_at: now()
    │
    ├─ emit: execution.order.approved
    │   { order_request_id, intent_id, approved_by }
    │
    └─ 写入 AuditEvent
```

### 6.2 提交到 Broker

```
Portfolio Module → Connector Hub
    │
    │ executeAction {
    │   connector_account_id,
    │   action_type: "send_order",
    │   payload: {
    │     symbol, quantity, side, order_type,
    │     time_in_force: "day"
    │   },
    │   idempotency_key: OrderRequest.idempotency_key
    │ }
    ▼
Connector Hub
    │
    ├─ 选择 Broker Adapter (e.g. Alpaca)
    │
    ├─ 提交订单到 Broker API
    │
    ├─ emit: execution.order.submitted
    │   { order_request_id, external_order_id }
    │
    └─ 等待 Broker 回调或轮询结果

Portfolio Module (消费 execution.order.submitted 事件)
    │
    ├─ 更新 OrderRequest.status → "submitted"
    │   OrderRequest.external_order_id = broker_order_id
    │
    └─ (OrderRequest 是 Portfolio Module 的 canonical object，
        仅由 Portfolio Module 自身更新状态)
```

---

## 7. Phase 5: Result Recording

### 7.1 成功完成

```
Broker 返回成交结果
    │
    ▼
Connector Hub
    │
    ├─ emit: execution.order.completed
    │   { order_request_id, filled_quantity, filled_price }
    │
    └─ 写入 AuditEvent

Portfolio Module (消费 execution.order.completed 事件)
    │
    ├─ 创建 OrderResult
    │
    ├─ 更新 OrderRequest.status → "filled"
    │
    ├─ 更新 Position
    │   ├─ Buy: quantity += filled_quantity, cost_basis 重算
    │   └─ Sell: quantity -= filled_quantity
    │
    ├─ emit: portfolio.position.updated
    │   { portfolio_id, position_id, symbol, change_type }
    │
    └─ 写入 AuditEvent
```

> **Note**: `execution.order.completed` 由 Connector Hub (M-09) 生产，Portfolio Module (M-05) 作为消费方接收并更新自身 canonical objects。

### 7.2 部分成交

```
Broker 返回部分成交
    │
    ▼
Portfolio Module
    │
    ├─ 更新 OrderRequest.status → "partial_filled"
    ├─ 更新 Position（按实际成交量）
    ├─ 等待后续成交通知
    └─ emit: portfolio.position.updated
```

### 7.3 失败

```
Broker 返回失败
    │
    ▼
Connector Hub
    │
    ├─ emit: execution.order.failed
    │   { order_request_id, error_message }
    │
    └─ 写入 AuditEvent

Portfolio Module (消费 execution.order.failed 事件)
    │
    ├─ 更新 OrderRequest.status → "failed"
    ├─ 记录 error_message
    ├─ Position 不变
    └─ 通知用户失败原因
```

> **Note**: `execution.order.failed` 由 Connector Hub (M-09) 生产，Portfolio Module (M-05) 消费。

---

## 8. 关联 Task 执行日志

```
订单完成后（如有关联 DailyTask）
    │
    ▼
Task Module (消费 execution.order.completed 事件)
    │
    ├─ 查找关联的 DailyTask (via daily_task_id)
    │
    ├─ 创建 TaskExecutionLog
    │   ├─ daily_task_id
    │   ├─ action_taken: "buy SPY x 10 @ $452.35"
    │   ├─ outcome: "filled"
    │   ├─ order_result_id: 关联
    │   ├─ deviation: 偏差记录（vs 原始建议）
    │   └─ created_at
    │
    └─ 更新 DailyTask.status → "completed"
        emit: daily-task.status.changed
```

---

## 9. 状态转换完整图

```
                     proposeExecution
                          │
                          ▼
                  ExecutionIntent
                  status: proposed
                    │         │          │
             approve│    reject│     timeout│
                    ▼         ▼          ▼
              approved    rejected    expired
                    │       (end)      (end)
                    │
           policy check
              │         │
           pass│      fail│
              ▼         ▼
        OrderRequest   (用户修改后重试)
        status: pending
              │
         submit│
              ▼
        status: submitted ──────────────────┐
              │              │              │
          fill│        partial│        cancel│    fail│
              ▼              ▼              ▼        ▼
           filled     partial_filled    cancelled  failed
              │              │
              ▼              ▼
        Update Position  Update Position (partial)
```

---

## 10. 安全与审计

### 10.1 审计事件链

| 步骤               | AuditEvent.action      | 记录内容                     |
| ------------------ | ---------------------- | ---------------------------- |
| 意图提出           | propose_execution      | intent 详情                  |
| 用户审批           | approve_execution      | approved_by = user_id        |
| 用户拒绝           | reject_execution       | rejection_reason             |
| 意图过期           | expire_execution       | expired_at                   |
| Policy 通过        | policy_check_passed    | check 结果                   |
| Policy 失败        | policy_check_failed    | violation 详情               |
| 订单提交           | submit_order           | external_order_id            |
| 订单完成           | record_order_result    | filled_price, filled_quantity|
| 订单失败           | order_failed           | error_message                |
| 持仓更新           | update_position        | before/after snapshot        |

### 10.2 安全规则

| 规则                                       | 实施方式                       |
| ------------------------------------------ | ------------------------------ |
| Approve 仅 user actor 可触发               | 中间件校验 actor_type          |
| OrderRequest 与 Position 在同一事务中更新  | 数据库事务                     |
| 每个 OrderRequest 有唯一 idempotency_key   | 唯一索引 + 写前检查            |
| 所有交易操作记录 AuditEvent                | 强制审计中间件                 |
| 交易链路可追溯                             | trace_id 贯穿全流程            |

---

## 11. Notification Delivery Chain

> 审批通知具有时效性（24h 过期），需要多渠道触达用户。

### 11.1 通知渠道

| 渠道 | 触发条件 | 延迟 | 实现阶段 |
|------|----------|------|----------|
| **In-app (SmartDock)** | Intent 创建后立即 | < 15s (polling) | M1 |
| **Browser Push** | Intent 创建后立即 | < 5s | M2 |
| **Email Reminder** | 用户 2h 未操作 | 2h | M2 |
| **Deep Link** | 通知点击 | 即时 | M1 |

### 11.2 Deep Link

```
通知/邮件中的审批链接：
  /dashboard?approve={intent_id}

Web App 行为：
  1. 解析 URL 参数
  2. 滚动到对应审批卡片
  3. 高亮该卡片 (3s 动画)
  4. 如果 intent 已过期/处理 → 显示状态提示
```

### 11.3 Browser Push 实现

```
首次出现审批时请求权限：
  1. execution.intent.proposed 事件到达
  2. 检查 Notification.permission
  3. 如果 "default" → 弹出请求权限提示
  4. 授权后注册 push subscription
  5. 后续审批直接推送

Push payload:
  {
    title: "Trade Approval Required",
    body: "Buy SPY x 10 — $4,523.50",
    data: { intent_id, deep_link: "/dashboard?approve={id}" }
  }
```

---

## 12. Task-to-Approval Transition

> 当用户从 SmartDock 或 Task Tracker 执行交易类任务时，需要无缝过渡到审批流程。

### 12.1 内联审批流程

```
SmartDock / Task Tracker
    │
    │ 用户点击任务上的 [Execute] 按钮
    ▼
确认对话框（轻量）
    "This will create a trade order for your review. Continue?"
    [Create Order] [Cancel]
    │
    │ 用户确认
    ▼
调用 proposeExecution API
    │
    ├─ 成功：
    │   ├─ 任务状态 → "awaiting_approval"
    │   ├─ 在同一位置展开内联审批卡片（同 §4.1 信息）
    │   ├─ 用户可立即 approve/reject，无需跳转 Dashboard
    │   └─ 如果用户不立即操作 → SmartDock 显示 "Pending your approval" badge
    │
    └─ 失败：
        ├─ 显示错误 toast
        └─ 任务状态不变
```

### 12.2 任务状态扩展

```
DailyTask 涉及交易时的扩展状态显示：

  pending          → "☐ Buy SPY x 10"
  in_progress      → "🔄 Preparing order..."
  awaiting_approval → "🔔 Awaiting your approval" + inline approval card
  completed        → "✅ Executed: Buy SPY x 10 @ $452.35"
  skipped          → "⏭️ Skipped"
```

---

## 13. 跨实体状态机并发规则（MOD-109）

> 本节定义 ExecutionIntent、Strategy、DailyTask 三个状态机在并发场景下的交互规则，防止竞态条件。

### 13.1 状态机依赖图

```
Strategy.status ──affects──> ExecutionIntent.validity
    │                            │
    │                            ├─ Strategy archived → 所有 proposed Intent 自动过期
    │                            └─ Strategy paused → 不影响已有 Intent
    │
    ▼
DailyTask.status ──triggers──> ExecutionIntent.proposal
    │                            │
    │                            └─ Task 关联的 Intent 完成/失败 → Task 状态同步更新
    │
    └── Strategy revised → DailyTask 重生成（defer chain 重置）
```

### 13.2 并发冲突处理

| 并发场景 | 处理规则 | 实现 |
|----------|---------|------|
| 用户 approve Intent 同时 Strategy 被 archived | approve 前**重新检查** Strategy.status；如 archived → 返回 E3002 | service 层查 Strategy.status |
| 用户 approve Intent 同时 Intent 过期 | approve 前检查 `expires_at > now()`；如过期 → 返回 E3020 | 乐观锁 + status check |
| 两个 Intent 同时 approve 导致超预算 | Policy Engine 在 approve 时**原子检查**当日已批准总额 | DB 事务内累计 |
| Strategy revised 同时 DailyTask 正在执行 | 已 in_progress 的 DailyTask 不受影响；仅 pending 任务取消并重生成 | status 检查 |
| OrderResult 回调时 DailyTask 已被 skip | 忽略回调对 DailyTask 的状态更新；OrderRequest 正常记录 | 状态前置条件检查 |

### 13.3 状态锁定规则

| 实体 | 锁定状态 | 含义 |
|------|---------|------|
| ExecutionIntent | `approved` | 进入 Policy Check 后不可再次 approve/reject |
| OrderRequest | `submitted` | 等待 Broker 回调期间不可修改 |
| Strategy | 正在 `generate`/`revise` 中 | 使用 streaming lock（CC-10 §2.6）防止并发 AI 生成 |
