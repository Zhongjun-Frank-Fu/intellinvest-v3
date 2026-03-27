# 流式会话升级计划 — 二次评审报告

**评审日期**: 2026-03-27
**评审对象**: `STREAMING_UPGRADE_PLAN.md` (v4 Streaming Conversation Architecture)
**评审方法**: 代码级审计 × 4 维度（ADR/约束、HSM 实现、前端 SSE、DI/事件系统）

---

## 一、评审结论总览

| 维度 | 评分 | 评价 |
|------|------|------|
| 战略方向 | ★★★★☆ | 同步短链/异步长链分离正确；Strangler Fig 渐进策略合理 |
| 架构准确性 | ★★★☆☆ | 多处与现有代码实现不匹配，需修正 |
| 技术可行性 | ★★★☆☆ | HSM 提取存在 6 个关键阻塞点未识别 |
| 完整性 | ★★☆☆☆ | 缺少安全、成本、容量、Schema 演进、前端协议等关键章节 |
| 风险评估 | ★★☆☆☆ | 未识别出最高风险项（focus_stack mutation、双总线冲突、Cloudflare 限制） |

**结论**: 计划需要显著增补和修正后方可进入实施阶段。以下为逐项审查结果。

---

## 二、关键事实修正（与代码不符之处）

### 修正 1: ADR-009 不存在

**原计划**: "前置依赖: ADR-009 (Architecture Quality Upgrade)"

**事实**: ADR-009 在代码库中没有正式文档。`CLAUDE.md` 引用了 ADR-009 概念和 T-001 到 T-017 任务列表，但 `docs/adr/` 目录中只有 ADR-001 到 ADR-008。

**影响**: 计划中所有引用 ADR-009 的地方缺少正式依据。

**建议**: Phase 0（前置）新增任务：撰写正式 ADR-009 文档，将 T-001~T-017 路线图固化。

### 修正 2: 部署拓扑约束被忽略

**原计划**: 假设部署在传统云（Docker Compose + 自建 Kafka/Flink/Redis）。

**事实**: ADR-001 明确选择 **Cloudflare Pages + Workers + Containers** 作为部署拓扑：
- Cloudflare Containers 运行 Fastify（非纯 serverless）
- Pages Functions 有 CPU 时间限制
- 使用 Cloudflare KV（非 Redis）作为 L2 缓存
- 使用 Cloudflare R2（非 S3）作为对象存储
- 使用 Cloudflare Queues（非 BullMQ）作为异步任务队列

**影响**:
- Kafka 集群需要在 Cloudflare 外部托管（Confluent Cloud / Upstash Kafka），增加网络延迟
- Flink 需要在独立 VM/容器中运行，不在 Cloudflare 生态内
- Redis 需要外部托管（Upstash Redis），ADR-005 已定义 KV 作为 L2
- Docker Compose 方案仅适用于本地开发，生产部署拓扑完全不同

**建议**:
1. 新增 §11.3 "生产部署拓扑（Cloudflare 生态适配）"
2. 评估 Upstash Kafka 替代自建 Kafka
3. 评估 Upstash Redis 替代自建 Redis
4. Flink 部署选型：AWS Managed Flink / GCP Dataflow / 自建 K8s

### 修正 3: 缓存策略冲突

**原计划**: 引入 Redis Session Store 作为会话状态存储。

**事实**: ADR-005 定义了两层缓存架构：
- L1: In-process LRU（lru-cache）— PromptSpec、config、hot data
- L2: Cloudflare KV — immutable 版本、market snapshots、leaderboard

Redis 仅在 ADR-005 §3.4 中被提及为可选的 EventBus 后端（`queue_event_bus` flag）。**Session Store 不在已有缓存架构中**。

**影响**: 引入 Redis Session Store 是对现有缓存策略的扩展（而非已计划的演进），需要新 ADR 记录决策。

**建议**: 新增 ADR-010: Session State Persistence Strategy，明确 Redis 作为 L0（在线状态层）的定位，与 L1/L2 缓存的关系。

### 修正 4: 卡片数量不准确

**原计划**: "50+ CardType"（多处引用）

**事实**: `CardRenderer.tsx` 的 `CARD_MAP` 映射了 **37 个** card type（含 6 种图表类型）。加上 HTML bridge 降级路径可能支持更多未映射类型，但 React 组件映射是 37 个。

**建议**: 修正为 "37+ React 组件映射 + HTML bridge 降级"，更准确。

### 修正 5: StreamBus 与 EventBus 是独立系统

**原计划**: "高频事件迁移到 Kafka，低频保留 Redis"（暗示两者有集成）

**事实**: 代码审计确认 **StreamBus 和 EventBus 完全独立，没有任何集成**：
- `EventBus`（IEventBus）：InProcess / PersistingEventBus / RedisEventBus — 用于领域事件
- `StreamBus`（StreamBus）：InMemory / KafkaStreamBus — 用于流式消息
- 两者在 `container.ts` 中独立创建，无交叉引用
- 事件类型体系不同：EventBus 用 `DomainEvent`，StreamBus 用 `StreamMessage`

**影响**: "迁移"说法不准确。实际需要的是：
1. 定义哪些领域事件需要额外发布到 Kafka（双写）
2. 或引入 "事件桥接器" 将 DomainEvent 转发到 StreamBus

**建议**: 新增 §3.6 "EventBus ↔ StreamBus 桥接策略"：
```typescript
// 选项 A: 事件桥接订阅者
eventBus.subscribe('*', async (event: DomainEvent) => {
  if (KAFKA_MIRRORED_EVENTS.has(event.event_type)) {
    await streamBus.publish(`domain.${event.event_type}`, event.actor_id, event);
  }
});

// 选项 B: PersistingEventBus 增加 Kafka sink
class PersistingAndStreamingEventBus extends PersistingEventBus {
  constructor(eventRepo, innerBus, streamBus) { ... }
  async publish(event) {
    await super.publish(event); // DB + inner bus
    await this.streamBus.publish(...); // Kafka
  }
}
```

### 修正 6: 前端使用 Fetch + ReadableStream，非 EventSource

**原计划**: 多处提到 "EventSource 自动重连"、"Last-Event-ID header"

**事实**: 前端 **不使用** 浏览器原生 `EventSource`。`stream-normalizer.ts` 使用 **`fetch()` + `ReadableStream`** 手动解析 SSE：
- `fetch(url, { method: 'POST', body: JSON.stringify(payload) })`
- `response.body.getReader()` 逐 chunk 读取
- 手动解析 `event:` / `data:` 行
- **无 Last-Event-ID 支持**
- **无自动重连**
- 每条消息一个新 SSE 连接（非持久连接）

**影响**:
- ADR-007 §5.3 的客户端重连协议（Last-Event-ID + 缓冲区）在当前前端**完全未实现**
- 升级计划中依赖 "浏览器原生 EventSource 自动重连" 的假设**不成立**
- 服务端 chunk 缓冲区（Ring Buffer 50）如果已实现，前端无法利用

**建议**:
1. Phase 2 新增任务：实现 StreamNormalizer 的 reconnection 能力
2. 在 `stream-normalizer.ts` 中增加：event ID 跟踪 + 断线检测 + 自动重试 + Last-Event-ID header
3. 或者评估是否迁移到真正的 EventSource（但 POST body 不兼容 EventSource，需 GET + query params 或 WebSocket）

---

## 三、HSM 提取关键阻塞点（原计划未识别）

代码级审计发现以下 6 个关键阻塞点，如果不提前处理，Phase 2 的 Session Service 拆分将失败：

### 阻塞 1: focus_stack 直接变异 (CRITICAL)

**位置**: `anaphora-resolver.ts` Line 184

```typescript
// 当前代码 — 直接变异 state.focus_stack
state.focus_stack.unshift(entry);
if (state.focus_stack.length > MAX_FOCUS_DEPTH) {
  state.focus_stack.length = MAX_FOCUS_DEPTH;
}
```

**问题**: 如果 SessionState 存储在 Redis 中，直接变异本地对象不会写回 Redis。需要显式 `sessionStore.set()` 调用。更重要的是，这破坏了 "读取 → 处理 → 写回" 的原子性假设。

**修复方案**:
```typescript
// 修复: 返回新 focus_stack 而非变异
export function updateFocusStack(state: SessionState, ...): FocusEntry[] {
  const newStack = [entry, ...state.focus_stack].slice(0, MAX_FOCUS_DEPTH);
  return newStack; // 调用方负责 state = { ...state, focus_stack: newStack }
}
```

**工作量**: ~2h（修改 + 所有调用点适配 + 测试）

### 阻塞 2: Container.orchestrator 硬耦合 (CRITICAL)

**位置**: `tool-executor.ts`

```typescript
const result = await ctx.container.orchestrator!.execute({
  use_case: 'strategy.generate',
  input, user_id: ctx.userId, trace_id: ctx.traceId,
});
```

**问题**: `tool-executor.ts` 直接引用 `Container.orchestrator`，而 Session Service 不应该直接持有 AI Orchestrator 实例（那是 Orchestrator Service 的职责）。

**修复方案**: 引入 `IToolExecutionBackend` 接口：
```typescript
export interface IToolExecutionBackend {
  execute(useCase: string, input: unknown, userId: string, traceId: string): Promise<ToolResult>;
}

// Session Service 实现: 委托给 Orchestrator Service
class RemoteToolBackend implements IToolExecutionBackend {
  async execute(...) {
    return this.orchestratorService.executeTool(...);
  }
}

// 当前实现: 直接调用（保持向后兼容）
class LocalToolBackend implements IToolExecutionBackend {
  constructor(private orchestrator: AIOrchestrator) {}
  async execute(...) { return this.orchestrator.execute(...); }
}
```

**工作量**: ~4h（接口定义 + 两个实现 + tool-executor 改造 + 测试）

### 阻塞 3: FlowResolver 接口依赖 (CRITICAL)

**位置**: `transition-engine.ts` 构造函数

```typescript
constructor(private readonly flowResolver: FlowResolver)
```

FlowResolver 需要 4 个方法：`findByIntent()`、`getFlow()`、`flowRequiresParams()`、`getMissingParams()`

**问题**: FlowResolver 当前通过 `FlowResolverAdapter` 绑定到 `flow-registry.ts`（静态 Map）。如果 Session Service 物理拆分，Flow Registry 需要在 Session Service 内部复制。

**影响**: Flow 定义包含业务逻辑（策略生成参数、目标管理步骤等），物理拆分时 Session Service 和 Orchestrator Service 对 Flow 定义都有需求。

**修复方案**:
- **短期**: Flow Registry 作为 Session Service 的内部模块（与现在相同，仅路径移动）
- **长期**: Flow 定义存储在 DB/配置中心，两个 Service 都读取

**工作量**: 短期 ~1h（路径移动），长期 ~8h（DB 化）

### 阻塞 4: message-decomposer 外部依赖 (HIGH)

**位置**: `semantic-evaluator.ts` 导入

```typescript
import { decomposeMessage } from './message-decomposer.js';
```

**问题**: `message-decomposer.ts` 不在 `hsm/` 目录中（在 `modules/chat/` 下），但被 semantic-evaluator、card-type-inferrer、card-field-collector 三个 HSM 核心模块引用。

**影响**: 提取 HSM 时必须同时提取 message-decomposer，否则循环依赖。

**修复方案**: message-decomposer 应归入 HSM 模块（移动到 `hsm/` 下），或提取为独立的 `@intellinvest/nlp` 包。

**工作量**: ~2h（移动 + 更新 import 路径）

### 阻塞 5: AI Intent Fallback 内存级别限流 (HIGH)

**位置**: `ai-intent-fallback.ts`

```typescript
const userCallCounts = new Map<string, { count: number; resetAt: number }>();
```

**问题**: 每用户每分钟最多 5 次 AI 意图确认的限流使用进程内 Map。多实例部署时限流失效。

**修复方案**: 使用已有的 `IRateLimiter` 接口（已有 Redis 实现），或共享 Redis atomic counter。

**工作量**: ~2h（替换为 IRateLimiter 调用）

### 阻塞 6: 静态 Map 注册表（flow-registry, tool-executor, side-effects）

**位置**: 多个文件使用模块级 `Map` 作为注册表

**问题**: 模块级静态 Map 在 HMR（热模块替换）和多实例场景下不安全。`registerAllFlows()` 在 `chatRoutes` 中用 try-catch 防止 HMR 重复注册（line 64）。

**影响**: 如果 Session Service 作为独立进程启动，需要确保 Flow 注册在 Service 初始化时执行。

**修复方案**: 将注册逻辑移到 SessionService 构造函数中，或使用 DI 注入已注册的 Registry 实例。

**工作量**: ~3h

### 阻塞汇总

| # | 阻塞点 | 严重度 | 工作量 | 前置于 |
|---|--------|--------|--------|--------|
| 1 | focus_stack mutation | CRITICAL | 2h | Phase 2 |
| 2 | Container.orchestrator 硬耦合 | CRITICAL | 4h | Phase 2 |
| 3 | FlowResolver 接口依赖 | CRITICAL | 1-8h | Phase 2 |
| 4 | message-decomposer 外部依赖 | HIGH | 2h | Phase 2 |
| 5 | AI fallback 内存限流 | HIGH | 2h | Phase 1 |
| 6 | 静态 Map 注册表 | MEDIUM | 3h | Phase 2 |

**建议**: 在 Phase 1 和 Phase 2 之间插入 **Phase 1.5 "HSM 提取准备"**（~14-21h），解决以上 6 个阻塞点。

---

## 四、缺失章节（原计划应补充）

### 缺失 1: 安全性评估

原计划完全没有涉及安全维度。需要补充：

| 安全关注点 | 风险 | 缓解 |
|-----------|------|------|
| Redis Session 未加密 | SessionState 含用户意图/参数 | 启用 Redis TLS + 加密 at-rest |
| Kafka 消息明文 | 包含用户消息、ticker、金额 | 启用 SASL_SSL + topic 级 ACL |
| SSE 流被中间人截取 | AI 回复包含投资建议 | 已有 HTTPS（Cloudflare），但需确认 SSE 不降级 |
| Flink Job 可访问全量数据 | 风控 Job 可读所有用户 | 最小权限原则：按 topic 授权 consumer group |
| OpenTelemetry trace 泄露 | Span 中可能包含 PII | 配置 OTEL span 属性过滤器，移除 message 内容 |
| Kafka topic 保留策略 | 30 天保留含用户数据 | GDPR/数据合规：需定义 PII 清洗或 topic compaction 策略 |

### 缺失 2: 成本分析

| 组件 | 估算月成本 (100 用户) | 估算月成本 (1000 用户) | 来源 |
|------|---------------------|----------------------|------|
| Upstash Kafka | $20-50 (Pro plan) | $100-200 | Upstash pricing |
| Upstash Redis | $10-30 (Pro plan) | $50-100 | Upstash pricing |
| Flink (AWS Managed) | $50-100 (1 KPU) | $100-300 (2-3 KPU) | AWS pricing |
| OTel Collector + Jaeger | $0 (self-hosted) / $30 (Grafana Cloud) | $30-100 | Grafana pricing |
| ClickHouse (Phase 4) | $0 (self-hosted) / $50 (ClickHouse Cloud) | $100-200 | CH Cloud |
| **追加总成本** | **$80-210/月** | **$380-900/月** | — |

对比 ADR-008 §QAR-11 的 baseline：100 用户 ~$50/月 AI 成本。**流式基础设施追加成本约为 AI 成本的 2-4 倍**。

**建议**:
1. Phase 1-2 先用 Upstash（最低成本入门），Phase 3-4 再评估自建
2. 设定成本预算上限和触发评审的阈值
3. 将成本作为 Phase 3/4 的 gate 条件

### 缺失 3: 容量规划

| 指标 | 100 用户 | 1000 用户 | 10000 用户 |
|------|---------|----------|-----------|
| 峰值并发会话 | ~10 | ~100 | ~1000 |
| Kafka 消息/秒 (峰值) | ~5 msg/s | ~50 msg/s | ~500 msg/s |
| Redis 内存 (Session) | ~10 MB | ~100 MB | ~1 GB |
| Kafka 存储 (7d 保留) | ~500 MB | ~5 GB | ~50 GB |
| Flink 状态大小 | ~50 MB | ~500 MB | ~5 GB |
| SSE 并发连接 | ~10 | ~100 | ~1000 |

**关键瓶颈分析**:
- 100 用户：InMemory 足够，**不需要 Kafka/Flink**
- 1000 用户：Kafka + Redis 有价值，Flink 可选
- 10000 用户：全套架构必要

**建议**: 明确各 Phase 的目标用户规模，避免过度工程化。如果当前 < 100 用户，Phase 1 应重点放在 Redis Session Store + OTel，跳过 Kafka topic 扩展。

### 缺失 4: 前端 SSE 协议升级细节

原计划仅提到服务端协议新增（`card_directive`、`card_patch`、`cards_complete`），但**没有涉及前端适配工作量**。

**前端改动清单**:

| 改动 | 影响文件 | 工作量 |
|------|---------|--------|
| StreamNormalizer 新增事件类型 | `stream-normalizer.ts` | 4h |
| CardDirective 多卡片累积逻辑 | `ChatPanel.tsx` (doSend) | 6h |
| CardPatch 增量更新渲染 | `CardRenderer.tsx` + `card-state-bridge.ts` | 8h |
| Event ID 跟踪 + 断线重连 | `stream-normalizer.ts` + `api-client.ts` | 12h |
| 多卡片布局组件 (CardStack) | 新组件 | 4h |
| ChatPanel reducer 新 action types | `ChatPanel.tsx` | 4h |
| **总计** | | **~38h** |

**建议**: Phase 2 的前端工作量约 38h（~1 周全职），应在 Sprint 计划中明确标注。

### 缺失 5: Schema 演进策略

Kafka 消息、SSE 事件、SessionState 都会在升级过程中增加字段。需要定义：

1. **Kafka 消息版本控制**:
   ```typescript
   interface KafkaMessageEnvelope<T> {
     schema_version: number; // 1, 2, 3...
     timestamp: number;
     trace_id: string;
     payload: T;
   }
   ```
   消费者应能处理旧版本消息（向前兼容）。

2. **SSE 事件版本控制**:
   新事件类型（`card_directive`、`card_patch`）不影响老客户端（忽略未知事件类型）。但 `done` 事件如果增加字段，需确保老客户端不解析失败。

3. **SessionState 版本迁移**:
   当前已有 `migrateState()` 函数（v1 → v2）。Redis 存储的 SessionState 需要在读取时检查 version 并执行迁移。
   ```typescript
   async get(convId: string): Promise<SessionState | null> {
     const raw = await redis.hgetall(`session:${convId}`);
     if (!raw) return null;
     const state = JSON.parse(raw.data);
     return migrateState(state); // 确保版本兼容
   }
   ```

### 缺失 6: Token Budget 与 Streaming 的交互

ADR-008 定义了三级预算（全局/日/月）。流式场景的特殊挑战：

1. **流式请求的 token 预扣**:
   - 流式请求开始时无法精确知道 output tokens
   - 当前实现：乐观执行 + 事后记录（OQ-08-03 确认）
   - 升级后：Redis atomic counter 可实现实时预扣 + 完成后调整

2. **中断流的 token 计费**:
   - ADR-008 §7: "Input tokens always charged; output tokens only on successful completion"
   - 流式中断（用户 abort / 网络断开）：已消费的 output tokens 仍应计费
   - 需要在 `stream_end` / `stream_abort` 时记录实际消费

3. **多流并行时的预算竞争**:
   - ADR-007 §6.2: 同用户不同 use_case 可并行
   - 两个并行流可能同时消耗预算，导致超支
   - Redis atomic decrement 可解决

**建议**: Phase 1 中 Redis Session Store 建设时，同步实现 Redis-backed token budget counter（解决 OQ-08-03）。

### 缺失 7: 异步 AI Task Queue 集成

ADR-009 的 T-005 定义了异步 AI 任务队列（BullMQ），但当前仅有 `InMemoryAiTaskQueue` 占位实现。

**与流式升级的关系**:
- `strategy.generate`（5000 tokens）和 `report.generate`（9000 tokens）是长时间操作
- 当前通过 SSE 流式输出，但未使用异步队列
- Phase 2 的 Orchestrator Service 应整合异步队列：
  - 短请求（`chat.respond`）→ 同步 SSE 流
  - 长请求（`strategy.generate`、`report.generate`）→ 异步队列 + 进度推送

**建议**: Phase 2 应包含 "异步 AI 任务队列" 子任务，使用 Kafka 替代 BullMQ（与事件管道统一技术栈）。

### 缺失 8: 监控告警体系

原计划提到 OpenTelemetry 接入但缺少告警规则定义：

| 告警 | 条件 | 严重度 | 通知渠道 |
|------|------|--------|---------|
| SSE First Byte > 1s | p95 > 1000ms (5min 窗口) | WARNING | Slack/Email |
| SSE First Byte > 3s | p95 > 3000ms (5min 窗口) | CRITICAL | PagerDuty |
| Kafka consumer lag > 1000 | 任一 consumer group | WARNING | Slack |
| Kafka consumer lag > 10000 | 任一 consumer group | CRITICAL | PagerDuty |
| Redis Session Store latency > 50ms | p95 (1min 窗口) | WARNING | Slack |
| HSM semantic evaluate > 10ms | p95 (5min 窗口) | WARNING | Slack |
| AI stream failure rate > 5% | 5min 窗口 | CRITICAL | PagerDuty |
| Flink checkpoint failure | 连续 3 次 | CRITICAL | Slack |
| Flink job restart | 任意 | WARNING | Slack |

### 缺失 9: 数据合规与 GDPR

用户消息和 AI 回复通过 Kafka 持久化，涉及个人数据：

1. **数据分类**: 用户消息可能包含 PII（姓名、财务目标、资产金额）
2. **保留策略**: `chat.state-changes` 30 天保留 — 需要 GDPR 合规评估
3. **删除权**: 用户请求删除时，需要：
   - 删除 Redis Session（立即）
   - 删除 Kafka 消息（通过 topic compaction + tombstone，或 TTL 过期）
   - 删除 Flink state（checkpoint 中的状态需清理）
   - 删除 Data Lake 记录（Phase 4）
4. **数据最小化**: Kafka topic 中只存储必要字段，避免冗余复制用户消息全文

**建议**: Phase 1 应定义 Kafka 消息的 PII 分类标记 + 清洗策略。

---

## 五、Phase 计划修正建议

### Phase 0（新增）— 前置准备（1 周）

| 任务 | 说明 | 工作量 |
|------|------|--------|
| 撰写 ADR-009 | 将 T-001~T-017 路线图正式化 | 4h |
| 撰写 ADR-010 | Session State Persistence Strategy | 4h |
| 撰写 ADR-011 | Kafka Topic Governance | 4h |
| 容量规划 | 确定目标用户规模 → 决定哪些 Phase 必要 | 4h |
| 成本预算审批 | 与团队确认追加基础设施预算 | 2h |

### Phase 1 修正 — 基础设施 + HSM 预清理（3 周，非 2 周）

**新增任务**:

| 任务 | 说明 | 工作量 |
|------|------|--------|
| fix: focus_stack 不变性修复 | anaphora-resolver.ts 返回新数组 | 2h |
| fix: AI fallback 限流 Redis 化 | ai-intent-fallback.ts → IRateLimiter | 2h |
| new: EventBus ↔ StreamBus 桥接器 | 选择桥接方案 + 实现 | 4h |
| new: Kafka 消息 Schema 版本控制 | KafkaMessageEnvelope 定义 + 序列化 | 3h |
| new: Redis token budget counter | 解决 OQ-08-03（并发预算竞争） | 4h |
| new: PII 标记 + 数据分类 | Kafka 消息 PII 字段标记 | 2h |
| revised: Session Store TTL | 增加 migrateState() 兼容层 | 2h |

**修正的时间估算**: Phase 1 从 2 周 → **3 周**

### Phase 1.5（新增）— HSM 提取准备（1 周）

| 任务 | 说明 | 工作量 |
|------|------|--------|
| refactor: IToolExecutionBackend 接口 | tool-executor.ts 解耦 Container | 4h |
| refactor: message-decomposer 归位 | 移入 hsm/ 或提取为独立包 | 2h |
| refactor: 静态 Map → DI 注入 Registry | flow-registry, tool-executor, side-effects | 3h |
| refactor: FlowResolver 接口提取 | 为长期 DB 化做准备 | 2h |
| test: HSM 回归测试矩阵 | 编写 200+ intent 回归测试用例 | 6h |
| test: 前端 SSE 事件兼容性测试 | 验证新事件类型不破坏老逻辑 | 4h |

### Phase 2 修正 — 前端工作量

**新增任务**:

| 任务 | 说明 | 工作量 |
|------|------|--------|
| frontend: StreamNormalizer 新事件类型 | card_directive, card_patch, cards_complete | 4h |
| frontend: Event ID 跟踪 + 重连逻辑 | 实现 ADR-007 §5.3 的客户端协议 | 12h |
| frontend: CardStack 多卡片布局 | 垂直堆叠 + 动画 | 4h |
| frontend: CardPatch 增量更新 | card-state-bridge 扩展 | 8h |
| frontend: Reducer 新 actions | STREAM_CARD_DIRECTIVE, CARD_PATCH 等 | 4h |
| frontend: ChatPanel 测试 | 多卡片 + 重连 + patch 场景 | 6h |

**修正的时间估算**: Phase 2 从 3 周 → **4 周**（含前端 38h）

### Phase 3 修正 — Flink 部署约束

**新增考虑**:
- Flink 不在 Cloudflare 生态内，需要独立 VM/K8s 部署
- 网络延迟：Kafka (Upstash) ↔ Flink (AWS/GCP) ≈ 5-20ms
- 建议使用 AWS Managed Flink 或 GCP Dataflow 降低运维负担
- 如果目标用户 < 1000，可用 Node.js 消费者替代 Flink（降级方案）

---

## 六、修订后的风险矩阵

| 风险 | 影响 | 概率 | 原计划识别? | 缓解 |
|-----|------|------|-----------|------|
| **focus_stack mutation 导致 Redis 状态不一致** | 会话状态损坏 | 高 | ❌ 未识别 | Phase 1 修复不变性 |
| **Cloudflare 部署限制** | 无法运行 Kafka/Flink/Redis | 高 | ❌ 未识别 | 使用 Upstash 托管服务 |
| **前端无 EventSource / 无重连** | SSE 协议升级假设不成立 | 高 | ❌ 未识别 | Phase 2 重写 StreamNormalizer |
| **EventBus ↔ StreamBus 无集成** | 事件双写复杂度 | 中 | ❌ 未识别 | 新增桥接器 |
| **成本超出预期** | 基础设施费用 > AI 费用 | 中 | ❌ 未识别 | 成本上限 + 降级方案 |
| **过度工程化** (< 100 用户) | 投入 ROI 不合理 | 中 | ❌ 未识别 | Phase 门控：用户数达标才启动下一 Phase |
| Redis 宕机导致 Session 丢失 | 用户需重新开始对话 | 低 | ✅ 已识别 | Write-through DB |
| Kafka 延迟抖动 | 异步事件延迟 | 低 | ✅ 已识别 | 异步发射 |
| HSM 迁移回归 | 语义识别准确率下降 | 中 | ✅ 已识别 | 回归测试矩阵 |
| Flink Job 失败 | 分析数据丢失 | 中 | ✅ 已识别 | Checkpoint 恢复 |
| 服务拆分运维复杂度 | 调试成本上升 | 高 | ✅ 已识别 | 逻辑拆分 + OTel |

---

## 七、修订后的里程碑时间线

```
Week 1       : Phase 0 — ADR 撰写 + 容量规划 + 成本审批
Week 2-4     : Phase 1 — Redis Session Store + Kafka Topics + OTel + HSM 不变性修复
Week 5       : Phase 1.5 — HSM 提取准备（接口抽象 + 回归测试）
Week 6-9     : Phase 2 — SessionService + OrchestratorService + 前端 SSE 升级
Week 10-12   : Phase 3 — Flink Job + 风控告警 + 用户画像
Week 13-16   : Phase 4 — Data Lake + 事件回放 + Admin 报表

总周期: 16 周 (原计划 12 周 → +4 周)
```

---

## 八、最终建议

### 立即行动（本周内）

1. **确认目标用户规模** — 如果 < 100 用户，建议只做 Phase 0 + Phase 1（Redis Session Store + OTel），跳过 Kafka/Flink
2. **撰写 ADR-009** — 将架构质量升级路线图正式化
3. **修复 focus_stack mutation** — 2h 工作，但是 Phase 2 的硬性前提

### 分级推荐

| 用户规模 | 推荐 Phases | 追加月成本 | 周期 |
|---------|------------|-----------|------|
| < 100 | Phase 0 + 1（Redis + OTel） | ~$30 | 4 周 |
| 100-1000 | Phase 0 + 1 + 1.5 + 2（服务拆分 + Kafka） | ~$100-200 | 9 周 |
| 1000-10000 | 全部 Phase 0-4 | ~$400-900 | 16 周 |
| 10000+ | 全部 + WebSocket + 物理微服务拆分 | ~$2000+ | 20+ 周 |

### 技术栈推荐修正

| 组件 | 原计划 | 修正推荐 | 理由 |
|------|--------|---------|------|
| Kafka | 自建 KafkaJS | Upstash Kafka | Cloudflare 生态 + 低运维 |
| Redis | 自建 Redis 7 | Upstash Redis | Cloudflare 生态 + 低运维 |
| Flink | 自建 Docker | AWS Managed Flink / Node.js 消费者 | 降级方案避免过度工程 |
| OLAP | ClickHouse | Neon PostgreSQL (已有) + TimescaleDB 扩展 | 复用已有 DB，减少新组件 |
| OTel Backend | Jaeger | Grafana Cloud Free Tier | 托管服务 + 30 天保留 |

---

*评审完成。原计划的战略方向正确，但实施细节需要本报告中的 9 项补充 + 6 项阻塞修复 + 时间线调整后方可执行。*
