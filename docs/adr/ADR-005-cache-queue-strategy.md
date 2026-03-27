# ADR-005: Caching, Queue & Async Job Strategy

| 字段     | 值                              |
| -------- | ------------------------------- |
| 状态     | Proposed                        |
| 日期     | 2026-03-12                      |
| 决策人   | Tech Lead                       |
| 关联     | ADR-001, ADR-004, CC-04 §7, QAR G-01-02/G-09-02 |

> **实现规格**: TECH_SPEC_v3.md §12-13（EventBus DI 注册、两层缓存类、KV 命名空间、Queue 配置）

---

## 1. 背景

ADR-001 将缓存与队列策略标注为"待 ADR 定义"。CC-04 §7 定义了缓存策略的意图但缺少实现细节。当前存在两个核心缺口：

- **G-01-02**：缓存层未定义 — 生产环境需要何种缓存来满足 < 200ms p95？
- **G-09-02**：异步任务队列未定义 — dailyTask 生成、report 定时触发、市场数据刷新如何调度？

### 1.1 缓存需求场景

| 场景 | 数据特征 | 要求 |
|------|----------|------|
| PromptSpec 查询 | 低变更频率, 所有请求需要 | 高命中率, < 5ms |
| 市场快照 | 15min 更新周期 | TTL 缓存, 允许短暂过期 |
| 用户 Profile | 低变更频率 | 短 TTL, 写后失效 |
| Portfolio 汇总 | 中等变更频率 | 写后失效, < 50ms |
| Strategy/Report Version | 不可变 | 永久缓存（version-keyed）|
| 排行榜（社区） | 预计算结果 | 定时刷新, TTL 缓存 |

### 1.2 异步任务需求

| 任务 | 触发方式 | 频率 | 延迟容忍 |
|------|----------|------|----------|
| dailyTask 生成 | 定时（每日凌晨） | 每用户每日 1 次 | 分钟级 |
| market snapshot 刷新 | 定时（交易时段 15min） | 全局 | 秒级 |
| report 定时生成 | 定时（weekly/monthly） | 每用户按周期 | 分钟级 |
| audit 冷归档 | 定时（每月） | 全局 1 次 | 小时级 |
| 排行榜预计算 | 定时（每小时） | 全局 1 次 | 分钟级 |

---

## 2. 决策

### 2.1 缓存层选型

采用 **两层缓存架构**：

| 层级 | 选型 | 适用场景 | 理由 |
|------|------|----------|------|
| L1: 进程内存 | **LRU Map** (lru-cache) | PromptSpec, 配置, 小型热数据 | 零网络开销, 微秒级, 无外部依赖 |
| L2: 边缘 KV | **Cloudflare KV** | 市场快照, 排行榜, 不可变版本缓存 | 全球边缘读取 < 10ms, eventual consistency 可接受 |

**排除方案：**

| 方案 | 排除理由 |
|------|----------|
| Redis (Upstash) | 增加外部依赖和成本；v3 初期 KV 足够 |
| Cloudflare Workers Cache API | 仅在 Workers 环境可用；Containers 环境无法使用 |
| Cloudflare D1 作为缓存 | 写入延迟高，不适合频繁更新场景 |

### 2.2 异步任务选型

采用 **Cloudflare Cron Triggers + Queues** 组合：

| 组件 | 选型 | 职责 |
|------|------|------|
| 定时触发 | **Cloudflare Cron Triggers** | 触发定时任务（daily/weekly/monthly） |
| 任务队列 | **Cloudflare Queues** | 异步任务分发、重试、死信处理 |
| 任务执行 | **Cloudflare Containers (Fastify)** | Queue consumer 在 API 进程中处理 |

**排除方案：**

| 方案 | 排除理由 |
|------|----------|
| BullMQ + Redis | 需要 Redis 依赖；增加运维复杂度 |
| AWS SQS / Lambda | 脱离 Cloudflare 体系；增加 vendor 复杂度 |
| node-cron (进程内) | 不适合分布式环境；进程重启丢失 |
| Temporal / Inngest | 过度设计；v3 任务复杂度不需要 workflow engine |

---

## 3. L1 缓存：进程内存 LRU

### 3.1 实现

```typescript
// packages/cache/src/memory-cache.ts
import { LRUCache } from 'lru-cache';

export interface CacheConfig {
  maxSize: number;       // 最大条目数
  ttlMs: number;         // 默认 TTL (毫秒)
  name: string;          // 缓存命名（监控用）
}

export function createMemoryCache<T>(config: CacheConfig) {
  return new LRUCache<string, T>({
    max: config.maxSize,
    ttl: config.ttlMs,
    updateAgeOnGet: true,
  });
}
```

### 3.2 各模块 L1 配置

| 缓存实例 | maxSize | TTL | 数据 |
|----------|---------|-----|------|
| promptCache | 100 | 10min | PromptSpec (active) |
| configCache | 50 | 5min | 系统配置、feature flags |
| userContextCache | 500 | 30s | UserContext (per-request 热点) |

### 3.3 L1 失效策略

- **TTL 自动过期** — 主要机制
- **写穿（write-through）** — 本模块写操作后主动失效对应 key
- **进程重启清空** — L1 是 volatile cache，可丢失

### 3.4 Feature Flag 机制

Feature flags 通过 `configCache` 管理，支持渐进式功能发布和运行时开关。

**Flag 存储**：数据库 `system_config` 表（M-11 Audit & Ops 管理）→ L1 `configCache`（TTL: 5min）。

```typescript
// packages/infra/src/feature-flags.ts
interface FeatureFlag {
  key: string;                    // e.g. "queue_event_bus", "kv_circuit_breaker"
  enabled: boolean;
  rollout_percentage?: number;    // 0-100，灰度百分比
  conditions?: {
    user_ids?: string[];          // 白名单
    environment?: string[];       // 'production' | 'staging'
  };
}

interface IFeatureFlagService {
  isEnabled(key: string, context?: { user_id?: string }): Promise<boolean>;
  getAllFlags(): Promise<FeatureFlag[]>;
}
```

**预定义 Flags（v3）**：

| Flag Key | 用途 | 默认值 |
|----------|------|--------|
| `queue_event_bus` | EventBus 切换到 Cloudflare Queues（CC-03 §5.1） | false |
| `kv_distributed_state` | 分布式状态切换到 KV（CC-10 §2.6） | false |
| `neon_connection_pooler` | 启用 Neon Connection Pooler（ADR-004 §7.3） | false |
| `community_ml_ranking` | 启用 ML 个性化排序（CC-16） | false |
| `user_memory_rag` | 启用用户记忆 RAG（CC-17） | false |

**评估规则**：`rollout_percentage` 基于 `hash(user_id + flag_key) % 100` 确定用户是否命中，确保同一用户对同一 flag 结果稳定。

---

## 4. L2 缓存：Cloudflare KV

### 4.1 KV Namespace 划分

| Namespace | 用途 | Key 格式 | TTL |
|-----------|------|----------|-----|
| `CACHE_MARKET` | 市场快照缓存 | `snapshot:{date}` | 15min |
| `CACHE_IMMUTABLE` | 不可变版本 | `sv:{id}:{version}` / `rv:{id}:{version}` | 永久 |
| `CACHE_LEADERBOARD` | 排行榜预计算 | `lb:{type}:{page}` | 1h |
| `CACHE_GENERAL` | 通用缓存 | `{module}:{entity}:{id}` | 5min |

### 4.2 Key 命名规范

```
{namespace_prefix}:{entity_type}:{identifier}[:{qualifier}]

示例：
  snapshot:2026-03-12            # 市场快照
  sv:strat_abc123:3              # StrategyVersion #3
  rv:rpt_xyz789:2                # ReportVersion #2
  lb:strategy_roi:1              # 排行榜第 1 页
  portfolio:user_abc:summary     # 用户持仓汇总
```

### 4.3 KV 读写模式

```typescript
// packages/cache/src/kv-cache.ts
export class KVCache {
  constructor(private kv: KVNamespace) {}

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.kv.get(key, 'json');
    return raw as T | null;
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await this.kv.put(key, JSON.stringify(value), {
      expirationTtl: ttlSeconds,
    });
  }

  async invalidate(key: string): Promise<void> {
    await this.kv.delete(key);
  }

  async invalidateByPrefix(prefix: string): Promise<void> {
    const list = await this.kv.list({ prefix });
    await Promise.all(list.keys.map(k => this.kv.delete(k.name)));
  }
}
```

### 4.4 缓存一致性

| 策略 | 适用场景 | 说明 |
|------|----------|------|
| Write-through invalidate | Portfolio, Task, Strategy | 写入 DB 后立即 delete KV key |
| TTL expiry | Market snapshot, 排行榜 | 定时刷新，允许短暂过期 |
| Immutable keying | StrategyVersion, ReportVersion | version-keyed，永不失效 |
| Event-driven invalidate | 跨模块关联数据 | Domain event → 消费者失效相关缓存 |

**eventual consistency 容忍度**：Cloudflare KV 写入到全球传播 ≤ 60s。对 v3 场景可接受 — 用户写入后自己的读取走 write-through（立即一致），其他设备 ≤ 60s 延迟。

---

## 5. 异步任务：Cloudflare Queues

### 5.1 Queue 定义

| Queue Name | 消息类型 | 消费者 | 并发 | 重试 |
|------------|----------|--------|------|------|
| `task-generation` | DailyTask 批量生成 | Task Module | 1 (串行) | 3 次, 指数退避 |
| `report-generation` | 定时报告生成 | Reporting Module | 3 | 2 次, 固定 30s |
| `market-refresh` | 市场数据刷新 | Market Intelligence | 1 | 2 次, 固定 10s |
| `audit-archive` | 审计数据归档 | Audit Module | 1 | 3 次, 指数退避 |
| `notification` | 通知发送 | 待定 (CC-11) | 5 | 2 次, 固定 5s |

### 5.2 消息格式

```typescript
// packages/queue/src/types.ts
interface QueueMessage<T = unknown> {
  id: string;              // UUID v7
  type: string;            // e.g. "daily_task_generate"
  payload: T;
  trace_id: string;        // 链路追踪
  created_at: string;      // ISO 8601
  attempt: number;         // 当前重试次数
}

// 示例：daily task 生成
interface DailyTaskGeneratePayload {
  user_id: string;
  target_date: string;     // YYYY-MM-DD
  strategy_id: string;
}
```

### 5.3 Dead Letter Queue (DLQ)

| 条件 | 处理 |
|------|------|
| 重试次数耗尽 | 消息进入 `dlq-{queue_name}` |
| DLQ 消息 | 记录 AuditEvent (type: system_error) + 告警 |
| DLQ 重处理 | 运维手动触发 requeue 或 discard |

### 5.4 消费者实现模式

```typescript
// api/src/queue-consumers/task-generation.consumer.ts
export async function handleTaskGeneration(
  batch: MessageBatch<DailyTaskGeneratePayload>
) {
  for (const msg of batch.messages) {
    try {
      await withTraceId(msg.body.trace_id, async () => {
        await taskModule.generateDailyTasks(msg.body);
        msg.ack();
      });
    } catch (error) {
      if (msg.body.attempt < 3) {
        msg.retry({ delaySeconds: Math.pow(2, msg.body.attempt) * 10 });
      } else {
        // 进入 DLQ
        msg.ack(); // 从主队列移除
        await dlqQueue.send({ ...msg.body, error: String(error) });
        await auditModule.writeSystemError({
          trace_id: msg.body.trace_id,
          error_code: 'E9010',
          message: `Task generation failed after ${msg.body.attempt} attempts`,
        });
      }
    }
  }
}
```

---

## 6. 定时任务：Cron Triggers

### 6.1 Cron 配置

```toml
# wrangler.toml (Cloudflare Worker for cron triggers)
[triggers]
crons = [
  "0 6 * * *",      # 06:00 UTC daily → dailyTask 生成
  "*/15 9-16 * * 1-5", # 交易时段每15min → 市场快照刷新 (Mon-Fri)
  "0 7 * * 1",      # 07:00 UTC 每周一 → weekly report
  "0 7 1 * *",      # 07:00 UTC 每月1日 → monthly report
  "0 * * * *",      # 每小时 → 排行榜预计算
  "0 2 1 * *",      # 02:00 UTC 每月1日 → audit 归档
]
```

### 6.2 Cron Handler

```typescript
// workers/cron/src/index.ts
export default {
  async scheduled(event: ScheduledEvent, env: Env) {
    const trigger = event.cron;

    switch (trigger) {
      case '0 6 * * *':
        // 为每个活跃用户发送 dailyTask 生成消息
        await dispatchDailyTaskGeneration(env);
        break;
      case '*/15 9-16 * * 1-5':
        await dispatchMarketRefresh(env);
        break;
      // ... 其他 cron 处理
    }
  }
};

async function dispatchDailyTaskGeneration(env: Env) {
  const activeUsers = await getActiveUserIds(env);
  const today = new Date().toISOString().slice(0, 10);

  for (const userId of activeUsers) {
    await env.TASK_GENERATION_QUEUE.send({
      id: crypto.randomUUID(),
      type: 'daily_task_generate',
      payload: { user_id: userId, target_date: today },
      trace_id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      attempt: 0,
    });
  }
}
```

---

## 7. 缓存 + 队列的整合视图

```
┌──────────────────────────────────────────────────────────────┐
│                     Cloudflare Edge                          │
│                                                              │
│  ┌──────────┐    ┌──────────────┐    ┌──────────────────┐   │
│  │ Cron     │    │ Cloudflare   │    │ Cloudflare KV    │   │
│  │ Triggers │    │ Queues       │    │ (L2 Cache)       │   │
│  └────┬─────┘    └──────┬───────┘    └────────┬─────────┘   │
│       │                 │                      │             │
└───────┼─────────────────┼──────────────────────┼─────────────┘
        │                 │                      │
        │     ┌───────────▼──────────────┐       │
        │     │  Cloudflare Containers   │       │
        └────►│  (Fastify API Server)    │◄──────┘
              │                          │
              │  ┌────────────────────┐  │
              │  │ L1 Memory Cache   │  │
              │  │ (LRU Map)         │  │
              │  └────────────────────┘  │
              │                          │
              │  ┌────────────────────┐  │
              │  │ Queue Consumers   │  │
              │  │ (batch processing)│  │
              │  └────────────────────┘  │
              └───────────┬──────────────┘
                          │
                ┌─────────▼──────────┐
                │  Neon PostgreSQL   │
                │  (Source of Truth) │
                └────────────────────┘
```

---

## 8. 本地开发替代

| 生产组件 | 本地替代 | 说明 |
|----------|----------|------|
| Cloudflare KV | **Map** (in-memory) | 测试用 mock KV |
| Cloudflare Queues | **直接函数调用** | 同步执行队列处理函数 |
| Cron Triggers | **手动触发脚本** | `pnpm run cron:daily-tasks` |

```typescript
// packages/cache/src/mock-kv.ts
export class MockKV implements KVNamespace {
  private store = new Map<string, { value: string; expiry?: number }>();
  // ... 实现 get/put/delete/list
}
```

---

## 9. 监控指标

| 指标 | 采集方式 | 告警阈值 |
|------|----------|----------|
| L1 cache hit rate | 进程内计数器 | < 50% (warn) |
| KV read latency p95 | KV Analytics | > 50ms (warn) |
| Queue message age | Queue Analytics | > 5min (warn) |
| Queue DLQ depth | DLQ consumer | > 0 (warn) |
| Cron execution success | Cron callback | failure = alert |

---

## 10. 风险与缓解

| 风险 | 缓解策略 |
|------|----------|
| KV eventual consistency | 写后自读走 write-through；用户自身操作秒级一致 |
| Cloudflare Queues 限制 (Beta) | 备选：在 Fastify 内用 in-process queue 临时替代 |
| Cron 触发但 Consumer 宕机 | Queue 自动重试；DLQ 捕获失败消息 |
| L1 缓存进程间不一致 | 仅缓存 immutable 或低敏感数据；高敏感走 KV |
| KV 存储限额 | 监控用量；TTL 控制自动清理；见 §10 容量评估 |

---

## 10. KV 容量评估

### 10.1 Cloudflare KV 限额

| 限制项 | Free 计划 | Paid 计划 | v3 影响 |
|--------|----------|----------|---------|
| Namespace 数量 | 100 | 100 | v3 使用 4 个（§4.1），安全 |
| 单 Namespace 容量 | 1 GB | 1 GB | 需评估 |
| 单 Key 大小 | 512 bytes | 512 bytes | Key 命名规范（§4.2）均 < 100 bytes |
| 单 Value 大小 | 25 MB | 25 MB | 最大单值为排行榜页 ≈ 50 KB |
| 读取/秒 (per namespace) | 无限 | 无限 | 无瓶颈 |
| 写入/秒 (per namespace) | 1,000 | 1,000 | 见下方评估 |

### 10.2 v3 初期容量预估（≤ 100 用户）

| Namespace | Key 数量估算 | 单 Value 大小 | 总容量估算 | TTL | 写入频率 |
|-----------|-------------|-------------|-----------|-----|----------|
| CACHE_MARKET | ≤ 30 (30天快照) | ≈ 10 KB | ≈ 300 KB | 15min | ≤ 4/hour |
| CACHE_IMMUTABLE | ≤ 2,000 (Versions) | ≈ 5 KB | ≈ 10 MB | 永久 | ≤ 50/day |
| CACHE_LEADERBOARD | ≤ 50 (10类 × 5页) | ≈ 50 KB | ≈ 2.5 MB | 1h | ≤ 10/hour |
| CACHE_GENERAL | ≤ 500 (热点) | ≈ 2 KB | ≈ 1 MB | 5min | ≤ 200/hour |
| **总计** | ≤ 2,580 | — | **≈ 14 MB** | — | ≤ 264/hour |

**结论**：v3 初期 KV 总用量 ≈ 14 MB，远低于 1 GB/namespace 限额。写入频率 ≤ 264/hour，远低于 1,000/s 限制。

### 10.3 增长风险点

| 风险 | 触发条件 | 缓解措施 |
|------|----------|----------|
| CACHE_IMMUTABLE 无限增长 | StrategyVersion/ReportVersion 累积 | 设置 max_versions_cached（如 50/user），LRU 淘汰旧版本 |
| 写入突发 | 大量用户同时触发策略生成 | 写入排队 + 合并；KV 写入失败不影响主流程（降级为 DB 直读） |
| 多实例分布式状态写入 | CC-10 §2.6 组件迁移到 KV | 仅写入状态变更（非每次读取），写入量可控 |
