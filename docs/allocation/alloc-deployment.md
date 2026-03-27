# ALLOC-01: Deployment Allocation — 部署分配视图

> **关联文档**: [ADR-001 Deployment Topology](../adr/ADR-001-deployment-topology.md) · [CC-01 System Context](../cc/cc-system-context.md) · [CC-04 Sync Protocols](../cc/cc-sync-protocols.md) · [MODULE_SPEC_INDEX](../modules/MODULE_SPEC_INDEX.md) · [ALLOCATION_SPEC_INDEX](ALLOCATION_SPEC_INDEX.md)

> 本文档定义 IntelliInvestment v3 各模块到基础设施的部署映射。权威部署拓扑见 ADR-001，本文档以**模块视角**整合部署信息。

---

## 1. 部署拓扑总览

```
Layer 1: CDN (Cloudflare Global Edge Network)
  └─ 静态资产分发、TLS 终止、DDoS 防护

Layer 2: Edge Compute (Cloudflare Pages + Workers)
  └─ SSG/SSR 渲染、边缘路由、Rate Limiting、JWT 预验证

Layer 3: Runtime (Cloudflare Containers)
  └─ Fastify API Server — 全部业务模块运行于此

Layer 4: Data (Neon PostgreSQL + External Services)
  └─ 持久化存储、外部 API 调用出口
```

---

## 2. 模块 → 执行环境映射

| 模块 | 执行环境 | 渲染/运行策略 | 扩缩策略 |
|------|----------|--------------|----------|
| M-01 Web Experience | Cloudflare Pages (SSG+SSR) + CDN + Client Browser | SSG: Landing/Education; CSR+Islands: 32 production pages | CDN 自动扩缩 |
| M-02 Identity & Access | Cloudflare Containers (Fastify) | API 服务 (11 端点) | 水平扩缩（请求驱动） |
| M-03 Strategy | Cloudflare Containers (Fastify) | API 服务 + AI 调用（SSE 长连接）(25 端点) | 水平扩缩 |
| M-04 Tactic & Task | Cloudflare Containers (Fastify) | API 服务 + AI 调用 + Cron (10 端点) | 水平扩缩 + 定时触发 |
| M-05a Portfolio | Cloudflare Containers (Fastify) | API 服务 (14 端点) | 水平扩缩 |
| M-05b Execution | Cloudflare Containers (Fastify) | API 服务 + Webhook (7 端点) | 水平扩缩 |
| M-06 Market Intelligence | Cloudflare Containers (Fastify) | 定时拉取 + API 服务 (12 端点) | 定时触发 + 按需 |
| M-07 Reporting | Cloudflare Containers (Fastify) | API 服务 + AI 调用 (3 端点) | 水平扩缩 |
| M-08 AI Orchestration | Cloudflare Containers (Fastify) → 外部 AI Provider | lib: packages/ai/ + bridge: modules/chat/ (25 端点) | 请求驱动 |
| M-09 Connector Hub | Cloudflare Containers (Fastify) | API 服务 + 出站 HTTPS (6 端点) | 请求驱动 |
| M-10 Community | Cloudflare Containers (Fastify) | API 服务 (7 端点) | 水平扩缩 |
| M-11 Audit & Ops | Cloudflare Containers (Fastify) | API 服务 + 事件审计 (5 端点) | 水平扩缩 |
| M-12 Admin | Cloudflare Containers (Fastify) | Layer E 控制面 (8 端点: flags + prompts) | 请求驱动 |
| M-13 Conversation | Cloudflare Containers (Fastify) | 会话 CRUD (6 端点) | 水平扩缩 |
| M-14 Notification | Cloudflare Containers (Fastify) | 通知 + SSE 推送 (5 端点) | 水平扩缩 |
| M-15 Eval | Cloudflare Containers (Fastify) | AI 评估框架 (仅内部) | 按需 |
| M-16 Health | Cloudflare Containers (Fastify) | 健康检查探针 | N/A |

---

## 3. 数据存储分配

### 3.1 模块 → 数据库表

| 模块 | Owned Tables | 存储引擎 |
|------|-------------|----------|
| M-02 Identity | users, user_settings | Neon PostgreSQL / SQLite |
| M-03 Strategy | strategies, strategy_versions, user_goals | Neon PostgreSQL / SQLite |
| M-04 Tactic & Task | tactics, tasks, daily_tasks, task_generation_runs, candidate_tasks, task_evidence_refs, constraint_violations | Neon PostgreSQL / SQLite |
| M-05a Portfolio | portfolios, positions, portfolio_snapshots | Neon PostgreSQL / SQLite |
| M-05b Execution | execution_intents, order_requests, order_results | Neon PostgreSQL / SQLite |
| M-06 Market | market_snapshots, news_items, sentiment_snapshots, stock_quotes, technical_indicators, sector_performance, market_movers | Neon PostgreSQL / SQLite |
| M-06 Market (v0.2) | ohlcv_bars, financial_statements, company_profiles, analyst_ratings, earnings_calendar, economic_indicators | Neon PostgreSQL / SQLite |
| M-07 Reporting | reports | Neon PostgreSQL / SQLite |
| M-08 AI Orch | ai_runs, prompt_versions, embeddings | Neon PostgreSQL / SQLite |
| M-09 Connector | connector_accounts, connector_actions | Neon PostgreSQL / SQLite |
| M-10 Community | published_strategies, strategy_reviews, strategy_clones, user_behavior_events, strategy_feature_vectors, user_preference_vectors | Neon PostgreSQL / SQLite |
| M-11 Audit | audit_events, domain_events | Neon PostgreSQL / SQLite |
| M-12 Admin | feature_flags, prompt_versions (shared with M-08) | Neon PostgreSQL / SQLite |
| M-13 Conversation | conversations, conversation_messages | Neon PostgreSQL / SQLite |
| M-14 Notification | notifications | Neon PostgreSQL / SQLite |
| M-15 Eval | eval_runs, eval_results, intent_misses | Neon PostgreSQL / SQLite |
| Cross-cutting | user_memories, user_memory_profiles | Neon PostgreSQL / SQLite |

### 3.2 开发/生产环境差异

| 环境 | 数据库 | 说明 |
|------|--------|------|
| 本地开发 | SQLite（单文件） | 零配置，快速迭代 |
| 集成测试 | SQLite（in-memory） | 快速、隔离 |
| Staging | Neon PostgreSQL（staging branch） | 接近生产 |
| 生产 | Neon PostgreSQL | Serverless Postgres，自动扩缩 |

---

## 4. 外部服务依赖分配

| 模块 | 外部服务 | 协议 | 认证方式 | 超时 | 重试 |
|------|---------|------|---------|------|------|
| M-08 AI Orch | OpenAI API | HTTPS | API Key (header) | 30s | 2 次 → fallback provider |
| M-08 AI Orch | Anthropic API | HTTPS | API Key (header) | 30s | 2 次 → fallback provider |
| M-09 Connector | Alpaca Broker API | HTTPS | OAuth2 / API Key | 10s | 3 次 |
| M-06 Market | Alpha Vantage | HTTPS | API Key | 5s | 2 次 |
| M-06 Market | Yahoo Finance (备选) | HTTPS | API Key | 5s | 2 次 |
| M-06 Market | NewsAPI | HTTPS | API Key | 5s | 1 次 |
| M-09 Connector | Gmail API | HTTPS | OAuth2 | 10s | 2 次 |
| M-09 Connector | WhatsApp API | HTTPS | API Key | 10s | 2 次 |

---

## 5. 网络与安全边界

```
┌───────────────────────────────────────────────┐
│  Public Zone (Internet)                       │
│  · User Browser ←→ Cloudflare Edge            │
│  · TLS 终止于 Cloudflare                      │
└───────────────────┬───────────────────────────┘
                    │
┌───────────────────▼───────────────────────────┐
│  DMZ (Cloudflare Edge Functions)              │
│  · Rate Limiting (5 tiers, CC-04 §10)         │
│  · CORS 验证                                  │
│  · JWT 预验证                                 │
│  · Static asset serving                       │
└───────────────────┬───────────────────────────┘
                    │
┌───────────────────▼───────────────────────────┐
│  Private Zone (API + Data)                    │
│  · Fastify API (全部业务模块)                 │
│  · Neon PostgreSQL (内网连接)                 │
│  · AI/Broker/Market API Keys (env vars only)  │
│  · 数据库不直接暴露于公网                     │
└───────────────────────────────────────────────┘
```

**安全规则**：
- API Keys（LLM, Broker, Market）→ 仅 Private Zone，环境变量注入
- JWT Secret → 仅 Private Zone
- 数据库凭据 → 仅 Private Zone
- User JWT Token → DMZ + Private Zone
- 静态资产 → Public Zone

---

## 6. 环境矩阵

| 配置项 | Development | Staging | Production |
|--------|------------|---------|------------|
| 前端运行 | Astro dev server (localhost) | Cloudflare Pages (preview) | Cloudflare Pages (prod) |
| API 运行 | Fastify (localhost:3001) | Cloudflare Containers (staging) | Cloudflare Containers (prod) |
| 数据库 | SQLite (local file) | Neon PG (staging branch) | Neon PG (main branch) |
| AI Provider | OpenAI (dev key, low quota) | OpenAI + Anthropic (staging keys) | OpenAI + Anthropic (prod keys) |
| Broker | Alpaca Paper Trading | Alpaca Paper Trading | Alpaca Live + Paper |
| 日志级别 | debug | info | warn |
| OpenAPI UI | 开启 (Swagger UI) | 开启 | 关闭 |
| 缓存 | 无 / in-memory | in-memory | in-memory (M2+ 评估 KV) |

---

## 7. 灾备与业务连续性

### 7.1 恢复目标

| 指标 | 目标 | 数据来源 |
|------|------|----------|
| RPO (Recovery Point Objective) | < 1 小时 | ADR-004 §6.2 |
| RTO (Recovery Time Objective) | < 15 分钟 | ADR-004 §6.2 |

### 7.2 各层灾备策略

| 层级 | 灾备机制 | 故障恢复方式 |
|------|----------|-------------|
| CDN + Edge (Cloudflare) | Cloudflare 全球 Anycast 网络自动故障转移 | 自动（< 30s） |
| Cloudflare Pages | 多区域自动部署 | 自动 |
| Cloudflare Containers | 同 region 内自动重启；跨 region 需手动部署 | 自动重启 < 1min；跨 region < 15min |
| Neon PostgreSQL | PITR（最近 7/30 天）+ 自动备份 | Neon Instant Restore < 5min |
| Cloudflare KV | 全球自动复制 | 自动（eventual consistency ≤ 60s） |

### 7.3 备份策略

| 备份类型 | 频率 | 保留期 | 存储位置 | 负责阶段 |
|----------|------|--------|----------|----------|
| Neon PITR | 连续 WAL | 7天 (Free) / 30天 (Pro) | Neon 内置 | v3 启动 |
| pg_dump 全量 | 每日 + migration 前 | 30 天滚动 | Cloudflare R2 | M3+ |
| KV 数据 | N/A（全球复制，无需独立备份） | — | Cloudflare 内置 | — |

### 7.4 多区域规划（M5+）

v3 初期为单 region（Cloudflare 自动选择最近 PoP）。多区域扩展路径：

| 阶段 | 架构 | 触发条件 |
|------|------|----------|
| v3 (M1-M4) | 单 region Containers + Neon 单主 | 默认 |
| M5+ | 多 region Containers + Neon Read Replica | 用户分布跨洲 或 p95 > 300ms |
| 未来 | 多 region 主备 + 全局路由 | 合规要求（数据主权） |

---

## 8. 容量规划与自动扩缩

### 8.1 扩缩触发条件

| 组件 | 指标 | 扩缩阈值 | 动作 |
|------|------|----------|------|
| Cloudflare Containers | CPU 利用率 | > 70% 持续 5min | 增加实例 |
| Cloudflare Containers | 内存利用率 | > 80% | 增加实例 |
| Cloudflare Containers | 请求队列深度 | > 100 pending | 增加实例 |
| Cloudflare Containers | 实例数 | 达到 max 且仍过载 | 告警 + 评估升配 |
| Neon PostgreSQL | 查询 p95 | > 200ms | 启用 Read Replica（ADR-004 §7.2） |
| Neon PostgreSQL | 连接数 | > 80 (of 100 limit) | 启用 Connection Pooler（ADR-004 §7.2） |
| Cloudflare KV | 读延迟 p95 | > 50ms | 检查 key 分布，优化 namespace |

### 8.2 实例限制

| 环境 | 最小实例 | 最大实例 | 冷启动策略 |
|------|----------|----------|-----------|
| Production | 1 | 10 (初期) → 50 (M3+) | 保持 1 warm 实例 |
| Staging | 1 | 3 | 允许冷启动 |
| Development | 1 | 1 | 本地运行 |

### 8.3 容量基线（v3 初期目标）

| 指标 | 目标值 | 说明 |
|------|--------|------|
| 并发用户 | ≤ 100 | v3 初期目标用户 |
| 日均 API 请求 | ≤ 50,000 | 100 用户 × 500 请求/天 |
| 数据库大小 | ≤ 1 GB | 100 用户 1 年数据 |
| AI 请求/天 | ≤ 500 | 100 用户 × 5 AI 请求/天 |
| KV 存储 | ≤ 50 MB (of 100 MB namespace limit) | 见 ADR-005 §10 容量评估 |

---

## 9. 模块部署粒度与回滚（MOD-204/214）

### 9.1 当前部署粒度

v3 初期所有业务模块（M-02~M-11）运行在**同一 Cloudflare Container 进程**中（monolith）。部署是全量的——任何模块变更触发整个 API 重新部署。

| 属性 | 当前方案 | 未来方案（M4+ 评估） |
|------|---------|-------------------|
| 部署单元 | 1 个 Container = 全部 API 模块 | 按模块拆分为独立 Container |
| 独立回滚 | 不支持（全量回滚） | 支持（per-module rollback） |
| 独立扩缩 | 不支持（整体扩缩） | 支持（per-module autoscale） |
| 拆分触发条件 | — | 单模块 CPU > 60%、团队 > 5 人、或合规要求独立部署 |

### 9.2 回滚策略

| 回滚场景 | 回滚方式 | 时间 |
|----------|---------|------|
| API 部署异常 | Container image tag 回退到上一版本 | < 5min |
| 前端部署异常 | Cloudflare Pages 一键回滚 | < 1min |
| DB Migration 异常 | Drizzle Kit down migration | < 15min |
| 数据损坏 | Neon PITR（Point-in-Time Recovery） | < 15min |

> **详细回滚流程**见 [ADR-001 §11](../adr/ADR-001-deployment-topology.md)。

---

## 10. 部署钩子与环境管理

### 9.1 Pre-deploy 验证脚本

每次部署前自动执行以下检查，任一失败则阻止部署：

| 检查项 | 脚本 | 失败行为 |
|--------|------|---------|
| Schema migration 状态 | `pnpm run db:migrate:status` | 有 pending migration → 阻止 |
| 环境变量完整性 | `pnpm run env:validate` | 缺失必需变量 → 阻止 |
| 合约测试 | `pnpm run test:contracts` | Schema 不兼容 → 阻止 |
| 构建产物完整性 | `pnpm run build:verify` | 构建失败 → 阻止 |
| 健康检查探针 | `curl /healthz` (post-deploy) | 不健康 → 自动回滚 |

### 9.2 环境变量模板

```bash
# .env.template — 所有环境变量的 Schema 定义
# 部署时 env:validate 脚本基于此模板验证

# === Required（缺失则部署失败） ===
DATABASE_URL=                    # string, Neon connection string
NODE_ENV=                        # enum: development | staging | production
JWT_SECRET=                      # string, min 32 chars
ANTHROPIC_API_KEY=               # string, Cloudflare Secret ref

# === Required (production only) ===
OTEL_EXPORTER_ENDPOINT=          # string, OTLP collector URL
SENTRY_DSN=                      # string, error tracking

# === Optional（有默认值） ===
PORT=3000                        # number, 1024-65535
LOG_LEVEL=info                   # enum: debug | info | warn | error
RATE_LIMIT_ENABLED=true          # boolean
```

### 9.3 Secret 轮换事件

当 Cloudflare Secrets 中的凭证被轮换时，触发以下流程：

```
Secret 轮换
  ├─ 1. 更新 Cloudflare Secrets 值
  ├─ 2. 触发 Container 重启（拉取新值）
  ├─ 3. Post-deploy 健康检查验证新凭证有效
  ├─ 4. 记录 AuditEvent: ops.secret.rotated
  └─ 5. 若健康检查失败 → 自动回滚到前一版本
```

### 9.4 部署环境差异矩阵

| 配置项 | Development | Staging | Production |
|--------|-------------|---------|-----------|
| Database | SQLite (本地) | Neon Branch | Neon Main |
| AI Provider | Mock / 低配额 | 真实 Provider (低配额) | 真实 Provider (完整配额) |
| Rate Limiting | 禁用 | 启用（宽松） | 启用（严格） |
| OTEL Export | Console | Collector (test dataset) | Collector (prod dataset) |
| CSP | 宽松 | 与 prod 一致 | 严格（§8.2） |
| Secrets 来源 | .env 文件 | Cloudflare Secrets | Cloudflare Secrets |
