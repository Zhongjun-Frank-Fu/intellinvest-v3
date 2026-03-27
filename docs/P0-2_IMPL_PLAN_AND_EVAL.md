# P0-2 实施计划与评估

**版本**: P0-2 Standard (100-1,000 用户)
**前置依赖**: P0-1 (Redis Session Store + OTel + HSM 不变性修复) 已完成
**增量工期**: 5 周 (Sprint 5-9)
**增量工时**: ~120h
**文档日期**: 2026-03-27

---

# PART 1: P0-2 实施计划

> 本计划为 P0-1 之上的增量实施方案。P0-1 已交付: ISessionStore (Redis/InMemory/WriteThrough)、OTel SDK (5 个关键 span)、focus_stack 不变性修复、AI fallback Redis 限流、Redis token budget counter。

---

## Sprint 5 (Week 5): Phase 1.5 — HSM 提取准备

> Phase 2 的 SessionService/OrchestratorService 拆分依赖以下 6 个阻塞点全部解除。

### Day 1: IToolExecutionBackend 接口 + LocalToolBackend

#### P02-S5-T01: IToolExecutionBackend 接口定义与 LocalToolBackend 实现

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S5-T01 |
| **任务名称** | IToolExecutionBackend 接口抽象 + LocalToolBackend 实现 |
| **前置依赖** | P0-1 全部完成 |
| **输入文件** | `apps/api/src/modules/chat/hsm/tool-executor.ts` (当前硬编码 `ctx.container.orchestrator!.execute()`) |
| **输出文件** | `apps/api/src/modules/chat/hsm/tool-execution-backend.ts` (新建), `apps/api/src/modules/chat/hsm/tool-executor.ts` (改造) |
| **工时估算** | 4h |
| **风险等级** | CRITICAL — 不解耦则 SessionService 无法独立于 AI Orchestrator |
| **验收标准** | 1) `tool-executor.ts` 不再引用 `Container` 或 `AIOrchestrator`; 2) 所有现有 HSM 测试通过; 3) grep 确认无 `ctx.container.orchestrator` 残留 |

**代码变更摘要**:

新建接口文件:
```typescript
// apps/api/src/modules/chat/hsm/tool-execution-backend.ts

import type { AIOrchestrator } from '@intellinvest/ai';

export interface IToolExecutionBackend {
  execute(input: {
    useCase: string;
    payload: unknown;
    userId: string;
    traceId: string;
  }): Promise<{ output: unknown; tokens: number }>;
}

export class LocalToolBackend implements IToolExecutionBackend {
  constructor(private orchestrator: AIOrchestrator) {}
  async execute(input: {
    useCase: string;
    payload: unknown;
    userId: string;
    traceId: string;
  }): Promise<{ output: unknown; tokens: number }> {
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

tool-executor.ts 改造 — 将所有 `ctx.container.orchestrator!.execute(...)` 替换为 `ctx.toolBackend.execute(...)`:
```typescript
// Before:
const result = await ctx.container.orchestrator!.execute({
  use_case: 'strategy.generate',
  input, user_id: ctx.userId, trace_id: ctx.traceId,
});

// After:
const result = await ctx.toolBackend.execute({
  useCase: 'strategy.generate',
  payload: input,
  userId: ctx.userId,
  traceId: ctx.traceId,
});
```

**测试计划**: 运行现有 HSM 集成测试 + 新增 `LocalToolBackend` 单元测试 (mock AIOrchestrator)。

---

### Day 2: message-decomposer 归位 + import 路径更新

#### P02-S5-T02: message-decomposer 移入 hsm/ 目录

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S5-T02 |
| **任务名称** | message-decomposer 归位到 hsm/ 模块 |
| **前置依赖** | 无 (可与 T01 并行) |
| **输入文件** | `apps/api/src/modules/chat/message-decomposer.ts` |
| **输出文件** | `apps/api/src/modules/chat/hsm/message-decomposer.ts` |
| **工时估算** | 2h |
| **风险等级** | HIGH — 3 个 HSM 核心模块引用此文件，路径错误将导致编译失败 |
| **验收标准** | 1) `pnpm typecheck` 通过; 2) `pnpm test` 通过; 3) grep 确认无残留旧 import 路径 |

**代码变更摘要**:

```bash
# 移动文件
git mv apps/api/src/modules/chat/message-decomposer.ts apps/api/src/modules/chat/hsm/message-decomposer.ts
```

受影响的 import (3 处):
```typescript
// apps/api/src/modules/chat/hsm/semantic-evaluator.ts
// Before: import { decomposeMessage } from '../message-decomposer.js';
// After:  import { decomposeMessage } from './message-decomposer.js';

// apps/api/src/modules/chat/hsm/card-type-inferrer.ts
// Before: import { ... } from '../message-decomposer.js';
// After:  import { ... } from './message-decomposer.js';

// apps/api/src/modules/chat/hsm/card-field-collector.ts
// Before: import { ... } from '../message-decomposer.js';
// After:  import { ... } from './message-decomposer.js';
```

routes.ts 也引用了 message-decomposer (line 11):
```typescript
// apps/api/src/modules/chat/routes.ts
// Before: import { decomposeMessage } from './hsm/message-decomposer.js';
// After:  (路径不变, 因为已经是 './hsm/' 前缀 — 确认实际路径)
```

**测试计划**: `pnpm typecheck && pnpm test` 全量验证。

---

### Day 3: 静态 Map → DI 注入 Registry Classes

#### P02-S5-T03: FlowRegistry / ToolHandlerRegistry / SideEffectRegistry 类化

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S5-T03 |
| **任务名称** | 静态 Map → DI 注入 Registry 实例 |
| **前置依赖** | P02-S5-T02 (message-decomposer 归位后 hsm/ 目录结构稳定) |
| **输入文件** | `apps/api/src/modules/chat/hsm/flow-registry.ts`, `apps/api/src/modules/chat/hsm/tool-executor.ts`, `apps/api/src/modules/chat/hsm/side-effects.ts` |
| **输出文件** | 同上 (原地重构) |
| **工时估算** | 3h |
| **风险等级** | MEDIUM — HMR try-catch 保护已存在 (routes.ts line 64)，但需确保 SessionService 构造函数中正确初始化 |
| **验收标准** | 1) 无模块级全局 Map (`grep -r "^const flows = new Map" hsm/` 返回空); 2) 所有 flow 注册通过 Registry 实例方法; 3) `pnpm test` 通过 |

**代码变更摘要**:

FlowRegistry (flow-registry.ts):
```typescript
// Before (模块级全局):
const flows = new Map<string, FlowDefinition>();
const intentIndex = new Map<string, string>();
export function registerFlow(flow: FlowDefinition) { flows.set(flow.id, flow); }
export function getFlow(id: string): FlowDefinition | null { return flows.get(id) ?? null; }

// After (实例化 class):
export class FlowRegistry {
  private flows = new Map<string, FlowDefinition>();
  private intentIndex = new Map<string, string>();

  register(flow: FlowDefinition): void {
    this.flows.set(flow.id, flow);
    for (const intent of flow.intents ?? []) {
      this.intentIndex.set(intent, flow.id);
    }
  }

  getById(id: string): FlowDefinition | null {
    return this.flows.get(id) ?? null;
  }

  getByIntent(intent: string): FlowDefinition | null {
    const flowId = this.intentIndex.get(intent);
    return flowId ? this.flows.get(flowId) ?? null : null;
  }

  get all(): FlowDefinition[] {
    return Array.from(this.flows.values());
  }
}

// 保留向后兼容的模块级单例 (过渡期):
export const defaultFlowRegistry = new FlowRegistry();
export const registerFlow = (f: FlowDefinition) => defaultFlowRegistry.register(f);
export const getFlow = (id: string) => defaultFlowRegistry.getById(id);
```

ToolHandlerRegistry (tool-executor.ts):
```typescript
export class ToolHandlerRegistry {
  private handlers = new Map<string, ToolHandler>();
  register(flowId: string, handler: ToolHandler): void { this.handlers.set(flowId, handler); }
  get(flowId: string): ToolHandler | null { return this.handlers.get(flowId) ?? null; }
}
```

SideEffectRegistry (side-effects.ts):
```typescript
export class SideEffectRegistry {
  private effects = new Map<string, SideEffectDefinition[]>();
  register(trigger: string, effect: SideEffectDefinition): void {
    const list = this.effects.get(trigger) ?? [];
    list.push(effect);
    this.effects.set(trigger, list);
  }
  findTriggered(trigger: string): SideEffectDefinition[] {
    return this.effects.get(trigger) ?? [];
  }
}
```

`registerAllFlows()` 改造为接受 Registry 参数:
```typescript
// flows/index.ts
// Before:
export function registerAllFlows() { registerFlow(greetingFlow); ... }

// After:
export function registerAllFlows(registry?: FlowRegistry) {
  const r = registry ?? defaultFlowRegistry;
  r.register(greetingFlow);
  r.register(strategyGenerationFlow);
  r.register(goalManagementFlow);
  r.register(taskManagementFlow);
  r.register(reportGenerationFlow);
  r.register(portfolioOperationFlow);
  r.register(directExecutionFlow);
}
```

**测试计划**: 确保 `registerAllFlows()` 无参调用 (向后兼容) 和有参调用 (DI) 均通过。

---

### Day 4: IFlowResolver 接口提取

#### P02-S5-T04: IFlowResolver 接口定义 + FlowResolverAdapter 更新

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S5-T04 |
| **任务名称** | IFlowResolver 接口提取 |
| **前置依赖** | P02-S5-T03 (FlowRegistry 类化完成) |
| **输入文件** | `apps/api/src/modules/chat/hsm/flow-resolver-adapter.ts`, `apps/api/src/modules/chat/hsm/transition-engine.ts` |
| **输出文件** | `apps/api/src/modules/chat/hsm/flow-resolver.ts` (新建接口), 上述文件 (改造) |
| **工时估算** | 2h |
| **风险等级** | CRITICAL — TransitionEngine 构造函数直接依赖 FlowResolver 具体类型 |
| **验收标准** | 1) TransitionEngine 通过 IFlowResolver 接口注入; 2) 可替换不同 IFlowResolver 实现 (单元测试验证); 3) `pnpm test` 通过 |

**代码变更摘要**:

```typescript
// apps/api/src/modules/chat/hsm/flow-resolver.ts (新建)

import type { FlowDefinition } from './types.js';

export interface FlowMatchResult {
  flow: FlowDefinition;
  confidence: number;
  match_type: 'exact' | 'fuzzy' | 'ai';
}

export interface IFlowResolver {
  findByIntent(intent: string): { flow: FlowDefinition; match: FlowMatchResult } | null;
  getFlow(flowId: string): FlowDefinition | null;
  flowRequiresParams(flowId: string): boolean;
  getMissingParams(flowId: string, current: Record<string, unknown>): string[];
}
```

TransitionEngine 改造:
```typescript
// Before:
constructor(private readonly flowResolver: FlowResolverAdapter)

// After:
constructor(private readonly flowResolver: IFlowResolver)
```

FlowResolverAdapter 实现 IFlowResolver:
```typescript
export class FlowResolverAdapter implements IFlowResolver {
  constructor(private registry: FlowRegistry) {}
  // ... 实现各方法，委托给 registry
}
```

---

### Day 5: HSM 回归测试矩阵

#### P02-S5-T05: HSM 200+ 回归测试用例编写

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S5-T05 |
| **任务名称** | HSM 语义识别回归测试矩阵 (200+ cases) |
| **前置依赖** | P02-S5-T01 ~ T04 全部完成 (确保重构后测试基线正确) |
| **输入文件** | `apps/api/src/modules/chat/hsm/semantic-evaluator.ts`, `apps/api/src/modules/chat/hsm/anaphora-resolver.ts`, 所有 flow 定义 |
| **输出文件** | `apps/api/src/__tests__/hsm-regression.test.ts`, `apps/api/src/__tests__/fixtures/hsm-intent-cases.ts`, `apps/api/src/__tests__/fixtures/hsm-bilingual-cases.ts`, `apps/api/src/__tests__/fixtures/hsm-anaphora-cases.ts` |
| **工时估算** | 6h |
| **风险等级** | HIGH — 回归测试覆盖不足将导致 Phase 2 迁移后语义识别准确率下降 |
| **验收标准** | 1) 200+ 测试用例全绿; 2) 覆盖 30+ intent 类型; 3) 每种 intent 至少 6 个用例 (中英各 3); 4) focus_stack 不变性验证全覆盖; 5) `pnpm test` 通过 |

**代码变更摘要**:

测试文件结构:
```typescript
// apps/api/src/__tests__/fixtures/hsm-intent-cases.ts
export interface IntentTestCase {
  input: string;
  expected: string;         // 预期 intent
  minConfidence: number;    // 最低置信度
  lang: 'zh' | 'en';       // 语言标记
  category: 'meta' | 'query' | 'command' | 'emotion';
}

export const semanticTestCases: IntentTestCase[] = [
  // greeting (6 cases)
  { input: '你好', expected: 'greeting', minConfidence: 0.9, lang: 'zh', category: 'meta' },
  { input: 'hi there', expected: 'greeting', minConfidence: 0.9, lang: 'en', category: 'meta' },
  // ... 200+ cases across 30+ intent types
];
```

测试主文件:
```typescript
// apps/api/src/__tests__/hsm-regression.test.ts
describe('HSM Semantic Recognition Regression', () => {
  test.each(semanticTestCases)('$input -> intent=$expected', ({ input, expected, minConfidence }) => {
    const result = semanticEvaluate(input, createInitialState());
    expect(result.intent).toBe(expected);
    expect(result.confidence).toBeGreaterThanOrEqual(minConfidence);
  });

  test.each(anaphoraCases)('anaphora: $input', ({ input, prevState, expected }) => {
    const originalStack = [...prevState.focus_stack]; // 快照
    const result = semanticEvaluate(input, prevState);
    // 验证不变性: prevState.focus_stack 未被变异
    expect(prevState.focus_stack).toEqual(originalStack);
  });
});
```

---

#### P02-S5-T06: 前端 SSE 未知事件兼容性验证

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S5-T06 |
| **任务名称** | 前端 SSE 未知事件类型兼容性测试 |
| **前置依赖** | 无 (可与 T05 并行) |
| **输入文件** | `apps/web/src/lib/stream-normalizer.ts` |
| **输出文件** | `apps/web/src/__tests__/lib/stream-normalizer-compat.test.ts` |
| **工时估算** | 4h |
| **风险等级** | MEDIUM — 当前 StreamNormalizer `default` case 已有 graceful ignore (line 418-420)，但需验证 |
| **验收标准** | 1) 发送 `card_directive`、`card_patch`、`cards_complete` 事件时，当前 StreamNormalizer 不崩溃; 2) 现有 `chunk`/`card`/`done` 事件处理不受影响 |

---

### Phase 1.5 交付物汇总

| # | 交付物 | 验收方法 |
|---|--------|---------|
| 1 | `IToolExecutionBackend` 接口 + `LocalToolBackend` | grep 确认 tool-executor 不引用 Container |
| 2 | message-decomposer 移入 hsm/ | `pnpm typecheck` 通过 |
| 3 | FlowRegistry / ToolHandlerRegistry / SideEffectRegistry class | 无模块级全局 Map |
| 4 | `IFlowResolver` 接口 | TransitionEngine 通过接口注入 |
| 5 | 200+ HSM 回归测试 | `pnpm test` 全绿 |
| 6 | 前端 SSE 兼容性验证 | 新事件类型 graceful ignore |

### Phase 1.5 工时: 21h

---

## Sprint 6-7 (Week 6-7): Phase 2 后端 — Kafka + 服务拆分

### Kafka Topic 体系

#### P02-S6-T01: Kafka 4 新 Topic 类型定义 + KafkaMessageEnvelope

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S6-T01 |
| **任务名称** | Kafka 4 新 topic 类型定义 + KafkaMessageEnvelope schema |
| **前置依赖** | P02-S5-T01 ~ T06 全部完成 |
| **输入文件** | `packages/streaming/src/adapters/types.ts` (StreamBus 接口), `packages/streaming/src/adapters/kafka.ts` (KafkaStreamBus) |
| **输出文件** | `packages/streaming/src/envelope.ts` (新建), `packages/streaming/src/topics/chat-semantic.ts` (新建), `packages/streaming/src/topics/chat-state-changes.ts` (新建), `packages/streaming/src/topics/chat-cards.ts` (新建), `packages/streaming/src/topics/chat-commands.ts` (新建), `packages/streaming/src/topics/index.ts` (新建) |
| **工时估算** | 6h |
| **风险等级** | MEDIUM — Upstash Kafka topic 创建需要 REST API 调用 |
| **验收标准** | 1) 4 个新 topic 类型编译通过; 2) KafkaMessageEnvelope 支持 schema_version + pii_level; 3) Upstash Kafka Console 中可见 4 个新 topic; 4) publish/consume 集成测试通过 |

**代码变更摘要**:

统一消息信封:
```typescript
// packages/streaming/src/envelope.ts
export interface KafkaMessageEnvelope<T> {
  schema_version: 1;
  trace_id: string;
  timestamp: number;
  source: 'session-service' | 'orchestrator-service' | 'event-bridge';
  payload: T;
  pii_level: 'none' | 'low' | 'high';
}

export function createEnvelope<T>(
  source: KafkaMessageEnvelope<T>['source'],
  traceId: string,
  payload: T,
  piiLevel: KafkaMessageEnvelope<T>['pii_level'] = 'none',
): KafkaMessageEnvelope<T> {
  return { schema_version: 1, trace_id: traceId, timestamp: Date.now(), source, payload, pii_level: piiLevel };
}
```

Topic 类型定义 (4 个新 topic):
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

// packages/streaming/src/topics/chat-cards.ts
export const TOPIC_CHAT_CARDS = 'chat.cards';
export interface CardEventMessage {
  conversationId: string;
  cards: Array<{ card_type: string; title: string }>;
  rendering_mode: 'react' | 'html_bridge';
}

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

Upstash Kafka topic 创建 (via REST API):
```
chat.semantic:        partitions=3, retention=7d
chat.state-changes:   partitions=3, retention=30d
chat.cards:           partitions=3, retention=7d
chat.commands:        partitions=3, retention=30d
```

---

### EventBus <-> StreamBus 桥接

#### P02-S6-T02: EventStreamBridge 桥接器实现

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S6-T02 |
| **任务名称** | EventBus -> StreamBus 桥接器 |
| **前置依赖** | P02-S6-T01 (Kafka topic 类型定义完成) |
| **输入文件** | `packages/domain/src/events/types.ts` (IEventBus), `packages/domain/src/events/event-types.ts` (EVENT_TYPES), `packages/streaming/src/adapters/types.ts` (StreamBus) |
| **输出文件** | `packages/domain/src/events/event-stream-bridge.ts` (新建) |
| **工时估算** | 4h |
| **风险等级** | MEDIUM — IEventBus.subscribe('*') 通配符已在 InProcessEventBus 和 RedisEventBus 中实现，但需验证 PersistingEventBus 的传播行为 |
| **验收标准** | 1) BRIDGED_EVENTS 白名单内的领域事件成功转发到 Kafka; 2) 白名单外的事件不转发; 3) Kafka 发布失败不影响 EventBus 正常流程 (fire-and-forget); 4) 集成测试: `strategy.created` -> Kafka `domain.strategy.created` 可消费 |

**代码变更摘要**:

```typescript
// packages/domain/src/events/event-stream-bridge.ts

import type { IEventBus, DomainEvent } from './types.js';
import type { StreamBus } from '@intellinvest/streaming';

const BRIDGED_EVENTS = new Set([
  'strategy.created', 'strategy.updated', 'strategy.activated',
  'goal.created', 'goal.updated', 'goal.achieved',
  'task.completed', 'task.skipped',
  'execution.proposed', 'execution.approved',
  'portfolio.updated',
]);

interface Logger {
  warn(obj: Record<string, unknown>, msg?: string): void;
}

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
        this.logger.warn(
          { err, eventType: event.event_type },
          'Event bridge publish failed — continuing without Kafka',
        );
      }
    });
  }
}
```

server.ts 注册:
```typescript
if (env.STREAM_BUS_DRIVER === 'kafka') {
  const bridge = new EventStreamBridge(container.eventBus, container.streamBus, app.log);
  bridge.start();
}
```

**关键设计决策**: 桥接器采用 `subscribe('*')` 模式 + 白名单过滤，而非在 PersistingEventBus 中增加 Kafka sink。原因:
1. 不修改已验证的 PersistingEventBus 逻辑
2. 白名单可在运行时调整
3. 失败隔离: Kafka 故障不影响领域事件分发

---

### SessionService 实现

#### P02-S6-T03: SessionService 逻辑模块实现

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S6-T03 |
| **任务名称** | SessionService 核心实现 |
| **前置依赖** | P02-S5-T01 (IToolExecutionBackend), P02-S5-T03 (FlowRegistry class), P02-S5-T04 (IFlowResolver), P02-S6-T01 (Kafka topics) |
| **输入文件** | `apps/api/src/modules/chat/streaming-hsm-bridge.ts` (当前 750+ 行的核心逻辑), `apps/api/src/modules/chat/hsm/*` (HSM 模块集) |
| **输出文件** | `apps/api/src/services/session/session-service.ts` (新建), `apps/api/src/services/session/index.ts` (新建) |
| **工时估算** | 12h |
| **风险等级** | CRITICAL — 这是最大的迁移任务，streaming-hsm-bridge.ts 的 `processStreamMessage()` 函数需完整映射到 SessionService |
| **验收标准** | 1) SessionService.processMessage() 返回与 BridgeResult 等价的 SessionResult; 2) form_data fast-path 保留; 3) 所有 200+ HSM 回归测试通过 SessionService 路径; 4) Kafka 事件发射成功; 5) `FF_SESSION_SERVICE_ENABLED=false` 时走旧路径 |

**HSM 模块引用策略**: SessionService 通过 re-export 引用 `modules/chat/hsm/*`，不复制文件:

```typescript
// apps/api/src/services/session/hsm/index.ts
// Re-export from the canonical location (single source of truth)
export * from '../../../modules/chat/hsm/semantic-evaluator.js';
export * from '../../../modules/chat/hsm/transition-engine.js';
export * from '../../../modules/chat/hsm/flow-registry.js';
export * from '../../../modules/chat/hsm/flow-resolver-adapter.js';
export * from '../../../modules/chat/hsm/anaphora-resolver.js';
export * from '../../../modules/chat/hsm/types.js';
export * from '../../../modules/chat/hsm/core-states.js';
export * from '../../../modules/chat/hsm/tool-executor.js';
export * from '../../../modules/chat/hsm/output-planner.js';
export * from '../../../modules/chat/hsm/side-effects.js';
export * from '../../../modules/chat/hsm/page-engine.js';
export * from '../../../modules/chat/hsm/phase-tracker.js';
export * from '../../../modules/chat/hsm/ai-intent-fallback.js';
export * from '../../../modules/chat/hsm/card-expectations.js';
export * from '../../../modules/chat/hsm/card-type-inferrer.js';
export * from '../../../modules/chat/hsm/card-field-collector.js';
export * from '../../../modules/chat/hsm/message-decomposer.js';
export { registerAllFlows } from '../../../modules/chat/hsm/flows/index.js';
```

**SessionService 核心代码**:

```typescript
// apps/api/src/services/session/session-service.ts

import type { ISessionStore } from '@intellinvest/domain/session';
import type { StreamBus } from '@intellinvest/streaming';
import type { IRateLimiter } from '../../utils/rate-limiter.js';
import type { IToolExecutionBackend } from '../../modules/chat/hsm/tool-execution-backend.js';
import { FlowRegistry } from '../../modules/chat/hsm/flow-registry.js';
import { FlowResolverAdapter } from '../../modules/chat/hsm/flow-resolver-adapter.js';
import { TransitionEngine } from '../../modules/chat/hsm/transition-engine.js';
import { evaluate as semanticEvaluate } from '../../modules/chat/hsm/semantic-evaluator.js';
import { createInitialState } from '../../modules/chat/hsm/types.js';
import { registerAllFlows } from '../../modules/chat/hsm/flows/index.js';
import { TOPIC_CHAT_SEMANTIC, TOPIC_CHAT_STATE_CHANGES } from '@intellinvest/streaming/topics';
import { createEnvelope } from '@intellinvest/streaming/envelope';

export interface SessionResult {
  handled: boolean;
  state: SessionState;
  needs_ai_stream: boolean;
  response_text?: string;
  cards?: CardDirective[];
  card_data?: Record<string, unknown> | null;
  suggested_actions?: Array<{ icon: string; label: string; href?: string; action_type?: string }>;
  emotion?: string;
  ai_context?: { use_case: string; tone_modifier: string; memory_context: string };
  enriched_context?: Record<string, unknown>;
  focus_context?: string;
  summary_context?: string;
  detected_intent?: string | null;
  expected_card_type?: string | null;
  detected_language?: 'zh' | 'en' | 'mixed';
  original_message: string;
}

interface Logger {
  warn(obj: Record<string, unknown>, msg?: string): void;
  info(obj: Record<string, unknown>, msg?: string): void;
}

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
    registerAllFlows(this.flowRegistry);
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

    // 1. 加载/创建状态
    let state = await this.sessionStore.get(conversationId) ?? createInitialState();

    // 2. Form fast-path (与 streaming-hsm-bridge 逻辑对齐)
    if (input.formData) {
      return this.handleFormData(state, input);
    }

    // 3. 语义识别
    const semanticResult = semanticEvaluate(message, state);

    // 4. 状态转移
    const transition = this.transitionEngine.transition(state, semanticResult);
    state = transition.new_state;

    // 5. 持久化
    await this.sessionStore.set(conversationId, state);

    // 6. Kafka 事件 (异步, fire-and-forget)
    this.emitEvents(conversationId, userId, traceId, semanticResult, transition).catch(
      err => this.logger.warn({ err }, 'SessionService Kafka emit failed')
    );

    // 7. 构建结果
    return {
      handled: transition.response_directive?.type !== 'respond' || !transition.response_directive?.use_ai,
      state,
      needs_ai_stream: transition.response_directive?.use_ai ?? false,
      response_text: transition.response_directive?.text,
      cards: transition.response_directive?.cards,
      detected_intent: semanticResult.intent,
      original_message: message,
      // ... 其余字段映射
    };
  }

  private async handleFormData(state: SessionState, input: { /* ... */ }): Promise<SessionResult> {
    // 直接映射 streaming-hsm-bridge 的 form_data fast-path 逻辑
    // ...
  }

  private async emitEvents(
    conversationId: string, userId: string, traceId: string,
    semanticResult: { intent: string; confidence: number; slots: Record<string, unknown> },
    transition: { new_state: SessionState },
  ): Promise<void> {
    await this.streamBus.publish(
      TOPIC_CHAT_SEMANTIC, conversationId,
      createEnvelope('session-service', traceId, {
        userId, conversationId,
        intent: semanticResult.intent,
        confidence: semanticResult.confidence,
        slots: semanticResult.slots,
        flow_id: transition.new_state.active_flow ?? null,
        language: 'zh', // 从 message-decomposer 获取
      }),
    );
  }
}
```

**streaming-hsm-bridge.ts 迁移映射**:

| streaming-hsm-bridge 函数 | SessionService 方法 | 说明 |
|--------------------------|-------------------|------|
| `processStreamMessage()` | `processMessage()` | 核心 1:1 映射 |
| `emitCardEvents()` | 保留在 routes.ts 或移入 OrchestratorService | SSE 写入逻辑 |
| `emitTextAsChunks()` | 保留在 routes.ts 或移入 OrchestratorService | SSE 写入逻辑 |
| `persistStreamState()` | `sessionStore.set()` (已内化) | 状态持久化 |
| form_data fast-path | `handleFormData()` | 1:1 映射 |

---

### OrchestratorService 实现

#### P02-S6-T04: OrchestratorService 逻辑模块实现

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S6-T04 |
| **任务名称** | OrchestratorService 核心实现 |
| **前置依赖** | P02-S6-T03 (SessionService 定义 SessionResult 类型) |
| **输入文件** | `apps/api/src/modules/chat/routes.ts` (AI 流式调用逻辑), `packages/ai/src/orchestrator.ts` (AIOrchestrator) |
| **输出文件** | `apps/api/src/services/orchestrator/orchestrator-service.ts` (新建), `apps/api/src/services/orchestrator/index.ts` (新建) |
| **工时估算** | 10h |
| **风险等级** | HIGH — AI 流式调用 + 卡片提取 + 记忆更新的错误处理链复杂 |
| **验收标准** | 1) AI 流式输出正常; 2) 卡片提取 + 验证逻辑保留; 3) token usage 记录正确; 4) 异步 Kafka 事件发射; 5) executeAsync() 长任务入队 |

**代码变更摘要**:

```typescript
// apps/api/src/services/orchestrator/orchestrator-service.ts

import type { AIOrchestrator } from '@intellinvest/ai';
import type { MemoryRepository } from '@intellinvest/domain/repositories';
import type { StreamBus } from '@intellinvest/streaming';
import type { SSEWriter } from '../../modules/chat/streaming-hsm-bridge.js';
import type { SessionResult } from '../session/session-service.js';

interface Logger {
  warn(obj: Record<string, unknown>, msg?: string): void;
  info(obj: Record<string, unknown>, msg?: string): void;
}

export interface OrchestratorResult {
  text: string;
  cards: CardDirective[];
  usage: { input_tokens: number; output_tokens: number; total_tokens: number };
}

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
      use_case: sessionResult.ai_context?.use_case ?? 'chat.respond',
      input: {
        user_message: sessionResult.original_message,
        user_context: context,
      },
      user_id: userId,
      trace_id: traceId,
    });

    // 3. 逐 chunk 写入 SSE
    let fullText = '';
    let chunkIndex = 0;
    for await (const chunk of stream) {
      fullText += chunk.content;
      sseWriter('chunk', { text: chunk.content, index: chunkIndex++ });
    }

    // 4. 卡片提取 + 验证
    const cards = this.extractAndValidateCards(fullText, sessionResult);

    // 5. 发射 card SSE 事件 (兼容旧协议)
    for (const card of cards) {
      sseWriter('card', card);
    }

    // 6. done 事件
    sseWriter('done', {
      usage: stream.usage,
      conversation_id: conversationId,
    });

    // 7. 异步后处理 (Kafka + 记忆提取)
    this.postProcess(conversationId, userId, traceId, fullText, cards).catch(
      err => this.logger.warn({ err }, 'OrchestratorService post-process failed')
    );

    return { text: fullText, cards, usage: stream.usage };
  }

  async executeAsync(input: {
    useCase: string;
    payload: unknown;
    userId: string;
    traceId: string;
  }): Promise<{ taskId: string }> {
    const taskId = crypto.randomUUID();
    await this.streamBus.publish('ai.tasks', input.userId, {
      schema_version: 1,
      trace_id: input.traceId,
      timestamp: Date.now(),
      source: 'orchestrator-service',
      pii_level: 'low',
      payload: { taskId, ...input },
    });
    return { taskId };
  }

  private async buildContext(userId: string, sessionResult: SessionResult): Promise<string> {
    let context = '';

    // Emotion tone
    if (sessionResult.ai_context?.tone_modifier) {
      context += sessionResult.ai_context.tone_modifier + '\n';
    }

    // Memory context
    if (sessionResult.ai_context?.memory_context) {
      context += sessionResult.ai_context.memory_context + '\n';
    }

    // Focus context (anaphora resolution)
    if (sessionResult.focus_context) {
      context += sessionResult.focus_context + '\n';
    }

    // Summary context
    if (sessionResult.summary_context) {
      context += sessionResult.summary_context + '\n';
    }

    return context;
  }

  private extractAndValidateCards(fullText: string, sessionResult: SessionResult): CardDirective[] {
    // 从 AI 输出中提取卡片数据 (复用 streaming-hsm-bridge 现有逻辑)
    // ...
    return [];
  }

  private async postProcess(
    conversationId: string, userId: string, traceId: string,
    fullText: string, cards: CardDirective[],
  ): Promise<void> {
    // Kafka 事件: cards
    if (cards.length > 0) {
      await this.streamBus.publish(TOPIC_CHAT_CARDS, conversationId, {
        schema_version: 1, trace_id: traceId, timestamp: Date.now(),
        source: 'orchestrator-service', pii_level: 'none',
        payload: {
          conversationId,
          cards: cards.map(c => ({ card_type: c.card_type, title: c.title ?? '' })),
          rendering_mode: 'react',
        },
      });
    }

    // 记忆提取 (异步)
    // ...
  }
}
```

**上下文构建器**: 将 routes.ts `buildChatContext()` (line 70-100) 的 emotion detection + memory loading 逻辑迁移到 OrchestratorService.buildContext()。

---

### chat/routes.ts 薄路由层重构

#### P02-S7-T05: chat/routes.ts 重构为薄路由层

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S7-T05 |
| **任务名称** | chat/routes.ts 薄路由层重构 |
| **前置依赖** | P02-S6-T03 (SessionService), P02-S6-T04 (OrchestratorService) |
| **输入文件** | `apps/api/src/modules/chat/routes.ts` (当前 ~500 行) |
| **输出文件** | `apps/api/src/modules/chat/routes.ts` (重构后 ~100 行) |
| **工时估算** | 6h |
| **风险等级** | HIGH — 必须保留 form_data fast-path、system-entry、emotion detection 等所有现有行为 |
| **验收标准** | 1) `/v3/chat/stream` POST 行为 100% 不变; 2) `/v3/chat/system-entry` POST 行为不变; 3) Feature flag 切换: FF_SESSION_SERVICE_ENABLED=false 走旧路径; 4) E2E 测试通过 |

**代码变更摘要** — Before/After 对比:

```typescript
// ===== BEFORE (routes.ts 核心流程, 简化) =====
app.post('/v3/chat/stream', async (request, reply) => {
  // ... 验证 + 限流 ...
  const bridgeResult = await processStreamMessage({ ... });
  // ... SSE 设置 + emotion + context building + AI streaming ...
  // ... 卡片提取 + 验证 + 后处理 ...
});

// ===== AFTER (薄路由层) =====
app.post('/v3/chat/stream', async (request, reply) => {
  const user = request.user;
  if (!checkAiRateLimit(aiRateLimiter, request, reply)) return;

  const parsed = parseBodyWithSchema(request.body, chatMessageSchema, request, reply);
  if (!parsed.ok) return parsed.response;

  // Feature flag: 新路径 vs 旧路径
  if (container.env.FF_SESSION_SERVICE_ENABLED) {
    // 新路径: SessionService + OrchestratorService
    const sessionResult = await container.sessionService.processMessage({
      message: parsed.data.message,
      conversationId: parsed.data.conversation_id ?? crypto.randomUUID(),
      userId: user.id,
      traceId: request.id,
      formData: parsed.data.form_data,
      setupState: parsed.data._setup_state,
    });

    // SSE 响应
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const sseWriter: SSEWriter = (event, data) => {
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    if (sessionResult.handled) {
      if (sessionResult.response_text) emitTextAsChunks(sseWriter, sessionResult.response_text);
      if (sessionResult.cards) emitCardEvents(sseWriter, sessionResult.cards);
      sseWriter('done', { usage: { input_tokens: 0, output_tokens: 0 }, conversation_id: sessionResult.state.conversation_id });
      reply.raw.end();
      return;
    }

    if (sessionResult.needs_ai_stream) {
      await container.orchestratorService.executeStream({
        sessionResult, conversationId: sessionResult.state.conversation_id,
        userId: user.id, traceId: request.id, sseWriter,
      });
      reply.raw.end();
      return;
    }
  } else {
    // 旧路径: streaming-hsm-bridge 直接路径 (回滚安全)
    // ... 保持原有逻辑不变 ...
  }
});
```

**form_data fast-path 保留**: SessionService.handleFormData() 完整保留当前 streaming-hsm-bridge 的 FORM_TYPE_TO_FLOW 映射逻辑。

**system-entry 保留**: `/v3/chat/system-entry` 路由不受影响，继续使用现有 `handleSystemEntry()` 函数。后续可选迁移到 SessionService。

---

### 多卡片 SSE 协议

#### P02-S7-T06: 多卡片 SSE 服务端协议实现

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S7-T06 |
| **任务名称** | 多卡片 SSE 协议 (card_directive / card_patch / cards_complete) |
| **前置依赖** | P02-S6-T04 (OrchestratorService) |
| **输入文件** | OrchestratorService |
| **输出文件** | OrchestratorService 内 SSE 发射逻辑 |
| **工时估算** | 4h |
| **风险等级** | MEDIUM — 必须保持向后兼容 (旧 `event: card` 同时发送) |
| **验收标准** | 1) 多卡片场景: 发送 N 个 `card_directive` + 1 个 `cards_complete`; 2) 同时发送旧 `card` 事件 (最后一张卡片); 3) 旧前端 (FF_MULTI_CARD_SSE=false) 不受影响 |

**新增 SSE 事件类型**:

```
# 多卡片流式下发
event: card_directive
id: 42
data: {"index":0,"card_type":"portfolio_review","title":"持仓概览","data":{...}}

event: card_directive
id: 43
data: {"index":1,"card_type":"sector_analysis","title":"板块分析","data":{...}}

event: cards_complete
id: 44
data: {"total":2}

# 卡片增量更新 (可选, 用于实时数据刷新)
event: card_patch
id: 45
data: {"target_index":0,"patch":{"data.total_value":125000}}
```

**向后兼容策略**: 当 `FF_MULTI_CARD_SSE=true` 时同时发送:
1. 新协议: `card_directive` x N + `cards_complete`
2. 旧协议: `card` (最后一张卡片的数据，兼容 P0-1 前端)

当 `FF_MULTI_CARD_SSE=false` 时仅发送旧 `card` 事件。

---

#### P02-S7-T07: container.ts 更新 + SessionService/OrchestratorService DI 注册

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S7-T07 |
| **任务名称** | container.ts DI 容器更新 |
| **前置依赖** | P02-S6-T03, P02-S6-T04 |
| **输入文件** | `apps/api/src/container.ts` |
| **输出文件** | `apps/api/src/container.ts` (扩展 Container 接口 + 创建逻辑) |
| **工时估算** | 3h |
| **风险等级** | LOW — 遵循现有 container.ts DI 模式 (CLAUDE.md 约定) |
| **验收标准** | 1) Container 接口新增 sessionService + orchestratorService; 2) 遵循 CLAUDE.md Interface-First Pattern; 3) FF_SESSION_SERVICE_ENABLED=false 时 sessionService 仍创建 (lazy init) |

**代码变更摘要**:
```typescript
// container.ts 新增

import { SessionService } from './services/session/index.js';
import { OrchestratorService } from './services/orchestrator/index.js';
import { LocalToolBackend } from './modules/chat/hsm/tool-execution-backend.js';
import { EventStreamBridge } from '@intellinvest/domain/events/event-stream-bridge.js';

// Container 接口扩展
export interface Container {
  // ... 现有字段 ...
  sessionService: SessionService;
  orchestratorService: OrchestratorService;
}

// 创建逻辑
const toolBackend = orchestrator
  ? new LocalToolBackend(orchestrator)
  : { execute: async () => { throw new Error('AI orchestrator not available'); } };

const sessionService = new SessionService(
  sessionStore, streamBus, toolBackend, aiRateLimiter, consoleLogger,
);

const orchestratorService = orchestrator
  ? new OrchestratorService(orchestrator, memoryRepo, streamBus, consoleLogger)
  : undefined;

// EventBridge (Kafka mode)
if (env.STREAM_BUS_DRIVER === 'kafka') {
  const bridge = new EventStreamBridge(eventBus, streamBus, consoleLogger);
  bridge.start();
}
```

---

#### P02-S7-T08: 服务端 Event ID 注入 + Chunk 缓冲区

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S7-T08 |
| **任务名称** | SSE Event ID 注入 + Ring Buffer 实现 |
| **前置依赖** | P02-S7-T06 (多卡片 SSE) |
| **输入文件** | SSEWriter 函数 |
| **输出文件** | SSE writer 封装层 |
| **工时估算** | 4h |
| **风险等级** | LOW |
| **验收标准** | 1) 每个 SSE 事件带 `id:` 行; 2) 服务端保持最近 50 个事件的 Ring Buffer; 3) 收到 `Last-Event-Id` header 时可从缓冲区重播 |

---

### Phase 2 后端工时: 49h

---

## Sprint 8-9 (Week 8-9): Phase 2 前端 + 测试

### StreamNormalizer 升级

#### P02-S8-T09: StreamNormalizer 新事件类型处理

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S8-T09 |
| **任务名称** | StreamNormalizer 新增 card_directive / card_patch / cards_complete 处理 |
| **前置依赖** | P02-S7-T06 (服务端多卡片协议已实现) |
| **输入文件** | `apps/web/src/lib/stream-normalizer.ts` (当前 423 行, handleSSEEvent switch-case) |
| **输出文件** | 同上 (扩展) |
| **工时估算** | 4h |
| **风险等级** | MEDIUM — 需新增 NormalizedEvent 类型且不破坏现有 card/chunk/done 处理 |
| **验收标准** | 1) 新增 3 个 NormalizedEvent 类型: `stream.card_directive`, `stream.cards_complete`, `stream.card_patch`; 2) 现有 `stream.card` / `stream.text` / `stream.done` 不受影响; 3) 单元测试覆盖 |

**代码变更摘要**:

新增 NormalizedEvent 类型:
```typescript
// stream-normalizer.ts — 类型扩展

export interface StreamCardDirectiveEvent {
  type: 'stream.card_directive';
  index: number;
  card: { card_type: string; title?: string | null; subtitle?: string | null; data: Record<string, unknown> };
  timestamp: number;
}

export interface StreamCardsCompleteEvent {
  type: 'stream.cards_complete';
  total: number;
  timestamp: number;
}

export interface StreamCardPatchEvent {
  type: 'stream.card_patch';
  target_index: number;
  patch: Record<string, unknown>;
  timestamp: number;
}

// NormalizedEvent union 扩展
export type NormalizedEvent =
  | StreamStartEvent | StreamTextEvent | StreamEmotionEvent | StreamDoneEvent
  | StreamErrorEvent | StateUpdateEvent | ToolStatusEvent | StreamCardEvent
  | StreamCardDirectiveEvent | StreamCardsCompleteEvent | StreamCardPatchEvent;
```

handleSSEEvent 新增 case:
```typescript
case 'card_directive': {
  const d = data as { index: number; card_type: string; title?: string; subtitle?: string; data: Record<string, unknown> };
  this.onEvent({
    type: 'stream.card_directive',
    index: d.index ?? 0,
    card: { card_type: d.card_type, title: d.title, subtitle: d.subtitle, data: d.data ?? {} },
    timestamp: now,
  });
  break;
}

case 'cards_complete':
  this.onEvent({ type: 'stream.cards_complete', total: (data.total as number) ?? 0, timestamp: now });
  break;

case 'card_patch': {
  const p = data as { target_index: number; patch: Record<string, unknown> };
  this.onEvent({ type: 'stream.card_patch', target_index: p.target_index, patch: p.patch ?? {}, timestamp: now });
  break;
}
```

---

#### P02-S8-T10: StreamNormalizer Event ID 跟踪 + 断线重连

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S8-T10 |
| **任务名称** | StreamNormalizer 重连逻辑实现 |
| **前置依赖** | P02-S7-T08 (服务端 Event ID 注入), P02-S8-T09 |
| **输入文件** | `apps/web/src/lib/stream-normalizer.ts` |
| **输出文件** | 同上 (重构 connect 方法) |
| **工时估算** | 12h |
| **风险等级** | HIGH — 当前使用 `fetch() + ReadableStream` (非 EventSource)，重连需手动实现; POST body 不兼容原生 EventSource |
| **验收标准** | 1) Event ID 跟踪 (解析 `id:` 行); 2) 连接断开时自动重试 (最多 3 次, 指数退避 3s/6s/9s); 3) 重连请求携带 `Last-Event-Id` header; 4) AbortError 时不重试; 5) 超过最大重试次数后发射 `stream.error` |

**代码变更摘要**:

```typescript
export class StreamNormalizer {
  private accumulated = '';
  private abortController: AbortController | null = null;
  private doneEmitted = false;
  private lastEventId = 0;          // NEW
  private retryCount = 0;           // NEW
  private readonly maxRetries = 3;  // NEW
  private readonly retryDelayMs = 3000; // NEW

  // processLines 改造: 解析 id: 行
  private processLines(lines: string[]): void {
    let currentEvent = '';
    for (const line of lines) {
      if (line.startsWith('id:')) {
        this.lastEventId = parseInt(line.slice(3).trim(), 10) || this.lastEventId;
      } else if (line.startsWith('event: ')) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith('data: ')) {
        // ... 现有逻辑 ...
      }
    }
  }

  // connect 改造: 加入 Last-Event-Id + 重试
  connect(message: string, conversationId?: string, ...): AbortController {
    this.reset();
    const controller = new AbortController();
    this.abortController = controller;
    this.onEvent({ type: 'stream.start', timestamp: Date.now() });

    this.doConnect(message, conversationId, controller, ...);
    return controller;
  }

  private async doConnect(message: string, conversationId: string | undefined, controller: AbortController, ...): Promise<void> {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.lastEventId > 0) {
        headers['Last-Event-Id'] = String(this.lastEventId);
      }

      const res = await fetch(url, {
        method: 'POST', credentials: 'include', headers,
        body: JSON.stringify({ message, conversation_id: conversationId, ... }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) { /* error handling */ return; }
      this.retryCount = 0; // 连接成功, 重置

      // ... 流读取逻辑 (不变) ...

    } catch (err: unknown) {
      if ((err as Error).name === 'AbortError') {
        // 用户取消 — 不重试
        return;
      }
      if (this.retryCount < this.maxRetries) {
        this.retryCount++;
        const delay = this.retryDelayMs * this.retryCount; // 线性退避
        await new Promise(r => setTimeout(r, delay));
        return this.doConnect(message, conversationId, controller, ...);
      }
      this.onEvent({
        type: 'stream.error',
        code: 'CONNECTION_LOST',
        message: `Stream failed after ${this.maxRetries} retries: ${(err as Error).message}`,
        timestamp: Date.now(),
      });
    }
  }
}
```

---

### ChatPanel Reducer 变更

#### P02-S8-T11: ChatPanel reducer 新增多卡片 action types

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S8-T11 |
| **任务名称** | ChatPanel reducer 多卡片支持 |
| **前置依赖** | P02-S8-T09 (StreamNormalizer 新事件类型) |
| **输入文件** | `apps/web/src/islands/ChatPanel.tsx` (chatReducer, ChatState, ChatAction) |
| **输出文件** | 同上 |
| **工时估算** | 4h |
| **风险等级** | MEDIUM — State shape 变更需确保所有消费方适配 |
| **验收标准** | 1) ChatState 新增 `streamCards: CardData[]` + `streamCardsFinalized: boolean`; 2) 新增 3 个 action types; 3) STREAM_DONE 时将 streamCards 合并到消息; 4) 现有 card_data 单卡片逻辑不受影响 |

**代码变更摘要**:

State 扩展:
```typescript
interface ChatState {
  // ... 现有字段 ...
  streamCards: CardData[];              // NEW: 多卡片累积
  streamCardsFinalized: boolean;        // NEW: cards_complete 标记
}
```

新增 Action types:
```typescript
type ChatAction =
  | /* ... 现有 actions ... */
  | { type: 'STREAM_CARD_DIRECTIVE'; index: number; card: CardData }
  | { type: 'STREAM_CARDS_COMPLETE'; total: number }
  | { type: 'STREAM_CARD_PATCH'; target_index: number; patch: Record<string, unknown> };
```

Reducer 新增 cases:
```typescript
case 'STREAM_CARD_DIRECTIVE': {
  const cards = [...state.streamCards];
  cards[action.index] = action.card;
  return { ...state, streamCards: cards };
}

case 'STREAM_CARDS_COMPLETE':
  return { ...state, streamCardsFinalized: true };

case 'STREAM_CARD_PATCH': {
  const cards = [...state.streamCards];
  const target = cards[action.target_index];
  if (target) {
    cards[action.target_index] = applyPatch(target, action.patch);
  }
  return { ...state, streamCards: cards };
}
```

STREAM_DONE 改造:
```typescript
case 'STREAM_DONE': {
  const msg = action.assistantMsg;
  // 合并多卡片到消息 (如果有)
  if (state.streamCards.length > 0) {
    msg._cards = state.streamCards;
  }
  return {
    ...state,
    messages: [...state.messages, msg],
    streaming: false, streamText: '', loading: false,
    convId: action.convId, followUps: action.followUps,
    serverState: {},
    streamCards: [],              // 重置
    streamCardsFinalized: false,  // 重置
  };
}
```

doSend callback 新增事件分发:
```typescript
// connect 的 onEvent callback 新增:
case 'stream.card_directive':
  dispatch({ type: 'STREAM_CARD_DIRECTIVE', index: e.index, card: e.card });
  break;
case 'stream.cards_complete':
  dispatch({ type: 'STREAM_CARDS_COMPLETE', total: e.total });
  break;
case 'stream.card_patch':
  dispatch({ type: 'STREAM_CARD_PATCH', target_index: e.target_index, patch: e.patch });
  break;
```

---

### CardStack 组件

#### P02-S8-T12: CardStack 多卡片布局组件

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S8-T12 |
| **任务名称** | CardStack 多卡片垂直堆叠组件 |
| **前置依赖** | P02-S8-T11 (ChatPanel reducer 支持多卡片) |
| **输入文件** | `apps/web/src/islands/cards/CardRenderer.tsx` |
| **输出文件** | `apps/web/src/islands/cards/CardStack.tsx` (新建) |
| **工时估算** | 4h |
| **风险等级** | LOW |
| **验收标准** | 1) 渲染 N 个 CardRenderer; 2) fade-in 动画; 3) 空数组时不渲染; 4) 兼容现有 37 种 card type |

**代码变更摘要**:
```tsx
// apps/web/src/islands/cards/CardStack.tsx
import React from 'react';
import type { CardData } from '@intellinvest/contracts';
import { CardRenderer } from './CardRenderer.js';

interface CardStackProps {
  cards: CardData[];
}

export function CardStack({ cards }: CardStackProps) {
  if (cards.length === 0) return null;
  return (
    <div className="space-y-4">
      {cards.map((card, i) => (
        <div
          key={`${card.card_type}-${i}`}
          className="animate-in fade-in slide-in-from-bottom-2 duration-300"
          style={{ animationDelay: `${i * 100}ms` }}
        >
          <CardRenderer cardData={card} />
        </div>
      ))}
    </div>
  );
}
```

---

### CardPatch 增量更新

#### P02-S8-T13: CardPatch applyPatch 工具函数 + card-state-bridge 扩展

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S8-T13 |
| **任务名称** | CardPatch 增量更新工具 |
| **前置依赖** | P02-S8-T11 |
| **输入文件** | `apps/web/src/lib/card-state-bridge.ts` |
| **输出文件** | 同上 (扩展 applyPatch) |
| **工时估算** | 8h |
| **风险等级** | MEDIUM — dot-path 解析需处理嵌套对象、数组索引、undefined 安全 |
| **验收标准** | 1) `applyPatch({data:{value:100}}, {"data.value":200})` -> `{data:{value:200}}`; 2) 不变异原对象; 3) 嵌套路径正确处理; 4) 空 patch 返回原对象; 5) 单元测试 20+ cases |

**代码变更摘要**:
```typescript
// apps/web/src/lib/card-state-bridge.ts — 新增

export function applyPatch(card: CardData, patch: Record<string, unknown>): CardData {
  if (!patch || Object.keys(patch).length === 0) return card;

  const newCard = structuredClone(card);
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split('.');
    let target: any = newCard;
    for (let i = 0; i < keys.length - 1; i++) {
      if (target[keys[i]] === undefined) target[keys[i]] = {};
      else target[keys[i]] = { ...target[keys[i]] };
      target = target[keys[i]];
    }
    target[keys[keys.length - 1]] = value;
  }
  return newCard;
}
```

---

### 集成测试

#### P02-S9-T14: 后端集成测试 (Kafka + Service 层)

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S9-T14 |
| **任务名称** | 后端集成测试 |
| **前置依赖** | P02-S7-T05, P02-S7-T06, P02-S7-T07, P02-S7-T08 |
| **输入文件** | SessionService, OrchestratorService, EventStreamBridge |
| **输出文件** | `apps/api/src/__tests__/integration/session-orchestrator.test.ts`, `apps/api/src/__tests__/integration/event-stream-bridge.test.ts` |
| **工时估算** | 6h |
| **风险等级** | MEDIUM |
| **验收标准** | 1) SessionService.processMessage() -> 正确 SessionResult; 2) Kafka topic publish 可 consume; 3) EventStreamBridge 白名单过滤正确; 4) 非白名单事件不转发 |

#### P02-S9-T15: 前端 E2E 测试

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S9-T15 |
| **任务名称** | 前端 E2E 测试 (Playwright) |
| **前置依赖** | P02-S8-T09 ~ T13 |
| **输入文件** | 前端全部改动 |
| **输出文件** | `apps/web/src/__tests__/e2e/multi-card-sse.test.ts`, `apps/web/src/__tests__/e2e/reconnection.test.ts` |
| **工时估算** | 6h |
| **风险等级** | HIGH — 断线重连 E2E 测试需要模拟网络中断 |
| **验收标准** | 1) 多卡片渲染 (card_directive x 3): 页面显示 3 张卡片; 2) card_patch 增量更新: 数据实时刷新; 3) 断线重连: kill server -> restart -> 内容不丢失; 4) Event ID 去重: 重连后无重复卡片 |

#### P02-S9-T16: 全链路 E2E 测试

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S9-T16 |
| **任务名称** | 全链路 E2E 测试 |
| **前置依赖** | P02-S9-T14, P02-S9-T15 |
| **输入文件** | — |
| **输出文件** | `apps/api/src/__tests__/e2e/chat-stream-full.test.ts` |
| **工时估算** | 4h |
| **风险等级** | LOW |
| **验收标准** | 1) 用户发送消息 -> SessionService -> OrchestratorService -> SSE -> 前端显示; 2) Kafka 事件可见; 3) OTel trace 完整 |

#### P02-S9-T17: Feature Flag 切换测试

| 属性 | 内容 |
|------|------|
| **任务 ID** | P02-S9-T17 |
| **任务名称** | Feature Flag 回滚验证 |
| **前置依赖** | P02-S9-T16 |
| **输入文件** | — |
| **输出文件** | 测试报告 |
| **工时估算** | 2h |
| **风险等级** | LOW |
| **验收标准** | 1) FF_SESSION_SERVICE_ENABLED=false -> 走旧 streaming-hsm-bridge 路径, 功能不变; 2) FF_MULTI_CARD_SSE=false -> 仅发送旧 `card` 事件; 3) FF_SSE_RECONNECT=false -> StreamNormalizer 不重试; 4) FF_STREAM_EVENTS_ENABLED=false -> 不发 Kafka 事件 |

### Phase 2 前端+测试工时: 50h

---

## 依赖关系图

```
P02-S5-T01 (IToolExecutionBackend) ─────────────────────────────────┐
P02-S5-T02 (message-decomposer 归位) ──┐                           │
                                        ├── P02-S5-T03 (Registry)  │
                                        │       │                   │
P02-S5-T06 (前端兼容测试) ──────────────│───────│───────────────────│── (独立)
                                        │       │                   │
                                        │   P02-S5-T04 (IFlowResolver)
                                        │       │                   │
                                        └───────┴───── P02-S5-T05 (200+ 回归测试)
                                                            │
                    ┌───────────────────────────────────────┘
                    ▼
            P02-S6-T01 (Kafka topics)
                    │
            P02-S6-T02 (EventStreamBridge) ──┐
                    │                         │
            P02-S6-T03 (SessionService) ──────┤
                    │                         │
            P02-S6-T04 (OrchestratorService) ─┤
                    │                         │
            P02-S7-T05 (routes.ts 重构) ──────┤
            P02-S7-T06 (多卡片 SSE) ──────────┤
            P02-S7-T07 (container.ts) ────────┤
            P02-S7-T08 (Event ID + Buffer) ───┘
                    │
        ┌───────────┼───────────────────────────┐
        ▼           ▼                           ▼
P02-S8-T09       P02-S8-T10              P02-S9-T14
(StreamNormalizer (重连逻辑)            (后端集成测试)
 新事件)            │
        │           │
        ▼           ▼
P02-S8-T11 (ChatPanel reducer)
        │
    ┌───┼───────┐
    ▼   ▼       ▼
T12  T13    P02-S9-T15
(CardStack) (CardPatch) (前端 E2E)
                    │
                    ▼
            P02-S9-T16 (全链路 E2E)
                    │
                    ▼
            P02-S9-T17 (Feature Flag 测试)
```

---

## Feature Flag 矩阵

| Flag | 默认值 | Phase | 回滚行为 |
|------|--------|-------|---------|
| `FF_SESSION_STORE_REDIS` | `true` (P0-1) | 1 | -> InMemory |
| `FF_OTEL_TRACING` | `true` (P0-1) | 1 | -> no-op |
| `FF_REDIS_TOKEN_BUDGET` | `true` (P0-1) | 1 | -> in-memory counter |
| **`FF_STREAM_EVENTS_ENABLED`** | `false` | **2** | 不发 Kafka 事件 |
| **`FF_SESSION_SERVICE_ENABLED`** | `false` | **2** | 走旧 streaming-hsm-bridge 路径 |
| **`FF_MULTI_CARD_SSE`** | `false` | **2** | 仅发送旧 `event: card` |
| **`FF_SSE_RECONNECT`** | `false` | **2** | StreamNormalizer 不重试 |

---

## 总工时汇总

| Phase | 任务数 | 工时 | 周 |
|-------|--------|------|---|
| Phase 1.5 (Sprint 5) | 6 | 21h | 1 |
| Phase 2 后端 (Sprint 6-7) | 8 | 49h | 2 |
| Phase 2 前端+测试 (Sprint 8-9) | 9 | 50h | 2 |
| **P0-2 增量合计** | **23** | **120h** | **5** |
| **P0-1 + P0-2 总计** | — | **181h** | **9** |

---

# PART 2: P0-2 实施计划评估

---

## 1. 可行性评估

### 1.1 5 周增量时间线是否现实?

**评估: 紧凑但可行 (需 1 位全职高级开发)**

| 阶段 | 工时 | 评估 | 风险点 |
|------|------|------|--------|
| Phase 1.5 (21h/1 周) | 合理 | 重构任务边界清晰，回归测试可并行 | 200+ 测试用例编写耗时可能超预期 |
| Phase 2 后端 (49h/2 周) | 偏紧 | SessionService 12h 是最大单项任务 | streaming-hsm-bridge 映射到 SessionService 的边界 case 多 |
| Phase 2 前端+测试 (50h/2 周) | 偏紧 | StreamNormalizer 重连逻辑 12h 复杂度高 | POST SSE 不兼容原生 EventSource，重连需手动实现 |

**关键约束**:
- streaming-hsm-bridge.ts 是 750+ 行的核心文件，包含 form_data fast-path、AI fallback、emotion detection、anaphora resolution、card extraction 等大量逻辑。SessionService 12h 的估算假设不重写这些逻辑，仅做包装和委托。如果需要重构内部逻辑，估算应调整为 18-20h。
- StreamNormalizer 当前使用 `fetch() + ReadableStream` (非 EventSource)，这意味着 Last-Event-Id + 重连需完全手动实现，12h 估算合理。

**建议**: 保留 1 周 buffer (总计 6 周而非 5 周)，用于处理 SessionService 迁移中的边界 case。

### 1.2 Phase 1.5 阻塞点是否充分?

**评估: 充分，但需注意 1 个遗漏**

P0-2 计划正确识别了评审报告中的 6 个阻塞点，并逐一安排了解决任务。但有一个隐含依赖未显式列出:

**遗漏**: `conversation-summarizer.ts` — streaming-hsm-bridge.ts (line 34) 导入了 `updateSummary` 和 `renderSummaryForAI`，这两个函数位于 `apps/api/src/services/conversation-summarizer.ts`。SessionService 需要决定是引用还是内化此逻辑。

**建议**: 在 P02-S6-T03 (SessionService) 中增加子任务: 确认 conversation-summarizer 的归属 (保留在 services/ 层，SessionService 通过构造函数注入)。

### 1.3 前端/后端并行可行性

**评估: 可部分并行**

- Sprint 6-7 (后端) 和前端工作不可并行 — 前端需要后端 SSE 协议先完成
- Sprint 8 的前端工作 (T09-T13) 可在后端完成 API 契约定义后提前启动 StreamNormalizer 类型定义
- Sprint 9 的测试工作 (T14-T17) 必须串行

**优化建议**: 在 Sprint 6 结束时输出 SSE 事件 schema (JSON 示例文件)，前端可基于 mock server 提前开发 StreamNormalizer 新事件处理。

---

## 2. 风险评估

### 2.1 SessionService 迁移风险 (HIGH)

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|---------|
| processStreamMessage() 到 SessionService.processMessage() 的逻辑遗漏 | 高 | 特定 intent/flow 路径失效 | 200+ 回归测试矩阵 (P02-S5-T05) |
| form_data fast-path 中断 | 中 | 表单提交失败 | 单独编写 form_data E2E 测试 (7 种 form type) |
| 状态迁移断裂 (旧 SessionState 在新 SessionService 中不兼容) | 低 | 用户需重新开始对话 | P0-1 已有 `migrateState()` 兼容函数 |
| Feature flag 切换不完全 | 中 | 新旧路径混合执行 | routes.ts 中旧路径完整保留 (if-else 分支) |

**最高风险**: streaming-hsm-bridge.ts 的 `processStreamMessage()` 函数有大量隐含副作用 (focus_stack 更新、summary 更新、phase tracking、side effect 执行等)。SessionService 必须 100% 复制这些副作用调用链，遗漏任何一个都会导致行为偏差。

**建议**: 采用 "shadow mode" 策略 — 先让 SessionService 和旧路径并行执行，对比输出差异，确认一致后再切换。

### 2.2 前端 StreamNormalizer 重写风险 (MEDIUM)

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|---------|
| 重连逻辑导致消息重复 | 中 | 卡片重复渲染 | Event ID 去重 + ChatPanel reducer 幂等性 |
| 重连时服务端已关闭 SSE | 中 | 重连超时 | maxRetries=3 + 最终 stream.error 通知 |
| POST body 在重连时过期 | 低 | 服务端拒绝过期 token | 重连时刷新 auth token |

**关键事实**: 当前 StreamNormalizer (stream-normalizer.ts line 418-420) 的 `default` case 已有 graceful ignore 逻辑，这意味着新增 SSE 事件类型不会破坏旧前端 — 这是良好的向后兼容设计。

### 2.3 Kafka 集成风险 (MEDIUM)

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|---------|
| Upstash Kafka 延迟 > 100ms | 中 | 事件发射拖慢请求 | 所有 Kafka publish 异步 (fire-and-forget) |
| KafkaJS idempotent producer 配置问题 | 低 | 消息重复 | KafkaStreamBus 已配置 `idempotent: true` (kafka.ts line 27) |
| Topic 不存在时 publish 静默失败 | 中 | 事件丢失 | Kafka admin API 预创建 topic + isHealthy() 启动检查 |
| Schema evolution (KafkaMessageEnvelope v2) | 低 | 消费者解析失败 | schema_version 字段 + 消费者 version 分支 |

**代码证据**: 当前 KafkaStreamBus (kafka.ts) 的 `publish()` 方法无 error swallowing — producer.send() 的异常会向上传播。SessionService 和 EventStreamBridge 都在 catch 中记录日志但不中断主流程，这是正确的隔离策略。

### 2.4 EventBus <-> StreamBus 桥接可靠性 (LOW-MEDIUM)

| 风险 | 概率 | 影响 | 缓解措施 |
|------|------|------|---------|
| subscribe('*') 在 RedisEventBus 中双倍触发 | 低 | 事件重复发到 Kafka | RedisEventBus 已处理 '*' channel (redis-bus.ts line 92: `eventType !== '*'` 判断) |
| PersistingEventBus 的 inner bus 触发顺序 | 低 | 桥接器在持久化之前收到事件 | PersistingEventBus 先持久化后 dispatch (persisting-bus.ts line 15-41)，桥接器订阅的是 inner bus，在 DB 持久化之后触发 |
| 桥接器失败导致 EventBus handler error 日志 | 中 | 日志噪声 | 桥接器内部 try-catch 已隔离 (不影响其他 handler) |

**架构审计结论**: EventBus 和 StreamBus 确实是完全独立的两套系统 (评审报告修正 5 确认)。桥接器通过 `subscribe('*')` + 白名单的方式是最安全的集成策略，不修改任何现有 EventBus 实现。

---

## 3. 质量保障评估

### 3.1 HSM 200+ 回归测试覆盖是否充分?

**评估: 基本充分，但需补充 3 个维度**

| 测试维度 | 计划覆盖 | 评估 | 补充建议 |
|---------|---------|------|---------|
| Intent 识别 (30+ types x 6-8 cases) | 200+ cases | 充分 | — |
| 双语 (中英) | 包含 | 充分 | — |
| Anaphora (focus_stack 不变性) | 包含 | 充分 | — |
| **Slot extraction** | 提及但未展开 | **不充分** | 每种 flow 至少 5 个 slot 用例 |
| **State transition** | **未包含** | **不充分** | 需覆盖 CoreState 之间的所有合法转移 |
| **form_data fast-path** | **未包含** | **不充分** | 需覆盖 7 种 FORM_TYPE_TO_FLOW 映射 |

**建议**: 200+ 测试应拆分为 4 个子 fixture:
1. `hsm-intent-cases.ts` — 意图识别 (180+ cases)
2. `hsm-slot-cases.ts` — 槽位提取 (30+ cases)
3. `hsm-transition-cases.ts` — 状态转移 (20+ cases)
4. `hsm-form-data-cases.ts` — 表单快速路径 (14+ cases, 每种 form type 2 个)

### 3.2 前端 E2E 测试覆盖

**评估: 断线重连 E2E 测试实现难度高**

- 模拟网络中断需要 Playwright 的 `page.route()` 拦截 + 延迟恢复，或 kill/restart API server
- 建议优先使用 StreamNormalizer 单元测试验证重连逻辑 (mock fetch)，E2E 作为补充
- Event ID 去重可通过注入已知 event stream 的 mock server 验证

### 3.3 Kafka consumer lag 监控

**评估: 计划中缺失**

当前计划未包含 Kafka consumer lag 监控。虽然 P0-2 阶段 Kafka 主要用于异步事件发射 (无实时消费者)，但 EventStreamBridge 的 publish 延迟应被追踪。

**建议**: 在 P02-S7-T08 中增加 OTel span: `event_bridge.publish` with duration metric。

---

## 4. 架构一致性评估

### 4.1 SessionService/OrchestratorService 是否符合 CLAUDE.md DI 模式?

**评估: 符合**

CLAUDE.md 明确规定:
- **Interface-First Pattern** (line 273-285): SessionService 依赖 `ISessionStore`, `IToolExecutionBackend`, `IRateLimiter`, `StreamBus` — 全部是接口
- **container.ts DI** (line 39): 新 Service 在 container.ts 中创建并注入
- **Don't create in-memory state without Redis alternative** (line 96): FlowRegistry 虽然是内存 Map，但作为配置注册表 (启动时一次性注册) 而非跨请求状态，可以接受

**一个合规性疑问**: OrchestratorService 构造函数直接依赖 `AIOrchestrator` 具体类而非接口。CLAUDE.md 的 Interface-First Pattern 建议应有 `IAIOrchestrator` 接口。但考虑到 AIOrchestrator 在 `@intellinvest/ai` 包中已有稳定 API，短期直接依赖可接受。

### 4.2 Kafka topic 命名约定

**评估: 符合领域驱动约定**

| Topic | 命名规则 | 一致性 |
|-------|---------|--------|
| `chat.input` | `{domain}.{action}` | 已有 |
| `chat.responses` | `{domain}.{action}` | 已有 |
| `chat.semantic` | `{domain}.{concept}` | 新增, 一致 |
| `chat.state-changes` | `{domain}.{concept}` | 新增, 一致 |
| `chat.cards` | `{domain}.{concept}` | 新增, 一致 |
| `chat.commands` | `{domain}.{concept}` | 新增, 一致 |
| `domain.strategy.created` | `{bridge}.{event_type}` | 桥接事件, 带前缀区分 |

**建议**: 考虑统一使用 `intellinvest.` 前缀 (如 `intellinvest.chat.semantic`)，避免与其他服务的 topic 冲突。但对于单体架构阶段不是必需。

### 4.3 SSE 事件是否向后兼容 ADR-007?

**评估: 兼容**

ADR-007 定义的 SSE 事件类型 (`chunk`, `card`, `done`, `error`) 全部保留。新增事件 (`card_directive`, `card_patch`, `cards_complete`) 利用 SSE 规范的 "unknown event type graceful ignore" 特性。

**代码证据**: `stream-normalizer.ts` line 418-420:
```typescript
default:
  // Unknown event type — gracefully ignored (forward compatibility)
  break;
```

这确保旧前端在收到新事件类型时不会崩溃。

---

## 5. 迁移风险评估

### 5.1 streaming-hsm-bridge.ts -> SessionService 迁移完整性

**评估: 需要逐函数核对**

streaming-hsm-bridge.ts 导出 4 个函数:
1. `processStreamMessage()` -> SessionService.processMessage() -- 核心迁移
2. `emitCardEvents()` -> 保留为工具函数 (routes.ts 和 OrchestratorService 共用)
3. `emitTextAsChunks()` -> 保留为工具函数
4. `persistStreamState()` -> SessionService 内化 (sessionStore.set())

**潜在遗漏**:
- `processStreamMessage()` 内部调用链: `semanticEvaluate` -> `updateFocusStack` -> `updateSummary` -> `transitionEngine.transition` -> `planResponse` -> `executePage` -> `executeTool` -> `findTriggeredEffects` -> `executeEffects` -> `pushPhase`。SessionService 必须保留完整调用链。
- `BridgeResult` 接口有 15+ 个字段 (streaming-hsm-bridge.ts line 46-91)。SessionResult 必须映射所有字段。

**建议**: 创建映射检查清单，逐字段验证 BridgeResult -> SessionResult 的完整性。

### 5.2 旧路径 vs 新路径功能对等性

**评估: 可通过 Feature Flag 保证**

`FF_SESSION_SERVICE_ENABLED` 控制 routes.ts 中的 if-else 分支。旧路径代码完整保留 (不删除 streaming-hsm-bridge.ts 的任何代码)。

**关键保证**: 旧路径在 P0-2 期间不做任何修改。所有新功能 (多卡片、重连) 仅在新路径中实现。

### 5.3 Feature Flag 粒度是否足以安全回滚?

**评估: 粒度充分**

4 个新 flag 覆盖 4 个独立关注点:
1. `FF_SESSION_SERVICE_ENABLED` — 后端代码路径
2. `FF_STREAM_EVENTS_ENABLED` — Kafka 事件发射
3. `FF_MULTI_CARD_SSE` — 多卡片 SSE 协议
4. `FF_SSE_RECONNECT` — 前端重连逻辑

每个 flag 可独立关闭，组合回滚场景:
- 全部关闭: 完全回退到 P0-1 行为
- 仅开 SESSION_SERVICE_ENABLED: 后端走新路径，但不发 Kafka + 不发多卡片
- 仅开 MULTI_CARD_SSE: 前端支持多卡片 (需后端也支持)

**建议**: 增加启动时的 flag 组合验证: 如果 `FF_MULTI_CARD_SSE=true` 但 `FF_SESSION_SERVICE_ENABLED=false`，打印 warning (因为旧路径不发 card_directive)。

---

## 6. 前端影响评估

### 6.1 StreamNormalizer 变更影响范围

**评估: 影响可控**

当前 StreamNormalizer (423 行) 的变更:
- 新增 3 个 NormalizedEvent 类型 (约 30 行类型定义)
- handleSSEEvent 新增 3 个 case (约 30 行逻辑)
- connect() 方法重构为 connect() + doConnect() (约 60 行重连逻辑)
- 新增 lastEventId / retryCount 成员变量

**影响范围**:
1. `stream-normalizer.ts` — 直接修改
2. `ChatPanel.tsx` — 消费新 NormalizedEvent (新增 3 个 dispatch case)
3. `chat-state-machine.ts` — 如果消费 NormalizedEvent 联合类型，需更新
4. `ChatPanel.test.tsx` — 测试需更新

**不受影响**: CardRenderer.tsx、card-data-store.ts、api-client.ts、action-handlers.ts。

### 6.2 ChatPanel reducer 复杂度增加

**评估: 可接受**

当前 ChatPanel reducer 有 14 个 action types (ChatPanel.tsx line 72-90)。新增 3 个 action types (STREAM_CARD_DIRECTIVE, STREAM_CARDS_COMPLETE, STREAM_CARD_PATCH)，总计 17 个。

State 新增 2 个字段 (`streamCards`, `streamCardsFinalized`)，总字段数从 13 增至 15。

**复杂度评估**: Reducer 仍保持纯函数特性，每个 case 独立，不引入跨 action 的状态机逻辑。可接受。

**建议**: 如果后续 P0-4 继续增加 action types (超过 20 个)，考虑拆分 reducer 为子 reducer (useReducer compose pattern)。

### 6.3 CardRenderer 与多卡片兼容性

**评估: 完全兼容**

CardRenderer (CardRenderer.tsx) 是无状态组件，接受单个 `CardData` prop。CardStack 组件循环调用 CardRenderer，不需要修改 CardRenderer 自身。

当前 37 个 card type (CARD_MAP) + HtmlCardBridge 降级路径均可在 CardStack 中正常渲染。

---

## 7. 改进建议

### Top 5 改进

1. **引入 Shadow Mode 验证 (最高优先级)**
   - 在 `FF_SESSION_SERVICE_ENABLED` 切换前，先运行 "shadow mode": 同时执行旧路径和新路径，对比 BridgeResult vs SessionResult。差异写入日志。确认 0 差异后再正式切换。
   - **影响**: P02-S6-T03 增加 4h → SessionService 总工时 16h
   - **收益**: 消除迁移最大风险

2. **提前输出 SSE Schema 契约文件**
   - Sprint 6 第 1 天输出 `docs/sse-event-schema-v2.json` (所有新旧事件类型的 JSON Schema)
   - 前端可基于此提前开发 StreamNormalizer + ChatPanel (Sprint 6-7 与后端并行)
   - **收益**: 前后端并行度提升，总工期可能缩短 1 周

3. **conversation-summarizer 归属明确**
   - streaming-hsm-bridge.ts 依赖 `services/conversation-summarizer.ts`。SessionService 需通过构造函数注入 `ISummarizer` 接口，避免直接 import services 层。
   - **影响**: P02-S6-T03 增加 1h
   - **收益**: 更清晰的模块边界

4. **Kafka publish 超时保护**
   - KafkaStreamBus.publish() 无超时控制 (kafka.ts line 33-43)。Upstash Kafka 网络抖动可能导致 publish 阻塞。
   - 建议: 包装 Promise.race + 5s timeout
   - **影响**: P02-S6-T01 增加 1h
   - **收益**: 防止 Kafka 故障拖慢主请求

5. **StreamNormalizer 重连测试优先使用 mock server**
   - 12h 的重连逻辑中，E2E 测试 (kill server) 不稳定。建议 8h 单元测试 (mock fetch) + 4h E2E 验证。
   - **收益**: 测试稳定性提升

### 任务重排序机会

| 当前顺序 | 建议调整 | 理由 |
|---------|---------|------|
| T09 -> T10 (StreamNormalizer 顺序) | 保持 | T10 依赖 T09 的新事件类型定义 |
| T14 在 Sprint 9 | 提前到 Sprint 7 末 | 后端集成测试应在前端开发前完成 |
| T12 (CardStack) 在 T13 (CardPatch) 前 | 可并行 | 无依赖关系 |

### 并行化机会

| 并行组 | 任务 | 条件 |
|--------|------|------|
| Sprint 5 并行 | T01 + T02 | 无依赖 |
| Sprint 5 并行 | T05 + T06 | 无依赖 |
| Sprint 6 并行 | T01 (Kafka topics) + T02 (Bridge) 可部分并行 | T02 需 T01 的类型定义，但接口可先定义 |
| Sprint 8 并行 | T12 (CardStack) + T13 (CardPatch) | 无依赖 |
| Sprint 8 并行 | T09 (StreamNormalizer) + T14 (后端集成测试) | 前后端独立 |

### 前置缓解行动 (Sprint 5 之前)

1. **确认 Upstash Kafka 延迟基线** — 在 Sprint 5 开始前运行 benchmark: 本地 -> Upstash Kafka publish 延迟 p50/p95/p99。如果 p95 > 200ms，需调整 fire-and-forget 策略。
2. **确认 streaming-hsm-bridge.ts 函数调用图** — 用代码分析工具 (madge / ts-dependency-cruiser) 生成 processStreamMessage 的完整调用链，作为 SessionService 迁移的检查清单。
3. **创建 sse-event-schema-v2.json** — 提前定义所有新旧 SSE 事件类型的 JSON 示例，作为前后端契约。

---

*评估完成。P0-2 计划的战略方向正确，基于 P0-1 的增量设计合理。最大风险在于 streaming-hsm-bridge.ts -> SessionService 的迁移完整性，建议通过 Shadow Mode + 200+ 回归测试双重保障。总工期 5 周紧凑但可行，建议预留 1 周 buffer。*
