# ADR-004: Database Selection & Performance Strategy

| 字段     | 值                              |
| -------- | ------------------------------- |
| 状态     | Proposed                        |
| 日期     | 2026-03-12                      |
| 决策人   | Tech Lead                       |
| 关联     | ADR-001 §7, ADR-003, QAR G-01-01/G-02-01/G-03-05/G-09-01/G-10-03 |

---

## 1. 背景

ADR-001 将数据库策略标注为"待 ADR 定义"，当前存在以下未解决的架构缺口：

- **G-01-01**：缺少数据库层面的性能策略（索引、连接池、查询优化）
- **G-02-01**：缺少数据备份与恢复策略
- **G-03-05**：缺少数据加密策略
- **G-09-01**：缺少数据库伸缩策略
- **G-10-03**：缺少 Schema Migration 工具选型

v3 的数据模型包含 10 个 Bounded Context、30+ canonical entities（ADR-003），其中涉及：
- 高频读：Dashboard 持仓查询、任务列表、市场快照
- 高频写：审计事件（fire-and-forget）、AI Run 记录
- 不可变数据：StrategyVersion、ReportVersion（append-only）
- 金融精度：所有金额字段使用 decimal-as-string

---

## 2. 决策

### 2.1 数据库选型

| 层级       | 选型                    | 理由                                           |
| ---------- | ---------------------- | ---------------------------------------------- |
| 本地开发   | **SQLite** (via better-sqlite3) | 零配置、单文件、快速迭代                      |
| 集成测试   | **SQLite** (in-memory)  | 快速、隔离、无需外部依赖                       |
| 生产环境   | **PostgreSQL** (Neon Serverless) | 成熟可靠、全功能 SQL、serverless 模式成本可控 |

**选择 PostgreSQL + Neon 的理由：**

1. **Cloudflare D1 排除**：D1 基于 SQLite，不支持原生 DECIMAL 类型、复杂 JOIN、事务隔离级别（SERIALIZABLE），对金融应用风险过高
2. **Turso 排除**：基于 libSQL（SQLite fork），虽支持 edge replication，但生态不如 PostgreSQL 成熟，迁移路径窄
3. **Neon Serverless PostgreSQL**：按使用量计费、autoscale、branching（用于预览环境）、兼容标准 PostgreSQL 驱动

### 2.2 ORM / Query Builder 选型

| 选型               | 理由                                           |
| ------------------ | ---------------------------------------------- |
| **Drizzle ORM**    | TypeScript-first、SQL-like 语法、支持 PostgreSQL + SQLite 双 dialect、轻量、编译时类型安全 |

**排除方案：**
- Prisma：运行时引擎开销大，cold start 不友好，schema DSL 与 JSON Schema 存在重复定义
- Kysely：纯 query builder 无 migration 工具，需额外引入
- Raw SQL + pg：无类型安全，维护成本高

### 2.3 Schema Migration

| 选型                   | 理由                                           |
| ---------------------- | ---------------------------------------------- |
| **Drizzle Kit**        | 与 Drizzle ORM 无缝集成，支持 generate + push + migrate 工作流 |

**Migration 工作流：**

```
1. 修改 Drizzle schema 定义 (TypeScript)
2. drizzle-kit generate → 生成 SQL migration 文件
3. Code Review migration SQL
4. drizzle-kit migrate → 执行到目标数据库
5. CI 自动验证 migration 可逆性
```

---

## 3. 连接池策略

### 3.1 生产环境（Neon + @neondatabase/serverless）

| 参数                | 值      | 理由                                   |
| ------------------- | ------- | -------------------------------------- |
| 驱动                | @neondatabase/serverless | Neon 原生 WebSocket/HTTP 驱动，兼容 Cloudflare Workers 环境 |
| 连接模式            | HTTP (stateless) | Cloudflare Containers 场景，避免长连接管理 |
| 超时 (query)        | 10s     | 匹配 QAR-01 非 AI API < 200ms 需求     |
| 超时 (connect)      | 5s      | 快速失败                               |
| idle timeout        | 60s     | 释放闲置连接                           |

### 3.2 本地开发（SQLite + better-sqlite3）

| 参数                | 值      | 理由                                   |
| ------------------- | ------- | -------------------------------------- |
| 驱动                | better-sqlite3 | 同步 API，性能好，零配置           |
| 连接模式            | 单文件  | `data/local.db`                        |
| WAL mode            | 开启    | 允许并发读                             |

### 3.3 抽象层设计

```typescript
// packages/database/src/client.ts
import { drizzle } from 'drizzle-orm/neon-http';       // prod
import { drizzle } from 'drizzle-orm/better-sqlite3';  // dev

// 环境感知的工厂函数
export function createDb(config: DatabaseConfig) {
  if (config.dialect === 'postgresql') {
    return drizzle(neonClient, { schema });
  }
  return drizzle(sqliteClient, { schema });
}
```

---

## 4. 索引策略

### 4.1 索引设计原则

1. **每个 user_id 查询必须有索引** — 数据隔离核心
2. **每个 status 过滤必须有索引** — 任务/订单状态查询高频
3. **时间范围查询用 B-tree 索引** — created_at, due_date 排序
4. **不可变表（Version 表）用 entity_id + version_number 复合索引**

### 4.2 高频查询索引清单

| 表 | 索引 | 查询场景 | 类型 |
|----|------|----------|------|
| user | `UNIQUE(email)` | 登录/注册查重 | Unique |
| portfolio | `(user_id)` | 用户持仓查询 | B-tree |
| position | `(portfolio_id, asset_symbol)` | 持仓明细 | Composite |
| position | `(user_id)` | 用户全部持仓 | B-tree |
| daily_task | `(user_id, target_date)` | 今日任务列表 | Composite |
| daily_task | `(user_id, status)` | 按状态过滤 | Composite |
| execution_intent | `(user_id, status)` | 待审批列表 | Composite |
| order_request | `(user_id, created_at DESC)` | 订单历史 | Composite |
| order_request | `UNIQUE(idempotency_key)` | 幂等去重 | Unique |
| strategy_version | `(strategy_id, version_number)` | 策略版本查询 | Composite |
| report_version | `(user_id, report_type, period_start)` | 报告列表 | Composite |
| ai_run | `(trace_id)` | 链路追踪 | B-tree |
| ai_run | `(use_case, created_at DESC)` | 分析统计 | Composite |
| audit_event | `(user_id, created_at DESC)` | 用户审计日志 | Composite |
| audit_event | `(trace_id)` | 链路关联 | B-tree |
| audit_event | `(entity_type, entity_id)` | 实体审计历史 | Composite |
| market_snapshot | `(snapshot_date DESC)` | 最新快照 | B-tree |
| connector_account | `(user_id, provider_id)` | 用户连接器 | Composite |

### 4.3 索引监控

- 生产环境开启 `pg_stat_user_indexes` 监控
- 未使用索引（> 30天无命中）标记删除候选
- 慢查询日志（> 100ms）触发索引 review

---

## 5. 数据加密策略

### 5.1 传输加密

| 层级 | 策略 |
|------|------|
| 客户端 → CDN | HTTPS (TLS 1.3), 由 Cloudflare 终止 |
| CDN → Origin | HTTPS (Full Strict mode) |
| API → Database | TLS 连接 (Neon 默认强制) |

### 5.2 静态加密（At-Rest）

| 层级 | 策略 |
|------|------|
| 数据库存储 | Neon 默认 AES-256 加密 |
| 备份 | 加密存储（Neon 管理） |
| 本地开发 | 不加密（开发数据） |

### 5.3 应用层加密（敏感字段）

| 字段 | 加密方式 | 理由 |
|------|----------|------|
| user.password_hash | Argon2id hash | 不可逆，已在 M-02 定义 |
| connector_account.credentials_ref | 引用（不存明文） | 凭证存储在 Cloudflare Secrets |
| user.email | **不加密** | 需要索引查询（登录），用 user_id 隔离保护 |

> **决策**：v3 初期不做应用层字段加密（除密码 hash）。理由：Neon at-rest 加密 + TLS 传输 + user_id 隔离 = 对个人投资工具足够。如需合规（如 SOC2），在 M6 阶段引入 column-level encryption。

### 5.4 凭证生命周期管理（Credential Lifecycle）

#### 5.4.1 凭证存储架构

```
connector_account 表
  └─ credentials_ref: string   →  指向 Cloudflare Secrets 中的 key 名称
                                   格式: "cred:{user_id}:{provider}:{account_id}"

Cloudflare Secrets
  └─ 加密存储 JSON：{ access_token, refresh_token, expires_at, scope }
```

#### 5.4.2 凭证轮换（Rotation）

| 触发条件 | 动作 | 说明 |
|----------|------|------|
| OAuth refresh_token 刷新 | 自动更新 Secrets 中的 token | Connector Hub 执行 |
| 用户手动重连 | 删除旧 → 写入新凭证 | 通过 reconnectConnector |
| 定时检查（24h） | 验证 token 有效性，无效则标记 `status=error` | CronTrigger |
| 凭证泄露告警 | 立即撤销 + 标记 `status=revoked` + 通知用户 | 手动触发 |

#### 5.4.3 凭证 TTL 与过期处理

| 凭证类型 | TTL | 过期行为 |
|----------|-----|---------|
| OAuth access_token | 由 Provider 定义（通常 1h） | 自动使用 refresh_token 刷新 |
| OAuth refresh_token | 由 Provider 定义（通常 90d） | 过期 → `status=expired` → 通知用户重新授权 |
| API Key（Broker） | 无 TTL（用户管理） | 定期验证有效性（24h 检查） |

#### 5.4.4 凭证审计

| 事件 | AuditEvent action | 记录内容 |
|------|-------------------|---------|
| 凭证创建 | `connector.credential.created` | provider, account_id（不记录凭证值） |
| 凭证刷新 | `connector.credential.rotated` | provider, rotation_reason |
| 凭证撤销 | `connector.credential.revoked` | provider, revoke_reason |
| 凭证访问 | `connector.credential.accessed` | provider, accessor_module, purpose |

> **安全约束**：凭证值（token / key）在任何日志、AuditEvent、错误消息中均不得出现。仅记录 credentials_ref 引用和操作类型。

---

## 6. 备份与恢复策略

### 6.1 Neon 内置能力

| 能力 | 说明 |
|------|------|
| Point-in-Time Recovery | Neon 默认支持 PITR（最近 7 天，Pro 计划 30 天） |
| Branching | 数据库分支用于预览环境和 migration 测试 |
| Instant Restore | 从任意时间点恢复，秒级 |

### 6.2 恢复目标

| 指标 | 目标 | 说明 |
|------|------|------|
| RPO (Recovery Point Objective) | < 1 小时 | 最多丢失 1 小时数据 |
| RTO (Recovery Time Objective) | < 15 分钟 | 从故障到恢复的时间 |

### 6.3 额外备份（M3+ 阶段）

- pg_dump 定时全量备份 → Cloudflare R2
- 频率：每日 1 次 + 每次 migration 前
- 保留：30 天滚动

---

## 7. 读写分离与伸缩

### 7.1 当前阶段（< 1,000 用户）

- **单实例 Neon**，无需读写分离
- Neon autoscale 处理突发负载
- 连接数上限足够

### 7.2 预留伸缩点

| 伸缩策略 | 触发条件 | 实现方式 |
|----------|----------|----------|
| Read Replica | 查询 p95 > 200ms 或 CPU > 70% | Neon Read Replica（同 region） |
| Connection Pool | 连接数 > 80 (of 100 limit) | Neon Connection Pooler (PgBouncer 内置) |
| 表分区 | audit_event > 1000万行 | PostgreSQL 原生 RANGE 分区（by created_at） |

### 7.3 连接池饱和处理

Neon Serverless HTTP 模式下，每个请求为独立短连接（stateless）。但在高并发场景下仍可能触及 Neon 并发连接上限（Free: 100, Pro: 500）。

**饱和阶段与应对策略**：

| 连接数占比 | 状态 | 动作 |
|-----------|------|------|
| < 60% | 正常 | 无特殊处理 |
| 60-80% | 预警 | 触发告警；开始监控连接分布（哪些模块占用最多） |
| 80-95% | 饱和预备 | 启用 Neon Connection Pooler (PgBouncer)；非关键查询降级（如排行榜走缓存） |
| > 95% | 饱和 | 拒绝非关键请求（返回 503 + `Retry-After`）；保留连接给 Identity/Portfolio/Execution 核心路径 |

**模块优先级**（连接饱和时的分配顺序）：

| 优先级 | 模块 | 理由 |
|--------|------|------|
| P0 (必须) | M-02 Identity, M-05 Portfolio | 认证和交易不可降级 |
| P1 (重要) | M-03 Strategy, M-04 Task, M-08 AI | 核心业务功能 |
| P2 (可降级) | M-07 Reporting, M-10 Community | 可返回缓存数据或 503 |
| P3 (可延迟) | M-06 Market, M-11 Audit | 异步写入可排队 |

**监控指标**：

| 指标 | 采集方式 | 告警阈值 |
|------|----------|----------|
| 活跃连接数 | `pg_stat_activity` | > 80 (warn), > 95 (critical) |
| 连接等待时间 | 应用层测量 connect 耗时 | > 1s (warn) |
| 连接错误率 | 应用层错误计数 | > 1% (critical) |

### 7.4 审计表特殊处理

`audit_event` 表为高频写入、追溯查询场景：

```sql
-- 按月分区（PostgreSQL 原生）
CREATE TABLE audit_event (
    id UUID PRIMARY KEY,
    ...
    created_at TIMESTAMPTZ NOT NULL
) PARTITION BY RANGE (created_at);

-- 自动创建月度分区（由 migration 或定时任务管理）
CREATE TABLE audit_event_2026_03
    PARTITION OF audit_event
    FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');
```

---

## 8. 环境一致性

### 8.1 Dialect 兼容策略

| SQL 特性 | PostgreSQL | SQLite | 兼容策略 |
|----------|-----------|--------|----------|
| UUID | 原生 uuid 类型 | TEXT | Drizzle 抽象为 string |
| DECIMAL | NUMERIC(18,8) | TEXT | 应用层 decimal-as-string |
| TIMESTAMPTZ | 原生 | TEXT (ISO 8601) | Drizzle 统一映射 |
| JSON/JSONB | 原生 JSONB | TEXT | Drizzle json() 类型 |
| 分区表 | 原生 RANGE | 不支持 | 仅生产环境启用 |
| 数组类型 | 原生 | 不支持 | 使用 JSON 数组替代 |

### 8.2 Drizzle Schema 示例

```typescript
// packages/database/src/schema/portfolio.ts
import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const portfolio = pgTable('portfolio', {
  id: uuid('id').primaryKey().defaultRandom(),
  user_id: uuid('user_id').notNull().references(() => user.id),
  name: text('name').notNull(),
  description: text('description'),
  base_currency: text('base_currency').notNull().default('USD'),
  status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
  created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  version: integer('version').notNull().default(1), // optimistic locking
});
```

### 8.3 CI 验证

```
CI Pipeline:
1. drizzle-kit generate --check  → 确认 schema 与 migration 同步
2. SQLite in-memory test suite   → 快速功能测试
3. Neon branch test (weekly)     → PostgreSQL 兼容性验证
```

---

## 9. Secrets 管理

| Secret 类型 | 存储位置 | 访问方式 |
|-------------|----------|----------|
| DATABASE_URL | Cloudflare Secrets | env.DATABASE_URL |
| Neon API Key | Cloudflare Secrets | 仅 CI/CD 使用 |
| Broker API Key | Cloudflare Secrets | ConnectorAdapter 通过 credentials_ref 引用 |
| LLM API Key | Cloudflare Secrets | ProviderAdapter 通过 env 读取 |
| JWT Secret | Cloudflare Secrets | Identity Module 通过 env 读取 |

**原则：**
- 代码库中不存放任何密钥（.env.example 仅含 key name）
- 本地开发使用 .env.local（gitignored）
- 生产使用 Cloudflare Secrets（wrangler secret put）
- credentials_ref 模式：Connector 存储的是引用 ID，实际凭证从 Secrets Manager 按需读取

---

## 10. 包结构

```
packages/
  database/
    src/
      client.ts          # createDb() 工厂函数
      schema/             # Drizzle table definitions
        user.ts
        portfolio.ts
        strategy.ts
        task.ts
        market.ts
        audit.ts
        connector.ts
        community.ts
        ...
      migrations/         # drizzle-kit 生成的 SQL
      seed/               # 开发数据种子
    drizzle.config.ts     # Drizzle Kit 配置
    package.json
```

---

## 11. 考虑过的替代方案

### 11.1 Cloudflare D1

- **优点**：完全在 Cloudflare 生态内，边缘读取
- **排除**：SQLite 内核不支持 DECIMAL、复杂事务、行级锁。金融精度和并发控制是硬需求

### 11.2 Turso (libSQL)

- **优点**：边缘复制、SQLite 兼容、低延迟读
- **排除**：生态不如 PostgreSQL 成熟；写入仍然集中于 primary；复杂查询性能未知

### 11.3 PlanetScale (MySQL)

- **优点**：成熟的 serverless MySQL，branching 支持好
- **排除**：不支持外键（vitess 限制）；MySQL 与 Drizzle 配合不如 PostgreSQL 紧密

### 11.4 Supabase (PostgreSQL)

- **优点**：全功能 PostgreSQL，自带 Auth/Storage
- **排除**：与 Cloudflare 体系重叠（我们已用 Cloudflare Pages + Workers）；Auth 与 M-02 冲突

---

## 12. 安全加固

### 12.1 凭证泄露检测

当检测到数据库凭证或 API 密钥可能泄露时的应急流程：

| 检测信号 | 来源 | 响应动作 |
|----------|------|---------|
| GitHub Secret Scanning 告警 | GitHub | 立即轮换凭证；审查 commit 历史 |
| 异常连接来源 IP | Neon 审计日志 | 临时限制 IP 白名单；轮换 DATABASE_URL |
| 异常查询模式 | `pg_stat_statements` 监控 | 审查查询来源；必要时轮换凭证 |
| Cloudflare Secrets 访问异常 | Cloudflare Audit Log | 轮换受影响的 secret；审查 Worker 部署历史 |

**凭证轮换清单**（发生泄露时）：

```
1. 立即生成新 Neon database password
2. 更新 Cloudflare Secret: DATABASE_URL
3. 重部署所有 Cloudflare Containers（拉取新 secret）
4. 审查 Neon audit log 中泄露期间的异常操作
5. 如有数据访问异常 → 触发用户通知流程
6. 记录 AuditEvent: ops.security.credential_rotated
```

### 12.2 数据加密增强

对 §5 加密策略的安全补充：

| 增强项 | 规则 | 说明 |
|--------|------|------|
| 敏感查询结果缓存 | 不缓存含 PII 的查询结果（email, phone） | 防止缓存泄露 |
| 日志中的 SQL 参数 | 查询日志不记录参数值（仅记录 `$1, $2` 占位符） | 防止日志泄露用户数据 |
| 数据库连接串 | `sslmode=require` 强制 | 即使 Neon 默认强制，应用层也显式指定 |
| 备份加密 | pg_dump 输出使用 AES-256 加密后上传 R2 | M3+ 阶段实施 |

### 12.3 数据库连接安全

| 规则 | 实现 | 说明 |
|------|------|------|
| 最小权限 | 应用连接使用非 superuser 角色 | `CREATE ROLE app_user WITH LOGIN` — 仅 CRUD 权限 |
| Migration 专用角色 | migration 使用高权限角色，仅在 CI/CD 中可用 | `CREATE ROLE migrator WITH LOGIN CREATEDB` |
| 连接来源限制 | Neon IP 白名单（仅 Cloudflare egress IP） | 生产环境启用 |
| 查询超时 | `statement_timeout = 30s`（应用角色） | 防止长查询占用连接 |
| 只读副本 | Read Replica 角色无写权限 | 架构层面防止误写 |

### 12.4 备份安全

| 规则 | 实现 | 说明 |
|------|------|------|
| 备份加密 | AES-256-GCM 加密 | 使用专用 backup encryption key |
| 密钥管理 | Cloudflare Secrets 存储 backup encryption key | 与 DATABASE_URL 分离存储 |
| 备份访问审计 | 所有备份下载/恢复操作记录 AuditEvent | `ops.backup.accessed`, `ops.backup.restored` |
| 备份保留 | 30 天滚动 + 季度归档（保留 1 年） | R2 lifecycle policy |
| 恢复演练 | 每季度执行恢复演练 | 验证 RPO/RTO 目标 |

---

## 13. 跨模块数据隔离（MOD-205）

v3 所有模块共享同一 Neon PostgreSQL 实例。需在 DB 层面保证模块间数据隔离：

### 13.1 表所有权规则

| 模块 | 拥有的表（示例） | 写权限 | 跨模块读权限 |
|------|---------|--------|--------|
| M-02 | user, user_session, notification_preference | 独占写 | 所有模块可读 user.id/email |
| M-03 | user_goal, strategy, strategy_version | 独占写 | M-04, M-07, M-10 可读 |
| M-04 | tactic, daily_task, task_execution_log | 独占写 | M-05, M-07 可读 |
| M-05 | portfolio, position, execution_intent, order_request, order_result | 独占写 | M-07 可读 |
| M-06 | market_snapshot, news_item, sentiment_snapshot | 独占写 | 所有模块可读（公共数据） |
| M-07 | report, report_version | 独占写 | M-01, M-10 可读 |
| M-08 | prompt_spec, ai_run | 独占写 | M-11 可读 |
| M-09 | connector_account, connector_action | 独占写 | M-05 可读 |
| M-10 | published_strategy, strategy_review, clone_record | 独占写 | M-07 受限读（仅 strategy_id, status） |
| M-11 | audit_event, alert_rule | 独占写 | Admin 可读 |

### 13.2 隔离实现

| 层级 | 实现 | 说明 |
|------|------|------|
| **DB Role**（目标） | 每个模块对应一个 DB role，GRANT 控制跨表访问 | 如 `GRANT SELECT (strategy_id, status) ON published_strategies TO role_reporting` |
| **代码层**（v3 当前） | ESLint `import/no-restricted-paths` 规则禁止跨模块 import schema | 模块只 import 自有 schema + `packages/contracts/` 接口 |
| **未来拆分** | DB role 直接映射为独立数据库连接 | 迁移触发条件：团队 > 5 人或单模块需独立扩缩 |

## 14. 风险与缓解

| 风险 | 缓解策略 |
|------|----------|
| Neon 服务不可用 | 监控 + 告警；备选：迁移到自托管 PostgreSQL（标准驱动） |
| SQLite ↔ PostgreSQL 行为差异 | Drizzle 抽象层 + 每周 Neon branch 兼容测试 |
| 连接数瓶颈 | Neon 内置 PgBouncer；必要时启用 Read Replica |
| Migration 破坏性变更 | CI 强制 migration 回滚测试 + Neon branching 预验证 |
| 数据量增长（audit_event） | 按月分区 + 2年保留策略 + R2 冷归档 |

## 15. 灾难恢复演练计划

> **覆盖 QAR**: QA-02-DR（RPO < 1 hour, RTO < 1 hour）

### 15.1 演练类型与频率

| 类型 | 频率 | 范围 | 成功标准 |
|------|------|------|----------|
| **DB 恢复演练** | 每季度 | Neon PITR → staging 环境恢复 | 恢复完成 < 30 min；数据完整性校验通过 |
| **Migration 回滚演练** | 每次 migration | Neon branch 上执行 migration → rollback → 验证 | 回滚完成 < 5 min；无数据丢失 |
| **Failover 切换演练** | 每半年 | 模拟主数据库不可用 → 切换到 Read Replica | 读服务恢复 < 2 min；写服务阻塞告警 < 5 min |
| **全栈 DR 演练** | 每年 | DB + API + 前端完整恢复 | RTO < 1 hour；RPO < 1 hour |

### 15.2 DB 恢复演练流程

```
1. 选择恢复时间点（Neon PITR，最近 7 天内任意时间点）
2. 创建 Neon branch 从该时间点恢复
3. 将恢复分支连接到 staging 环境
4. 执行数据完整性校验：
   a. 表结构一致性（drizzle-kit check）
   b. 行数统计（与最近备份快照对比）
   c. 关键实体抽样验证（user, strategy, portfolio, audit_event）
5. 运行集成测试套件验证功能正常
6. 记录恢复耗时、数据差异、问题发现
7. 清理恢复分支
8. 更新演练日志（docs/adr/dr-drill-log.md）
```

### 15.3 演练记录模板

| 字段 | 内容 |
|------|------|
| 日期 | YYYY-MM-DD |
| 类型 | DB 恢复 / Migration 回滚 / Failover / 全栈 |
| 恢复目标时间点 | ISO8601 |
| 实际 RTO | X min |
| 实际 RPO | X min |
| 数据完整性 | 通过 / 发现差异（描述） |
| 问题发现 | （如有） |
| 改进建议 | （如有） |
| 执行人 | |
