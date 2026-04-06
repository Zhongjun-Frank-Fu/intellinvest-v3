# 流式会话升级 — Version P0-1 (Lite)

**适用规模**: < 100 用户
**追加月成本**: ~$30
**总工期**: 4 周
**核心价值**: 会话状态加速 + 可观测性 + 为未来扩展打基础

---

## 0. 版本定位

```
┌─────────────────────────────────────────────────┐
│  P0-1 范围 (本版本)                              │
│  ┌───────────┐  ┌───────────────────────────┐   │
│  │  Phase 0  │  │  Phase 1                  │   │
│  │  前置准备  │→│  Redis Session + OTel     │   │
│  │  (1 周)   │  │  + HSM 预修复 (3 周)       │   │
│  └───────────┘  └───────────────────────────┘   │
├─────────────────────────────────────────────────┤
│  P0-2 增量: + Kafka + 服务拆分 + 前端升级        │
│  P0-4 增量: + Flink + Data Lake + Admin 报表     │
└─────────────────────────────────────────────────┘
```

**不改变的**:
- 外部 API 行为 100% 不变
- SSE 协议不变（`chunk` / `card` / `done` / `error`）
- HSM v1.03 语义识别 200+ 模式不变
- 37 个 React 卡片组件 + HTML bridge 不变
- 前端 ChatPanel / StreamNormalizer 零改动

**改善的**:
- 会话状态从 DB 读写 → Redis 读写（延迟 20ms → 3ms）
- 全链路可观测（OTel trace → Jaeger/Grafana）
- HSM 代码质量（不变性修复 + 限流 Redis 化）
- Token 预算并发安全（Redis atomic counter）

---

## 1. 成本明细

| 组件 | 提供商 | 月成本 | 说明 |
|------|--------|--------|------|
| Redis | Upstash Redis | $10 | Free tier 10K cmd/day; Pro $10 起 |
| OTel Backend | Grafana Cloud Free | $0 | 50GB logs, 50GB traces, 50GB metrics 免费 |
| 备选: 自建 Jaeger | Docker (已有) | $0 | 开发/小规模用 |
| **合计** | | **~$10-30** | |

对比基线: AI 成本 ~$50/月 (100 用户)。追加比例 ~20-60%。

---

## 2. 架构拓扑 (P0-1)

```
Client (Browser)
  │
  │  SSE + REST (不变)
  ▼
┌───────────────────────────────────────┐
│  Fastify API (现有单体，不拆分)        │
│                                       │
│  ┌─────────────┐  ┌────────────────┐ │
│  │ chat/routes  │  │ AI Orchestrator│ │
│  │ (薄路由层)   │  │ (不变)         │ │
│  └──────┬──────┘  └────────────────┘ │
│         │                             │
│  ┌──────▼──────────────────────────┐ │
│  │ streaming-hsm-bridge.ts         │ │
│  │ + HSM v1.03 (语义识别不变)       │ │
│  │ + focus_stack 不变性修复 [NEW]   │ │
│  └──────┬──────────────────────────┘ │
│         │                             │
│  ┌──────▼──────┐  ┌────────────────┐ │
│  │ ISessionStore│  │ OTel SDK [NEW] │ │
│  │ (Redis/Mem) │  │ Trace + Spans  │ │
│  └──────┬──────┘  └───────┬────────┘ │
└─────────┼─────────────────┼──────────┘
          │                 │
          ▼                 ▼
   ┌──────────┐     ┌──────────────┐
   │ Upstash  │     │ Grafana Cloud│
   │ Redis    │     │ / Jaeger     │
   └──────────┘     └──────────────┘
```

---

## 3. Phase 0 — 前置准备（Week 1）

### 3.1 ADR 撰写

| ADR | 内容 | 工作量 |
|-----|------|--------|
| ADR-009 | 架构质量升级路线图（将 CLAUDE.md 中 T-001~T-017 正式化） | 4h |
| ADR-010 | Session State Persistence Strategy（Redis 作为 L0 在线状态层） | 4h |

**ADR-010 核心决策**:

```
缓存层级:
  L0 (在线状态): Upstash Redis — SessionState, Streaming Lock, Token Budget Counter
  L1 (热数据):   In-process LRU — PromptSpec, Config, Feature Flags (已有)
  L2 (暖数据):   Cloudflare KV — Market Snapshots, Leaderboard (已有, ADR-005)
  L3 (冷数据):   PostgreSQL — 持久化 (已有)
```

### 3.2 容量评估

| 指标 | 100 用户 (预期) |
|------|----------------|
| 峰值并发会话 | ~10 |
| Redis 内存 | ~10 MB |
| SSE 并发连接 | ~10 |
| OTel traces/天 | ~5000 |
| Redis 命令/天 | ~50K |

**结论**: Upstash Redis Free/Pro tier + Grafana Cloud Free tier 完全覆盖。

### 3.3 Phase 0 交付物

- [ ] ADR-009 文档
- [ ] ADR-010 文档
- [ ] 容量规划确认（签字）

---

## 4. Phase 1 — 基础设施 + HSM 预修复（Week 2-4）

### 4.1 ISessionStore 接口 + 双实现

**文件**: `packages/domain/src/session/session-store.ts`

```typescript
import type { SessionState } from '@intellinvest/contracts';

export interface ISessionStore {
  get(conversationId: string): Promise<SessionState | null>;
  set(conversationId: string, state: SessionState, ttl?: number): Promise<void>;
  delete(conversationId: string): Promise<void>;
  isHealthy(): Promise<boolean>;
}
```

**InMemorySessionStore** (开发/测试):

```typescript
export class InMemorySessionStore implements ISessionStore {
  private store = new Map<string, { state: SessionState; expiresAt: number }>();

  async get(conversationId: string): Promise<SessionState | null> {
    const entry = this.store.get(conversationId);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) { this.store.delete(conversationId); return null; }
    return entry.state;
  }

  async set(conversationId: string, state: SessionState, ttl = 86_400_000): Promise<void> {
    this.store.set(conversationId, { state, expiresAt: Date.now() + ttl });
  }

  async delete(conversationId: string): Promise<void> { this.store.delete(conversationId); }
  async isHealthy(): Promise<boolean> { return true; }
}
```

**RedisSessionStore** (生产):

```typescript
import type { Redis } from 'ioredis';
import { migrateState } from '../hsm/types.js';

export class RedisSessionStore implements ISessionStore {
  constructor(private redis: Redis, private defaultTtlMs = 86_400_000) {}

  async get(conversationId: string): Promise<SessionState | null> {
    const raw = await this.redis.get(`session:${conversationId}`);
    if (!raw) return null;
    const state = JSON.parse(raw);
    return migrateState(state); // 版本兼容
  }

  async set(conversationId: string, state: SessionState, ttl?: number): Promise<void> {
    const ttlMs = ttl ?? this.defaultTtlMs;
    await this.redis.set(
      `session:${conversationId}`,
      JSON.stringify(state),
      'PX', ttlMs,
    );
  }

  async delete(conversationId: string): Promise<void> {
    await this.redis.del(`session:${conversationId}`);
  }

  async isHealthy(): Promise<boolean> {
    try { await this.redis.ping(); return true; } catch { return false; }
  }
}
```

**Write-through DB 回写** (异步，不阻塞):

```typescript
export class WriteThroughSessionStore implements ISessionStore {
  constructor(
    private primary: ISessionStore,       // Redis
    private fallback: ISessionStore,      // InMemory (emergency)
    private dbPersist: (convId: string, state: SessionState) => Promise<void>,
    private logger: Logger,
  ) {}

  async get(conversationId: string): Promise<SessionState | null> {
    try {
      return await this.primary.get(conversationId);
    } catch (err) {
      this.logger.warn({ err }, 'Redis get failed, falling back');
      return this.fallback.get(conversationId);
    }
  }

  async set(conversationId: string, state: SessionState, ttl?: number): Promise<void> {
    try {
      await this.primary.set(conversationId, state, ttl);
    } catch (err) {
      this.logger.warn({ err }, 'Redis set failed, using fallback');
      await this.fallback.set(conversationId, state, ttl);
    }
    // 异步 DB 回写 — fire-and-forget
    this.dbPersist(conversationId, state).catch(e =>
      this.logger.error({ err: e }, 'DB session persist failed')
    );
  }

  async delete(conversationId: string): Promise<void> {
    await this.primary.delete(conversationId).catch(() => {});
    await this.fallback.delete(conversationId).catch(() => {});
  }

  async isHealthy(): Promise<boolean> { return this.primary.isHealthy(); }
}
```

### 4.2 container.ts 集成

```typescript
// container.ts — 新增 SessionStore 选择逻辑

import { InMemorySessionStore } from '@intellinvest/domain/session';
import { RedisSessionStore, WriteThroughSessionStore } from '@intellinvest/domain/session';

// Session Store
let sessionStore: ISessionStore;
if (env.SESSION_STORE_DRIVER === 'redis' && env.REDIS_URL) {
  const redisClient = new Redis(env.REDIS_URL);
  const redisStore = new RedisSessionStore(redisClient, env.SESSION_STORE_TTL_MS);
  const memFallback = new InMemorySessionStore();
  const dbPersist = async (convId: string, state: SessionState) => {
    await conversationMessageRepo.updateSessionState(convId, state);
  };
  sessionStore = new WriteThroughSessionStore(redisStore, memFallback, dbPersist, logger);
} else {
  sessionStore = new InMemorySessionStore();
}

// 添加到 Container
return { ...container, sessionStore };
```

**新增环境变量** (packages/config/src/env.ts):

```typescript
SESSION_STORE_DRIVER: z.enum(['memory', 'redis']).default('memory'),
SESSION_STORE_TTL_MS: z.coerce.number().default(86_400_000),
```

### 4.3 HSM 不变性修复 (CRITICAL)

**修复 anaphora-resolver.ts — focus_stack 直接变异**:

```typescript
// ❌ 当前 (直接变异)
export function updateFocusStack(state: SessionState, ...): void {
  state.focus_stack.unshift(entry);
  if (state.focus_stack.length > MAX_FOCUS_DEPTH) {
    state.focus_stack.length = MAX_FOCUS_DEPTH;
  }
}

// ✅ 修复后 (返回新数组)
export function updateFocusStack(state: SessionState, ...): FocusEntry[] {
  const newStack = [entry, ...state.focus_stack].slice(0, MAX_FOCUS_DEPTH);
  return newStack;
  // 调用方: state = { ...state, focus_stack: updateFocusStack(state, ...) }
}
```

**调用点更新** (streaming-hsm-bridge.ts 内所有调用):

```typescript
// 修改前
updateFocusStack(state, message, semanticResult);

// 修改后
const newFocusStack = updateFocusStack(state, message, semanticResult);
state = { ...state, focus_stack: newFocusStack };
```

**工作量**: ~2h（修改 + 全部调用点 + 回归测试）

### 4.4 AI Fallback 限流 Redis 化

**修复 ai-intent-fallback.ts — 进程内 Map → IRateLimiter**:

```typescript
// ❌ 当前 (进程内 Map)
const userCallCounts = new Map<string, { count: number; resetAt: number }>();

// ✅ 修复后 (使用已有 IRateLimiter 接口)
export function createAIFallbackLimiter(rateLimiter: IRateLimiter): AIFallbackLimiter {
  return {
    async canCall(userId: string): Promise<boolean> {
      const result = await rateLimiter.check(`ai-fallback:${userId}`);
      return result.allowed;
    }
  };
}
```

**工作量**: ~2h

### 4.5 Redis Token Budget Counter

**解决 OQ-08-03（并发预算竞争）**:

```typescript
// packages/domain/src/budget/redis-token-budget.ts

export class RedisTokenBudget implements ITokenBudget {
  constructor(private redis: Redis) {}

  async consume(userId: string, tokens: number): Promise<{ allowed: boolean; remaining: number }> {
    const dailyKey = `budget:daily:${userId}:${this.todayKey()}`;
    const monthlyKey = `budget:monthly:${userId}:${this.monthKey()}`;

    // Lua script: atomic check + decrement
    const script = `
      local daily = tonumber(redis.call('GET', KEYS[1]) or '0')
      local monthly = tonumber(redis.call('GET', KEYS[2]) or '0')
      local tokens = tonumber(ARGV[1])
      local dailyLimit = tonumber(ARGV[2])
      local monthlyLimit = tonumber(ARGV[3])
      if daily + tokens > dailyLimit or monthly + tokens > monthlyLimit then
        return {0, dailyLimit - daily, monthlyLimit - monthly}
      end
      redis.call('INCRBY', KEYS[1], tokens)
      redis.call('INCRBY', KEYS[2], tokens)
      redis.call('EXPIRE', KEYS[1], 86400)
      redis.call('EXPIRE', KEYS[2], 2678400)
      return {1, dailyLimit - daily - tokens, monthlyLimit - monthly - tokens}
    `;

    const [allowed, dailyRemain, monthlyRemain] = await this.redis.eval(
      script, 2, dailyKey, monthlyKey,
      tokens, this.dailyLimit, this.monthlyLimit
    ) as [number, number, number];

    return { allowed: allowed === 1, remaining: Math.min(dailyRemain, monthlyRemain) };
  }
}
```

**工作量**: ~4h

### 4.6 OpenTelemetry 基础接入

**新增文件**: `packages/config/src/telemetry.ts`

```typescript
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';

export function initTelemetry(config: { enabled: boolean; endpoint?: string; serviceName?: string }) {
  if (!config.enabled) return { shutdown: async () => {} };

  const sdk = new NodeSDK({
    traceExporter: new OTLPTraceExporter({
      url: config.endpoint ?? 'http://localhost:4318/v1/traces',
    }),
    instrumentations: [getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false },
    })],
    serviceName: config.serviceName ?? 'intellinvest-api',
  });

  sdk.start();
  return { shutdown: () => sdk.shutdown() };
}
```

**关键 Span 注入** (手动):

```typescript
import { trace } from '@opentelemetry/api';
const tracer = trace.getTracer('chat');

// streaming-hsm-bridge.ts
async function processStreamMessage(...) {
  return tracer.startActiveSpan('chat.processMessage', async (span) => {
    try {
      // 语义识别 span
      const semSpan = tracer.startSpan('hsm.semantic_evaluate');
      const semanticResult = semanticEvaluate(message, state);
      semSpan.setAttribute('intent', semanticResult.intent);
      semSpan.setAttribute('confidence', semanticResult.confidence);
      semSpan.end();

      // 状态转移 span
      const transSpan = tracer.startSpan('hsm.transition');
      const transition = transitionEngine.transition(state, semanticResult);
      transSpan.setAttribute('from_state', state.core_state);
      transSpan.setAttribute('to_state', transition.new_state.core_state);
      transSpan.end();

      // ... AI 调用等已被 auto-instrumentation 覆盖 ...
      span.setStatus({ code: SpanStatusCode.OK });
    } catch (err) {
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      throw err;
    } finally {
      span.end();
    }
  });
}
```

**新增依赖** (packages/config/package.json):

```json
{
  "@opentelemetry/sdk-node": "^0.52.0",
  "@opentelemetry/exporter-trace-otlp-http": "^0.52.0",
  "@opentelemetry/auto-instrumentations-node": "^0.48.0",
  "@opentelemetry/api": "^1.9.0"
}
```

**server.ts 初始化**:

```typescript
import { initTelemetry } from '@intellinvest/config/telemetry';

// 必须在所有 import 之前（或使用 --require 方式）
const otel = initTelemetry({
  enabled: env.OTEL_ENABLED,
  endpoint: env.OTEL_EXPORTER_ENDPOINT,
  serviceName: env.SERVICE_NAME,
});

process.on('SIGTERM', async () => { await otel.shutdown(); });
```

### 4.7 监控告警 (P0-1 级别)

| 告警 | 条件 | 严重度 |
|------|------|--------|
| SSE First Byte > 1s | p95 > 1000ms (5min) | WARNING |
| SSE First Byte > 3s | p95 > 3000ms (5min) | CRITICAL |
| Redis Session latency > 50ms | p95 (1min) | WARNING |
| HSM semantic evaluate > 10ms | p95 (5min) | WARNING |
| AI stream failure rate > 5% | 5min 窗口 | CRITICAL |
| Redis connection lost | 心跳失败 | CRITICAL |

### 4.8 Docker Compose (开发环境)

```yaml
# docker/docker-compose.dev.yml — P0-1 新增
services:
  redis:
    image: redis:7-alpine
    ports: ['6379:6379']
    volumes: ['redis-data:/data']
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 10s

  jaeger:
    image: jaegertracing/all-in-one:1.54
    ports:
      - '16686:16686'   # UI
      - '4317:4317'     # gRPC OTLP
      - '4318:4318'     # HTTP OTLP
    environment:
      COLLECTOR_OTLP_ENABLED: 'true'

volumes:
  redis-data:
```

---

## 5. Feature Flag 矩阵

| Flag | 默认 | 说明 |
|------|------|------|
| `FF_SESSION_STORE_REDIS` | `false` | Redis Session Store 开关 |
| `FF_OTEL_TRACING` | `false` | OpenTelemetry 开关 (= `OTEL_ENABLED`) |
| `FF_REDIS_TOKEN_BUDGET` | `false` | Redis atomic token budget |

**回滚**: 关闭 flag → 自动退化到 InMemory 实现，零风险。

---

## 6. 任务清单与排期

### Week 1: Phase 0

| # | 任务 | 工作量 | 产出 |
|---|------|--------|------|
| 0.1 | 撰写 ADR-009 (架构质量升级) | 4h | `docs/adr/ADR-009-*.md` |
| 0.2 | 撰写 ADR-010 (Session State Persistence) | 4h | `docs/adr/ADR-010-*.md` |
| 0.3 | 容量评估 + 成本确认 | 2h | 签字确认 |

### Week 2: Phase 1 — 核心接口 + HSM 修复

| # | 任务 | 工作量 | 产出 |
|---|------|--------|------|
| 1.1 | ISessionStore 接口定义 | 1h | `packages/domain/src/session/` |
| 1.2 | InMemorySessionStore 实现 | 2h | 同上 |
| 1.3 | RedisSessionStore 实现 | 3h | 同上 |
| 1.4 | WriteThroughSessionStore 实现 | 3h | 同上 |
| 1.5 | container.ts 集成 | 2h | DI 选择逻辑 |
| 1.6 | env.ts 新增变量 | 1h | `SESSION_STORE_DRIVER` 等 |
| 1.7 | **focus_stack 不变性修复** | 2h | `anaphora-resolver.ts` |
| 1.8 | **AI fallback 限流 Redis 化** | 2h | `ai-intent-fallback.ts` |
| | **小计** | **16h** | |

### Week 3: Phase 1 — OTel + Budget + 集成

| # | 任务 | 工作量 | 产出 |
|---|------|--------|------|
| 1.9 | OTel SDK 包安装 + telemetry.ts | 3h | `packages/config/src/telemetry.ts` |
| 1.10 | 手动 Span 注入 (chat + HSM) | 4h | 5 个关键 span |
| 1.11 | Redis Token Budget Counter | 4h | `packages/domain/src/budget/` |
| 1.12 | Docker Compose 更新 (Redis + Jaeger) | 2h | `docker/docker-compose.dev.yml` |
| 1.13 | streaming-hsm-bridge.ts 集成 SessionStore | 4h | 替换 DB 直读为 SessionStore |
| | **小计** | **17h** | |

### Week 4: Phase 1 — 测试 + 验收

| # | 任务 | 工作量 | 产出 |
|---|------|--------|------|
| 1.14 | SessionStore 单元测试 (InMemory + Redis) | 4h | `__tests__/session-store.test.ts` |
| 1.15 | Token Budget 单元测试 | 2h | `__tests__/token-budget.test.ts` |
| 1.16 | HSM 回归测试 (focus_stack 修复验证) | 3h | 现有测试 + 新增 |
| 1.17 | 端到端测试: chat/stream 全链路 | 4h | InMemory + Redis 模式 |
| 1.18 | OTel trace 可视化验证 (Jaeger UI) | 2h | 截图确认 |
| 1.19 | 告警规则配置 | 2h | Grafana alert rules |
| 1.20 | Feature flag 切换测试 (on/off) | 1h | 回滚验证 |
| | **小计** | **18h** | |

### 总工时

| Phase | 工时 | 周 |
|-------|------|---|
| Phase 0 | 10h | 1 |
| Phase 1 | 51h | 3 |
| **总计** | **61h** | **4** |

---

## 7. 验收标准

| # | 验收条件 | 验证方法 |
|---|---------|---------|
| A1 | Redis SessionStore 读写成功 | 单元测试 green |
| A2 | Write-through: Redis 写入后 DB 异步回写 | 集成测试: 写入 Redis → 等 1s → 查 DB |
| A3 | Redis 宕机后自动降级 InMemory | kill Redis → 发送消息 → 正常响应 |
| A4 | focus_stack 不再直接变异 | grep 确认无 `.unshift()` / `.length =` |
| A5 | AI fallback 使用 IRateLimiter | grep 确认无 `new Map()` 限流 |
| A6 | Token budget Redis atomic | 并发测试: 10 并发请求 → 预算不超支 |
| A7 | OTel trace 在 Jaeger 可见 | 访问 16686 → 搜索 `chat.processMessage` |
| A8 | 所有现有测试通过 | `pnpm test` 全绿 |
| A9 | SSE 协议无变化 | 前端零改动，ChatPanel 正常工作 |
| A10 | Feature flag 关闭后退化正常 | `FF_SESSION_STORE_REDIS=false` → InMemory |

---

## 8. 风险与缓解

| 风险 | 概率 | 影响 | 缓解 |
|------|------|------|------|
| Redis 连接失败 | 低 | 降级到 InMemory | WriteThroughSessionStore fallback |
| focus_stack 修复遗漏调用点 | 中 | 语义识别异常 | grep 全量扫描 + 回归测试 |
| OTel 性能开销 | 低 | 延迟增加 ~1ms | 采样率控制 (1% prod, 100% dev) |
| Upstash 延迟 (跨区域) | 低 | Session 读取 > 10ms | 选择与 Cloudflare 同区域的 Upstash 实例 |

---

## 9. P0-2 升级预留接口

P0-1 建设的以下接口为 P0-2 预留扩展点：

| 接口 | P0-1 用途 | P0-2 扩展 |
|------|----------|----------|
| `ISessionStore` | Redis Session 读写 | SessionService 内部使用 |
| `ITokenBudget` | Redis 原子预算 | Orchestrator Service 预算控制 |
| `IRateLimiter` | AI fallback 限流 | 多实例共享限流 |
| OTel Spans | chat + HSM trace | 跨服务 trace propagation |
| Feature Flags | 3 个开关 | 新增 4 个 (服务拆分、多卡片等) |
