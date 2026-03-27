# ADR-001: Deployment Topology

| 字段     | 值                              |
| -------- | ------------------------------- |
| 状态     | Proposed                        |
| 日期     | 2026-03-11                      |
| 决策人   | Tech Lead                       |
| 关联     | PROJECT_CHARTER_v3.md §9        |

---

## 1. 背景

v2 使用 Docker Compose（FastAPI + React/Vite）部署，适合本地开发但不适合生产环境的边缘分发、混合渲染、成本优化需求。v3 需要一个支持以下特征的部署方案：

- **混合渲染**：教育/营销内容静态化，app 交互动态化
- **边缘加速**：全球用户的低延迟访问
- **成本可控**：小团队阶段不需要重基础设施
- **技术一致性**：尽量在一个平台体系内闭环

---

## 2. 决策

采用 **Cloudflare 承接前端与边缘层 + Astro 作为 Web Shell + React 作为交互岛 + Fastify 作为 API 服务 + pnpm monorepo** 的技术组合。

### 2.1 前端层

| 选型                    | 理由                                                 |
| ----------------------- | ---------------------------------------------------- |
| **Astro**               | 官方支持 @astrojs/cloudflare adapter；支持 SSG + SSR 混合；React islands 按需 hydration |
| **React islands**       | 仅在需要交互的区域加载 React（chat, dashboard, forms），其余页面纯静态或 SSR |
| **Cloudflare Pages**    | 静态资产 + Pages Functions 运行 SSR 路由，全球 CDN 分发 |

### 2.2 API 层

| 选型                        | 理由                                                 |
| --------------------------- | ---------------------------------------------------- |
| **Fastify**                 | 高性能 Node.js 框架，schema-first 设计与 contract-first 原则吻合；插件生态成熟 |
| **容器式运行**              | Fastify 官方推荐容器运行而非 serverless function 硬塞 |
| **Cloudflare Containers**   | Beta 阶段，但可作为"尽量留在 Cloudflare 体系"的过渡方案 |

### 2.3 Monorepo

| 选型                    | 理由                                                 |
| ----------------------- | ---------------------------------------------------- |
| **pnpm workspace**      | 原生支持 workspace protocol，磁盘效率高，lock 文件确定性强 |
| **Turborepo (可选)**    | 增量构建缓存，可后续引入                             |

---

## 3. 部署拓扑图

```
                        ┌─────────────────────────┐
                        │     Cloudflare CDN       │
                        │   (Global Edge Network)  │
                        └────────┬────────────────┘
                                 │
                    ┌────────────┼────────────────┐
                    │            │                │
            ┌───────▼──────┐  ┌─▼──────────────┐ │
            │ Cloudflare   │  │ Cloudflare     │ │
            │ Pages        │  │ Workers        │ │
            │ (Static +    │  │ (Edge logic,   │ │
            │  SSR routes) │  │  auth, routing)│ │
            └───────┬──────┘  └─┬──────────────┘ │
                    │           │                 │
                    └─────┬─────┘                 │
                          │                       │
                    ┌─────▼───────────────────┐   │
                    │  Cloudflare Containers  │   │
                    │  (Fastify API Server)   │   │
                    │                         │   │
                    │  ┌───────────────────┐  │   │
                    │  │ API Routes        │  │   │
                    │  │ AI Orchestrator   │  │   │
                    │  │ Business Logic    │  │   │
                    │  └───────────────────┘  │   │
                    └─────────┬───────────────┘   │
                              │                   │
                    ┌─────────▼───────────────┐   │
                    │  Database                │   │
                    │  (SQLite dev /           │   │
                    │   PostgreSQL prod)       │   │
                    └─────────────────────────┘   │
                                                  │
                    ┌─────────────────────────┐   │
                    │  External Services       │───┘
                    │  LLM · Broker · Market   │
                    │  News · Messaging        │
                    └─────────────────────────┘
```

---

## 4. 渲染策略矩阵

| 页面类型               | 渲染模式                | 运行位置              |
| ---------------------- | ----------------------- | --------------------- |
| Landing page           | SSG (prerender)         | Cloudflare CDN        |
| Education / Help       | SSG (prerender)         | Cloudflare CDN        |
| Dashboard              | SSR + hydration         | Pages Functions       |
| Chat                   | CSR (React island)      | Client browser        |
| Strategy Workspace     | SSR + React islands     | Pages Functions       |
| Task Tracker           | SSR + React islands     | Pages Functions       |
| Portfolio              | SSR + React islands     | Pages Functions       |
| Reports                | SSR + React islands     | Pages Functions       |
| Community Workshop     | SSR + React islands     | Pages Functions       |
| Settings               | CSR (React island)      | Client browser        |

---

## 5. 考虑过的替代方案

### 5.1 Vercel + Next.js

- **优点**：成熟的 SSR 框架，大社区
- **排除理由**：Vendor lock-in 更强；Next.js 全量 hydration 不如 Astro islands 按需；Vercel 函数运行时限制对 AI 长请求不友好

### 5.2 AWS (CloudFront + Lambda + ECS)

- **优点**：最灵活，生态最大
- **排除理由**：小团队运维成本高；配置复杂；成本不如 Cloudflare 可预测

### 5.3 纯 Cloudflare Workers (Hono/itty-router)

- **优点**：完全 serverless，冷启动快
- **排除理由**：Fastify 生态更丰富；Workers 的 CPU 时间限制对 AI orchestration 不友好；数据库连接池管理困难

### 5.4 保持 Docker Compose

- **优点**：v2 已验证，团队熟悉
- **排除理由**：无边缘分发；无混合渲染；扩展性差

---

## 6. 约束与风险

| 风险                               | 缓解策略                                         |
| ---------------------------------- | ------------------------------------------------ |
| Cloudflare Containers 仍为 Beta    | 备选：传统 VPS 容器部署 + Cloudflare CDN 前置    |
| Pages Functions 运行时限制         | 重计算逻辑放在 API 层而非 edge                   |
| SQLite → PostgreSQL 迁移           | 使用 ORM 抽象层，确保 SQL 兼容                   |
| Astro 生态相对 Next.js 小          | 核心依赖 React 生态，Astro 只做 shell            |

---

## 7. 数据库策略

| 阶段         | 数据库              | 理由                                   |
| ------------ | ------------------- | -------------------------------------- |
| 本地开发     | SQLite              | 零配置，单文件，快速迭代               |
| 集成测试     | SQLite (in-memory)  | 快速、隔离                             |
| 生产环境     | PostgreSQL 或 D1    | 待 ADR 定义；需评估 Cloudflare D1 成熟度 |

---

## 8. 安全防护

### 8.1 DDoS 与 Bot 防护

| 防护层 | 策略 | 实施位置 |
|--------|------|---------|
| L3/L4 DDoS | Cloudflare 内置（自动） | CDN Edge |
| L7 DDoS | Cloudflare Rate Limiting + WAF | CDN Edge |
| Bot Detection | Cloudflare Bot Management（JS Challenge / Turnstile） | CDN Edge |
| API Rate Limit | Fastify 应用层 rate limit（per-IP + per-user） | API Container |
| 暴力破解 | 登录失败锁定（M-02 §14.1） | API Container |

**Cloudflare WAF 规则**：

| 规则 | 动作 | 说明 |
|------|------|------|
| SQL Injection 特征 | Block | Cloudflare Managed Ruleset |
| XSS 特征 | Block | Cloudflare Managed Ruleset |
| 非常见 HTTP 方法（TRACE, CONNECT） | Block | 自定义规则 |
| 无 User-Agent 请求 | Challenge | 过滤基础 bot |
| 单 IP > 1000 req/min | Rate Limit → CAPTCHA | 阈值可调 |

**Cloudflare Turnstile 集成**：

| 页面 | Turnstile 类型 | 说明 |
|------|---------------|------|
| 注册页 | Managed | 始终验证 |
| 登录页 | Invisible → 触发后升级为 Managed | 正常用户无感知 |
| 密码重置 | Managed | 防止枚举攻击 |
| API endpoint | 不集成（依赖 JWT + rate limit） | API 调用走 token 认证 |

### 8.2 供应链安全

| 措施 | 工具 | 频率 |
|------|------|------|
| 依赖漏洞扫描 | `pnpm audit` + GitHub Dependabot | 每次 CI + 每日 |
| License 合规检查 | `license-checker-webpack-plugin` | 每次 CI |
| Lock 文件完整性 | `pnpm install --frozen-lockfile` | 每次 CI |
| 依赖更新策略 | Dependabot PR（patch 自动合并，minor/major 需 review） | 自动 |
| 子资源完整性 | CDN 资源使用 SRI hash | 构建时生成 |
| 构建可重现性 | Docker 固定 base image digest + pnpm frozen lockfile | 每次构建 |

**npm 包安全规则**：
- `pnpm install` 禁止 `postinstall` 脚本执行未知包（`pnpm config set ignore-scripts true` + 白名单 `pnpm.allowedScripts`）
- 新增直接依赖需 review：检查包的维护者、下载量、已知漏洞
- 禁止使用 `*` 或 `latest` 版本范围

---

## 9. 模块部署隔离（MOD-201）

v3 初期所有业务模块运行在同一 Cloudflare Container 进程中（monolith deployment）。模块隔离通过代码层面保证：

| 隔离层 | 实现 | 说明 |
|--------|------|------|
| **代码隔离** | 模块代码在 `apps/api/modules/{module}/` 独立目录 | 模块间通过 `packages/contracts/` 接口调用 |
| **数据隔离** | 每个模块只 import 自己的 Drizzle schema 表 | DB role 约束跨模块 SELECT 权限（见 ADR-004 §12） |
| **依赖隔离** | `packages/contracts/` 定义模块间接口 | 模块不直接 import 其他模块的内部实现 |
| **部署隔离（未来）** | v3 monolith → M4+ 按模块拆分为独立 Container | 拆分触发条件：单模块 CPU > 60% 或团队 > 5 人 |

**import 规则**（CI 强制）：

```
✅ apps/api/modules/strategy/ → packages/contracts/
✅ apps/api/modules/strategy/ → packages/domain/
❌ apps/api/modules/strategy/ → apps/api/modules/task/  (禁止跨模块直接导入)
```

## 10. Vendor Lock-in 缓解（MOD-210）

Cloudflare 作为主要基础设施供应商，需评估 lock-in 程度和退出策略：

| Cloudflare 服务 | Lock-in 程度 | 退出方案 | 迁移成本 |
|----------------|-------------|---------|---------|
| Pages (CDN + SSR) | 低 | Vercel / Netlify / 任何 CDN + Node.js SSR | Astro adapter 替换 |
| Containers | 低 | 任何 Docker 运行时（AWS ECS, GCP Cloud Run） | 标准 Docker 镜像，无 Cloudflare 专有 API |
| Workers (Edge) | 中 | Vercel Edge Functions / Deno Deploy | Workers API 有专有接口（`waitUntil` 等） |
| KV | 中 | Redis / Upstash / DynamoDB | Key-value 接口抽象（`packages/infra/src/kv-store.ts`） |
| Secrets | 低 | AWS Secrets Manager / HashiCorp Vault | 环境变量读取，无专有 API |
| R2 (对象存储) | 低 | AWS S3（API 兼容） | S3-compatible API |

**防 lock-in 策略**：
- 所有 Cloudflare 特有 API 调用封装在 `packages/infra/` 适配器内
- 业务模块不直接引用 `@cloudflare/*` SDK
- CI 检查：`grep -r "@cloudflare" apps/api/modules/` 应为空

## 11. 部署回滚策略（MOD-214）

| 回滚场景 | 回滚方式 | RTO | 说明 |
|----------|---------|-----|------|
| 前端部署失败 | Cloudflare Pages 一键回滚到上一 deployment | < 1min | Pages 保留历史 deployment |
| API 部署失败 | Container image tag 回退到上一版本 | < 5min | `wrangler deploy --image {previous-tag}` |
| DB Migration 失败 | Drizzle Kit 回滚 migration | < 15min | CI 要求每个 migration 有对应 down migration |
| 数据损坏 | Neon PITR（Point-in-Time Recovery） | < 15min | 恢复到故障前时间点 |

**部署顺序**（防止不兼容）：

```
1. DB Migration（向后兼容） → 验证成功
2. API Container 部署 → 健康检查通过
3. Frontend Pages 部署 → Smoke test 通过
4. 任一步骤失败 → 回滚当前步骤，不继续
```

## 12. 后续 ADR

- ADR-003: 数据库选型（PostgreSQL vs D1 vs Turso）
- ADR-004: 队列与调度方案（Cloudflare Queues vs 外部）
- ADR-005: 缓存策略（KV vs 内存 vs 外部 Redis）
