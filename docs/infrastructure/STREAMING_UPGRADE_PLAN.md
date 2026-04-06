# 流式会话升级计划 — v4 Streaming Conversation Architecture

**状态**: Draft
**日期**: 2026-03-27
**前置依赖**: ADR-007 (AI Streaming), ADR-009 (Architecture Quality Upgrade), HSM v1.03
**目标版本**: v4.0 (下一个主版本)

---

## 0. 执行摘要

将当前的"单体 Fastify + SSE 直推"会话架构，渐进式升级为"微服务 + Kafka 事件驱动 + Flink 流处理 + 在线状态存储"架构。升级过程中 **100% 保留**：

1. **HTML 富文本卡片输出** — 50+ CardType、CardRenderer 分发、`dangerouslySetInnerHTML` 降级路径
2. **精准语义识别** — HSM v1.03 零 token 意图分类、200+ 正则模式、双语支持、anaphora 解析

核心变化：将会话链路从"同步请求-响应"拆分为"同步短链（实时交互）+ 异步长链（分析/审计/风控）"。

---

## 1. 当前架构现状分析

### 1.1 已有基础设施（可复用）

| 组件 | 当前实现 | 复用策略 |
|------|---------|---------|
| `@intellinvest/streaming` | KafkaStreamBus + InMemoryStreamBus | **直接升级** — 扩展 topic 体系、增加 partition key 策略 |
| Flink SQL CEP | `chat-cep.sql` (rapid-fire 检测 + 小时聚合) | **扩展** — 增加 intent flip-flop、情绪波动、异常模式检测 |
| SSE Streaming | `POST /v3/chat/stream` + ADR-007 协议 | **保留** — 作为 Edge → Client 的实时推送通道 |
| HSM v1.03 | semantic-evaluator + transition-engine + flow-registry | **保留** — 语义识别层不变，增加状态持久化后端 |
| Streaming HSM Bridge | `streaming-hsm-bridge.ts` | **重构** — 拆分为独立 Session Service |
| Event Bus | IEventBus (InProcess / Redis Pub/Sub) | **升级** — 高频事件迁移到 Kafka，低频保留 Redis |
| Domain Events | `domain_events` append-only 表 | **保留** — 作为 Flink sink 的补充持久化 |

### 1.2 架构差距（需新建）

| 目标组件 | 当前状态 | 建设优先级 |
|---------|---------|-----------|
| Edge/API Gateway | 不存在（Fastify 直接暴露） | P1 — Phase 1 |
| Session Service（独立微服务） | 嵌入在 chat routes 中 | P1 — Phase 2 |
| Orchestrator/Policy Service | 分散在 chat-handler-v2 + streaming-hsm-bridge | P1 — Phase 2 |
| Redis Session Store（在线状态） | SessionState 在内存/DB 持久化 | P1 — Phase 1 |
| Kafka Topic 体系完善 | 4 个 topic（input/responses/events/metrics） | P1 — Phase 1 |
| Flink Stream Processing（完整） | 仅 CEP SQL（无 stateful processing） | P2 — Phase 3 |
| State Backend (RocksDB + Checkpoints) | 不存在 | P2 — Phase 3 |
| Data Lake / OLAP sink | 不存在 | P3 — Phase 4 |
| OpenTelemetry Collector | 已有 `OTEL_ENABLED` flag，未实装 | P2 — Phase 2 |
| gRPC/WebSocket 双向通道 | 仅 SSE（单向） | P3 — Phase 4 (可选) |

---

## 2. 架构升级总览

### 2.1 目标拓扑

```
Client (Browser)
  │
  │  SSE (实时流) + REST (命令)
  ▼
┌─────────────────────────────────────────┐
│  Edge / API Gateway (Fastify Gateway)   │  ← Phase 1: 路由分离 + 限流 + 认证
│  - JWT 验证                              │
│  - Rate Limiting (Redis)                 │
│  - 请求路由 (chat → Session Service)     │
│  - SSE 连接管理                          │
└──────┬──────────────┬───────────────────┘
       │              │
       ▼              ▼
┌──────────┐   ┌─────────────────────┐
│ Session  │   │ Orchestrator/Policy │  ← Phase 2: 微服务拆分
│ Service  │   │ Service             │
│          │   │                     │
│ - HSM    │   │ - AI Orchestrator   │
│   v1.03  │   │ - Command Dispatch  │
│ - 语义   │   │ - Card Generation   │
│   识别   │   │ - Memory/Context    │
│ - 状态   │   │ - Emotion Detection │
│   机     │   │                     │
└────┬─────┘   └──────┬──────────────┘
     │                │
     ▼                ▼
┌─────────┐    ┌──────────────┐
│ Redis   │    │ Kafka/Pulsar │  ← Phase 1: 基础设施
│ Session │    │ Event Bus    │
│ Store   │    │              │
└─────────┘    └──────┬───────┘
                      │
                      ▼
               ┌──────────────┐
               │ Flink Stream │  ← Phase 3: 流处理
               │ Processing   │
               │              │
               │ - CEP 风控    │
               │ - 用户画像聚合│
               │ - 会话质量评估│
               └──────┬───────┘
                      │
                      ▼
               ┌──────────────┐
               │ Data Lake /  │  ← Phase 4: 离线分析
               │ OLAP (CH/PG) │
               └──────────────┘
```

### 2.2 核心设计原则

1. **同步短链 vs 异步长链分离**
   - 短链（实时）: Client → Gateway → Session Service → (HSM 语义识别) → Orchestrator → AI → SSE 回推
   - 长链（异步）: Kafka → Flink → 风控/审计/分析/画像 → Data Lake
   - 两条链独立伸缩，短链优先保障延迟 SLA

2. **语义识别零退化保证**
   - HSM v1.03 的 `semantic-evaluator.ts` 整体迁移到 Session Service
   - 200+ 正则模式、双语 intent 检测、slot extraction、anaphora resolution 原封不动
   - 新增：语义事件发送到 Kafka `chat.semantic` topic 供 Flink 消费

3. **富文本卡片保真传输**
   - SSE `event: card` 协议不变（`{ card_type, title, subtitle, data }`）
   - 新增 `event: card_directive` 用于多卡片流式下发
   - CardRenderer 50+ 组件无需改动
   - 新增：卡片渲染事件发送到 `chat.events` topic 供分析

4. **渐进式迁移（Strangler Fig Pattern）**
   - 每个 Phase 可独立部署和回滚
   - Feature flag 控制新旧路径切换
   - 开发环境始终支持 InMemory 退化

---

## 3. Phase 1 — 基础设施就绪 + 事件管道完善（Sprint 1-2, ~2 weeks）

**目标**：不改变外部 API 行为，完善内部事件管道和状态存储。

### 3.1 Redis Session Store

**动机**：当前 SessionState 存储在 `conversation_messages.session_state` JSON 列中，每次请求需要查 DB。高频会话场景下 DB 成为瓶颈。

**实现**：

```typescript
// packages/domain/src/session/session-store.ts

export interface ISessionStore {
  /** 获取会话状态（优先 Redis，miss 时回退 DB） */
  get(conversationId: string): Promise<SessionState | null>;
  /** 写入会话状态（同时写 Redis + 异步写 DB） */
  set(conversationId: string, state: SessionState, ttl?: number): Promise<void>;
  /** 删除会话状态 */
  delete(conversationId: string): Promise<void>;
  /** 健康检查 */
  isHealthy(): Promise<boolean>;
}
```

| 实现 | 后端 | 场景 |
|-----|------|------|
| `InMemorySessionStore` | Map<string, SessionState> | 开发/测试 |
| `RedisSessionStore` | Redis Hash (`session:{conv_id}`) | 生产 |

**关键决策**：
- TTL: 24h（活跃会话），过期后从 DB 恢复
- 写策略: Write-through（Redis 成功后异步写 DB，DB 失败不阻塞响应）
- 序列化: `JSON.stringify(state)` — SessionState 已经是 plain object

**新增环境变量**：
```
SESSION_STORE_DRIVER=memory|redis    # 默认 memory
SESSION_STORE_TTL_MS=86400000        # 默认 24h
```

### 3.2 Kafka Topic 体系扩展

在现有 4 个 topic 基础上新增：

| Topic | Partition Key | 用途 | 消费方 |
|-------|--------------|------|--------|
| `chat.input` (已有) | userId | 用户原始消息 | Flink CEP |
| `chat.responses` (已有) | userId | AI 完整响应 | Flink 质量分析 |
| `chat.events` (已有) | conversationId | 会话事件 | Flink + 审计 |
| `chat.metrics` (已有) | userId | Token/延迟指标 | Flink 聚合 |
| **`chat.semantic`** (新) | conversationId | 语义识别结果（intent, slots, flow_id） | Flink 意图分析 + 风控 |
| **`chat.state-changes`** (新) | conversationId | SessionState 变迁（diff） | Flink 状态审计 + 回放 |
| **`chat.cards`** (新) | conversationId | 卡片渲染事件（type, data hash） | Flink 内容分析 |
| **`chat.commands`** (新) | userId | 命令执行事件（dispatch result） | 审计 + 回放 |

**Partition 策略**：
- 实时链路相关（semantic, state-changes）: 按 `conversationId` 分区 → 保证单会话内有序
- 用户级（input, metrics, commands）: 按 `userId` 分区 → 保证单用户内有序
- 分析级（responses, events, cards）: 按 `conversationId` 分区

**Topic 配置建议**（生产）：
```
chat.input:           partitions=6, retention=7d, replication=3
chat.semantic:        partitions=6, retention=7d, replication=3
chat.state-changes:   partitions=6, retention=30d, replication=3  (长保留用于回放)
chat.responses:       partitions=3, retention=7d, replication=3
chat.cards:           partitions=3, retention=7d, replication=3
chat.commands:        partitions=3, retention=30d, replication=3  (审计需求)
chat.events:          partitions=3, retention=7d, replication=3
chat.metrics:         partitions=3, retention=3d, replication=2   (可丢失)
```

### 3.3 StreamBus 接口扩展

```typescript
// packages/streaming/src/adapters/types.ts — 新增

export interface StreamBus {
  // ... 现有方法保留 ...

  /** 批量发布（单次网络往返） */
  publishBatch(messages: Array<{ topic: string; key: string; value: unknown }>): Promise<void>;

  /** 带 headers 的发布（用于 trace propagation） */
  publishWithHeaders(
    topic: string,
    key: string,
    value: unknown,
    headers: Record<string, string>
  ): Promise<void>;
}
```

### 3.4 事件发射集成点

在 `streaming-hsm-bridge.ts` 的关键节点注入 Kafka 事件发射（零侵入式改造）：

```typescript
// 改造后的 processStreamMessage() 核心流程:

async function processStreamMessage(...) {
  // 1. 语义识别 (HSM) — 保持不变
  const semanticResult = semanticEvaluate(message, state);

  // >>> 新增: 发射语义事件到 Kafka
  await streamBus.publish('chat.semantic', conversationId, {
    userId, conversationId, traceId,
    intent: semanticResult.intent,
    confidence: semanticResult.confidence,
    slots: semanticResult.slots,
    flow_id: semanticResult.flow_id,
    timestamp: Date.now(),
  });

  // 2. 状态转移 — 保持不变
  const transition = transitionEngine.transition(state, semanticResult);

  // >>> 新增: 发射状态变迁到 Kafka
  await streamBus.publish('chat.state-changes', conversationId, {
    conversationId, traceId,
    from_state: state.core_state,
    to_state: transition.new_state.core_state,
    trigger: semanticResult.intent,
    timestamp: Date.now(),
  });

  // 3. 执行指令 + 生成卡片 — 保持不变
  // ... 现有逻辑 ...

  // >>> 新增: 卡片事件到 Kafka
  if (result.cards?.length) {
    await streamBus.publish('chat.cards', conversationId, {
      conversationId, traceId,
      cards: result.cards.map(c => ({ type: c.card_type, title: c.title })),
      timestamp: Date.now(),
    });
  }
}
```

### 3.5 OpenTelemetry 基础接入

```typescript
// packages/config/src/telemetry.ts

import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

export function initTelemetry(config: { enabled: boolean; endpoint?: string }) {
  if (!config.enabled) return;

  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({
      url: config.endpoint ?? 'http://localhost:4318/v1/traces',
    }),
    serviceName: 'intellinvest-api',
  });

  sdk.start();
}
```

关键 span 注入点：
- `chat.stream` 请求整体
- `hsm.semantic_evaluate` 语义识别
- `hsm.transition` 状态转移
- `ai.orchestrator.execute` AI 调用
- `card.render` 卡片生成

### 3.6 Phase 1 交付物

- [ ] `ISessionStore` 接口 + InMemory + Redis 实现
- [ ] `container.ts` 根据 `SESSION_STORE_DRIVER` 选择实现
- [ ] 4 个新 Kafka topic 定义 + TypeScript schema (`packages/streaming/src/topics/`)
- [ ] `StreamBus.publishBatch()` + `publishWithHeaders()` 扩展
- [ ] `streaming-hsm-bridge.ts` 事件发射集成（feature flag: `FF_STREAM_EVENTS_ENABLED`）
- [ ] OpenTelemetry 基础 SDK 接入（span 注入 chat + AI 关键路径）
- [ ] Docker Compose 更新（Kafka + Redis + OTel Collector）
- [ ] 集成测试：InMemory 模式全链路通过

---

## 4. Phase 2 — 服务边界拆分 + 实时链路优化（Sprint 3-5, ~3 weeks）

**目标**：将 chat 模块拆分为 Session Service + Orchestrator Service，实现关注点分离。

### 4.1 服务拆分策略

> **注意**: 这里不是物理微服务拆分（不新建独立进程），而是**逻辑边界拆分** — 通过模块化重构为未来物理拆分做准备。

#### Session Service（逻辑模块）

```
apps/api/src/services/session/
├── session-service.ts        # SessionService 类（核心入口）
├── session-store.ts          # ISessionStore 实现选择
├── hsm/                      # 从 modules/chat/hsm/ 迁移（引用不变）
│   ├── semantic-evaluator.ts  # 零 token 意图分类 (200+ patterns)
│   ├── transition-engine.ts   # 状态转移引擎
│   ├── flow-registry.ts       # 流程注册表
│   ├── flow-resolver-adapter.ts
│   ├── anaphora-resolver.ts   # 指代消解
│   ├── slot-extractor.ts      # 槽位提取
│   ├── card-expectations.ts   # 卡片类型推断
│   ├── card-type-inferrer.ts
│   ├── card-field-collector.ts
│   └── flows/                 # 8 个业务流程
├── streaming-lock.ts          # Per-user streaming 锁
└── index.ts
```

**SessionService 接口**：
```typescript
export class SessionService {
  constructor(
    private sessionStore: ISessionStore,
    private streamBus: StreamBus,
    private logger: Logger,
  ) {}

  /**
   * 处理用户消息 — 纯语义层，不涉及 AI 调用。
   * 返回: 语义识别结果 + 状态转移指令 + 是否需要 AI
   */
  async processMessage(input: {
    message: string;
    conversationId: string;
    userId: string;
    traceId: string;
    formData?: Record<string, unknown>;
    setupState?: Record<string, unknown>;
  }): Promise<SessionResult> {
    // 1. 从 SessionStore 加载状态
    // 2. semantic-evaluator 识别意图
    // 3. transition-engine 执行状态转移
    // 4. 生成响应指令（handled / needs_ai）
    // 5. 持久化新状态到 SessionStore
    // 6. 发射事件到 Kafka
  }

  /** 系统入口（零 token） */
  async processSystemEntry(intent: string, params?: Record<string, string>): Promise<SessionResult>;

  /** 加载/恢复会话状态 */
  async getSession(conversationId: string): Promise<SessionState | null>;
}
```

#### Orchestrator Service（逻辑模块）

```
apps/api/src/services/orchestrator/
├── orchestrator-service.ts    # OrchestratorService 类
├── context-builder.ts         # 上下文构建 (emotion + memory + focus + summary)
├── ai-dispatcher.ts           # AI 调用分发 (stream vs sync)
├── card-generator.ts          # 卡片生成 + 验证
├── command-dispatcher.ts      # 从 modules/chat/ 迁移
├── market-data-resolver.ts    # 从 modules/chat/ 迁移
└── index.ts
```

**OrchestratorService 接口**：
```typescript
export class OrchestratorService {
  constructor(
    private aiOrchestrator: AIOrchestrator,
    private memoryRepo: MemoryRepository,
    private streamBus: StreamBus,
    private logger: Logger,
  ) {}

  /**
   * 执行 AI 生成 — 流式输出。
   * 由 Session Service 的 needs_ai=true 指令触发。
   */
  async executeStream(input: {
    sessionResult: SessionResult;
    conversationId: string;
    userId: string;
    traceId: string;
    sseWriter: SSEWriter;
  }): Promise<OrchestratorResult> {
    // 1. 构建上下文（emotion + memory + focus + summary）
    // 2. 调用 AI provider.stream()
    // 3. 逐 chunk 写入 SSEWriter
    // 4. 提取/验证卡片数据
    // 5. 发射 card SSE 事件
    // 6. 发射 done 事件
    // 7. 异步: 提取记忆 + 命令分发
  }

  /** 非流式执行（短输出场景） */
  async executeSync(input: { ... }): Promise<OrchestratorResult>;
}
```

### 4.2 路由层瘦身

重构后的 `modules/chat/routes.ts` 变为薄路由层：

```typescript
export async function chatRoutes(app: FastifyInstance, container: Container) {
  const { sessionService, orchestratorService } = container;

  // POST /v3/chat/stream — 流式会话
  app.post('/v3/chat/stream', async (request, reply) => {
    // 1. 认证 + 限流（保持不变）
    // 2. SessionService.processMessage() → SessionResult
    // 3. if (result.handled) → 直接写 SSE 响应
    // 4. if (result.needs_ai) → OrchestratorService.executeStream()
    // 5. 持久化消息到 DB
  });

  // POST /v3/chat — 非流式（保持不变，但内部委托给 SessionService）
  // POST /v3/chat/system-entry — 零 token 入口（保持不变）
}
```

### 4.3 会话状态实时同步

引入 Redis Pub/Sub 的 `session.updated` 通道，支持多实例部署时的状态广播：

```
Session Service Instance A:
  processMessage() → 更新 Redis Session Store → publish 'session.updated' { conv_id, version }

Session Service Instance B:
  subscribe 'session.updated' → 如果本地有该会话的 SSE 连接 → 推送状态更新
```

### 4.4 富文本卡片增强

**保留现有**：50+ `card_type` + CardRenderer + SSE `event: card`

**新增能力**：

1. **多卡片流式下发** — 单次响应可包含多张卡片

```
event: card_directive
data: {"index": 0, "card_type": "portfolio_review", "title": "持仓概览", "data": {...}}

event: card_directive
data: {"index": 1, "card_type": "sector_analysis", "title": "板块分析", "data": {...}}

event: cards_complete
data: {"total": 2}
```

2. **卡片增量更新** — 对已渲染卡片发送 patch

```
event: card_patch
data: {"target_index": 0, "patch": {"data.total_value": 125000}}
```

3. **交互式卡片回调** — 表单提交走 `form_data` fast-path（已有），新增卡片内 action 回调

### 4.5 Phase 2 交付物

- [ ] `services/session/` 模块（SessionService 类 + HSM 引用迁移）
- [ ] `services/orchestrator/` 模块（OrchestratorService 类）
- [ ] `modules/chat/routes.ts` 薄路由层重构
- [ ] `container.ts` 注册 SessionService + OrchestratorService
- [ ] SSE `card_directive` / `card_patch` / `cards_complete` 事件协议
- [ ] 前端 CardRenderer 适配多卡片流式下发
- [ ] Session Pub/Sub 广播（多实例支持）
- [ ] 全部现有测试通过 + 新增服务层单元测试
- [ ] Feature flag: `FF_SESSION_SERVICE_ENABLED` 控制新旧路径

---

## 5. Phase 3 — Flink 流处理 + 实时分析（Sprint 6-8, ~3 weeks）

**目标**：利用 Flink 消费 Kafka 事件流，实现实时风控、用户画像聚合、会话质量评估。

### 5.1 Flink Job 体系

```
packages/streaming/src/flink/
├── chat-cep.sql                    # (已有) 快速消息检测 + 小时聚合
├── intent-analytics.sql            # (新) 意图模式分析
├── session-quality.sql             # (新) 会话质量实时评分
├── user-profile-aggregation.sql    # (新) 用户画像实时聚合
├── risk-detection.sql              # (新) 风控规则引擎
└── card-usage-analytics.sql        # (新) 卡片使用分析
```

#### 5.1.1 意图模式分析 (`intent-analytics.sql`)

```sql
-- 检测意图震荡：5 分钟内 intent 变化 > 5 次 → 用户可能困惑
-- 检测意图集中：过去 1 小时内 80%+ 消息同一 intent → 深度使用
-- 检测新功能探索：首次触发某 intent → 通知 onboarding 系统
```

#### 5.1.2 会话质量实时评分 (`session-quality.sql`)

```sql
-- 输入: chat.semantic + chat.responses + chat.cards
-- 输出: chat.quality-scores topic

-- 评分维度:
-- 1. 意图识别成功率 (semantic confidence > 0.6 的比例)
-- 2. AI 回复生成成功率 (有 card_data 的比例)
-- 3. 用户满意度信号 (thanks intent / 连续对话轮次)
-- 4. 延迟分位数 (p50, p95)
```

#### 5.1.3 用户画像实时聚合 (`user-profile-aggregation.sql`)

```sql
-- 输入: chat.semantic + chat.commands + chat.metrics
-- 输出: user-profiles sink (Redis / PostgreSQL)

-- 聚合维度:
-- 1. 常用 intent 分布 (top 5)
-- 2. 活跃时段分布 (hour-of-day)
-- 3. 风险偏好倾向 (从 slot 中提取)
-- 4. 语言偏好 (zh/en/mixed)
-- 5. 功能使用深度 (unique card types)
```

#### 5.1.4 风控规则引擎 (`risk-detection.sql`)

```sql
-- 输入: chat.input + chat.semantic + chat.commands
-- 输出: chat.alerts topic → Notification Service

-- 规则:
-- 1. 大额交易意图 (command=execute-trade, amount > threshold)
-- 2. 短时间内多次策略修改 (> 3 次/10min)
-- 3. 异常登录后立即交易指令
-- 4. 情绪极端状态下的高风险操作
```

### 5.2 State Backend 配置

```yaml
# Flink 状态后端配置
state.backend: rocksdb
state.checkpoints.dir: s3://intellinvest-flink/checkpoints/
state.backend.incremental: true
execution.checkpointing.interval: 60000      # 60s
execution.checkpointing.min-pause: 30000     # 30s min between checkpoints
state.backend.rocksdb.memory.managed: true
```

### 5.3 Flink → 应用反馈回路

Flink 处理结果通过两条路径回流应用：

1. **实时告警** → Kafka `chat.alerts.*` topic → API 消费者 → 通知服务 → 用户通知
2. **画像更新** → Redis/PG sink → Session Service 读取 → 注入 AI 上下文

```
┌─────────┐     ┌───────┐     ┌─────────────┐     ┌──────────────┐
│  Flink  │ ──→ │ Kafka │ ──→ │ Alert       │ ──→ │ Notification │
│  CEP    │     │ alert │     │ Consumer    │     │ Service      │
└─────────┘     │ topic │     └─────────────┘     └──────────────┘
                └───────┘

┌─────────┐     ┌───────┐
│  Flink  │ ──→ │ Redis │ ──→ Session Service 读取用户画像
│  Agg    │     │ /PG   │     注入 AI prompt context
└─────────┘     └───────┘
```

### 5.4 Phase 3 交付物

- [ ] 4 个新 Flink SQL Job（intent-analytics, session-quality, user-profile, risk-detection）
- [ ] `chat.alerts.*` topic 定义 + Alert Consumer 实现
- [ ] 用户画像 Redis/PG sink + 读取集成
- [ ] Flink RocksDB state backend 配置
- [ ] Docker Compose 增加 Flink JobManager + TaskManager
- [ ] Flink Job 部署脚本 + 健康检查
- [ ] 端到端测试：消息 → Kafka → Flink → 告警/画像

---

## 6. Phase 4 — 数据湖 + 高级能力（Sprint 9-12, ~4 weeks）

**目标**：完成数据闭环，支持离线分析、事件回放、高级交互协议。

### 6.1 Data Lake Sink

Flink → Parquet/ORC 文件 → 对象存储（S3/MinIO） → OLAP 查询引擎（ClickHouse 或 PostgreSQL TimescaleDB）

```
Kafka topics ──→ Flink ──→ Parquet files ──→ S3/MinIO
                                                │
                                                ▼
                                          ClickHouse / TimescaleDB
                                                │
                                                ▼
                                          Admin Dashboard (报表/分析)
```

### 6.2 事件回放能力

利用 Kafka 的 `chat.state-changes` topic（30 天保留）实现会话回放：

```typescript
// 回放指定会话的所有状态变迁
async function replayConversation(conversationId: string): AsyncIterable<StateChange> {
  return streamBus.createStream('chat.state-changes', `replay-${conversationId}`);
  // 过滤 key === conversationId 的消息
}
```

### 6.3 WebSocket 双向通道（可选）

对于需要实时双向交互的高级场景（如实时协作、实时图表联动）：

```
Client ←─ WebSocket ──→ API Gateway
                           │
                           ▼
                    Session Service
```

**决策点**：ADR-007 已明确选择 SSE over WebSocket。仅在出现 SSE 无法满足的场景时才引入 WebSocket。候选场景：

- 实时多用户协作编辑策略
- 实时市场数据推送（绕过 polling）
- 客户端主动推送上下文变化（如页面切换、滚动位置）

### 6.4 Phase 4 交付物

- [ ] Flink → Parquet/ORC → S3/MinIO 数据湖 pipeline
- [ ] ClickHouse/TimescaleDB 导入 + 查询层
- [ ] 管理后台：会话分析报表、用户画像报表、AI 质量报表
- [ ] 事件回放 API: `GET /v3/admin/conversations/{id}/replay`
- [ ] (可选) WebSocket 协议 + Gateway 集成

---

## 7. 语义识别保留策略（关键保障）

### 7.1 零退化清单

| 能力 | 当前位置 | 升级后位置 | 变化 |
|-----|---------|----------|------|
| 200+ 正则 intent 模式 | `semantic-evaluator.ts` | `services/session/hsm/semantic-evaluator.ts` | **仅移动路径** |
| 双语支持 (zh/en) | `semantic-evaluator.ts` | 同上 | 不变 |
| Slot extraction | `slot-extractor.ts` | `services/session/hsm/slot-extractor.ts` | 不变 |
| Anaphora resolution | `anaphora-resolver.ts` | `services/session/hsm/anaphora-resolver.ts` | 不变 |
| Focus stack | `SessionState.focus_stack` | Redis SessionStore | **存储后端变化，数据结构不变** |
| Intent stack | `SessionState.intent_stack` | Redis SessionStore | 同上 |
| Flow registry (8 flows) | `hsm/flows/` | `services/session/hsm/flows/` | 仅移动路径 |
| Transition engine | `transition-engine.ts` | `services/session/hsm/transition-engine.ts` | 不变 |
| Message decomposer | `message-decomposer.ts` | `services/session/hsm/message-decomposer.ts` | 不变 |
| Card type inference | `card-type-inferrer.ts` | `services/session/hsm/card-type-inferrer.ts` | 不变 |
| Card field collector | `card-field-collector.ts` | `services/session/hsm/card-field-collector.ts` | 不变 |
| AI intent fallback | `ai-intent-fallback.ts` | `services/session/hsm/ai-intent-fallback.ts` | 不变 |

### 7.2 语义识别回归测试矩阵

```typescript
// 每个 Phase 必须通过的回归测试
describe('Semantic Recognition Regression', () => {
  // 30+ intent 分类准确性
  test.each(INTENT_TEST_CASES)('intent: %s → %s', (input, expected) => {
    const result = semanticEvaluate(input, initialState);
    expect(result.intent).toBe(expected);
  });

  // 双语测试
  test.each(BILINGUAL_CASES)('bilingual: %s', (input, expected) => { ... });

  // Slot extraction
  test.each(SLOT_CASES)('slots: %s → %o', (input, expected) => { ... });

  // Anaphora resolution
  test.each(ANAPHORA_CASES)('anaphora: %s → %s', (input, prev, expected) => { ... });

  // Form fast-path
  test.each(FORM_CASES)('form: %s → handled=true', (formType) => { ... });
});
```

---

## 8. 富文本卡片保留策略（关键保障）

### 8.1 卡片传输协议兼容性

| 协议 | v3 (当前) | v4 (升级后) | 兼容性 |
|-----|----------|-----------|--------|
| `event: card` | 单卡片 `{ card_type, title, data }` | **保留** — 向后兼容 | 100% |
| `event: card_directive` | 不存在 | 新增 — 多卡片流式下发 | 新增能力 |
| `event: card_patch` | 不存在 | 新增 — 增量更新 | 新增能力 |
| `event: done` | `{ usage }` | **保留** — 增加 `cards_summary` | 向后兼容 |

### 8.2 前端 CardRenderer 零改动保证

```typescript
// CardRenderer 的 dispatch 逻辑不变:
// 1. CARD_MAP[card_type] 查找 React 组件 → 渲染
// 2. 找不到 → HTML bridge (dangerouslySetInnerHTML)
// 3. 都失败 → ErrorCard

// 新增: 多卡片场景的容器组件
function CardStack({ cards }: { cards: CardData[] }) {
  return (
    <div className="space-y-4">
      {cards.map((card, i) => (
        <CardRenderer key={i} cardData={card} />
      ))}
    </div>
  );
}
```

---

## 9. 延迟分析与优化

### 9.1 当前链路延迟分解

```
Client → Fastify (auth + validate): ~10ms
  → HSM semantic evaluate: ~2ms (regex, 零 token)
  → HSM transition + flow: ~1ms
  → AI emotion detect (并行): ~800ms (可选，不阻塞)
  → AI memory load: ~50ms (DB query)
  → AI orchestrator.stream() first byte: ~300-500ms
  → AI streaming (30+ tokens/s): ~3-10s
  → Card extraction + validation: ~5ms
  → Message persist: ~20ms
─────────────────────────────────────────
Total p95: ~12s (受 AI 生成时间主导)
First meaningful byte: ~500ms
```

### 9.2 升级后链路延迟目标

```
Client → Gateway (auth + rate limit): ~8ms
  → Session Service (Redis state load + HSM): ~15ms (+5ms Redis vs 0ms memory)
  → Orchestrator Service (context build): ~60ms
  → AI stream first byte: ~300ms
  → AI streaming: ~3-10s (不变，受 provider 限制)
  → Card generation: ~5ms
  → State persist (Redis write-through): ~3ms (-17ms vs DB write)
  → Kafka events (async, 不在关键路径): ~0ms 感知延迟
─────────────────────────────────────────
Target p95: ~11s (略有改善，主要省在状态持久化)
First meaningful byte: ~400ms (改善 ~100ms)
```

**关键洞察**：延迟主要由 AI 生成时间决定，架构升级的核心收益不在延迟而在：
1. **可伸缩性** — Session Service 和 Orchestrator 可独立扩缩
2. **可观测性** — 全链路 trace + Flink 实时分析
3. **可靠性** — 状态持久化 + 事件回放
4. **多消费方** — 风控/审计/分析 异步消费，不影响实时链路

---

## 10. 迁移策略（Strangler Fig）

### 10.1 Feature Flag 矩阵

| Flag | Phase | 默认值 | 说明 |
|------|-------|--------|------|
| `FF_SESSION_STORE_REDIS` | 1 | `false` | 启用 Redis Session Store |
| `FF_STREAM_EVENTS_ENABLED` | 1 | `false` | 启用 Kafka 事件发射 |
| `FF_OTEL_TRACING` | 1 | `false` | 启用 OpenTelemetry |
| `FF_SESSION_SERVICE_ENABLED` | 2 | `false` | 启用新 SessionService 路径 |
| `FF_MULTI_CARD_SSE` | 2 | `false` | 启用多卡片 SSE 协议 |
| `FF_FLINK_ALERTS_ENABLED` | 3 | `false` | 启用 Flink 告警回路 |
| `FF_USER_PROFILE_ENRICHMENT` | 3 | `false` | 启用实时画像注入 |

### 10.2 回滚策略

每个 Phase 的回滚路径：

- **Phase 1 回滚**: 关闭 `FF_STREAM_EVENTS_ENABLED` + `FF_SESSION_STORE_REDIS` → 回退到 InMemory + DB 写入
- **Phase 2 回滚**: 关闭 `FF_SESSION_SERVICE_ENABLED` → 路由层走旧的 `streaming-hsm-bridge` 直接路径
- **Phase 3 回滚**: 关闭 `FF_FLINK_ALERTS_ENABLED` → Flink 停止但不影响实时链路
- **Phase 4 回滚**: 数据湖 pipeline 独立于实时链路，停止不影响用户

---

## 11. 基础设施需求

### 11.1 开发环境

```yaml
# docker-compose.dev.yml 新增
services:
  redis:
    image: redis:7-alpine
    ports: ['6379:6379']

  kafka:
    image: confluentinc/cp-kafka:7.6.0
    ports: ['9092:9092']
    environment:
      KAFKA_AUTO_CREATE_TOPICS_ENABLE: 'true'

  # Phase 3+
  flink-jobmanager:
    image: flink:1.19-java17
    ports: ['8081:8081']
    command: jobmanager

  flink-taskmanager:
    image: flink:1.19-java17
    command: taskmanager

  # Phase 1+
  otel-collector:
    image: otel/opentelemetry-collector-contrib:0.96.0
    ports: ['4317:4317', '4318:4318']

  jaeger:
    image: jaegertracing/all-in-one:1.54
    ports: ['16686:16686']
```

### 11.2 生产环境（推荐）

| 组件 | 推荐方案 | 配置 |
|-----|---------|------|
| Kafka | Confluent Cloud / AWS MSK | 3 broker, 3 AZ |
| Redis | AWS ElastiCache / Upstash | 主从 + sentinel |
| Flink | AWS Managed Flink / 自建 | 1 JM + 2 TM |
| PostgreSQL | Neon / AWS RDS | 已有 |
| Object Storage | S3 / MinIO | Flink checkpoint + Data Lake |
| OTel Collector | 自建 → Grafana Cloud | traces + metrics |

---

## 12. 风险与缓解

| 风险 | 影响 | 概率 | 缓解 |
|-----|------|------|------|
| Redis 宕机导致 Session 丢失 | 用户需重新开始对话 | 低 | Write-through DB + 自动从 DB 恢复 |
| Kafka 延迟抖动影响实时链路 | 用户感知延迟增加 | 低 | 异步发射 + 不在关键路径等待 Kafka ACK |
| HSM 迁移引入回归 | 语义识别准确率下降 | 中 | 200+ case 回归测试矩阵 + A/B testing |
| Flink Job 失败 | 分析数据丢失 | 中 | Kafka 保留 7d + checkpoint 恢复 |
| 服务拆分增加运维复杂度 | 部署/调试成本上升 | 高 | 先逻辑拆分不物理拆分 + OTel 全链路追踪 |
| 开发环境复杂度上升 | 开发效率下降 | 高 | InMemory 退化模式 + Docker Compose 一键启动 |

---

## 13. 里程碑与验收标准

| Phase | 里程碑 | 验收标准 |
|-------|--------|---------|
| **Phase 1** (Week 2) | 基础设施就绪 | Redis SessionStore 工作 + 8 个 Kafka topic 可发布/消费 + OTel trace 可在 Jaeger 查看 |
| **Phase 2** (Week 5) | 服务边界清晰 | SessionService + OrchestratorService 接管 chat/stream 路由 + 所有现有测试通过 + 多卡片 SSE 演示 |
| **Phase 3** (Week 8) | 实时分析上线 | 5 个 Flink Job 运行 + 风控告警触达 + 用户画像注入 AI 上下文 |
| **Phase 4** (Week 12) | 数据闭环 | Data Lake 可查询 + 事件回放 API 可用 + Admin 报表上线 |

**全程保障指标**：
- 语义识别准确率 ≥ 当前水平（回归测试矩阵全绿）
- 富文本卡片渲染成功率 ≥ 99%（50+ card types 全兼容）
- First meaningful byte ≤ 500ms（不退化）
- 现有 API 契约 100% 向后兼容

---

## 14. 附录

### 14.1 新增环境变量汇总

| Variable | Default | Phase | Purpose |
|----------|---------|-------|---------|
| `SESSION_STORE_DRIVER` | `memory` | 1 | Session 存储后端 |
| `SESSION_STORE_TTL_MS` | `86400000` | 1 | Session TTL |
| `KAFKA_BROKERS` | `localhost:9092` | 1 | Kafka 集群地址 |
| `OTEL_ENABLED` | `false` | 1 | OpenTelemetry 开关 |
| `OTEL_EXPORTER_ENDPOINT` | `http://localhost:4318` | 1 | OTel Collector 地址 |
| `FLINK_REST_URL` | `http://localhost:8081` | 3 | Flink REST API |
| `DATA_LAKE_BUCKET` | — | 4 | S3/MinIO bucket |
| `CLICKHOUSE_URL` | — | 4 | OLAP 查询引擎 |

### 14.2 相关 ADR 引用

- [ADR-007](docs/adr/ADR-007-ai-streaming.md) — AI 流式响应架构（SSE 协议、并发锁）
- [ADR-009](docs/adr/009-architecture-quality-upgrade.md) — 架构质量升级（接口优先模式）
- [ADR-004](docs/adr/ADR-004-database-strategy.md) — 数据库策略
- [ADR-005](docs/adr/ADR-005-cache-queue-strategy.md) — 缓存/队列策略

### 14.3 新增 ADR 建议

- **ADR-010**: 会话状态持久化策略（Redis write-through + DB 异步回写）
- **ADR-011**: Kafka topic 治理（命名规范、partition 策略、retention 策略）
- **ADR-012**: Flink 流处理作业治理（checkpoint 策略、exactly-once 语义、失败恢复）
- **ADR-013**: 服务边界定义（Session Service vs Orchestrator Service 的职责边界）
