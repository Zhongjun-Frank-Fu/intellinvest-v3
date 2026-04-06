# CC-10: Error Handling, Retry & Idempotency

> **关联文档**: [Charter §17](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [CC-02 Command Taxonomy](cc-command-taxonomy.md) · [CC-03 Event Taxonomy](cc-event-taxonomy.md) · [M-08 AI Orchestration](../modules/module-ai-orchestration.md) · [M-09 Connector Hub](../modules/module-connector-hub.md) · [M-11 Audit & Ops](../modules/module-audit-ops.md)

> 本文档定义系统级的错误处理策略、重试机制与幂等性保障规范。

---

## 1. 错误分类体系

### 1.1 错误码结构

```
E{category}{module}{sequence}

E  = Error 前缀
{category} = 1-9 (见下表)
{module}   = 0-9 (模块编号)
{sequence} = 0-9 (序号)

示例: E3020 = 业务规则(3) + Portfolio模块(02) + 第0个错误
```

### 1.2 错误分类表

| 类别   | 错误码范围 | 含义           | HTTP 状态码 | 是否可重试 | 用户可见 |
| ------ | ---------- | -------------- | ----------- | ---------- | -------- |
| 认证   | E1xxx      | 认证/授权失败  | 401/403     | 否         | 是       |
| 校验   | E2xxx      | 输入校验失败   | 422         | 否         | 是       |
| 业务   | E3xxx      | 业务规则违反   | 409/422     | 否         | 是       |
| 外部   | E4xxx      | 外部依赖失败   | 502/503     | 是         | 是       |
| AI     | E5xxx      | AI 平台失败    | 500/503     | 是         | 是       |
| 内部   | E9xxx      | 内部系统错误   | 500         | 否         | 模糊提示 |

### 1.3 完整错误码注册表

#### E1xxx — 认证与授权

| 错误码 | 含义                 | HTTP | 处理策略                   |
| ------ | -------------------- | ---- | -------------------------- |
| E1001  | JWT 无效或过期       | 401  | 尝试 refresh token         |
| E1002  | 权限不足             | 403  | 返回所需权限信息           |
| E1003  | 用户已被停用         | 403  | 提示联系管理员             |
| E1004  | Refresh token 过期   | 401  | 重新登录                   |
| E1005  | 账户不存在           | 404  | 提示注册                   |
| E1006  | 密码错误             | 401  | 返回通用错误（不泄露详情） |
| E1007  | Email 已注册         | 409  | 返回 conflict              |
| E1008  | 密码不符合策略       | 422  | 返回密码要求说明           |
| E1009  | Onboarding 状态非法  | 409  | 返回当前状态与合法转换     |
| E1010  | 资源不属于当前用户   | 403  | 返回 forbidden             |
| E1011  | 非资源所有者         | 403  | 返回 forbidden             |
| E1012  | Admin 尝试代审批     | 403  | Human-in-Loop 不可代理     |
| E1013  | 密码重置 token 无效/过期 | 401 | 提示重新请求重置           |
| E1020  | IP 请求频率超限      | 429  | 返回 Retry-After header    |
| E1021  | 用户请求频率超限     | 429  | 返回 Retry-After header    |
| E1022  | 端点请求频率超限     | 429  | 返回 Retry-After header    |

#### E2xxx — 输入校验

| 错误码 | 含义                 | HTTP | 处理策略                   |
| ------ | -------------------- | ---- | -------------------------- |
| E2010  | 必填字段缺失         | 422  | 返回缺失字段列表           |
| E2011  | 字段格式错误         | 422  | 返回字段名 + 期望格式      |
| E2012  | 枚举值不合法         | 422  | 返回合法值列表             |
| E2020  | JSON body 解析失败   | 400  | 返回 parse error           |
| E2050  | AI 输入 schema 不合规| 422  | 返回 schema 校验错误       |

#### E3xxx — 业务规则

| 错误码 | 含义                     | HTTP | 处理策略                   |
| ------ | ------------------------ | ---- | -------------------------- |
| E3001  | Goal 不存在              | 404  | 返回 not found             |
| E3002  | 策略已 archived 不可修改 | 409  | 返回 conflict              |
| E3003  | 同一 goal 已有 active strategy | 409 | 要求先 pause/archive   |
| E3010  | StrategyVersion 不存在   | 404  | 返回 not found             |
| E3011  | 冲突无法自动解决         | 409  | 返回冲突列表               |
| E3012  | 状态转换非法             | 409  | 返回合法状态列表           |
| E3013  | Patch 目标不存在         | 404  | 跳过，返回 partial result  |
| E3020  | Intent 已过期            | 409  | 建议重新提出               |
| E3021  | Policy 失败（预算/合规） | 422  | 返回 violation 详情        |
| E3022  | Policy 失败（高风险）    | 422  | 返回风险警告               |
| E3023  | Broker 同步冲突          | 409  | Broker 为权威              |
| E3040  | 报告数据不足             | 422  | 生成 minimal 报告或跳过    |
| E3050  | 发布目标 StrategyVersion 不存在 | 404 | 返回 not found        |
| E3051  | 重复发布                 | 409  | 提示已发布                 |
| E3052  | 评价自己的策略           | 403  | 返回 forbidden             |
| E3053  | 重复评价                 | 409  | 建议 updateReview          |
| E3054  | 克隆已下架策略           | 410  | 提示策略不可用             |
| E3055  | 发布已归档策略的 StrategyVersion | 409 | 提示策略需先激活         |

#### E4xxx — 外部依赖

| 错误码 | 含义                     | HTTP | 处理策略                   |
| ------ | ------------------------ | ---- | -------------------------- |
| E4010  | Provider 认证失败        | 502  | 通知用户重新授权           |
| E4011  | Provider API 超时        | 504  | 重试                       |
| E4012  | Provider API 限流        | 503  | 指数退避                   |
| E4013  | Provider API 格式变更    | 502  | 告警 + 人工介入            |
| E4014  | OAuth state 无效         | 401  | 重新发起授权               |
| E4015  | 凭证过期                 | 502  | refresh 或通知用户         |
| E4016  | 不支持的 provider        | 422  | 返回支持列表               |
| E4020  | Broker 提交失败          | 502  | 重试 → 标记 failed         |
| E4030  | Market/News 数据源 API 超时 | 504 | failover 到备选数据源（见 [M-06 §11.2](../modules/module-market-intelligence.md)） |
| E4031  | Market/News 数据源 API 限流 | 503 | 指数退避 + 降频            |
| E4032  | 所有数据源不可用         | 503  | 使用 stale 数据（容忍策略见 [M-06 §10.2](../modules/module-market-intelligence.md)） |
| E4033  | 数据格式变更             | 502  | 告警 + 人工介入            |
| E4040  | Portfolio 查询失败       | 502  | 使用缓存                   |
| E4050  | AI Provider 超时         | 504  | 重试 (max 2) → fallback provider |
| E4051  | 所有 AI Provider 不可用  | 503  | 返回 503 + 记录告警        |

#### E5xxx — AI 平台

> **编码约定说明**：E5xxx 存在两种子范围分配方式。
> - **推荐约定** `E5{module}xx`：E53xx = Strategy AI, E58xx = AI Orchestration 平台。后续新增模块 AI 错误码**应使用此约定**。
> - **历史约定** `E50{module}x`：E501x = Task AI, E503x = Market AI, E504x = Reporting AI。已有代码保持不变，无实际冲突。

| 错误码 | 含义                     | HTTP | 处理策略                   |
| ------ | ------------------------ | ---- | -------------------------- |
| E5301  | AI 策略生成失败          | 500  | 重试 → fallback 模板策略   |
| E5302  | AI 策略输出 schema 不合规| 500  | 重试 → fallback 模板策略   |
| E5801  | use_case 未注册          | 404  | 返回可用 use_case 列表     |
| E5802  | Provider 返回非 JSON     | 500  | 尝试修复 → fallback        |
| E5803  | 输出 schema 不合规       | 500  | fallback schema            |
| E5804  | Token 预算超限           | 429  | 建议缩减 context           |
| E5805  | Prompt version 不存在    | 500  | 回退到 latest active       |
| E5806  | Chat streaming 中断（连接断开） | 500 | 保留已传输内容 + 前端重试  |
| E5807  | Chat streaming schema 校验失败 | 200  | 降级显示（valid=false badge） |
| E5810  | Streaming 并发锁冲突（同一用户已有进行中请求） | 429 | 返回 Retry-After + 前端提示等待 |
| E5804  | Token 预算超限（用户日/月配额耗尽） | 429 | 返回剩余配额 + 下次重置时间；降级关闭非核心 AI 功能 |
| E5010  | AI Tactic 生成失败       | 500  | 重试 → 规则 fallback       |
| E5011  | AI Task 生成失败         | 500  | 重试 → 规则 fallback       |
| E5030  | AI 情绪分析失败          | 500  | 跳过本次                   |
| E5031  | AI 市场解读失败          | 500  | 返回 raw snapshot          |
| E5040  | AI 报告生成失败          | 500  | 重试 → 模板报告            |
| E5041  | AI 输出不合规            | 500  | 修复 → 模板报告            |

#### E9xxx — 内部错误

| 错误码 | 含义                     | HTTP | 处理策略                   |
| ------ | ------------------------ | ---- | -------------------------- |
| E9001  | 审计事件写入失败         | 500  | 重试 → fallback 日志       |
| E9002  | 存储空间不足             | 500  | 紧急告警                   |
| E9003  | 指标采集超时             | 500  | 跳过本次                   |
| E9004  | 告警渠道不可达           | 500  | fallback 渠道              |
| E9005  | 查询结果集过大           | 422  | 强制分页                   |
| E9041  | 报告生成任务卡住超时     | 500  | 超时终止 + 标记 failed + 告警 |

---

## 2. 重试机制

> **SSOT 声明（MOD-105）**：本节是系统全局重试策略的**唯一权威来源**。[CC-04 §2.2](cc-sync-protocols.md) 定义外部 API 的超时参数，但重试次数、退避算法、重试条件判断以本节为准。两者协同关系：CC-04 管超时，CC-10 管重试。

### 2.1 重试策略矩阵

| 场景                   | 最大重试 | 退避策略       | 初始间隔 | 最大间隔 | 超时     |
| ---------------------- | -------- | -------------- | -------- | -------- | -------- |
| LLM API 调用           | 2        | 固定间隔       | 2s       | 2s       | 30s/次   |
| Broker API 调用        | 3        | 指数退避       | 1s       | 8s       | 10s/次   |
| Market Data API        | 2        | 指数退避       | 1s       | 4s       | 5s/次    |
| News API               | 1        | 无             | -        | -        | 5s/次    |
| 审计事件写入           | 3        | 固定间隔       | 100ms    | 100ms    | 1s/次    |
| 数据库写入             | 2        | 固定间隔       | 50ms     | 50ms     | 500ms/次 |

### 2.2 指数退避算法

```typescript
function calculateDelay(attempt: number, baseDelay: number, maxDelay: number): number {
  const delay = baseDelay * Math.pow(2, attempt);
  const jitter = delay * 0.1 * Math.random();  // 10% jitter
  return Math.min(delay + jitter, maxDelay);
}

// 示例: baseDelay=1s, maxDelay=8s
// attempt 0: ~1.0s
// attempt 1: ~2.0s
// attempt 2: ~4.0s
// attempt 3: ~8.0s (capped)
```

### 2.3 重试条件判断

```typescript
function shouldRetry(error: AppError, attempt: number, maxRetries: number): boolean {
  if (attempt >= maxRetries) return false;

  // 不重试的错误类型
  if (error.code.startsWith('E1')) return false;  // 认证
  if (error.code.startsWith('E2')) return false;  // 校验
  if (error.code.startsWith('E3')) return false;  // 业务
  if (error.code.startsWith('E9')) return false;  // 内部 (除 E9001)

  // 可重试的错误类型
  if (error.code.startsWith('E4')) return true;   // 外部依赖
  if (error.code.startsWith('E5')) return true;   // AI 平台

  // 特殊处理
  if (error.code === 'E9001') return true;        // 审计写入失败可重试

  return false;
}
```

### 2.4 Circuit Breaker

```
对外部 API 使用断路器模式：

State Machine:
    closed ──(failure rate > 50%)──> open
    open ──(timeout 30s)──> half-open
    half-open ──(success)──> closed
    half-open ──(failure)──> open

配置:
    ├─ 窗口大小: 10 次请求
    ├─ 失败阈值: 50%
    ├─ 开启持续时间: 30s
    └─ 半开状态允许请求: 1 次
```

### 2.5 Circuit Breaker 粒度定义

断路器按 **Provider × Endpoint** 粒度独立运行，而非全局或按用户。

| 粒度维度 | 说明 | 示例 |
|----------|------|------|
| **Provider** | 每个外部服务提供商独立 | Anthropic, OpenAI, Alpaca, Alpha Vantage 各自独立 |
| **Endpoint** | 同一 Provider 的不同 API 端点独立 | Anthropic `/messages` vs `/messages/stream` 独立 |
| **不按用户** | 断路器是系统级保护，不区分用户 | 一个用户的失败会影响其他用户对同一端点的请求 |

```
Circuit Breaker 实例命名: cb:{provider}:{endpoint}

示例:
    cb:anthropic:messages          — Anthropic 同步调用
    cb:anthropic:messages-stream   — Anthropic 流式调用
    cb:openai:chat-completions     — OpenAI 同步调用
    cb:alpaca:orders               — Alpaca 下单
    cb:alpaca:positions            — Alpaca 持仓查询
    cb:alphavantage:quote          — Alpha Vantage 行情
    cb:alphavantage:news           — Alpha Vantage 新闻
```

**与 Fallback 的协作**：
- 当 `cb:anthropic:messages` 状态为 `open` 时，AI Orchestrator 直接跳过 Anthropic，使用 fallback provider（OpenAI）
- 当所有同类 Provider 的断路器均为 `open` 时，返回 E4051（所有 AI Provider 不可用）
- 断路器状态变更写入 AuditEvent（`ops.circuit_breaker.opened` / `ops.circuit_breaker.closed`）

**不采用的粒度方案**：
- **全局单一断路器**：否决。一个 Provider 故障不应影响其他 Provider
- **Per-User 断路器**：否决。单用户请求量不足以形成统计窗口（10 次请求），且断路器保护的是外部服务而非用户
- **Per-Use-Case 断路器**：否决。同一 Provider endpoint 的健康状态与 use_case 无关

### 2.6 分布式状态同步策略

v3 初期为单实例部署，以下有状态组件使用进程内存。当水平扩缩至多实例时，需将状态外置。本节定义各组件的分布式迁移路径。

| 有状态组件 | v3 单实例实现 | 多实例迁移方案 | 迁移触发条件 |
|-----------|-------------|---------------|-------------|
| Circuit Breaker 状态 | 进程内 Map（window/count/state） | Cloudflare KV（key: `cb:{provider}:{endpoint}`，value: JSON state） | 实例数 > 1 |
| Streaming Lock（ADR-007） | 进程内 Map（user_id → lock） | Cloudflare KV（key: `slock:{user_id}`，TTL: 120s） | 实例数 > 1 |
| Idempotency Key Store | 进程内 Map（key → result，TTL: 24h） | Cloudflare KV（key: `idem:{key}`，TTL: 24h） | 实例数 > 1 |
| L1 Cache（ADR-005 §3） | LRU Map | 保持 per-instance L1 + KV L2 协同（见 ADR-005 §4） | 无需迁移 |
| Token Budget 计数器（ADR-008） | 进程内 counter | Cloudflare KV 原子计数（key: `tb:{user_id}:{period}`） | 实例数 > 1 |

**迁移接口抽象**：

```typescript
// packages/infra/src/distributed-state.ts
interface DistributedState {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  delete(key: string): Promise<void>;
  // 原子操作（用于 counter）
  increment(key: string, delta?: number): Promise<number>;
}

// v3 实现：InMemoryState（单实例）
// 多实例实现：KVState（Cloudflare KV）
```

**迁移规则**：
- 迁移由 ALLOC-01 §4 定义的扩缩触发条件驱动
- 所有有状态组件必须通过 `DistributedState` 接口访问，以实现零代码改动切换
- L1 Cache 无需迁移——多实例下 per-instance L1 + 全局 L2 KV 的架构已在 ADR-005 中定义
- Circuit Breaker 的 KV 迁移需接受 ≤ 60s eventual consistency（在断路器 30s cooldown 周期内可接受）

#### 2.6.1 KV Key 命名空间规范（MOD-107）

所有分布式有状态组件**必须**使用以下前缀规范，防止 key 碰撞：

| 组件 | Key 前缀 | 格式 | TTL |
|------|---------|------|-----|
| Circuit Breaker | `cb:` | `cb:{provider}:{endpoint}` | 无（状态持久） |
| Idempotency Key | `idem:` | `idem:{idempotency_key}` | 24h |
| Streaming Lock | `slock:` | `slock:{user_id}` | 120s |
| Token Budget | `tb:` | `tb:{user_id}:{yyyymmdd}` | 24h（当日有效） |
| Rate Limit | `rl:` | `rl:{dimension}:{identifier}:{window}` | 窗口时长 |
| L2 Cache | `cache:` | `cache:{module}:{entity}:{id}` | 见 ADR-005 §3 |

**规则**：
- 所有 key 均为 UTF-8 ASCII 小写，分隔符统一使用 `:`
- 新增有状态组件**必须**在此表注册前缀，禁止使用未注册前缀
- KV namespace 按环境隔离（prod / staging 独立 namespace）

---

## 3. 幂等性规范

> **SSOT 声明（MOD-101）**：本节是系统全局幂等性规则的**唯一权威来源**。其他文档（CC-02 命令语义、CC-09 社区流程等）中的幂等性描述**必须**引用本节，不得独立定义幂等策略。新增命令的幂等性规则统一在本节 §3.1 注册。

### 3.1 幂等性分类

| 命令类型   | 幂等性机制                         | key 来源               |
| ---------- | ---------------------------------- | ---------------------- |
| Query      | 天然幂等（只读）                   | -                      |
| Generate   | 新版本幂等（重复生成 = 新版本）    | -                      |
| Update     | 乐观锁 (expected_version)          | entity version         |
| Approve    | 状态检查幂等（已 approve 则 no-op）| intent status          |
| Execute    | idempotency_key 去重               | 客户端生成 UUID        |
| Sync       | last_sync_at 增量同步              | 时间戳                 |
| Notify     | message_id 去重（可选）            | 系统生成               |

#### 3.1.1 Community 命令幂等性补充

| 命令                | 幂等性机制                         | key / 约束                                    | 重试安全性     |
| ------------------- | ---------------------------------- | ---------------------------------------------- | -------------- |
| publishStrategy     | 业务去重 (E3051) + 请求级 idempotency_key | `idempotency_key` (客户端 UUID) + DB unique(strategy_version_id, status=published) | 安全：重复请求返回已有 PublishedStrategy |
| unpublishStrategy   | 状态检查幂等（已 removed 则 no-op）| published_strategy_id + status 检查            | 安全：多次下架无副作用 |
| reviewStrategy      | DB unique 约束 (user_id + published_strategy_id) | E3053 重复评价 → 建议 updateReview | 安全：unique constraint 阻止重复写入 |
| updateReview        | 乐观锁 (expected_version)          | review.version                                 | 安全：版本冲突返回 409 |
| deleteReview        | 状态检查幂等（已删除则 no-op）     | review_id + soft delete 检查                   | 安全：多次删除无副作用 |
| cloneStrategy       | idempotency_key 去重               | `idempotency_key` (客户端 UUID)，跨模块事务需补偿（见 [CC-09 §5.2](cc-community-publication-flow.md)） | 安全：去重返回已有 CloneRecord |
| reportStrategy      | 业务去重 (user_id + published_strategy_id) | DB unique(reporter_id, published_strategy_id)  | 安全：重复举报返回已有记录 |

### 3.2 idempotency_key 规范

```typescript
// 客户端生成
const idempotencyKey = crypto.randomUUID();  // UUID v4 或 v7

// 服务端处理
async function executeWithIdempotency(key: string, action: () => Promise<Result>): Promise<Result> {
  // 1. 检查 key 是否已存在
  const existing = await store.get(key);
  if (existing) {
    return existing.result;  // 返回已有结果，不重复执行
  }

  // 2. 执行动作
  const result = await action();

  // 3. 存储结果（带 TTL）
  await store.set(key, { result, created_at: new Date() }, { ttl: '24h' });

  return result;
}
```

### 3.3 乐观锁实现

```typescript
// 更新时携带版本号
async function updateWithOptimisticLock(
  entityId: string,
  expectedVersion: number,
  updates: Partial<Entity>
): Promise<Entity> {
  const result = await db.update(table)
    .set({ ...updates, version: expectedVersion + 1 })
    .where(
      and(
        eq(table.id, entityId),
        eq(table.version, expectedVersion)
      )
    );

  if (result.rowCount === 0) {
    throw new AppError({
      code: 'E3012',
      message: 'Version conflict. Please refresh and retry.',
      httpStatus: 409
    });
  }

  return result;
}
```

### 3.4 幂等性 + 事件发出

```
问题：幂等操作成功后发出事件，重试时是否重复发出？

规则：
    ├─ idempotency_key 命中 → 不发出事件（已发出过）
    ├─ 乐观锁冲突 → 不发出事件（操作未执行）
    └─ 正常执行 → 发出事件

    事件消费方必须自行幂等处理（以防事件重复到达）
```

---

## 4. 错误响应规范

### 4.1 标准错误格式

```typescript
interface AppError {
  code: string;              // e.g. "E3020"
  message: string;           // 人类可读错误信息
  httpStatus: number;        // HTTP status code
  details?: {
    field?: string;          // 字段名（校验错误）
    expected?: string;       // 期望值
    actual?: string;         // 实际值
    allowed_values?: string[];  // 合法值列表
    violations?: PolicyViolation[];  // policy 违反详情
  };
  retryable: boolean;        // 是否可重试
  trace_id: string;          // 链路追踪
}
```

### 4.2 金融数据脱敏规则

错误响应的 `details` 字段**必须**对敏感金融数据进行脱敏，防止在日志、前端控制台或第三方监控中泄露用户真实财务数据。

| 字段类型 | 脱敏规则 | 示例（原始 → 脱敏） |
|----------|---------|---------------------|
| 金额（amount / balance） | 保留量级，模糊精确值 | `$4,523.50` → `$4,5XX.XX` |
| 价格（price / cost） | 仅在错误消息中保留整数部分 | `$182.35` → `$182.XX` |
| 账户标识 | 仅保留后 4 位 | `ACCT-9876543210` → `***3210` |
| 数量（quantity / shares） | 保留量级 | `150 shares` → `1XX shares` |
| 收益率 / 百分比 | 可原样显示（非 PII） | `12.5%` → `12.5%`（不脱敏） |

**实现方式**：

```typescript
// packages/domain/src/error/sanitize-financial.ts
function sanitizeFinancialDetails(details: ErrorDetails): ErrorDetails {
  const sanitized = { ...details };

  // 金额脱敏：保留前两位有效数字
  if (sanitized.violations) {
    sanitized.violations = sanitized.violations.map(v => ({
      ...v,
      message: v.message.replace(
        /\$[\d,]+\.\d{2}/g,
        (match) => maskAmount(match)
      ),
    }));
  }

  // 移除不应出现在错误响应中的字段
  delete sanitized.account_number;
  delete sanitized.routing_number;
  delete sanitized.full_balance;

  return sanitized;
}

function maskAmount(amount: string): string {
  const num = parseFloat(amount.replace(/[$,]/g, ''));
  const magnitude = Math.pow(10, Math.floor(Math.log10(num)));
  const leading = Math.floor(num / magnitude) * magnitude;
  return `$${leading.toLocaleString()}+`;
}
```

**适用范围**：
- 所有 E3xxx（业务规则）错误的 `details.violations[].message`
- 所有 E4xxx（外部依赖）错误涉及金额的 `details`
- 日志中的金融数据同样适用此规则（与 [CC-04 §9.5](cc-sync-protocols.md) 日志脱敏协同）

### 4.3 API 错误响应示例

```jsonc
// 422 — 业务规则违反 (Policy check failed)
{
  "success": false,
  "error": {
    "code": "E3021",
    "message": "Insufficient funds for this order",
    "details": {
      "violations": [
        {
          "policy_type": "budget",
          "message": "Available balance $1,000+ is less than order total $4,000+",
          "severity": "block"
        }
      ]
    }
  },
  "meta": {
    "trace_id": "019538a4-7e5c-7000-8000-abcdef123456",
    "timestamp": "2026-03-11T10:30:00Z"
  }
}

// 409 — Intent 已过期
{
  "success": false,
  "error": {
    "code": "E3020",
    "message": "Execution intent has expired. Please create a new one.",
    "details": {
      "intent_id": "019538a4-...",
      "expired_at": "2026-03-10T10:30:00Z"
    }
  },
  "meta": {
    "trace_id": "019538a4-...",
    "timestamp": "2026-03-11T10:30:00Z"
  }
}
```

### 4.4 前端错误处理指南

| HTTP 状态码 | 前端处理                           |
| ----------- | ---------------------------------- |
| 400         | 显示通用错误                       |
| 401         | 尝试 refresh token → 失败则跳转登录 |
| 403         | 显示权限不足提示                   |
| 404         | 显示 "未找到" 页面或提示           |
| 409         | 显示冲突详情 + 建议操作            |
| 422         | 显示字段级错误 / 业务规则提示      |
| 429         | 显示 "请稍后重试"                  |
| 500         | 显示通用错误 + 上报                |
| 502/503     | 显示 "服务暂时不可用" + 自动重试   |

---

## 5. Fallback 与降级策略

### 5.1 Fallback 链总览

| 场景                 | Primary           | Fallback 1          | Fallback 2            | 最终降级             |
| -------------------- | ----------------- | ------------------- | --------------------- | -------------------- |
| AI 策略生成          | Claude Sonnet     | GPT-4o              | -                     | 返回错误，用户重试   |
| AI 报告生成          | Claude Sonnet     | GPT-4o              | Rule-based 模板报告   | 返回 minimal 报告    |
| AI 市场解读          | Claude Sonnet     | GPT-4o              | -                     | Raw snapshot 无解读  |
| Market Data          | Alpha Vantage     | Yahoo Finance       | -                     | 使用 stale 数据      |
| Broker API           | Alpaca            | -                   | -                     | 标记 failed          |
| 审计写入             | Database          | 本地文件日志        | -                     | 丢弃（但记录告警）   |

### 5.2 降级标记

当系统处于降级状态时，应在响应中标记：

```typescript
interface DegradedResponse<T> {
  data: T;
  degraded: true;
  degraded_components: string[];  // ["ai_orchestration", "market_data"]
  degraded_since: string;         // ISO8601
}
```

---

## 6. 监控与告警

### 6.1 关键指标

| 指标                     | 告警阈值              | 告警级别 |
| ------------------------ | --------------------- | -------- |
| API 错误率               | > 5% (5min 窗口)     | Warning  |
| API 错误率               | > 15% (5min 窗口)    | Critical |
| API P95 延迟             | > 2s                  | Warning  |
| AI 调用失败率            | > 10%                 | Warning  |
| 外部 API 不可用          | 任何一个              | Warning  |
| 所有外部 API 不可用      | 全部                  | Critical |
| 审计写入失败             | 任何一次              | Warning  |
| Circuit breaker 打开     | 任何一个              | Warning  |

### 6.2 错误追踪

```
每个错误必须携带：
    ├─ trace_id: 链路追踪
    ├─ error_code: 错误码
    ├─ module: 来源模块
    ├─ timestamp: 发生时间
    ├─ stack_trace: 堆栈（仅 E9xxx）
    └─ context: 上下文信息（脱敏）

所有 E4xxx / E5xxx / E9xxx 错误写入 AuditEvent
所有 Critical 告警发送通知（Email / Slack）
```

---

## 7. 分布式 Saga 与跨模块补偿

### 7.1 适用场景

当操作跨越多个模块且需要保证最终一致性时，使用 Saga 模式替代分布式事务：

| 场景 | 涉及模块 | Saga 步骤 |
|------|---------|----------|
| 策略克隆（社区 → 个人） | Community → Strategy | 1. 创建 CloneRecord 2. 复制 StrategyVersion → 失败补偿：删除 CloneRecord |
| 交易执行 | Portfolio → Connector Hub | 1. 创建 ExecutionIntent 2. 提交订单 → 失败补偿：标记 Intent=failed |
| AI 策略生成 | Strategy → AI Orch → Strategy | 1. 创建 AIRun 2. 调用 LLM 3. 写入 StrategyVersion → 失败补偿：标记 AIRun=failed |

### 7.2 Saga 编排规则

```
Saga 编排方式：编排式（Orchestration）——由发起模块协调全流程

规则：
    ├─ 每个 Saga 步骤必须是幂等的
    ├─ 每个步骤记录 AuditEvent（含 saga_id + step_index）
    ├─ 补偿操作必须是幂等的（可安全重试）
    ├─ Saga 超时 = 所有步骤 timeout 之和 × 2
    ├─ 超时后自动触发补偿链（从最后完成的步骤逆序回滚）
    └─ 补偿失败 → 标记 saga_status=compensation_failed → 告警 → 人工介入
```

### 7.3 事件顺序保证

| 保证级别 | 适用场景 | 机制 |
|----------|---------|------|
| 无顺序保证 | 大部分事件消费 | 消费方自行幂等处理 |
| 因果顺序 | 同一实体的状态变迁 | 事件携带 `entity_version`，消费方按 version 排序处理 |
| 严格顺序 | Saga 步骤 | 编排器串行执行，每步等待前步完成 |

---

## 8. RFC 7807 Problem Details 兼容性指引

### 8.1 背景

v3 内部使用 `{ success, error: { code, message, details }, meta }` 格式（§4.1）。当需要与外部系统集成或暴露公开 API（M5+）时，应提供 RFC 7807 兼容的错误格式。

### 8.2 映射规则

| v3 AppError 字段 | RFC 7807 字段 | 转换规则 |
|------------------|--------------|---------|
| `error.code` | `type` | `https://api.intellinvest.dev/errors/{code}`（如 `https://api.intellinvest.dev/errors/E3020`） |
| `error.message` | `title` | 直接映射（简短人类可读） |
| `error.details` | `detail` | JSON.stringify(details) 或人类可读描述 |
| `httpStatus` | `status` | 直接映射（HTTP 状态码） |
| `meta.trace_id` | `instance` | 格式 `urn:trace:{trace_id}` |
| `error.details.field` | `errors[]`（扩展） | 字段级校验错误数组 |

### 8.3 RFC 7807 响应示例

```json
{
  "type": "https://api.intellinvest.dev/errors/E3021",
  "title": "Insufficient funds for this order",
  "status": 422,
  "detail": "Available balance $1,200.00 is less than order total $4,523.50",
  "instance": "urn:trace:019538a4-7e5c-7000-8000-abcdef123456"
}
```

### 8.4 内容协商

- `Accept: application/problem+json` → 返回 RFC 7807 格式
- `Accept: application/json`（默认） → 返回 v3 原生 `{ success, error, meta }` 格式
- 两种格式始终包含相同语义信息，仅结构不同
