# 流式会话升级 — Version P0-2 (Standard)

**适用规模**: 100 – 1,000 用户
**追加月成本**: ~$100-200
**总工期**: 9 周（含 P0-1 的 4 周）
**前置**: P0-1 已完成
**核心价值**: Kafka 事件驱动 + 逻辑服务拆分 + 多卡片 SSE + 前端重连

---

## 0. 版本定位

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  P0-1 (已完成)          │  P0-2 增量 (本版本)                                │
│  Phase 0 + Phase 1      │  Phase 1.5 + Phase 2                              │
│  Redis + OTel + HSM fix │  HSM 提取准备 + Kafka + 服务拆分 + 前端 SSE 升级    │
│  4 周                   │  +5 周                                             │
├──────────────────────────────────────────────────────────────────────────────┤
│  P0-4 增量: + Flink 流处理 + Data Lake + Admin 报表 + 事件回放               │
└──────────────────────────────────────────────────────────────────────────────┘
```

**从 P0-1 继承的能力**:
- Redis Session Store (ISessionStore, Write-through)
- OpenTelemetry tracing (5 个关键 span)
- HSM focus_stack 不变性 + AI fallback Redis 限流
- Redis token budget counter

**本版本新增**:
- Kafka 8 topic 事件管道
- HSM 模块化提取 (SessionService + OrchestratorService)
- 多卡片 SSE 协议 (`card_directive` / `card_patch`)
- 前端 Event ID 跟踪 + 断线重连
- 异步 AI 任务队列 (Kafka-backed)
- EventBus ↔ StreamBus 桥接

---

## 1. 成本明细

| 组件 | P0-1 已有 | P0-2 新增 | 月成本 |
|------|----------|----------|--------|
| Upstash Redis | ✅ | — | $10-30 |
| Grafana Cloud | ✅ | — | $0-30 |
| Upstash Kafka | — | ✅ | $20-80 |
| **合计** | | | **$30-140** |

1000 用户时，Kafka 消息量 ~50 msg/s 峰值、~5GB 存储 (7d)，Upstash Kafka Pro ($59) 覆盖。

---

## 2. 架构拓扑 (P0-2)

```
Client (Browser)
  │
  │  SSE (card_directive / card_patch / 重连) + REST
  ▼
┌──────────────────────────────────────────────────┐
│  Fastify API (单体进程，逻辑拆分)                  │
│                                                    │
│  ┌───────────────┐     ┌────────────────────────┐│
│  │ chat/routes.ts│     │ 其他 module routes     ││
│  │ (薄路由层)    │     │ (不变)                  ││
│  └──────┬────────┘     └────────────────────────┘│
│         │                                          │
│  ┌──────▼───────────┐  ┌────────────────────────┐│
│  │ SessionService   │  │ OrchestratorService    ││
│  │                  │  │                        ││
│  │ ▸ HSM v1.03     │  │ ▸ AI Orchestrator      ││
│  │ ▸ semantic-eval  │  │ ▸ Context Builder      ││
│  │ ▸ transition-eng │  │ ▸ Card Generator       ││
│  │ ▸ flow-registry  │  │ ▸ Command Dispatch     ││
│  │ ▸ anaphora-resol │  │ ▸ Emotion + Memory     ││
│  │ ▸ slot-extractor │  │ ▸ Async Task Queue     ││
│  └──────┬───────────┘  └──────┬─────────────────┘│
│         │                      │                    │
│  ┌──────▼──────┐  ┌───────────▼──────────────┐   │
│  │ISessionStore│  │ StreamBus (Kafka)         │   │
│  │ (Redis)     │  │ 8 topics                  │   │
│  └─────────────┘  │ + EventBus Bridge         │   │
│                    └──────────┬───────────────┘   │
│                               │                    │
│  ┌────────────────────────────▼──────────────┐   │
│  │ OTel SDK (trace propagation 跨 Service)    │   │
│  └────────────────────────────────────────────┘   │
└───────────────────────────────────────────────────┘
          │                 │                │
          ▼                 ▼                ▼
   ┌──────────┐    ┌──────────────┐  ┌───────────┐
   │ Upstash  │    │ Upstash      │  │ Grafana   │
   │ Redis    │    │ Kafka        │  │ Cloud     │
   └──────────┘    └──────────────┘  └───────────┘
```

---

## 3. Phase 1.5 — HSM 提取准备（Week 5）

> Phase 2 的服务拆分依赖 HSM 模块的 6 个阻塞点被解除。

### 3.1 IToolExecutionBackend 接口抽象

**问题**: `tool-executor.ts` 硬编码 `ctx.container.orchestrator!.execute()`
**修复**: 引入接口，Session Service 不直接持有 AI Orchestrator

```typescript
// apps/api/src/modules/chat/hsm/tool-execution-backend.ts

export interface IToolExecutionBackend {
  execute(input: {
    useCase: string;
    payload: unknown;
    userId: string;
    traceId: string;
  }): Promise<{ output: unknown; tokens: number }>;
}

// 当前实现: 直接调用 (向后兼容)
export class LocalToolBackend implements IToolExecutionBackend {
  constructor(private orchestrator: AIOrchestrator) {}
  async execute(input) {
    const result = await this.orchestrator.execute({
      use_case: input.useCase,
      input: input.payload,
      user_id: input.userId,
      trace_id: input.traceId,
    });
    return { output: result.output, tokens: result.usage?.total_tokens ?? 0 };
  }
}
```

**tool-executor.ts 改造**: 将 `ctx.container.orchestrator` → `ctx.toolBackend: IToolExecutionBackend`

**工作量**: 4h

### 3.2 message-decomposer 归位

**问题**: `message-decomposer.ts` 在 `modules/chat/` 下，但被 3 个 HSM 核心模块引用

**方案**: 移入 `modules/chat/hsm/message-decomposer.ts`（仅路径变更）

```bash
# 移动文件
mv modules/chat/message-decomposer.ts modules/chat/hsm/message-decomposer.ts

# 更新 import (3 处)
# semantic-evaluator.ts: from '../message-decomposer.js' → './message-decomposer.js'
# card-type-inferrer.ts: 同上
# card-field-collector.ts: 同上
```

**工作量**: 2h

### 3.3 静态 Map → DI 注入

**问题**: flow-registry、tool-executor、side-effects 使用模块级 `Map`

**方案**: 封装为 class，在 SessionService 构造函数中初始化

```typescript
// 修改前: 模块级全局
const flows = new Map<string, FlowDefinition>();
export function registerFlow(flow: FlowDefinition) { flows.set(flow.id, flow); }

// 修改后: 实例化
export class FlowRegistry {
  private flows = new Map<string, FlowDefinition>();
  private intentIndex = new Map<string, string>();

  register(flow: FlowDefinition): void { /* ... */ }
  getByIntent(intent: string): FlowDefinition | null { /* ... */ }
  getById(id: string): FlowDefinition | null { /* ... */ }
}
```

**工作量**: 3h (flow-registry + tool-executor + side-effects)

### 3.4 FlowResolver 接口提取

```typescript
export interface IFlowResolver {
  findByIntent(intent: string): { flow: FlowDefinition; match: FlowMatchResult } | null;
  getFlow(flowId: string): FlowDefinition | null;
  flowRequiresParams(flowId: string): boolean;
  getMissingParams(flowId: string, current: Record<string, unknown>): string[];
}
```

**工作量**: 2h

### 3.5 HSM 回归测试矩阵

```typescript
// apps/api/src/__tests__/hsm-regression.test.ts

import { semanticTestCases } from './fixtures/hsm-intent-cases.js';

describe('HSM Semantic Recognition Regression', () => {
  // 30+ intent 类型 × 6-8 用例/类型 = 200+ 测试
  test.each(semanticTestCases)('$input → intent=$expected', ({ input, expected, minConfidence }) => {
    const result = semanticEvaluate(input, createInitialState());
    expect(result.intent).toBe(expected);
    expect(result.confidence).toBeGreaterThanOrEqual(minConfidence);
  });

  // 双语测试
  test.each(bilingualCases)('bilingual: $input', ...);

  // Slot extraction
  test.each(slotCases)('slots: $input → $expectedSlots', ...);

  // Anaphora resolution (focus_stack 不变性验证)
  test.each(anaphoraCases)('anaphora: $input', ({ input, prevState, expected }) => {
    const result = semanticEvaluate(input, prevState);
    // 验证 prevState.focus_stack 未被变异
    expect(prevState.focus_stack).toEqual(originalFocusStack);
  });
});
```

**工作量**: 6h

### 3.6 Phase 1.5 交付物

| # | 交付物 | 验收 |
|---|--------|------|
| 1 | `IToolExecutionBackend` 接口 + `LocalToolBackend` | tool-executor 不再引用 Container |
| 2 | message-decomposer 移入 hsm/ | import 路径正确，编译通过 |
| 3 | FlowRegistry / ToolHandlerRegistry / SideEffectRegistry class | 无模块级全局 Map |
| 4 | `IFlowResolver` 接口 | TransitionEngine 通过接口注入 |
| 5 | 200+ HSM 回归测试用例 | `pnpm test` 全绿 |
| 6 | 前端 SSE 兼容测试 | 新事件类型 ignore + 现有 card/chunk/done 正常 |

---

## 4. Phase 2 — Kafka + 服务拆分 + 前端升级（Week 6-9）

### 4.1 Kafka Topic 体系

在 P0-1 的基础上（仅 Redis + OTel），新增 Kafka 事件管道。

**新增 4 个 topic + 保留已有 4 个**:

| Topic | Key | Schema | 消费方 |
|-------|-----|--------|--------|
| `chat.input` (已有) | userId | `ChatInputMessage` | 审计 |
| `chat.responses` (已有) | userId | `ChatResponseMessage` | 审计 |
| `chat.events` (已有) | conversationId | `ChatEventMessage` | 审计 |
| `chat.metrics` (已有) | userId | `ChatMetricsMessage` | 仪表盘 |
| **`chat.semantic`** (新) | conversationId | `SemanticEventMessage` | 分析 |
| **`chat.state-changes`** (新) | conversationId | `StateChangeMessage` | 审计 + 回放 |
| **`chat.cards`** (新) | conversationId | `CardEventMessage` | 内容分析 |
| **`chat.commands`** (新) | userId | `CommandEventMessage` | 审计 |

**Kafka 消息信封** (所有 topic 统一):

```typescript
// packages/streaming/src/envelope.ts

export interface KafkaMessageEnvelope<T> {
  schema_version: 1;
  trace_id: string;
  timestamp: number;
  source: string;         // 'session-service' | 'orchestrator-service'
  payload: T;
  pii_level: 'none' | 'low' | 'high';  // GDPR 标记
}
```

**Topic 类型定义**:

```typescript
// packages/streaming/src/topics/chat-semantic.ts

export const TOPIC_CHAT_SEMANTIC = 'chat.semantic';

export interface SemanticEventMessage {
  userId: string;
  conversationId: string;
  intent: string;
  confidence: number;
  slots: Record<string, unknown>;
  flow_id: string | null;
  language: 'zh' | 'en' | 'mixed';
}
```

```typescript
// packages/streaming/src/topics/chat-state-changes.ts

export const TOPIC_CHAT_STATE_CHANGES = 'chat.state-changes';

export interface StateChangeMessage {
  conversationId: string;
  from_state: string;
  to_state: string;
  trigger_intent: string;
  active_flow: string | null;
  turn_id: number;
}
```

```typescript
// packages/streaming/src/topics/chat-cards.ts

export const TOPIC_CHAT_CARDS = 'chat.cards';

export interface CardEventMessage {
  conversationId: string;
  cards: Array<{ card_type: string; title: string }>;
  rendering_mode: 'react' | 'html_bridge';
}
```

```typescript
// packages/streaming/src/topics/chat-commands.ts

export const TOPIC_CHAT_COMMANDS = 'chat.commands';

export interface CommandEventMessage {
  userId: string;
  conversationId: string;
  command: string;
  module: string;
  success: boolean;
  duration_ms: number;
}
```

**Upstash Kafka Topic 配置**:

```
chat.semantic:        partitions=3, retention=7d
chat.state-changes:   partitions=3, retention=30d
chat.cards:           partitions=3, retention=7d
chat.commands:        partitions=3, retention=30d
```

**工作量**: 6h (类型定义 + topic 创建 + 集成测试)

### 4.2 EventBus ↔ StreamBus 桥接器

```typescript
// packages/domain/src/events/event-stream-bridge.ts

const BRIDGED_EVENTS = new Set([
  'strategy.created', 'strategy.updated', 'strategy.activated',
  'goal.created', 'goal.updated', 'goal.achieved',
  'task.completed', 'task.skipped',
  'execution.proposed', 'execution.approved',
  'portfolio.updated',
]);

export class EventStreamBridge {
  constructor(
    private eventBus: IEventBus,
    private streamBus: StreamBus,
    private logger: Logger,
  ) {}

  start(): void {
    this.eventBus.subscribe('*', async (event: DomainEvent) => {
      if (!BRIDGED_EVENTS.has(event.event_type)) return;
      try {
        await this.streamBus.publish(
          `domain.${event.event_type}`,
          event.actor_id,
          {
            schema_version: 1,
            trace_id: event.trace_id,
            timestamp: Date.now(),
            source: 'event-bridge',
            payload: event.payload,
            pii_level: 'low',
          },
        );
      } catch (err) {
        this.logger.warn({ err, eventType: event.event_type }, 'Event bridge publish failed');
      }
    });
  }
}
```

**server.ts 注册**:

```typescript
if (env.STREAM_BUS_DRIVER === 'kafka') {
  const bridge = new EventStreamBridge(container.eventBus, container.streamBus, app.log);
  bridge.start();
}
```

**工作量**: 4h

### 4.3 SessionService 逻辑模块

**目录结构**:

```
apps/api/src/services/session/
├── session-service.ts         # 核心入口
├── index.ts                   # 导出
└── hsm/                       # 从 modules/chat/hsm/ 符号链接或复制
    ├── semantic-evaluator.ts
    ├── transition-engine.ts
    ├── flow-registry.ts        # 现在是 FlowRegistry class
    ├── flow-resolver-adapter.ts
    ├── anaphora-resolver.ts    # 已修复不变性
    ├── slot-extractor.ts
    ├── message-decomposer.ts   # Phase 1.5 已移入
    ├── card-expectations.ts
    ├── card-type-inferrer.ts
    ├── card-field-collector.ts
    ├── output-planner.ts
    ├── side-effects.ts
    ├── page-engine.ts
    ├── tool-executor.ts        # 使用 IToolExecutionBackend
    ├── phase-tracker.ts
    ├── ai-intent-fallback.ts   # 使用 IRateLimiter
    ├── core-states.ts
    ├── types.ts
    └── flows/
        ├── index.ts
        ├── greeting.flow.ts
        ├── strategy-generation.flow.ts
        ├── goal-management.flow.ts
        ├── task-management.flow.ts
        ├── report-generation.flow.ts
        ├── portfolio-operation.flow.ts
        └── direct-execution.flow.ts
```

**SessionService 实现**:

```typescript
export class SessionService {
  private transitionEngine: TransitionEngine;
  private flowRegistry: FlowRegistry;

  constructor(
    private sessionStore: ISessionStore,
    private streamBus: StreamBus,
    private toolBackend: IToolExecutionBackend,
    private rateLimiter: IRateLimiter,
    private logger: Logger,
  ) {
    this.flowRegistry = new FlowRegistry();
    registerAllFlows(this.flowRegistry); // 注入式注册
    const flowResolver = new FlowResolverAdapter(this.flowRegistry);
    this.transitionEngine = new TransitionEngine(flowResolver);
  }

  async processMessage(input: {
    message: string;
    conversationId: string;
    userId: string;
    traceId: string;
    formData?: Record<string, unknown>;
    setupState?: Record<string, unknown>;
  }): Promise<SessionResult> {
    const { message, conversationId, userId, traceId } = input;

    // 1. 加载状态
    let state = await this.sessionStore.get(conversationId) ?? createInitialState();

    // 2. Form fast-path
    if (input.formData) {
      return this.handleFormData(state, input);
    }

    // 3. 语义识别 (零 token)
    const semanticResult = semanticEvaluate(message, state);

    // 4. AI fallback (低置信度时)
    if (semanticResult.confidence < AI_CONFIRM_THRESHOLD) {
      // 通过 IToolExecutionBackend 委托
    }

    // 5. 状态转移
    const transition = this.transitionEngine.transition(state, semanticResult);
    state = transition.new_state;

    // 6. 持久化
    await this.sessionStore.set(conversationId, state);

    // 7. Kafka 事件发射 (异步)
    this.emitEvents(conversationId, userId, traceId, semanticResult, transition).catch(
      err => this.logger.warn({ err }, 'Kafka emit failed')
    );

    // 8. 构建 SessionResult
    return {
      handled: transition.response_directive?.type !== 'respond' || !transition.response_directive?.use_ai,
      state,
      needs_ai_stream: transition.response_directive?.use_ai ?? false,
      response_text: transition.response_directive?.text,
      cards: transition.response_directive?.cards,
      detected_intent: semanticResult.intent,
      // ... 其余字段
    };
  }

  private async emitEvents(...): Promise<void> {
    await this.streamBus.publish(TOPIC_CHAT_SEMANTIC, conversationId, {
      schema_version: 1, trace_id: traceId, timestamp: Date.now(),
      source: 'session-service', pii_level: 'none',
      payload: { userId, conversationId, intent, confidence, slots, flow_id, language },
    });
    await this.streamBus.publish(TOPIC_CHAT_STATE_CHANGES, conversationId, {
      schema_version: 1, trace_id: traceId, timestamp: Date.now(),
      source: 'session-service', pii_level: 'none',
      payload: { conversationId, from_state, to_state, trigger_intent, active_flow, turn_id },
    });
  }
}
```

**工作量**: 12h

### 4.4 OrchestratorService 逻辑模块

```typescript
// apps/api/src/services/orchestrator/orchestrator-service.ts

export class OrchestratorService {
  constructor(
    private aiOrchestrator: AIOrchestrator,
    private memoryRepo: MemoryRepository,
    private streamBus: StreamBus,
    private logger: Logger,
  ) {}

  async executeStream(input: {
    sessionResult: SessionResult;
    conversationId: string;
    userId: string;
    traceId: string;
    sseWriter: SSEWriter;
  }): Promise<OrchestratorResult> {
    const { sessionResult, conversationId, userId, traceId, sseWriter } = input;

    // 1. 上下文构建 (emotion + memory + focus + summary)
    const context = await this.buildContext(userId, sessionResult);

    // 2. AI 流式调用
    const stream = await this.aiOrchestrator.stream({
      use_case: 'chat.respond',
      input: { user_message: sessionResult.original_message, user_context: context },
      user_id: userId,
      trace_id: traceId,
    });

    // 3. 逐 chunk 写入 SSE
    let fullText = '';
    for await (const chunk of stream) {
      fullText += chunk.content;
      sseWriter('chunk', { text: chunk.content, index: chunk.index });
    }

    // 4. 卡片提取 + 验证
    const cards = this.extractCards(fullText, sessionResult);

    // 5. 发射 card SSE 事件
    for (const card of cards) {
      sseWriter('card', card);
    }

    // 6. done 事件
    sseWriter('done', { usage: stream.usage, conversation_id: conversationId });

    // 7. 异步: Kafka 事件 + 记忆提取
    this.postProcess(conversationId, userId, traceId, fullText, cards);

    return { text: fullText, cards, usage: stream.usage };
  }

  /** 长任务走异步队列 */
  async executeAsync(input: {
    useCase: string; payload: unknown; userId: string; traceId: string;
  }): Promise<{ taskId: string }> {
    const taskId = crypto.randomUUID();
    await this.streamBus.publish('ai.tasks', input.userId, {
      schema_version: 1, trace_id: input.traceId, timestamp: Date.now(),
      source: 'orchestrator-service', pii_level: 'low',
      payload: { taskId, ...input },
    });
    return { taskId };
  }
}
```

**工作量**: 10h

### 4.5 chat/routes.ts 薄路由层重构

```typescript
export async function chatRoutes(app: FastifyInstance, container: Container) {
  const { sessionService, orchestratorService, aiRateLimiter } = container;

  // POST /v3/chat/stream
  app.post('/v3/chat/stream', async (request, reply) => {
    const user = request.user;
    if (!checkAiRateLimit(aiRateLimiter, request, reply)) return;

    const parsed = parseBodyWithSchema(request.body, chatMessageSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // 1. SessionService 处理
    const sessionResult = await sessionService.processMessage({
      message: parsed.data.message,
      conversationId: parsed.data.conversation_id ?? crypto.randomUUID(),
      userId: user.id,
      traceId: request.id,
      formData: parsed.data.form_data,
    });

    // 2. SSE 响应设置
    reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream', ... });
    const sseWriter: SSEWriter = (event, data) => {
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    // 3. HSM 自处理 → 直接写 SSE
    if (sessionResult.handled) {
      if (sessionResult.response_text) {
        emitTextAsChunks(sseWriter, sessionResult.response_text);
      }
      if (sessionResult.cards) {
        emitCardEvents(sseWriter, sessionResult.cards);
      }
      sseWriter('done', { usage: { input_tokens: 0, output_tokens: 0 } });
      reply.raw.end();
      return;
    }

    // 4. 需要 AI → OrchestratorService
    if (sessionResult.needs_ai_stream) {
      await orchestratorService.executeStream({
        sessionResult, conversationId: sessionResult.state.conversation_id,
        userId: user.id, traceId: request.id, sseWriter,
      });
      reply.raw.end();
      return;
    }
  });
}
```

**工作量**: 6h

### 4.6 多卡片 SSE 协议

**新增 SSE 事件类型**:

```
# 多卡片流式下发
event: card_directive
data: {"index":0,"card_type":"portfolio_review","title":"持仓概览","subtitle":"...","data":{...}}

event: card_directive
data: {"index":1,"card_type":"sector_analysis","title":"板块分析","data":{...}}

event: cards_complete
data: {"total":2}

# 卡片增量更新 (可选)
event: card_patch
data: {"target_index":0,"patch":{"data.total_value":125000,"data.change_pct":2.3}}
```

**向后兼容**: 旧客户端忽略未知事件类型（SSE 规范行为）。同时保留 `event: card` 发送最后一张卡片（兼容 P0-1 前端）。

**工作量**: 4h (服务端实现)

### 4.7 前端升级

#### 4.7.1 StreamNormalizer 新事件类型

```typescript
// lib/stream-normalizer.ts — 新增

case 'card_directive':
  const directive = JSON.parse(data);
  this.callbacks.onEvent({
    type: 'stream.card_directive',
    index: directive.index,
    card: { card_type: directive.card_type, title: directive.title, data: directive.data },
  });
  break;

case 'cards_complete':
  this.callbacks.onEvent({ type: 'stream.cards_complete', total: JSON.parse(data).total });
  break;

case 'card_patch':
  const patch = JSON.parse(data);
  this.callbacks.onEvent({
    type: 'stream.card_patch',
    target_index: patch.target_index,
    patch: patch.patch,
  });
  break;
```

**工作量**: 4h

#### 4.7.2 Event ID 跟踪 + 断线重连

```typescript
// lib/stream-normalizer.ts — 重连增强

export class StreamNormalizer {
  private lastEventId = 0;
  private retryCount = 0;
  private maxRetries = 3;
  private retryDelayMs = 3000;

  async connect(url: string, body: unknown): Promise<void> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'text/event-stream',
    };
    if (this.lastEventId > 0) {
      headers['Last-Event-Id'] = String(this.lastEventId);
    }

    try {
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), ... });
      this.retryCount = 0; // 连接成功，重置
      await this.consumeStream(res);
    } catch (err) {
      if (err.name === 'AbortError') return; // 用户取消
      if (this.retryCount < this.maxRetries) {
        this.retryCount++;
        await new Promise(r => setTimeout(r, this.retryDelayMs * this.retryCount));
        return this.connect(url, body); // 重试
      }
      this.callbacks.onEvent({ type: 'stream.error', code: 'CONNECTION_LOST', message: err.message });
    }
  }

  // 解析时跟踪 event ID
  private parseEventId(line: string): void {
    if (line.startsWith('id:')) {
      this.lastEventId = parseInt(line.slice(3).trim(), 10);
    }
  }
}
```

**工作量**: 12h

#### 4.7.3 ChatPanel 多卡片 + Reducer

```typescript
// ChatPanel.tsx — 新增 reducer actions

case 'STREAM_CARD_DIRECTIVE': {
  const cards = [...state.streamCards];
  cards[action.index] = action.card;
  return { ...state, streamCards: cards };
}

case 'STREAM_CARDS_COMPLETE': {
  return { ...state, streamCardsFinalized: true };
}

case 'STREAM_CARD_PATCH': {
  const cards = [...state.streamCards];
  const target = cards[action.target_index];
  if (target) {
    cards[action.target_index] = applyPatch(target, action.patch);
  }
  return { ...state, streamCards: cards };
}
```

**工作量**: 4h

#### 4.7.4 CardStack 多卡片布局

```tsx
// islands/cards/CardStack.tsx

export function CardStack({ cards }: { cards: CardData[] }) {
  return (
    <div className="space-y-4">
      {cards.map((card, i) => (
        <div key={`${card.card_type}-${i}`} className="animate-in fade-in slide-in-from-bottom-2">
          <CardRenderer cardData={card} />
        </div>
      ))}
    </div>
  );
}
```

**工作量**: 4h

#### 4.7.5 CardPatch 增量更新

```typescript
// lib/card-state-bridge.ts — 扩展

export function applyPatch(card: CardData, patch: Record<string, unknown>): CardData {
  const newCard = { ...card, data: { ...card.data } };
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split('.');
    let target: any = newCard;
    for (let i = 0; i < keys.length - 1; i++) {
      target = target[keys[i]] = { ...target[keys[i]] };
    }
    target[keys[keys.length - 1]] = value;
  }
  return newCard;
}
```

**工作量**: 8h

#### 4.7.6 前端测试

| 测试场景 | 方法 |
|---------|------|
| 多卡片渲染 (card_directive × 3) | Playwright E2E |
| 卡片增量更新 (card_patch) | Playwright E2E |
| 断线重连 (kill server → resume) | Playwright + Bash |
| Event ID 去重 (重连不重复) | 单元测试 |
| 向后兼容 (旧 event: card 仍工作) | 单元测试 |

**工作量**: 6h

### 4.8 container.ts 更新

```typescript
// container.ts — P0-2 新增

import { SessionService } from '../services/session/index.js';
import { OrchestratorService } from '../services/orchestrator/index.js';
import { LocalToolBackend } from '../services/session/hsm/tool-execution-backend.js';
import { EventStreamBridge } from '@intellinvest/domain/events/event-stream-bridge.js';

// Tool Backend
const toolBackend = new LocalToolBackend(orchestrator);

// Session Service
const sessionService = new SessionService(
  sessionStore, streamBus, toolBackend, rateLimiter, logger
);

// Orchestrator Service
const orchestratorService = new OrchestratorService(
  orchestrator, memoryRepo, streamBus, logger
);

// Event Bridge (Kafka mode only)
if (env.STREAM_BUS_DRIVER === 'kafka') {
  const bridge = new EventStreamBridge(eventBus, streamBus, logger);
  bridge.start();
}

return { ...container, sessionService, orchestratorService };
```

---

## 5. Feature Flag 矩阵

| Flag | 默认 | Phase | 说明 |
|------|------|-------|------|
| `FF_SESSION_STORE_REDIS` | `true` (P0-1 已启用) | 1 | Redis Session |
| `FF_OTEL_TRACING` | `true` | 1 | OTel |
| `FF_REDIS_TOKEN_BUDGET` | `true` | 1 | Redis budget |
| **`FF_STREAM_EVENTS_ENABLED`** | `false` | **2** | Kafka 事件发射 |
| **`FF_SESSION_SERVICE_ENABLED`** | `false` | **2** | SessionService 新路径 |
| **`FF_MULTI_CARD_SSE`** | `false` | **2** | 多卡片 SSE 协议 |
| **`FF_SSE_RECONNECT`** | `false` | **2** | 前端断线重连 |

**回滚**: 关闭 `FF_SESSION_SERVICE_ENABLED` → 路由层走旧的 `streaming-hsm-bridge` 直接路径。

---

## 6. 任务清单与排期

### Week 5: Phase 1.5 — HSM 提取准备

| # | 任务 | 工时 |
|---|------|------|
| 1.5.1 | IToolExecutionBackend 接口 + LocalToolBackend | 4h |
| 1.5.2 | message-decomposer 移入 hsm/ | 2h |
| 1.5.3 | FlowRegistry / ToolHandlerRegistry / SideEffectRegistry class 化 | 3h |
| 1.5.4 | IFlowResolver 接口 + FlowResolverAdapter | 2h |
| 1.5.5 | HSM 回归测试矩阵 (200+ cases) | 6h |
| 1.5.6 | 前端 SSE 未知事件兼容性验证 | 4h |
| | **小计** | **21h** |

### Week 6-7: Phase 2 — 后端

| # | 任务 | 工时 |
|---|------|------|
| 2.1 | Kafka 4 新 topic 类型定义 + KafkaMessageEnvelope | 6h |
| 2.2 | EventBus ↔ StreamBus 桥接器 | 4h |
| 2.3 | SessionService 实现 | 12h |
| 2.4 | OrchestratorService 实现 | 10h |
| 2.5 | chat/routes.ts 薄路由层重构 | 6h |
| 2.6 | 多卡片 SSE 服务端协议 | 4h |
| 2.7 | container.ts 更新 | 3h |
| 2.8 | 服务端 event ID 注入 + chunk 缓冲区 | 4h |
| | **小计** | **49h** |

### Week 8-9: Phase 2 — 前端 + 测试

| # | 任务 | 工时 |
|---|------|------|
| 2.9 | StreamNormalizer 新事件类型 | 4h |
| 2.10 | Event ID 跟踪 + 断线重连 | 12h |
| 2.11 | ChatPanel reducer 新 actions | 4h |
| 2.12 | CardStack 多卡片布局 | 4h |
| 2.13 | CardPatch 增量更新 | 8h |
| 2.14 | 前端测试 (E2E + 单元) | 6h |
| 2.15 | 后端集成测试 (Kafka + Service) | 6h |
| 2.16 | 全链路 E2E 测试 | 4h |
| 2.17 | Feature flag 切换测试 | 2h |
| | **小计** | **50h** |

### 总工时 (P0-2 增量)

| Phase | 工时 | 周 |
|-------|------|---|
| Phase 1.5 | 21h | 1 |
| Phase 2 后端 | 49h | 2 |
| Phase 2 前端+测试 | 50h | 2 |
| **P0-2 增量合计** | **120h** | **5** |
| **P0-1 + P0-2 总计** | **181h** | **9** |

---

## 7. 验收标准

| # | 验收条件 | 验证方法 |
|---|---------|---------|
| A1 | SessionService 接管 /v3/chat/stream | curl 请求 + trace 可见 |
| A2 | OrchestratorService 处理 AI 流式输出 | AI 回复正常 + token 记录 |
| A3 | 8 个 Kafka topic 可发布/消费 | Kafka UI / consumer 验证 |
| A4 | 多卡片 SSE (card_directive) 正常渲染 | 前端显示 2+ 卡片 |
| A5 | 断线重连后内容不丢失 | 断网 → 恢复 → 内容完整 |
| A6 | Event ID 去重 | 重连后无重复卡片 |
| A7 | EventBus → Kafka 桥接 | strategy.created → Kafka 可消费 |
| A8 | HSM 200+ 回归测试全绿 | `pnpm test` |
| A9 | 旧前端兼容 (FF 关闭) | 关闭所有新 flag → 功能不变 |
| A10 | 跨服务 trace propagation | Jaeger 显示完整链路 |

---

## 8. P0-4 升级预留接口

| 接口 | P0-2 用途 | P0-4 扩展 |
|------|----------|----------|
| Kafka 8 topics | 事件发射 + 审计 | Flink 消费 + CEP |
| KafkaMessageEnvelope | 统一序列化 | Flink schema 注册 |
| `chat.state-changes` (30d) | 审计 | 事件回放 API |
| SessionService.emitEvents() | 异步 Kafka | Flink 实时画像 |
| OrchestratorService.executeAsync() | 异步 AI | Kafka-backed task queue |
| EventStreamBridge | 领域事件桥接 | Flink 领域事件分析 |
