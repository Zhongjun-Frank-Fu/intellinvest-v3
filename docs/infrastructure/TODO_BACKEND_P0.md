# TODO — P0 核心业务流程后端实现

| 字段 | 值 |
|------|------|
| 状态 | ✅ Completed |
| 创建 | 2026-03-16 |
| 完成 | 2026-03-17（代码审计确认） |
| 优先级 | P0 — 核心业务链条断裂修复 |
| 方案 | 同步 API + 事件审计 + MockBroker（方案一） |

---

## 概要

前端 Demo UI 已完整覆盖执行管线（Conduct 页面）和审计日志（Activity 页面），
但后端在 Schema 层之后**断裂** — Repository / Service / Route 均未实现。

当前覆盖率：Schema ✅ → Repository ✅ → Service ✅ → Route ✅ → 前端对接 ✅

> **2026-03-17 状态**: 经代码审计确认，P0-A/B/C 全部已实现。详见下方各待办项状态。

---

## P0-A：审计事件系统（Week 1）

> 最低风险，立即可用。为所有后续模块提供自动审计能力。

### 待办

- [x] **AuditEventRepository** — `packages/domain/src/repositories/audit-event.repository.ts`
  - `create(data)` — 写入单条审计记录
  - `findMany(filter)` — 按 module / actor_type / entity_type / 日期范围过滤 + 分页
  - `countByFilter(filter)` — 聚合统计
  - `findById(id)` — 单条详情

- [x] **Repository 导出** — `packages/domain/src/repositories/index.ts`
  - 添加 `AuditEventRepository` 导出

- [x] **Container 注入** — `apps/api/src/container.ts`
  - 添加 `auditEventRepo: AuditEventRepository`

- [x] **auditPlugin 实现** — `apps/api/src/plugins/audit.ts`
  - 订阅 `eventBus` 所有事件
  - 将 DomainEvent 映射为 auditEvents 表记录
  - 写入失败仅 log.warn，不阻断请求

- [x] **Audit API 模块** — `apps/api/src/modules/audit/`
  - `index.ts` — ModuleDefinition (prefix: `audit`)
  - `routes.ts`:
    - `GET /v3/audit/events` — 列表（分页 + 过滤：module, actor_type, date_from, date_to）
    - `GET /v3/audit/events/:id` — 单条详情

- [x] **模块注册** — `apps/api/src/modules/index.ts`
  - 添加 `auditModule` 到 modules 数组

- [x] **集成测试** — `apps/api/src/__tests__/audit.test.ts`
  - 验证 eventBus 发布 → auditEvents 表写入
  - 验证 GET 过滤 + 分页
  - 验证 ownership（用户只能看自己相关的审计记录？或全局可见？待定）

---

## P0-B：执行管线（Week 2）

> 核心业务价值。Strategy → Task → **Intent → Order → Result** 链条补全。

### 待办 — Repository 层

- [x] **ExecutionIntentRepository** — `packages/domain/src/repositories/execution-intent.repository.ts`
  - `create(data)` — 创建意图（AI/User/System 均可调用）
  - `findByIdAndUser(id, userId)` — 单条 + ownership
  - `findByUserAndStatus(userId, status?, pagination)` — 列表 + 状态过滤
  - `countByUserAndStatus(userId, status?)` — 统计
  - `updateStatus(id, status)` — 状态机转换（proposed → approved/rejected/expired）
  - `findExpired()` — 查找已过期的意图（定时清理用）

- [x] **OrderRequestRepository** — `packages/domain/src/repositories/order-request.repository.ts`
  - `create(data)` — 创建订单
  - `findByIntentId(intentId)` — 按意图 ID 查找
  - `findByIdAndUser(id, userId)` — 单条 + ownership
  - `findByUser(userId, pagination)` — 用户订单列表
  - `updateStatus(id, status)` — 状态转换

- [x] **OrderResultRepository** — `packages/domain/src/repositories/order-result.repository.ts`
  - `create(data)` — 创建成交结果
  - `findByOrderRequestId(orderId)` — 按订单查找结果

- [x] **Repository 导出** — `packages/domain/src/repositories/index.ts`
  - 导出以上 3 个 Repository

### 待办 — Connector 层

- [x] **BrokerAdapter 接口** — `packages/connectors/src/broker-adapter.ts`
  ```typescript
  interface BrokerAdapter {
    submitOrder(order: SubmitOrderInput): Promise<BrokerResult>;
    getOrderStatus(externalId: string): Promise<OrderStatusResult>;
    cancelOrder(externalId: string): Promise<void>;
  }
  ```

- [x] **MockBrokerAdapter** — `packages/connectors/src/mock-broker.ts`
  - 模拟 100-300ms 延迟
  - 100% 成交率
  - 随机成交价浮动 ±0.5%
  - commission = '0.00'
  - 生成 `MOCK-ORD-{uuid}` 作为 externalOrderId

- [x] **Connectors 导出** — `packages/connectors/src/index.ts`
  - 导出 BrokerAdapter 接口 + MockBrokerAdapter

### 待办 — Service 层

- [x] **ExecutionService** — `apps/api/src/modules/execution/service.ts`
  - `propose(input, userId)` — 创建 proposed intent
  - `approve(intentId, userId)`:
    1. 验证 ownership + status === 'proposed'
    2. UPDATE intent → approved
    3. CREATE OrderRequest (pending)
    4. 调用 BrokerAdapter.submitOrder()
    5. CREATE OrderResult
    6. UPDATE OrderRequest → filled/failed
    7. safePublish('execution.intent_approved')
    8. safePublish('execution.order_filled'/'execution.order_failed')
  - `reject(intentId, userId, reason?)`:
    1. 验证 ownership + status === 'proposed'
    2. UPDATE intent → rejected
    3. safePublish('execution.intent_rejected')
  - `getIntentWithOrder(intentId, userId)` — 聚合查询

### 待办 — Route 层

- [x] **Execution API 模块** — `apps/api/src/modules/execution/`
  - `index.ts` — ModuleDefinition (prefix: `execution`)
  - `routes.ts`:
    - `POST   /v3/execution/intents` — 创建意图（AI 或手动）
    - `GET    /v3/execution/intents` — 列表（?status=proposed&page=1）
    - `GET    /v3/execution/intents/:id` — 详情（含关联 order + result）
    - `PATCH  /v3/execution/intents/:id/approve` — 审批通过
    - `PATCH  /v3/execution/intents/:id/reject` — 审批拒绝
    - `GET    /v3/execution/orders` — 订单列表
    - `GET    /v3/execution/orders/:id` — 订单详情（含 result）

### 待办 — Container + 注册

- [x] **Container 注入** — `apps/api/src/container.ts`
  - 添加 `executionIntentRepo`, `orderRequestRepo`, `orderResultRepo`
  - 添加 `brokerAdapter: BrokerAdapter` (默认 MockBrokerAdapter)

- [x] **模块注册** — `apps/api/src/modules/index.ts`
  - 添加 `executionModule` 到 modules 数组

### 待办 — 常量

- [x] **业务常量** — `packages/config/src/constants.ts`
  - `INTENT_EXPIRY_HOURS = 24` — 意图过期时间
  - `EXECUTION_TRANSITIONS` — 状态机转换规则
  - `MAX_PENDING_INTENTS = 50` — 单用户最大待审批数

### 待办 — 测试

- [x] **集成测试** — `apps/api/src/__tests__/execution.test.ts`
  - 创建意图 → 审批 → 订单生成 → 成交结果（全链路）
  - 拒绝意图 → 无订单
  - 重复审批 → 400 错误
  - Ownership 验证
  - 分页 + 过滤

---

## P0-C：前后端对接（Week 3）

> 将前端从 mock 数据切换到真实 API。

- [x] Conduct 页面：mock → `fetch('/v3/execution/intents')` + approve/reject API
- [x] Activity 页面：mock → `fetch('/v3/audit/events')` + 过滤/分页
- [x] Dashboard 待审批 banner：mock → 实时查询 pending intents 数量
- [x] Layout 通知：mock → 基于 audit events 的最近操作

---

## 架构决策记录

| 决策 | 选择 | 理由 |
|------|------|------|
| 同步 vs 异步下单 | 同步（MockBroker） | 无队列基础设施，MVP 足够 |
| Broker 抽象层 | 接口 + Mock 实现 | Sprint 5+ 接入 Alpaca 只需实现接口 |
| 审计写入方式 | EventBus subscriber | 自动覆盖所有模块，零手动接入 |
| 审计可见性 | 用户仅见自身操作 | 匹配 ownership 模式 |
| 意图过期 | 24h TTL | 避免陈旧意图堆积 |

---

## 文件变更总览

| 操作 | 文件 | 模块 |
|------|------|------|
| 新建 | `packages/domain/src/repositories/audit-event.repository.ts` | P0-A |
| 新建 | `apps/api/src/modules/audit/index.ts` | P0-A |
| 新建 | `apps/api/src/modules/audit/routes.ts` | P0-A |
| 新建 | `apps/api/src/__tests__/audit.test.ts` | P0-A |
| 修改 | `apps/api/src/plugins/audit.ts` | P0-A |
| 新建 | `packages/domain/src/repositories/execution-intent.repository.ts` | P0-B |
| 新建 | `packages/domain/src/repositories/order-request.repository.ts` | P0-B |
| 新建 | `packages/domain/src/repositories/order-result.repository.ts` | P0-B |
| 新建 | `packages/connectors/src/broker-adapter.ts` | P0-B |
| 新建 | `packages/connectors/src/mock-broker.ts` | P0-B |
| 新建 | `apps/api/src/modules/execution/index.ts` | P0-B |
| 新建 | `apps/api/src/modules/execution/routes.ts` | P0-B |
| 新建 | `apps/api/src/modules/execution/service.ts` | P0-B |
| 新建 | `apps/api/src/__tests__/execution.test.ts` | P0-B |
| 修改 | `packages/domain/src/repositories/index.ts` | P0-A + P0-B |
| 修改 | `packages/connectors/src/index.ts` | P0-B |
| 修改 | `apps/api/src/container.ts` | P0-A + P0-B |
| 修改 | `apps/api/src/modules/index.ts` | P0-A + P0-B |
| 修改 | `packages/config/src/constants.ts` | P0-B |
