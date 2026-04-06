# P0-1 实施计划与评估

**版本**: v1.0
**日期**: 2026-03-27
**依据**: `STREAMING_UPGRADE_V_P0-1.md` + `STREAMING_UPGRADE_PLAN_REVIEW.md`
**适用规模**: < 100 用户 | **总工期**: 4 周 | **追加月成本**: ~$10-30

---

# PART 1: P0-1 实施计划 (Implementation Plan)

## 依赖图 (Dependency Graph)

```
Sprint 1 (Week 1): Phase 0 — 前置准备
═══════════════════════════════════════
P01-S1-T01 (ADR-009)  ──┐
P01-S1-T02 (ADR-010)  ──┼──→ P01-S1-T03 (容量评估确认)
                         │
Sprint 2 (Week 2): Phase 1 — 核心接口
═══════════════════════════════════════
P01-S1-T03 ──→ P01-S2-T01 (ISessionStore 接口)
               │
               ├──→ P01-S2-T02 (InMemorySessionStore) ──┐
               ├──→ P01-S2-T03 (RedisSessionStore) ─────┼──→ P01-S2-T04 (WriteThroughSessionStore)
               │                                         │
               │    P01-S2-T04 ──→ P01-S2-T05 (container.ts 集成)
               │                    P01-S2-T06 (env.ts) ─┘
               │
               ├──→ P01-S2-T07 (focus_stack 不变性修复) [独立]
               └──→ P01-S2-T08 (AI fallback 限流 Redis 化) [独立]

Sprint 3 (Week 3): Phase 1 — OTel + Budget
═══════════════════════════════════════════
P01-S2-T05 ──→ P01-S3-T01 (OTel SDK 安装 + telemetry 增强)
               │
               ├──→ P01-S3-T02 (手动 Span 注入) [依赖 T01]
               ├──→ P01-S3-T03 (Redis Token Budget Counter) [依赖 container.ts]
               └──→ P01-S3-T04 (Docker Compose 更新) [独立]
               │
               P01-S2-T05 ──→ P01-S3-T05 (streaming-hsm-bridge SessionStore 集成)

Sprint 4 (Week 4): Phase 1 — 测试 + 验收
═════════════════════════════════════════
P01-S3-* ──→ P01-S4-T01 (SessionStore 单元测试)
             P01-S4-T02 (Token Budget 单元测试)
             P01-S4-T03 (HSM 回归测试)
             P01-S4-T04 (端到端测试)
             P01-S4-T05 (OTel 可视化验证)
             P01-S4-T06 (告警规则配置)
             P01-S4-T07 (Feature flag 切换测试)
```

---

## Sprint 1 (Week 1): Phase 0 — 前置准备

### P01-S1-T01: ADR-009 撰写

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S1-T01 |
| **任务名称** | ADR-009 架构质量升级路线图 |
| **前置依赖** | 无 |
| **输入文件** | `CLAUDE.md` (T-001~T-017 列表), `docs/adr/000-template.md` |
| **输出文件** | `docs/adr/009-architecture-quality-upgrade.md` (新建) |
| **工时估算** | 4h |
| **风险等级** | LOW |

**代码变更摘要**:

ADR-009 内容大纲：

```markdown
# ADR-009: Architecture Quality Upgrade Roadmap

## Status: Accepted

## Context
CLAUDE.md 中引用了 T-001~T-017 任务列表，但无正式 ADR 文档。
当前 container.ts 已部分实现 Interface-First Pattern（IRateLimiter、
IEventBus、ITokenRevocationStore），需要将路线图正式化。

## Decision
分 4 阶段实施 17 个架构质量任务：
- Phase A (T-001~T-005): 接口抽象 + Redis 后端
- Phase B (T-006~T-009): 安全增强 + 响应元数据
- Phase C (T-010~T-013): 可观测性 + 异常检测
- Phase D (T-014~T-017): 数据治理 + 合规

## Key Decisions
1. 所有基础设施组件遵循 Interface → InMemory → Redis 三层模式
2. container.ts 通过 env var 选择实现（REDIS_URL 存在 → Redis 实现）
3. 每个 Phase 独立可交付，可回滚
4. Feature Flag 控制所有新功能开关

## Consequences
- 渐进式升级，不影响现有功能
- 统一的 DI 模式降低后续扩展成本
```

**关键决策点**:
1. 确认 T-001~T-017 的优先级排序
2. 确认哪些 T-xxx 在 P0-1 范围内（T-002 限流已完成、T-003 EventBus 已完成、T-004 Revocation 已完成、T-011 OTel 框架已有占位）
3. 确认与现有 ADR-001~ADR-008 的一致性

**验收标准**:
- [ ] ADR-009 文档存在于 `docs/adr/` 目录
- [ ] 内容包含 Status/Context/Decision/Consequences 四段式结构
- [ ] T-001~T-017 任务清单与 CLAUDE.md 一致
- [ ] 标注已完成 / P0-1 范围 / 未来 Phase 的分类

---

### P01-S1-T02: ADR-010 撰写

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S1-T02 |
| **任务名称** | ADR-010 Session State Persistence Strategy |
| **前置依赖** | 无 |
| **输入文件** | `docs/adr/005-*.md` (缓存架构), `STREAMING_UPGRADE_PLAN_REVIEW.md` §修正3 |
| **输出文件** | `docs/adr/010-session-state-persistence.md` (新建) |
| **工时估算** | 4h |
| **风险等级** | LOW |

**代码变更摘要**:

ADR-010 核心内容:

```markdown
# ADR-010: Session State Persistence Strategy

## Status: Accepted

## Context
当前 SessionState 存储在 DB (PostgreSQL) 中，每次读写延迟 ~20ms。
HSM v1.03 每个消息处理需要 1 次 read + 1 次 write = ~40ms。
ADR-005 定义了 L1 (In-process LRU) + L2 (Cloudflare KV) 缓存架构，
但未覆盖 Session State 这种高频读写、低延迟要求的在线状态。

## Decision
引入 L0 (在线状态层) 使用 Upstash Redis：

  缓存层级:
    L0 (在线状态): Upstash Redis — SessionState, StreamingLock, TokenBudgetCounter
    L1 (热数据):   In-process LRU — PromptSpec, Config, FeatureFlags (已有)
    L2 (暖数据):   Cloudflare KV — MarketSnapshots, Leaderboard (已有, ADR-005)
    L3 (冷数据):   PostgreSQL — 持久化 (已有)

ISessionStore 接口 + 3 个实现:
  - InMemorySessionStore (开发/测试)
  - RedisSessionStore (生产)
  - WriteThroughSessionStore (Redis + DB 异步回写)

## Key Design Properties
1. Redis 降级: Redis 不可用时自动退化到 InMemory
2. 异步 DB 回写: fire-and-forget，不阻塞请求
3. 版本迁移: 读取时执行 migrateState() 确保向后兼容
4. TTL: 默认 24h，可通过 SESSION_STORE_TTL_MS 配置
5. Feature Flag: FF_SESSION_STORE_REDIS 控制开关
```

**关键决策点**:
1. L0 Redis 与 L1 LRU 的边界（L0 = 可变的、需持久化的在线状态；L1 = 不可变的、可重建的热缓存）
2. 异步 DB 回写的失败重试策略（当前: fire-and-forget + error log；未来: retry queue）
3. Redis Key 命名规范: `session:{conversationId}`, `budget:daily:{userId}:{date}`, `budget:monthly:{userId}:{month}`

**验收标准**:
- [ ] ADR-010 文档存在于 `docs/adr/`
- [ ] 明确定义 L0~L3 四层缓存架构
- [ ] 与 ADR-005 缓存架构兼容（补充而非替代）
- [ ] 包含 Redis Key 命名规范

---

### P01-S1-T03: 容量评估确认

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S1-T03 |
| **任务名称** | 容量评估 + 成本审批确认 |
| **前置依赖** | P01-S1-T01, P01-S1-T02 |
| **输入文件** | ADR-009, ADR-010, `STREAMING_UPGRADE_V_P0-1.md` §1 |
| **输出文件** | 无代码产出（文档签字确认） |
| **工时估算** | 2h |
| **风险等级** | LOW |

**代码变更摘要**: 无代码变更。确认以下容量指标：

| 指标 | 100 用户预期值 | 选定方案 |
|------|---------------|---------|
| 峰值并发会话 | ~10 | Upstash Redis Pro ($10/月) |
| Redis 内存 | ~10 MB | 远低于 Upstash 256MB 限额 |
| Redis 命令/天 | ~50K | 远低于 Pro tier 限额 |
| OTel traces/天 | ~5000 | Grafana Cloud Free (50GB) |
| SSE 并发连接 | ~10 | 现有 Fastify 单体足够 |

**验收标准**:
- [ ] 容量数据与 ADR-010 一致
- [ ] Upstash Redis 账户创建 + REDIS_URL 获取
- [ ] Grafana Cloud 账户创建（或 Docker Jaeger 确认）
- [ ] 成本预算 ~$10-30/月 确认

---

## Sprint 2 (Week 2): Phase 1 — 核心接口

### P01-S2-T01: ISessionStore 接口定义

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T01 |
| **任务名称** | ISessionStore 接口定义 |
| **前置依赖** | P01-S1-T03 |
| **输入文件** | `apps/api/src/modules/chat/hsm/types.ts` (SessionState 类型) |
| **输出文件** | `packages/domain/src/session/session-store.ts` (新建), `packages/domain/src/session/index.ts` (新建) |
| **工时估算** | 1h |
| **风险等级** | LOW |

**代码变更摘要**:

```typescript
// packages/domain/src/session/session-store.ts
import type { SessionState } from '@intellinvest/contracts';

export interface ISessionStore {
  /** 读取会话状态 */
  get(conversationId: string): Promise<SessionState | null>;
  /** 写入会话状态（带 TTL） */
  set(conversationId: string, state: SessionState, ttl?: number): Promise<void>;
  /** 删除会话状态 */
  delete(conversationId: string): Promise<void>;
  /** 健康检查 */
  isHealthy(): Promise<boolean>;
}
```

```typescript
// packages/domain/src/session/index.ts
export type { ISessionStore } from './session-store.js';
export { InMemorySessionStore } from './in-memory-session-store.js';
```

**测试策略**: 接口定义无需单独测试，由实现类测试覆盖。

**回滚方案**: 删除 `packages/domain/src/session/` 目录。

**验收标准**:
- [ ] 接口文件通过 TypeScript 类型检查
- [ ] 从 `@intellinvest/domain/session` 可导入 `ISessionStore`
- [ ] `pnpm typecheck` 通过

---

### P01-S2-T02: InMemorySessionStore 实现

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T02 |
| **任务名称** | InMemorySessionStore 实现 |
| **前置依赖** | P01-S2-T01 |
| **输入文件** | `packages/domain/src/session/session-store.ts` |
| **输出文件** | `packages/domain/src/session/in-memory-session-store.ts` (新建) |
| **工时估算** | 2h |
| **风险等级** | LOW |

**代码变更摘要**:

```typescript
// packages/domain/src/session/in-memory-session-store.ts
import type { ISessionStore } from './session-store.js';
import type { SessionState } from '@intellinvest/contracts';

export class InMemorySessionStore implements ISessionStore {
  private store = new Map<string, { state: SessionState; expiresAt: number }>();

  async get(conversationId: string): Promise<SessionState | null> {
    const entry = this.store.get(conversationId);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(conversationId);
      return null;
    }
    return entry.state;
  }

  async set(conversationId: string, state: SessionState, ttl = 86_400_000): Promise<void> {
    this.store.set(conversationId, { state, expiresAt: Date.now() + ttl });
  }

  async delete(conversationId: string): Promise<void> {
    this.store.delete(conversationId);
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }
}
```

**测试策略**: `packages/domain/src/__tests__/in-memory-session-store.test.ts` — TTL 过期、基本 CRUD、并发安全。

**回滚方案**: 删除文件，container.ts 不引用即可。

**验收标准**:
- [ ] 单元测试覆盖 get/set/delete/isHealthy/TTL 过期
- [ ] `pnpm test` 通过

---

### P01-S2-T03: RedisSessionStore 实现

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T03 |
| **任务名称** | RedisSessionStore 实现 |
| **前置依赖** | P01-S2-T01 |
| **输入文件** | `packages/domain/src/session/session-store.ts`, `apps/api/src/modules/chat/hsm/types.ts` (migrateState) |
| **输出文件** | `packages/domain/src/session/redis-session-store.ts` (新建) |
| **工时估算** | 3h |
| **风险等级** | MED |

**代码变更摘要**:

```typescript
// packages/domain/src/session/redis-session-store.ts
import type { ISessionStore } from './session-store.js';
import type { SessionState } from '@intellinvest/contracts';

/** Redis-backed session store. Requires ioredis client injection. */
export class RedisSessionStore implements ISessionStore {
  constructor(
    private redis: import('ioredis').Redis,
    private defaultTtlMs: number = 86_400_000,
  ) {}

  async get(conversationId: string): Promise<SessionState | null> {
    const raw = await this.redis.get(`session:${conversationId}`);
    if (!raw) return null;
    const state = JSON.parse(raw) as SessionState;
    // 版本兼容迁移 — migrateState 由调用层提供或在此内联
    return state;
  }

  async set(conversationId: string, state: SessionState, ttl?: number): Promise<void> {
    const ttlMs = ttl ?? this.defaultTtlMs;
    await this.redis.set(
      `session:${conversationId}`,
      JSON.stringify(state),
      'PX',
      ttlMs,
    );
  }

  async delete(conversationId: string): Promise<void> {
    await this.redis.del(`session:${conversationId}`);
  }

  async isHealthy(): Promise<boolean> {
    try {
      await this.redis.ping();
      return true;
    } catch {
      return false;
    }
  }
}
```

**关键风险**: `JSON.parse(raw)` 需要处理 SessionState 版本迁移。当前 `migrateState()` 定义在 `apps/api/src/modules/chat/hsm/types.ts` 中，属于 API 层而非 domain 层。需要决定：
- **选项 A**: 将 `migrateState` 移到 `packages/domain/src/session/` — 改动大但架构更干净
- **选项 B**: RedisSessionStore 不负责迁移，由调用方（WriteThroughSessionStore 或 bridge）包裹 — 最小改动

**推荐选项 B**（P0-1 范围最小化改动）。

**测试策略**: 使用 ioredis-mock 或真实 Redis（Docker）测试 get/set/delete/isHealthy/TTL。

**回滚方案**: 删除文件，container.ts 切回 InMemory。

**验收标准**:
- [ ] Redis CRUD 操作正确
- [ ] TTL 设置生效（PX 模式）
- [ ] `ping` 失败时 `isHealthy()` 返回 false
- [ ] JSON 序列化/反序列化保持 SessionState 完整性

---

### P01-S2-T04: WriteThroughSessionStore 实现

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T04 |
| **任务名称** | WriteThroughSessionStore 实现（Redis + InMemory 降级 + DB 异步回写） |
| **前置依赖** | P01-S2-T02, P01-S2-T03 |
| **输入文件** | `packages/domain/src/session/session-store.ts` |
| **输出文件** | `packages/domain/src/session/write-through-session-store.ts` (新建) |
| **工时估算** | 3h |
| **风险等级** | MED |

**代码变更摘要**:

```typescript
// packages/domain/src/session/write-through-session-store.ts
import type { ISessionStore } from './session-store.js';
import type { SessionState } from '@intellinvest/contracts';

interface Logger {
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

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
      this.logger.warn({ err }, 'Redis get failed, falling back to InMemory');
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
    this.dbPersist(conversationId, state).catch((e) =>
      this.logger.error({ err: e }, 'DB session persist failed'),
    );
  }

  async delete(conversationId: string): Promise<void> {
    await this.primary.delete(conversationId).catch(() => {});
    await this.fallback.delete(conversationId).catch(() => {});
  }

  async isHealthy(): Promise<boolean> {
    return this.primary.isHealthy();
  }
}
```

**测试策略**:
- Mock primary (Redis) 成功路径 → 验证 DB 回写被调用
- Mock primary 抛异常 → 验证 fallback 被调用
- Mock dbPersist 抛异常 → 验证 error 被 logged 而非 throw

**回滚方案**: container.ts 直接使用 InMemorySessionStore。

**验收标准**:
- [ ] Redis 正常 → 从 Redis 读写
- [ ] Redis 宕机 → 自动降级 InMemory
- [ ] DB 异步回写失败 → 只 log error，不影响请求
- [ ] `isHealthy()` 反映 primary (Redis) 状态

---

### P01-S2-T05: container.ts 集成

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T05 |
| **任务名称** | container.ts SessionStore DI 集成 |
| **前置依赖** | P01-S2-T04, P01-S2-T06 |
| **输入文件** | `apps/api/src/container.ts` |
| **输出文件** | `apps/api/src/container.ts` (修改) |
| **工时估算** | 2h |
| **风险等级** | MED |

**代码变更摘要**:

**1) Container 接口新增** (在 `export interface Container` 中，约第 94 行 `anomalyEngine` 之后):

```typescript
// 新增字段
sessionStore: ISessionStore;
```

**2) import 新增** (文件顶部):

```typescript
import { InMemorySessionStore, type ISessionStore } from '@intellinvest/domain/session';
```

**3) SessionStore 创建逻辑** (在 `// T-005: AI task queue` 之前，约第 248 行前插入):

```typescript
  // P0-1: Session Store — Redis-backed with fallback (ADR-010)
  let sessionStore: ISessionStore;
  if (env.SESSION_STORE_DRIVER === 'redis' && env.REDIS_URL) {
    try {
      const { default: IORedis } = await import('ioredis');
      const { RedisSessionStore } = await import('@intellinvest/domain/session');
      const { WriteThroughSessionStore } = await import('@intellinvest/domain/session');
      const redisClient = new IORedis(env.REDIS_URL);
      const redisStore = new RedisSessionStore(redisClient, env.SESSION_STORE_TTL_MS);
      const memFallback = new InMemorySessionStore();
      const dbPersist = async (convId: string, state: import('@intellinvest/contracts').SessionState) => {
        await conversationRepo.updateSessionState(convId, state);
      };
      sessionStore = new WriteThroughSessionStore(redisStore, memFallback, dbPersist, consoleLogger);
    } catch {
      console.warn('[container] Redis session store unavailable, falling back to in-memory');
      sessionStore = new InMemorySessionStore();
    }
  } else {
    sessionStore = new InMemorySessionStore();
  }
```

**4) return 对象新增** (约第 260 行 `return { ... }` 中):

```typescript
    sessionStore,
```

**精确插入点**: 遵循 container.ts 现有模式 — 与 `aiRateLimiter`、`revocationStore` 的 Redis 选择逻辑格式一致（dynamic import + try-catch + fallback）。

**测试策略**: 现有 `createContainer()` 测试应仍通过（默认 `SESSION_STORE_DRIVER=memory`）。新增测试：传入 `SESSION_STORE_DRIVER=redis` + mock REDIS_URL。

**回滚方案**: revert container.ts 变更，移除 sessionStore 字段。

**验收标准**:
- [ ] `SESSION_STORE_DRIVER=memory` → InMemorySessionStore
- [ ] `SESSION_STORE_DRIVER=redis` + `REDIS_URL` → WriteThroughSessionStore
- [ ] Redis 不可用 → 降级到 InMemory + warn log
- [ ] `pnpm typecheck` 通过
- [ ] `pnpm test` 通过

---

### P01-S2-T06: env.ts 新增变量

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T06 |
| **任务名称** | env.ts 新增 Session Store 环境变量 |
| **前置依赖** | P01-S2-T01 |
| **输入文件** | `packages/config/src/env.ts` |
| **输出文件** | `packages/config/src/env.ts` (修改) |
| **工时估算** | 0.5h |
| **风险等级** | LOW |

**代码变更摘要**:

在 `packages/config/src/env.ts` 的 `envSchema` 中，`OTEL_ENABLED` 之前（约第 78 行前）插入:

```typescript
  // ── Session Store (P0-1: ADR-010) ──
  SESSION_STORE_DRIVER: z.enum(['memory', 'redis']).default('memory'),
  SESSION_STORE_TTL_MS: z.coerce.number().int().positive().default(86_400_000),

  // ── Feature Flags (P0-1) ──
  FF_SESSION_STORE_REDIS: booleanStr.default(false),
  FF_REDIS_TOKEN_BUDGET: booleanStr.default(false),
```

**关键**: 所有新 env var 都有 backward-compatible 默认值（遵循 CLAUDE.md "All new env vars MUST have backward-compatible defaults"）。

**验收标准**:
- [ ] 不设置新 env var 时 `parseEnv()` 正常解析
- [ ] `SESSION_STORE_DRIVER` 只接受 `'memory' | 'redis'`
- [ ] `SESSION_STORE_TTL_MS` 默认 86400000 (24h)
- [ ] `pnpm typecheck` 通过

---

### P01-S2-T07: focus_stack 不变性修复 (CRITICAL)

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T07 |
| **任务名称** | focus_stack 直接变异修复为不可变返回 |
| **前置依赖** | 无（可与 T01-T06 并行） |
| **输入文件** | `apps/api/src/modules/chat/hsm/anaphora-resolver.ts`, `apps/api/src/modules/chat/streaming-hsm-bridge.ts` |
| **输出文件** | 同上两个文件 (修改) |
| **工时估算** | 2h |
| **风险等级** | HIGH |

**代码变更摘要**:

**文件 1: `apps/api/src/modules/chat/hsm/anaphora-resolver.ts`**

修改前 (第 145-188 行):
```typescript
export function updateFocusStack(
  state: SessionState,
  tickers: string[],
  sectors: string[],
  intent: string | null,
): void {
  if (tickers.length === 0 && sectors.length === 0) {
    return;
  }
  if (!state.focus_stack) {
    state.focus_stack = [];
  }
  const top = state.focus_stack[0];
  if (
    top &&
    arraysEqual(top.tickers, tickers) &&
    arraysEqual(top.sectors, sectors)
  ) {
    top.ts = Date.now();
    top.intent = intent;
    top.turn_id = state.turn_id;
    return;
  }
  const entry: FocusEntry = {
    tickers: [...tickers],
    sectors: [...sectors],
    intent,
    turn_id: state.turn_id,
    ts: Date.now(),
  };
  state.focus_stack.unshift(entry);
  if (state.focus_stack.length > MAX_FOCUS_DEPTH) {
    state.focus_stack.length = MAX_FOCUS_DEPTH;
  }
}
```

修改后:
```typescript
/**
 * Return a new focus_stack array with the new entry prepended.
 * Does NOT mutate the original state — caller must spread-assign.
 *
 * @returns New focus_stack array, or the original if no change needed.
 */
export function updateFocusStack(
  state: SessionState,
  tickers: string[],
  sectors: string[],
  intent: string | null,
): FocusEntry[] {
  if (tickers.length === 0 && sectors.length === 0) {
    return state.focus_stack ?? [];
  }

  const currentStack = state.focus_stack ?? [];
  const top = currentStack[0];

  // Deduplicate: same tickers + sectors → update timestamp only
  if (
    top &&
    arraysEqual(top.tickers, tickers) &&
    arraysEqual(top.sectors, sectors)
  ) {
    const updatedTop: FocusEntry = {
      ...top,
      ts: Date.now(),
      intent,
      turn_id: state.turn_id,
    };
    return [updatedTop, ...currentStack.slice(1)];
  }

  const entry: FocusEntry = {
    tickers: [...tickers],
    sectors: [...sectors],
    intent,
    turn_id: state.turn_id,
    ts: Date.now(),
  };

  return [entry, ...currentStack].slice(0, MAX_FOCUS_DEPTH);
}
```

**文件 2: `apps/api/src/modules/chat/streaming-hsm-bridge.ts`**

修改前 (约第 340-344 行):
```typescript
  if (enrichedContext) {
    const turnTickers = enrichedContext.tickers.map((t) => t.ticker);
    const turnSectors = enrichedContext.sectors.map((s) => s.code);
    updateFocusStack(newState, turnTickers, turnSectors, evalResult.detected_intent);
  }
```

修改后:
```typescript
  if (enrichedContext) {
    const turnTickers = enrichedContext.tickers.map((t) => t.ticker);
    const turnSectors = enrichedContext.sectors.map((s) => s.code);
    const newFocusStack = updateFocusStack(newState, turnTickers, turnSectors, evalResult.detected_intent);
    newState = { ...newState, focus_stack: newFocusStack };
  }
```

**测试策略**:
- 验证 `updateFocusStack` 返回新数组而非 void
- 验证原始 `state.focus_stack` 未被修改（不可变性）
- 验证 dedup 逻辑保持不变
- 验证 MAX_FOCUS_DEPTH 截断正常

**回滚方案**: `git revert` 该 commit。两个文件改动清晰，可独立 revert。

**验收标准**:
- [ ] `grep -r "\.unshift\(" apps/api/src/modules/chat/hsm/anaphora-resolver.ts` 返回空
- [ ] `grep -r "\.length =" apps/api/src/modules/chat/hsm/anaphora-resolver.ts` 返回空
- [ ] `updateFocusStack` 返回类型为 `FocusEntry[]`（非 `void`）
- [ ] 所有调用点使用 spread-assign 模式
- [ ] HSM 回归测试通过

---

### P01-S2-T08: AI fallback 限流 Redis 化

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S2-T08 |
| **任务名称** | AI intent fallback 进程内 Map 限流替换为 IRateLimiter |
| **前置依赖** | 无（可与 T01-T07 并行） |
| **输入文件** | `apps/api/src/modules/chat/hsm/ai-intent-fallback.ts`, `apps/api/src/utils/rate-limiter.ts` |
| **输出文件** | `apps/api/src/modules/chat/hsm/ai-intent-fallback.ts` (修改), `apps/api/src/modules/chat/streaming-hsm-bridge.ts` (修改) |
| **工时估算** | 2h |
| **风险等级** | MED |

**代码变更摘要**:

**文件 1: `apps/api/src/modules/chat/hsm/ai-intent-fallback.ts`**

修改前 (第 47-66 行):
```typescript
// ─── Per-User Rate Limiter (in-memory, resets every minute) ─────────────────
const userCallCounts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const entry = userCallCounts.get(userId);
  if (!entry || now > entry.resetAt) {
    userCallCounts.set(userId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= AI_CONFIRM_MAX_PER_MINUTE) {
    return false;
  }
  entry.count++;
  return true;
}
```

修改后:
```typescript
// ─── Per-User Rate Limiter (uses IRateLimiter from container DI) ────────────
import type { IRateLimiter } from '../../../utils/rate-limiter.js';

// 内部函数改为接受 rateLimiter 参数
async function checkRateLimit(rateLimiter: IRateLimiter, userId: string): Promise<boolean> {
  return rateLimiter.check(`ai-fallback:${userId}`);
}
```

同时修改 `confirmIntentWithAI` 函数签名，新增 `rateLimiter` 参数：

```typescript
export async function confirmIntentWithAI(
  orchestrator: AIExecutor,
  rateLimiter: IRateLimiter,      // 新增
  userId: string,
  traceId: string,
  message: string,
  context: EnrichedContext,
  currentBestIntent: string | null,
  currentConfidence: number,
): Promise<SemanticEvent | null> {
  // checkRateLimit 调用改为:
  const allowed = await checkRateLimit(rateLimiter, userId);
  if (!allowed) return null;
  // ... 其余逻辑不变
}
```

删除模块级 `userCallCounts` Map 和 `_resetRateLimits()` 导出。

**文件 2: `apps/api/src/modules/chat/streaming-hsm-bridge.ts`**

在调用 `confirmIntentWithAI` 的地方（搜索该函数名），新增 `container.aiRateLimiter` 参数传入。

**测试策略**:
- 更新 `apps/api/src/__tests__/ai-intent-fallback.test.ts` — 传入 mock IRateLimiter
- 验证限流超过 5 次/分钟时返回 null
- 验证 Redis-backed limiter 在多实例场景下共享计数

**回滚方案**: `git revert`。`confirmIntentWithAI` 签名变更影响调用方，但调用点集中在 `streaming-hsm-bridge.ts` 一处。

**验收标准**:
- [ ] `grep -r "new Map.*count.*resetAt" apps/api/src/modules/chat/hsm/` 返回空
- [ ] `confirmIntentWithAI` 签名包含 `rateLimiter: IRateLimiter`
- [ ] `ai-intent-fallback.test.ts` 测试通过
- [ ] `pnpm test` 全绿

---

## Sprint 3 (Week 3): Phase 1 — OTel + Budget

### P01-S3-T01: OpenTelemetry SDK 安装 + telemetry 增强

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S3-T01 |
| **任务名称** | OTel SDK 安装 + telemetry.ts 增强为真实 exporter |
| **前置依赖** | P01-S2-T05 |
| **输入文件** | `apps/api/src/utils/telemetry.ts` (现有占位), `packages/config/src/env.ts` |
| **输出文件** | `packages/config/src/telemetry.ts` (新建), `apps/api/src/utils/telemetry.ts` (修改), `apps/api/package.json` (修改) |
| **工时估算** | 3h |
| **风险等级** | MED |

**代码变更摘要**:

**1) 新增 NPM 依赖** (在 `apps/api/package.json`):

```json
{
  "@opentelemetry/sdk-node": "^0.52.0",
  "@opentelemetry/exporter-trace-otlp-http": "^0.52.0",
  "@opentelemetry/auto-instrumentations-node": "^0.48.0",
  "@opentelemetry/api": "^1.9.0"
}
```

**2) 新建 `packages/config/src/telemetry.ts`**:

```typescript
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';

export function initTelemetry(config: {
  enabled: boolean;
  endpoint?: string;
  serviceName?: string;
}) {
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

**3) 修改 `apps/api/src/utils/telemetry.ts`**: 保持现有 Telemetry 接口不变（已被 container.ts 使用），但在 `OTEL_ENABLED=true` 时桥接到真实 `@opentelemetry/api`:

```typescript
// 在 createTelemetry 函数中：
if (env.OTEL_ENABLED) {
  const { trace } = await import('@opentelemetry/api');
  const otelTracer = trace.getTracer(env.SERVICE_NAME);
  // 返回包装后的 Telemetry 对象，桥接到真实 OTel API
}
```

**4) server.ts 入口** — 在所有 import 之前调用 `initTelemetry()`（OTel SDK 必须在其他模块加载前初始化）。

**测试策略**: `OTEL_ENABLED=false` → noop（性能零开销）。`OTEL_ENABLED=true` + mock endpoint → 验证 span 发送。

**回滚方案**: `OTEL_ENABLED=false`（默认值），零影响。

**验收标准**:
- [ ] `OTEL_ENABLED=false` 时无额外开销
- [ ] `OTEL_ENABLED=true` + Jaeger → 能在 Jaeger UI 看到 traces
- [ ] 自动 instrumentation 覆盖 HTTP/fetch 调用
- [ ] `pnpm build` 通过

---

### P01-S3-T02: 手动 Span 注入 (chat + HSM)

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S3-T02 |
| **任务名称** | 在 streaming-hsm-bridge.ts 中注入关键 Span |
| **前置依赖** | P01-S3-T01 |
| **输入文件** | `apps/api/src/modules/chat/streaming-hsm-bridge.ts` |
| **输出文件** | `apps/api/src/modules/chat/streaming-hsm-bridge.ts` (修改) |
| **工时估算** | 4h |
| **风险等级** | LOW |

**代码变更摘要**:

注入 5 个关键 Span:

| Span 名称 | 位置 | 属性 |
|-----------|------|------|
| `chat.processMessage` | 整个消息处理函数 | `user_id`, `conversation_id` |
| `hsm.semantic_evaluate` | semanticEvaluate 调用前后 | `intent`, `confidence` |
| `hsm.transition` | transitionEngine.evaluate 调用前后 | `from_state`, `to_state` |
| `chat.ai_stream` | AI 调用 span | `use_case`, `model`, `tokens` |
| `session.store` | sessionStore.get/set 前后 | `operation`, `conversation_id` |

使用现有 `Telemetry` 接口的 `tracer.withSpan()` 方法（已在 `container.telemetry` 中可用），而非直接引入 `@opentelemetry/api`，保持一致性。

**验收标准**:
- [ ] Jaeger UI 可见 5 个 Span 的层级关系
- [ ] 每个 Span 包含正确的属性值
- [ ] `OTEL_ENABLED=false` 时无性能影响

---

### P01-S3-T03: Redis Token Budget Counter

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S3-T03 |
| **任务名称** | Redis 原子 Token Budget Counter (解决 OQ-08-03) |
| **前置依赖** | P01-S2-T05 (container.ts 有 Redis 连接) |
| **输入文件** | `packages/ai/src/orchestrator.ts` (BudgetChecker 调用), `apps/api/src/container.ts` |
| **输出文件** | `packages/domain/src/budget/redis-token-budget.ts` (新建), `packages/domain/src/budget/index.ts` (新建) |
| **工时估算** | 4h |
| **风险等级** | HIGH |

**代码变更摘要**:

```typescript
// packages/domain/src/budget/redis-token-budget.ts
export interface ITokenBudget {
  consume(userId: string, tokens: number): Promise<{ allowed: boolean; remaining: number }>;
}

export class RedisTokenBudget implements ITokenBudget {
  private readonly luaScript = `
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

  constructor(
    private redis: import('ioredis').Redis,
    private dailyLimit: number,
    private monthlyLimit: number,
  ) {}

  async consume(userId: string, tokens: number): Promise<{ allowed: boolean; remaining: number }> {
    const today = new Date().toISOString().slice(0, 10);   // YYYY-MM-DD
    const month = new Date().toISOString().slice(0, 7);     // YYYY-MM
    const dailyKey = `budget:daily:${userId}:${today}`;
    const monthlyKey = `budget:monthly:${userId}:${month}`;

    const [allowed, dailyRemain, monthlyRemain] = await this.redis.eval(
      this.luaScript, 2, dailyKey, monthlyKey,
      tokens, this.dailyLimit, this.monthlyLimit,
    ) as [number, number, number];

    return { allowed: allowed === 1, remaining: Math.min(dailyRemain, monthlyRemain) };
  }
}
```

**Lua 脚本关键设计**: 原子性 check + increment，防止并发预算超支。`EXPIRE` 确保 key 自动过期。

**集成方式**: 通过 `FF_REDIS_TOKEN_BUDGET` feature flag 控制。当 flag 为 true 且 `REDIS_URL` 可用时，container.ts 创建 `RedisTokenBudget` 并注入 BudgetChecker。

**测试策略**: 并发测试 — 10 个并发请求同时消费 token，验证总消费不超过限额。

**回滚方案**: `FF_REDIS_TOKEN_BUDGET=false`，退化到现有 DB-based BudgetChecker。

**验收标准**:
- [ ] Lua 脚本原子性正确（并发安全）
- [ ] Daily/Monthly key 自动过期
- [ ] 并发 10 请求 → 预算不超支
- [ ] Feature flag off → 使用原有 BudgetChecker

---

### P01-S3-T04: Docker Compose 更新

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S3-T04 |
| **任务名称** | Docker Compose 新增 Redis + Jaeger 开发环境服务 |
| **前置依赖** | 无（独立任务） |
| **输入文件** | 现有 Docker 配置（如有） |
| **输出文件** | `docker/docker-compose.dev.yml` (新建或修改) |
| **工时估算** | 2h |
| **风险等级** | LOW |

**代码变更摘要**:

```yaml
# docker/docker-compose.dev.yml
services:
  redis:
    image: redis:7-alpine
    ports: ['6379:6379']
    volumes: ['redis-data:/data']
    healthcheck:
      test: ['CMD', 'redis-cli', 'ping']
      interval: 10s
      timeout: 5s
      retries: 3

  jaeger:
    image: jaegertracing/all-in-one:1.54
    ports:
      - '16686:16686'   # Jaeger UI
      - '4317:4317'     # gRPC OTLP
      - '4318:4318'     # HTTP OTLP
    environment:
      COLLECTOR_OTLP_ENABLED: 'true'

volumes:
  redis-data:
```

配套 `.env.example` 更新:
```
REDIS_URL=redis://localhost:6379
SESSION_STORE_DRIVER=redis
OTEL_ENABLED=true
OTEL_EXPORTER_ENDPOINT=http://localhost:4318/v1/traces
```

**验收标准**:
- [ ] `docker compose -f docker/docker-compose.dev.yml up` 正常启动
- [ ] Redis 可通过 `redis-cli ping` 连接
- [ ] Jaeger UI 可通过 `http://localhost:16686` 访问

---

### P01-S3-T05: streaming-hsm-bridge SessionStore 集成

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S3-T05 |
| **任务名称** | streaming-hsm-bridge.ts 从 DB 直读改为 ISessionStore |
| **前置依赖** | P01-S2-T05 (container.ts 提供 sessionStore) |
| **输入文件** | `apps/api/src/modules/chat/streaming-hsm-bridge.ts` |
| **输出文件** | `apps/api/src/modules/chat/streaming-hsm-bridge.ts` (修改) |
| **工时估算** | 4h |
| **风险等级** | HIGH |

**代码变更摘要**:

将 bridge 中所有 `conversationRepo.getSessionState(convId)` 调用替换为 `container.sessionStore.get(convId)`，所有 `conversationRepo.updateSessionState(convId, state)` 替换为 `container.sessionStore.set(convId, state)`。

由于 WriteThroughSessionStore 已内置 DB 异步回写，bridge 层无需再执行 DB 写入。

**关键注意点**:
- SessionState 首次从 DB 加载时需要 warm-up Redis 缓存（bridge 首次 get 返回 null 时从 DB 加载并 set 到 Store）
- 需要在 `chat/routes.ts` 的 stream endpoint handler 中确保 `container.sessionStore` 传入 bridge

**测试策略**: 集成测试 — 发送消息 → 验证 SessionState 写入 Redis → 等待 → 验证 DB 异步回写。

**回滚方案**: `SESSION_STORE_DRIVER=memory` → bridge 使用 InMemorySessionStore（行为等同于原始 DB 直读，只是少了 DB 写入；需确保回滚时 DB 写入仍执行）。

**验收标准**:
- [ ] 消息处理流程中 SessionState 从 Redis 读取（latency < 5ms）
- [ ] SessionState 变更后写入 Redis + 异步 DB 回写
- [ ] 前端 SSE 协议不受影响（chunk/card/done/error 不变）
- [ ] `pnpm test` 通过

---

## Sprint 4 (Week 4): Phase 1 — 测试 + 验收

### P01-S4-T01: SessionStore 单元测试

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S4-T01 |
| **任务名称** | SessionStore 三个实现的单元测试 |
| **前置依赖** | P01-S2-T02, P01-S2-T03, P01-S2-T04 |
| **输入文件** | SessionStore 实现文件 |
| **输出文件** | `packages/domain/src/__tests__/session-store.test.ts` (新建) |
| **工时估算** | 4h |
| **风险等级** | LOW |

**测试用例**:

| # | 测试描述 | 覆盖类 |
|---|---------|-------|
| 1 | InMemory: set → get 返回正确状态 | InMemorySessionStore |
| 2 | InMemory: TTL 过期后 get 返回 null | InMemorySessionStore |
| 3 | InMemory: delete 后 get 返回 null | InMemorySessionStore |
| 4 | InMemory: isHealthy 返回 true | InMemorySessionStore |
| 5 | Redis: set → get 返回正确状态 | RedisSessionStore (mock) |
| 6 | Redis: TTL 设置正确 (PX 模式) | RedisSessionStore (mock) |
| 7 | Redis: ping 失败 → isHealthy false | RedisSessionStore (mock) |
| 8 | WriteThrough: primary 正常 → 从 primary 读取 | WriteThroughSessionStore |
| 9 | WriteThrough: primary 异常 → 从 fallback 读取 | WriteThroughSessionStore |
| 10 | WriteThrough: set 后 dbPersist 被调用 | WriteThroughSessionStore |
| 11 | WriteThrough: dbPersist 异常 → error logged | WriteThroughSessionStore |
| 12 | WriteThrough: isHealthy 反映 primary 状态 | WriteThroughSessionStore |

**验收标准**:
- [ ] 12 个测试用例全绿
- [ ] 覆盖率 > 90% for session-store 文件

---

### P01-S4-T02: Token Budget 单元测试

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S4-T02 |
| **任务名称** | Redis Token Budget Counter 单元测试 |
| **前置依赖** | P01-S3-T03 |
| **输入文件** | `packages/domain/src/budget/redis-token-budget.ts` |
| **输出文件** | `packages/domain/src/__tests__/token-budget.test.ts` (新建) |
| **工时估算** | 2h |
| **风险等级** | LOW |

**测试用例**:

| # | 测试描述 |
|---|---------|
| 1 | 正常消费：allowed=true, remaining 正确递减 |
| 2 | 超日限额：allowed=false |
| 3 | 超月限额：allowed=false |
| 4 | 并发 10 请求：总消费不超过限额 |
| 5 | 跨日期：daily key 自动重置 |

**验收标准**:
- [ ] 5 个测试用例全绿
- [ ] 并发测试无竞争条件

---

### P01-S4-T03: HSM 回归测试

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S4-T03 |
| **任务名称** | HSM focus_stack 修复 + AI fallback 修改的回归测试 |
| **前置依赖** | P01-S2-T07, P01-S2-T08 |
| **输入文件** | 现有 HSM 测试文件 |
| **输出文件** | 现有测试文件 (修改/扩展) |
| **工时估算** | 3h |
| **风险等级** | MED |

**测试用例**:

| # | 测试描述 |
|---|---------|
| 1 | updateFocusStack 返回新数组（原数组未变异） |
| 2 | updateFocusStack dedup 逻辑正确 |
| 3 | updateFocusStack MAX_FOCUS_DEPTH 截断 |
| 4 | updateFocusStack 空 tickers + sectors → 返回原数组 |
| 5 | streaming-hsm-bridge 中 newState.focus_stack 正确更新 |
| 6 | confirmIntentWithAI 接受 IRateLimiter 参数 |
| 7 | confirmIntentWithAI 限流超过阈值返回 null |
| 8 | 端到端: 发送 "analyze AAPL" → focus_stack 包含 AAPL |

**验收标准**:
- [ ] 所有 HSM 相关测试通过
- [ ] focus_stack 不可变性得到测试保证
- [ ] AI fallback 限流使用 IRateLimiter（无 module-level Map）

---

### P01-S4-T04: 端到端测试

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S4-T04 |
| **任务名称** | chat/stream 全链路端到端测试 |
| **前置依赖** | P01-S3-T05, P01-S4-T01, P01-S4-T03 |
| **输入文件** | 完整系统 |
| **输出文件** | `apps/api/src/__tests__/e2e-session-store.test.ts` (新建) |
| **工时估算** | 4h |
| **风险等级** | MED |

**测试场景**:

| # | 场景 | 验证点 |
|---|------|--------|
| 1 | InMemory 模式: 发送消息 → 收到 SSE 响应 | SSE chunk/card/done 正常 |
| 2 | Redis 模式: 发送消息 → SessionState 在 Redis 中 | `redis.get(session:xxx)` 返回正确 JSON |
| 3 | Redis 模式: 发送消息 → DB 异步回写 | 等待 1s → DB 中有最新状态 |
| 4 | Redis 宕机: kill Redis → 发送消息 → 正常响应 | 降级到 InMemory |
| 5 | Feature flag off: FF_SESSION_STORE_REDIS=false → InMemory | 不使用 Redis |
| 6 | 多轮对话: 3 条连续消息 → 状态正确累积 | focus_stack 长度 + core_state 变化 |

**验收标准**:
- [ ] 6 个场景全部通过
- [ ] SSE 协议输出格式不变（前端零改动验证）

---

### P01-S4-T05: OTel trace 可视化验证

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S4-T05 |
| **任务名称** | OpenTelemetry 在 Jaeger UI 中的可视化验证 |
| **前置依赖** | P01-S3-T01, P01-S3-T02, P01-S3-T04 |
| **输入文件** | 运行中的系统 + Jaeger |
| **输出文件** | 无代码产出（截图确认） |
| **工时估算** | 2h |
| **风险等级** | LOW |

**验证步骤**:
1. 启动 `docker compose up` (Redis + Jaeger)
2. 启动 API server (`OTEL_ENABLED=true`)
3. 发送 3 条 chat 消息
4. 打开 `http://localhost:16686` → 搜索 service `intellinvest-api`
5. 确认 `chat.processMessage` trace 可见
6. 确认子 span: `hsm.semantic_evaluate`, `hsm.transition`, `chat.ai_stream`, `session.store`
7. 确认 span 属性正确（intent, confidence, from_state, to_state 等）

**验收标准**:
- [ ] Jaeger UI 可见完整 trace 链
- [ ] 5 个关键 span 层级关系正确
- [ ] Span 属性值与实际运行数据一致

---

### P01-S4-T06: 告警规则配置

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S4-T06 |
| **任务名称** | 监控告警规则定义（Grafana 或 Jaeger alert） |
| **前置依赖** | P01-S4-T05 |
| **输入文件** | `STREAMING_UPGRADE_V_P0-1.md` §4.7 |
| **输出文件** | `docker/grafana/alerts.yml` 或 Grafana Cloud dashboard 配置 |
| **工时估算** | 2h |
| **风险等级** | LOW |

**告警规则**:

| 告警 | 条件 | 严重度 |
|------|------|--------|
| SSE First Byte > 1s | p95 > 1000ms (5min) | WARNING |
| SSE First Byte > 3s | p95 > 3000ms (5min) | CRITICAL |
| Redis Session latency > 50ms | p95 (1min) | WARNING |
| HSM semantic evaluate > 10ms | p95 (5min) | WARNING |
| AI stream failure rate > 5% | 5min 窗口 | CRITICAL |
| Redis connection lost | 心跳失败 | CRITICAL |

**验收标准**:
- [ ] 告警规则配置完成
- [ ] 手动触发测试告警成功

---

### P01-S4-T07: Feature flag 切换测试

| 属性 | 值 |
|------|-----|
| **任务ID** | P01-S4-T07 |
| **任务名称** | 所有 Feature flag 的 on/off 切换验证 |
| **前置依赖** | 所有 Sprint 2-3 任务 |
| **输入文件** | 完整系统 |
| **输出文件** | 无代码产出（测试通过确认） |
| **工时估算** | 1h |
| **风险等级** | LOW |

**测试矩阵**:

| Flag | on | off | 验证 |
|------|-----|------|------|
| `FF_SESSION_STORE_REDIS` / `SESSION_STORE_DRIVER=redis` | Redis Store | InMemory | SessionState 存储位置 |
| `OTEL_ENABLED` | Traces 发送 | Noop | Jaeger 有/无 traces |
| `FF_REDIS_TOKEN_BUDGET` | Redis atomic | DB-based | 并发预算控制 |

**验收标准**:
- [ ] 每个 flag 的 on→off→on 切换后系统正常运行
- [ ] Off 状态下所有功能退化到默认实现
- [ ] 无残留状态或内存泄漏

---

## 总工时汇总

| Sprint | 任务数 | 工时 |
|--------|-------|------|
| Sprint 1 (Week 1) | 3 | 10h |
| Sprint 2 (Week 2) | 8 | 14.5h |
| Sprint 3 (Week 3) | 5 | 17h |
| Sprint 4 (Week 4) | 7 | 18h |
| **总计** | **23** | **59.5h** |

---
---

# PART 2: P0-1 实施计划评估 (Implementation Plan Evaluation)

## 1. 可行性评估 (Feasibility)

### 1.1 时间线可行性

| 维度 | 评估 | 说明 |
|------|------|------|
| 4 周总工期 | **基本可行，但偏紧** | 59.5h / 4 周 = ~15h/周，假设全职开发者（40h/周），占用率约 37%。合理。 |
| Sprint 1 (10h) | **充裕** | ADR 撰写是文档工作，风险低。 |
| Sprint 2 (14.5h) | **可行** | 8 个任务中 T07/T08 可与 T01-T06 并行，总关键路径 ~10h。 |
| Sprint 3 (17h) | **偏紧** | OTel SDK 安装可能遇到版本兼容问题；Lua 脚本调试耗时不确定。 |
| Sprint 4 (18h) | **可行但依赖 Sprint 3 按时完成** | 测试工作量较大，若 Sprint 3 延期则挤压 Sprint 4。 |

**结论**: 对单个全职开发者，4 周可行。但建议预留 2-3 天 buffer（将 Sprint 4 尾部的告警规则配置推迟为 P0-1.1 增量）。

### 1.2 隐藏依赖与阻塞

| 隐藏依赖 | 影响 | 缓解 |
|---------|------|------|
| `@intellinvest/contracts` 中是否已导出 `SessionState` 类型 | P01-S2-T01 接口定义引用此类型 | 预先确认或改为从 `hsm/types` 导入 |
| `conversationRepo.updateSessionState()` 方法是否存在 | P01-S2-T05 WriteThroughSessionStore 的 dbPersist 回调 | 确认 ConversationRepository 接口 |
| `ioredis` 在 monorepo 中的安装方式 | 多个包需要 Redis 客户端 | 统一在 root 安装或在 domain 包添加 peer dependency |
| OTel SDK 对 Node.js 版本的要求 | `@opentelemetry/sdk-node` 需要 Node.js >= 14 | 确认当前 Node.js 版本 |
| Upstash Redis 与标准 ioredis 的兼容性 | Upstash 使用 HTTP 协议，ioredis 使用 TCP | **关键**: 可能需要使用 `@upstash/redis` SDK 替代 ioredis，或确认 Upstash 支持 TCP 连接 |

**最高风险隐藏依赖**: Upstash Redis 的连接协议。如果使用 Upstash REST API (HTTP)，`ioredis` 无法直接使用。需要：
- **选项 A**: 使用 Upstash TCP endpoint (Pro plan 支持)
- **选项 B**: 使用 `@upstash/redis` SDK，但需要适配 `eval` (Lua) 等高级命令
- **选项 C**: 开发环境用本地 Redis (Docker)，生产用 Upstash TCP

**建议**: Sprint 1 容量评估时（P01-S1-T03）必须确认 Upstash 连接方式。

### 1.3 技能要求

| 技能 | 需求程度 | 说明 |
|------|---------|------|
| TypeScript + 泛型 | 高 | 接口定义、DI 集成 |
| Redis 操作 + Lua 脚本 | 高 | Token Budget 的 Lua 原子操作 |
| OpenTelemetry SDK | 中 | SDK 初始化 + 手动 span 注入 |
| Docker Compose | 低 | 标准配置 |
| Fastify DI 模式 | 中 | container.ts 模式已有成熟先例 |

---

## 2. 风险评估 (Risk Assessment)

### HIGH 风险任务

#### R-01: focus_stack 不变性修复 (P01-S2-T07)

| 维度 | 值 |
|------|-----|
| **可能出错** | 遗漏调用点导致部分路径仍在变异 state；dedup 分支的行为变化导致语义识别回归 |
| **概率** | 3/5 |
| **影响** | 4/5 — 会话状态损坏，用户对话上下文丢失 |
| **缓解策略** | 1) `grep -r "state\.focus_stack\." apps/api/src/modules/chat/` 全量扫描所有变异点；2) 单元测试覆盖所有分支（空数组、dedup、正常 push、超限截断） |
| **应急预案** | `git revert` + 退回 void 签名。仅 2 个文件变更，revert 清晰。 |

#### R-02: Redis Token Budget Lua 脚本 (P01-S3-T03)

| 维度 | 值 |
|------|-----|
| **可能出错** | Lua 脚本逻辑错误导致预算不正确（允许超支或误拒）；Upstash 对 `EVAL` 命令的支持限制 |
| **概率** | 3/5 |
| **影响** | 3/5 — 预算超支导致 AI 成本失控，或误拒导致用户体验下降 |
| **缓解策略** | 1) 独立 Lua 脚本单元测试（用 Docker Redis）；2) 渐进式上线：先 shadow mode（记录但不拒绝），再 enforce mode |
| **应急预案** | `FF_REDIS_TOKEN_BUDGET=false` → 退回 DB-based BudgetChecker |

#### R-03: streaming-hsm-bridge SessionStore 集成 (P01-S3-T05)

| 维度 | 值 |
|------|-----|
| **可能出错** | SessionState 序列化/反序列化丢失字段（特别是 `conversation_summary` 中的嵌套对象、`Date` 类型）；首次加载 warm-up 逻辑遗漏 |
| **概率** | 3/5 |
| **影响** | 4/5 — 核心聊天功能异常 |
| **缓解策略** | 1) 编写 SessionState JSON round-trip 测试（serialize → deserialize → deep equal）；2) 使用 `superjson` 或自定义 reviver 处理特殊类型 |
| **应急预案** | `SESSION_STORE_DRIVER=memory` → 全链路退回内存模式 |

### MED 风险任务

#### R-04: RedisSessionStore 实现 (P01-S2-T03)

| 维度 | 值 |
|------|-----|
| **可能出错** | SessionState 中包含 `undefined` 值，JSON.stringify 会丢弃这些字段 |
| **概率** | 2/5 |
| **影响** | 3/5 |
| **缓解策略** | 添加序列化/反序列化白盒测试，覆盖 SessionState 所有可选字段 |
| **应急预案** | 退回 InMemorySessionStore |

#### R-05: AI fallback 限流签名变更 (P01-S2-T08)

| 维度 | 值 |
|------|-----|
| **可能出错** | `confirmIntentWithAI` 签名变更遗漏调用点 |
| **概率** | 2/5 |
| **影响** | 3/5 — 编译错误，TypeScript 会捕获 |
| **缓解策略** | TypeScript 强类型保证；`pnpm typecheck` 全量检查 |
| **应急预案** | `git revert` |

#### R-06: OTel SDK 版本兼容 (P01-S3-T01)

| 维度 | 值 |
|------|-----|
| **可能出错** | `@opentelemetry/sdk-node` 与 `@opentelemetry/auto-instrumentations-node` 版本不兼容；ESM 兼容性问题 |
| **概率** | 2/5 |
| **影响** | 2/5 — 只影响可观测性，不影响核心功能 |
| **缓解策略** | 锁定版本组合；ESM 环境预测试 |
| **应急预案** | `OTEL_ENABLED=false` |

---

## 3. 质量保障评估 (Quality Assurance)

### 3.1 测试覆盖评估

| 组件 | 单元测试 | 集成测试 | E2E 测试 | 评价 |
|------|---------|---------|---------|------|
| InMemorySessionStore | 6 cases | — | — | **充分** |
| RedisSessionStore | 3 cases (mock) | Docker Redis | — | **充分** |
| WriteThroughSessionStore | 4 cases (mock) | — | 场景 3,4 | **充分** |
| RedisTokenBudget | 5 cases | 并发测试 | — | **充分** |
| focus_stack 修复 | 4 cases | — | 场景 8 | **基本充分，但缺少多轮回归** |
| AI fallback 限流 | 2 cases | — | — | **偏少，建议增加 3 个边界用例** |
| OTel 集成 | — | — | 手动验证 | **自动化不足，但可接受（可观测性组件）** |
| container.ts 集成 | — | 隐式覆盖 | — | **缺少独立集成测试，有风险** |

### 3.2 测试覆盖缺口

1. **container.ts 集成测试**: 当前计划没有独立测试 `createContainer()` 在不同 env 组合下的行为。建议增加:
   - `SESSION_STORE_DRIVER=redis` + `REDIS_URL` 无效 → 降级
   - `SESSION_STORE_DRIVER=redis` + 无 `REDIS_URL` → InMemory
   - `SESSION_STORE_DRIVER=memory` → InMemory

2. **SessionState JSON round-trip 测试**: 未明确包含在计划中。强烈建议在 P01-S4-T01 中增加此项。

3. **多轮对话回归测试**: P01-S4-T03 只有 8 个用例，对于 200+ intent 的 HSM 来说偏少。建议：
   - 至少覆盖 top 20 高频 intent 的多轮对话场景
   - 重点覆盖涉及 focus_stack 的 intent（analyze-stock, comparison, sector-analysis）

### 3.3 监控策略评估

| 维度 | 评价 |
|------|------|
| 告警规则定义 | **充分** — 覆盖 latency、error rate、连接状态 |
| 告警通知渠道 | **不足** — 计划未指定通知渠道（Slack/Email/PagerDuty） |
| Dashboard | **缺失** — 未定义 Grafana dashboard 模板 |
| 日志关联 | **不足** — 未明确 trace_id 与日志的关联策略 |

**建议**: 在 P01-S4-T06 中增加：
- Grafana dashboard JSON 模板（至少包含 SSE latency、Redis latency、error rate 三个面板）
- 结构化日志中自动注入 trace_id（Fastify pino + OTel context propagation）

---

## 4. 架构一致性评估 (Architecture Consistency)

### 4.1 CLAUDE.md 遵循度

| 规范 | 遵循情况 | 说明 |
|------|---------|------|
| Interface-First Pattern | **完全遵循** | ISessionStore → InMemory → Redis → container.ts 选择 |
| container.ts DI 模式 | **完全遵循** | 使用 dynamic import + try-catch + fallback，与 aiRateLimiter 模式一致 |
| env.ts 新增变量 | **完全遵循** | 有 backward-compatible 默认值 |
| 不创建进程内 Map | **修复现有违规** | P01-S2-T08 消除 ai-intent-fallback.ts 的 Map |
| 使用 safePublish | **不涉及** | P0-1 不新增事件发布 |
| 测试文件位置 | **遵循** | `src/__tests__/*.test.ts` |

### 4.2 ADR 一致性

| ADR | 一致性 | 说明 |
|-----|--------|------|
| ADR-001 (部署拓扑) | **需注意** | Docker Compose 仅用于开发环境。生产使用 Upstash 托管 Redis，符合 Cloudflare 生态。但 Jaeger 生产部署需改为 Grafana Cloud。 |
| ADR-005 (缓存架构) | **扩展兼容** | 新增 L0 层（Redis 在线状态），不替代 L1/L2。ADR-010 已记录决策。 |
| ADR-007 (流式架构) | **兼容** | P0-1 不改变 SSE 协议，仅替换底层状态存储。 |
| ADR-008 (AI 预算) | **增强** | Redis Token Budget 解决 OQ-08-03 并发竞争问题。 |

### 4.3 模式偏差

| 偏差点 | 严重度 | 说明 |
|--------|--------|------|
| `RedisSessionStore` 放在 `packages/domain/` | 低 | 现有 Redis 实现分散：`RedisRateLimiter` 在 `apps/api/src/utils/`，`RedisEventBus` 在 `packages/domain/`。P0-1 按 domain 层放置，与 EventBus 一致。 |
| `migrateState` 未移到 domain 层 | 低 | 选项 B（调用方负责迁移），短期可接受。P0-2 应将迁移逻辑下沉。 |
| OTel telemetry.ts 存在两个位置 | 中 | 新建 `packages/config/src/telemetry.ts` + 修改现有 `apps/api/src/utils/telemetry.ts`。需明确职责边界：config 层提供 SDK 初始化，api 层提供 Telemetry 接口包装。 |

---

## 5. 成本效益评估 (Cost-Benefit)

### 5.1 开发成本

| 项目 | 值 |
|------|-----|
| 总工时 | 59.5h |
| 开发者日费率 (假设) | ~$600/天 (8h) |
| 总开发成本 | ~$4,500 |

### 5.2 运行时节省

| 指标 | 当前 (DB) | P0-1 后 (Redis) | 节省 |
|------|---------|---------------|------|
| Session 读写延迟 | ~20ms/op | ~3ms/op | 17ms/op |
| 每条消息总延迟节省 | — | — | ~34ms (1 read + 1 write) |
| 100 用户日消息量 | ~500 msg/天 | ~500 msg/天 | — |
| 日总延迟节省 | — | — | ~17s/天 |
| Token Budget 并发安全 | 不安全 | 原子操作 | 消除预算超支风险 |

### 5.3 运营成本

| 项目 | 月成本 |
|------|-------|
| Upstash Redis (Pro) | ~$10 |
| Grafana Cloud (Free) | $0 |
| Docker 本地开发 | $0 |
| **月运营追加** | **~$10** |

### 5.4 投资回报

| 指标 | 值 |
|------|-----|
| 一次性开发投入 | ~$4,500 |
| 月运营成本 | ~$10 |
| 年运营成本 | ~$120 |
| **直接 ROI** | **延迟改善有限（34ms/msg），但价值在于:** |

**P0-1 的真正价值不在于直接 ROI，而在于**:
1. **可观测性**: OTel traces 使得 HSM 调试时间从 "靠 console.log 猜" → "Jaeger 精确定位"，预估节省 2-4h/周调试时间
2. **架构健康度**: focus_stack 不变性修复消除 "定时炸弹"（Redis 存储后立即暴露）
3. **P0-2 前提**: ISessionStore 接口是 SessionService 拆分的必要前提。不做 P0-1，P0-2 无法启动
4. **并发安全**: Redis Token Budget 消除预算超支风险（100 用户规模下风险较低，但 1000 用户时成为硬性需求）

### 5.5 规模化 ROI

| 用户规模 | 月运营成本 | 可观测性价值 (h/月) | 架构价值 | 综合评估 |
|---------|-----------|------------------|---------|---------|
| < 100 | $10 | 8-16h 节省 | P0-2 前提 | **值得投入** |
| 100-500 | $10-20 | 16-32h 节省 | 必须 | **强烈推荐** |
| 500-1000 | $20-30 | 关键 | 不可或缺 | **必须** |

---

## 6. 改进建议 (Recommendations)

### Top 5 改进建议

#### 建议 1: Sprint 1 增加 Upstash Redis 连接验证 (CRITICAL)

**问题**: 计划假设 `ioredis` 可直连 Upstash Redis，但 Upstash Free/Pro 的 TCP 支持取决于 plan。

**改进**: 在 P01-S1-T03（容量评估）中增加子任务：
- 创建 Upstash 账户
- 用 `ioredis` 建立 TCP 连接测试
- 运行 `EVAL` (Lua) 命令验证
- 如果 TCP 不可用，提前准备 `@upstash/redis` 适配器

**优先级**: P0 — 不做此验证可能导致 Sprint 2-3 全部返工。

#### 建议 2: 增加 SessionState JSON Round-Trip 测试 (HIGH)

**问题**: SessionState 包含复杂嵌套类型（`conversation_summary`, `state_trail`, `interrupt_stack`），JSON 序列化可能丢失 `undefined` 值或改变类型。

**改进**: 在 P01-S4-T01 中增加专项测试:
```typescript
test('SessionState survives JSON round-trip', () => {
  const state = createFullSessionState(); // 所有字段都有值
  const serialized = JSON.stringify(state);
  const deserialized = JSON.parse(serialized);
  expect(deserialized).toEqual(state);
});
```

#### 建议 3: 将 P01-S3-T05 (bridge 集成) 拆分为两步 (HIGH)

**问题**: P01-S3-T05 是单个 4h 任务，但同时涉及：读路径改造、写路径改造、warm-up 逻辑、bridge 参数注入。风险集中。

**改进**: 拆为:
- P01-S3-T05a (2h): 仅改造读路径 — `sessionStore.get()` 替代 DB 查询，写路径不变
- P01-S3-T05b (2h): 改造写路径 — `sessionStore.set()` 替代 DB 更新，增加 warm-up

好处: T05a 完成后可单独验证读路径正确性，降低全量集成风险。

#### 建议 4: OTel 安装提前到 Sprint 2 (MED)

**问题**: OTel SDK 安装 (P01-S3-T01) 在 Sprint 3 才开始，但 Sprint 2 的 Redis 集成调试也会受益于 tracing。

**改进**: 将 OTel SDK 安装（不含手动 span 注入）提前到 Sprint 2 第一天。Sprint 2 的 Redis 调试可立即使用自动 instrumentation（HTTP/Redis 自动追踪）。

#### 建议 5: 增加渐进式上线策略 (MED)

**问题**: 计划中 Feature Flag 是 binary (on/off)，缺少灰度上线能力。

**改进**: 为 SessionStore 增加百分比灰度：
```typescript
// container.ts 中增加 canary 逻辑
const useRedis = env.SESSION_STORE_DRIVER === 'redis'
  && env.REDIS_URL
  && (env.SESSION_STORE_CANARY_PCT === 100 || Math.random() * 100 < env.SESSION_STORE_CANARY_PCT);
```

但考虑到 < 100 用户规模，灰度的收益有限。可作为 P0-2 实施。

### 任务重排序建议

| 变更 | 理由 |
|------|------|
| P01-S2-T06 (env.ts) 提前到 T01 之后 | env.ts 变更是后续所有任务的隐式依赖 |
| P01-S3-T01 (OTel SDK) 提前到 Sprint 2 Day 1 | 调试价值前置 |
| P01-S3-T04 (Docker Compose) 提前到 Sprint 1 | 开发环境应在最早期准备好 |
| P01-S4-T06 (告警规则) 可延后到 P0-1.1 | 非核心功能，减轻 Sprint 4 压力 |

### 可并行化任务

| 并行组 | 任务 | 说明 |
|--------|------|------|
| 组 A | P01-S2-T07 + P01-S2-T08 | focus_stack 修复与 AI fallback 修改完全独立 |
| 组 B | P01-S2-T02 + P01-S2-T03 | InMemory 和 Redis 实现互不依赖 |
| 组 C | P01-S3-T02 + P01-S3-T03 + P01-S3-T04 | Span 注入、Token Budget、Docker Compose 三者独立 |
| 组 D | P01-S4-T01 + P01-S4-T02 + P01-S4-T03 | 三组测试可并行编写 |

### 需要预先缓解的风险

| 风险 | 缓解时机 | 缓解方式 |
|------|---------|---------|
| Upstash Redis TCP 兼容性 | **Sprint 1 Day 1** | 创建账户 + 连接测试 |
| SessionState JSON round-trip | **Sprint 2 Day 1** | 编写序列化测试（在 SessionStore 实现之前） |
| OTel ESM 兼容性 | **Sprint 1 Day 5** | 在空项目中验证 `@opentelemetry/sdk-node` + ESM |
| `conversationRepo.updateSessionState` 方法存在性 | **Sprint 1 Day 3** | grep 确认 ConversationRepository 接口 |

---

## 总结

P0-1 实施计划在战略上正确，技术方案合理，遵循现有架构规范。主要风险集中在：

1. **Upstash Redis 连接兼容性**（概率中、影响高）— 必须在 Sprint 1 验证
2. **SessionState 序列化完整性**（概率中、影响高）— 需要专项 round-trip 测试
3. **focus_stack 不变性修复回归**（概率中、影响高）— 需要充分的 HSM 回归测试

建议的关键调整：
- Docker Compose + OTel SDK 安装提前到 Sprint 1-2
- bridge 集成拆为读/写两步
- 增加 SessionState JSON round-trip 测试
- Sprint 1 必须完成 Upstash 连接验证

按照以上调整后的计划执行，P0-1 可在 4 周内按时交付，为 P0-2 的服务拆分打下坚实基础。
