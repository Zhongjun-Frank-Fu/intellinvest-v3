# IntelliInvestment v3 — Technical Specification

| 字段 | 值 |
|------|------|
| 状态 | Draft |
| 版本 | 0.1.0 |
| 创建 | 2026-03-13 |
| 目标 | 将架构文档转化为可执行的代码实现指引 |

### 关联文档

| 文档 | 关联内容 |
|------|----------|
| [ADR-001](adr/ADR-001-deployment-topology.md) | 部署拓扑、渲染策略 |
| [ADR-004](adr/ADR-004-database-strategy.md) | 数据库选型、连接配置 |
| [ADR-005](adr/ADR-005-cache-queue-strategy.md) | 缓存/队列、Feature Flags |
| [ALLOC-02](allocation/alloc-implementation.md) | Monorepo 结构、包依赖图 |
| [PROJECT_CHARTER §9](PROJECT_CHARTER_v3.md) | 技术路线、仓库结构 |
| [CC-04](cc/cc-sync-protocols.md) | 通信协议、安全 Headers |
| [CC-10](cc/cc-error-retry-idempotency.md) | 错误处理、重试策略 |
| [CC-18](cc/cc-api-endpoint-registry.md) | API 端点注册表 |
| [CC-03](cc/cc-event-taxonomy.md) | EventBus 抽象、事件分类、去重规则 |
| [CC-05](cc/cc-ai-orchestration-flow.md) | AI 请求生命周期、PromptSpec、Streaming |
| [ADR-008](adr/ADR-008-token-budget.md) | Token 预算三层模型、成本追踪 |
| [TESTING_STRATEGY](TESTING_STRATEGY.md) | CI 管线、测试策略 |
| [PERFORMANCE_VERIFICATION](PERFORMANCE_VERIFICATION.md) | 性能验证规范（Budget/Benchmark/Load Test） |

---

## 1. Fastify API Bootstrap

> 引用：ADR-001 §2.2、ALLOC-02 §1-2

### 1.1 入口文件

```
apps/api/
├── server.ts          # 入口：创建 Fastify 实例 + 注册插件 + 启动监听
├── bootstrap.ts       # DI 容器初始化 + 模块注册
├── plugins/           # Fastify 插件（auth, audit, rate-limit）
└── modules/           # 业务模块（每模块一个子目录）
    ├── identity/
    ├── strategy/
    ├── task/
    ├── portfolio/
    ├── market/
    ├── reporting/
    ├── connector/
    ├── community/
    └── audit/
```

### 1.2 插件注册顺序

Fastify 插件注册顺序决定中间件执行链。以下为 **server.ts** 中的注册顺序：

```typescript
// 1. 基础设施插件
await app.register(fastifySensible);          // 标准错误响应
await app.register(fastifyCookie);            // Cookie 支持
await app.register(fastifyCors, corsOptions); // CORS 配置（→ CC-04 §8.2）

// 2. 安全与追踪
await app.register(tracePlugin);              // trace_id 注入（→ CC-04 §7）
await app.register(authPlugin);               // JWT 验证（→ M-02）
await app.register(rateLimitPlugin);          // 速率限制（→ CC-04 §10）

// 3. 审计
await app.register(auditPlugin);              // AuditEvent 记录（→ M-11）

// 4. 业务模块
await app.register(moduleLoader);             // 动态加载 modules/*/index.ts
```

### 1.3 生命周期钩子

| 钩子 | 职责 | 引用 |
|------|------|------|
| `onRequest` | 注入 trace_id（AsyncLocalStorage）、JWT 解析 | CC-04 §7、M-02 §6 |
| `preHandler` | 速率限制检查、权限校验 | CC-04 §10、M-02 §12 |
| `preSerialization` | 响应 Schema 校验（开发环境） | CC-10 §1 |
| `onResponse` | AuditEvent 记录、延迟指标收集 | M-11 §6、M-11 §13 |
| `onError` | 结构化错误日志、错误码映射 | CC-10 §1、CC-04 §9 |

### 1.4 模块加载

每个业务模块导出一个 Fastify 插件：

```typescript
// apps/api/modules/strategy/index.ts
import type { FastifyPluginAsync } from 'fastify';

const strategyModule: FastifyPluginAsync = async (app, opts) => {
  const strategyService = app.diContainer.resolve(TOKENS.StrategyService);

  app.post('/api/v3/strategies', createStrategyHandler(strategyService));
  app.get('/api/v3/strategies', listStrategiesHandler(strategyService));
  // ... more routes
};

export default strategyModule;
```

模块加载器按 ALLOC-02 §2 的映射表遍历 `modules/` 目录，动态注册每个模块插件。

### 1.5 优雅停机

```typescript
const signals = ['SIGTERM', 'SIGINT'] as const;
for (const signal of signals) {
  process.on(signal, async () => {
    app.log.info({ signal }, 'Graceful shutdown initiated');
    await app.close();            // 等待进行中请求完成（30s 超时）
    await db.destroy();           // 关闭数据库连接池
    process.exit(0);
  });
}
```

---

## 2. Drizzle ORM 配置

> 引用：ADR-004

### 2.1 Schema 定义模式

每个 Canonical Object 对应一个 schema 文件：

```
packages/domain/
├── schema/
│   ├── users.ts                # User, UserProfile
│   ├── strategies.ts           # UserGoal, Strategy, StrategyVersion
│   ├── tasks.ts                # Tactic, Task, DailyTask, TaskExecutionLog
│   ├── portfolios.ts           # Portfolio, Position, ExecutionIntent, OrderRequest
│   ├── market.ts               # MarketSnapshot, NewsItem, SentimentSnapshot
│   ├── reports.ts              # Report, ReportVersion
│   ├── ai.ts                   # PromptSpec, AIRun
│   ├── connectors.ts           # ConnectorAccount, ConnectorAction
│   ├── community.ts            # PublishedStrategy, StrategyReview, CloneRecord
│   └── audit.ts                # AuditEvent
├── relations.ts                # 跨表关系定义
└── index.ts                    # 统一导出
```

```typescript
// packages/domain/schema/strategies.ts
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { pgTable, varchar, timestamp, jsonb } from 'drizzle-orm/pg-core';

// 双方言导出：开发用 SQLite, 生产用 PostgreSQL
export const strategies = pgTable('strategies', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('user_id', { length: 36 }).notNull(),
  name: varchar('name', { length: 200 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('draft'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
```

### 2.2 Migration 工作流

| 环境 | 命令 | 说明 |
|------|------|------|
| 本地开发 | `pnpm drizzle-kit push` | 直接同步 schema 到 SQLite（无 migration 文件） |
| 生产部署 | `pnpm drizzle-kit generate` → `pnpm drizzle-kit migrate` | 生成 SQL migration 文件 → 执行 |
| 回滚 | `pnpm drizzle-kit drop` | 回退最近一次 migration |

**Migration 规则**（→ ADR-001 §11）：
- 每个 migration 必须有对应的 down migration
- 生产 migration 必须向后兼容（先加列后删列，分两次部署）
- CI 在部署前自动运行 `drizzle-kit migrate`

### 2.3 双方言配置

```typescript
// packages/domain/drizzle.config.ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './schema/index.ts',
  driver: process.env.DB_DRIVER === 'pg' ? 'pg' : 'better-sqlite3',
  dbCredentials: process.env.DB_DRIVER === 'pg'
    ? { connectionString: process.env.DATABASE_URL! }
    : { url: process.env.SQLITE_PATH || ':memory:' },
  out: './migrations',
});
```

### 2.4 连接配置

| 参数 | 开发 (SQLite) | 生产 (Neon PG) | 引用 |
|------|--------------|----------------|------|
| Driver | better-sqlite3 | @neondatabase/serverless | ADR-004 §3.1 |
| Pool size | N/A | 10 | ADR-004 §7 |
| Query timeout | N/A | 10s | ADR-004 §7 |
| Connection timeout | N/A | 5s | ADR-004 §7 |
| SSL | N/A | TLS 1.3（Neon 强制） | ADR-004 §11 |

### 2.5 数据播种

```
packages/testing/
├── fixtures/
│   ├── users.ts          # 测试用户（3 角色：普通/高级/管理员）
│   ├── strategies.ts     # 示例策略（含 StrategyVersion）
│   ├── tasks.ts          # 示例任务链
│   └── market.ts         # 模拟市场快照
├── factories/            # 动态数据工厂（faker.js）
└── seed.ts               # 入口：pnpm seed
```

---

## 3. DI 容器与模块注册

> 引用：ALLOC-02 §7、MOD-208

### 3.1 v3 方案：手动构造函数注入

v3 不引入 DI 框架（如 awilix、tsyringe），采用轻量手动注入：

```typescript
// apps/api/bootstrap.ts
import { createContainer } from './container';

export async function bootstrap(app: FastifyInstance) {
  const db = await createDatabase();
  const container = createContainer(db);

  // 将 container 挂载到 Fastify 实例
  app.decorate('diContainer', container);
}
```

### 3.2 Container 实现

```typescript
// apps/api/container.ts
import { TOKENS } from '@intellinvest/contracts';

export function createContainer(db: DrizzleInstance) {
  // 1. Repositories（数据层）
  const userRepo = new UserRepository(db);
  const strategyRepo = new StrategyRepository(db);
  const taskRepo = new TaskRepository(db);
  // ...

  // 2. Cross-module Contracts（→ ALLOC-02 §7.1）
  const strategyTaskContract = new StrategyTaskContractImpl(strategyRepo);
  const auditContract = new AuditContractImpl(auditRepo);

  // 3. Services（业务层）
  const strategyService = new StrategyService(strategyRepo, aiOrchestrator, auditContract);
  const taskService = new TaskService(taskRepo, strategyTaskContract, aiOrchestrator, auditContract);

  return {
    resolve: <T>(token: symbol): T => registry.get(token) as T,
  };
}
```

### 3.3 模块契约接口

所有跨模块调用通过 `packages/contracts/` 定义的接口：

```typescript
// packages/contracts/src/module-contracts.ts
export interface StrategyTaskContract {
  getStrategyVersionForTaskGeneration(versionId: string): Promise<StrategyVersionView>;
}

export interface AuditContract {
  recordAuditEvent(event: AuditEvent): void;  // fire-and-forget
}

export interface MarketDataContract {
  getLatestSnapshot(): Promise<MarketSnapshot>;
  getAssetQuote(symbol: string): Promise<AssetQuote>;
}

// Token 定义
export const TOKENS = {
  StrategyTaskContract: Symbol('StrategyTaskContract'),
  AuditContract: Symbol('AuditContract'),
  MarketDataContract: Symbol('MarketDataContract'),
  // ...
} as const;
```

### 3.4 依赖图强制执行

DI 注册顺序匹配 ALLOC-02 §4 包依赖图：
1. Repositories（数据层，无跨模块依赖）
2. Cross-module Contracts（模块间接口实现）
3. Services（注入 contracts + repos）
4. Routes（注入 services）

ESLint `import/no-restricted-paths` 规则在 CI 中强制执行（→ ALLOC-02 §7.2）。

---

## 4. Astro + React Islands 集成

> 引用：M-01 Web Experience、ADR-001 §2.1/§4

### 4.1 项目结构

```
apps/web/
├── src/
│   ├── pages/             # Astro 文件路由
│   │   ├── index.astro            # Landing (SSG)
│   │   ├── education/[...slug].astro  # 教育内容 (SSG)
│   │   ├── dashboard.astro        # Dashboard (SSR)
│   │   ├── strategies/[id].astro  # 策略详情 (SSR)
│   │   ├── tasks.astro            # 任务列表 (SSR)
│   │   ├── portfolio.astro        # 组合 (SSR)
│   │   ├── reports.astro          # 报告 (SSR)
│   │   ├── community.astro        # 社区 (SSR)
│   │   └── settings.astro         # 设置 (SSR → CSR island)
│   ├── layouts/
│   │   ├── BaseLayout.astro       # 公共布局（head, nav, footer）
│   │   └── AppLayout.astro        # 认证后布局（sidebar, breadcrumb）
│   ├── components/        # Astro 纯静态组件
│   ├── islands/           # React 交互组件（hydrated）
│   │   ├── ChatPanel.tsx          # Chat (client:load)
│   │   ├── TaskTracker.tsx        # 任务追踪 (client:visible)
│   │   ├── PortfolioChart.tsx     # 组合图表 (client:visible)
│   │   ├── StrategyWorkspace.tsx  # 策略工作台 (client:load)
│   │   └── ApprovalPanel.tsx      # 审批面板 (client:load)
│   └── stores/            # nanostores (跨 island 状态)
│       ├── auth.ts                # 认证状态
│       ├── notifications.ts       # 通知状态
│       └── market.ts              # 实时市场数据
├── public/                # 静态资源
├── astro.config.mjs       # Astro 配置（含 @astrojs/cloudflare）
└── package.json
```

### 4.2 渲染策略

| 页面 | 渲染模式 | Hydration 指令 | 引用 |
|------|----------|---------------|------|
| Landing / Education | SSG (prerender: true) | 无 React island | ADR-001 §4 |
| Dashboard | SSR | `client:load`（关键 islands） | ADR-001 §4 |
| Strategy / Task / Portfolio | SSR + islands | `client:visible`（图表）、`client:load`（工作台） | ADR-001 §4 |
| Chat | SSR shell + CSR island | `client:load`（ChatPanel） | M-01 §6.2 |
| Settings | SSR shell + CSR island | `client:load` | — |

### 4.3 跨 Island 状态管理

使用 [nanostores](https://github.com/nanostores/nanostores) 实现跨 React island 的共享状态：

```typescript
// apps/web/src/stores/auth.ts
import { atom } from 'nanostores';
import type { UserProfile } from '@intellinvest/contracts';

export const $currentUser = atom<UserProfile | null>(null);
export const $isAuthenticated = atom(false);
```

**规则**（→ SSOT_MATRIX §3）：
- nanostores 仅保存 UI 状态和缓存，**不是** Canonical Data 源
- 数据来源始终是 API 响应
- 缓存失效策略：页面导航时 revalidate、SWR stale-while-revalidate

### 4.4 API 客户端

```typescript
// apps/web/src/lib/api.ts
import type { APIResponse, APIError } from '@intellinvest/contracts';

const API_BASE = import.meta.env.PUBLIC_API_URL || '/api/v3';

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
    credentials: 'include',  // Cookie-based JWT
  });

  if (!res.ok) {
    const error: APIError = await res.json();
    throw new ApiError(error.error_code, error.error_message);
  }

  const body: APIResponse<T> = await res.json();
  return body.data;
}
```

### 4.5 构建输出

```javascript
// apps/web/astro.config.mjs
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';

export default defineConfig({
  output: 'hybrid',              // SSG 默认，per-page 标注 SSR
  adapter: cloudflare(),
  integrations: [react()],
});
```

---

## 5. pnpm Workspace 配置

> 引用：ALLOC-02 §1、PROJECT_CHARTER §9.1

### 5.1 Workspace 定义

```yaml
# pnpm-workspace.yaml
packages:
  - 'apps/*'
  - 'packages/*'
```

### 5.2 内部依赖协议

```jsonc
// apps/api/package.json
{
  "dependencies": {
    "@intellinvest/domain": "workspace:*",
    "@intellinvest/contracts": "workspace:*",
    "@intellinvest/ai": "workspace:*",
    "@intellinvest/connectors": "workspace:*"
  }
}
```

### 5.3 脚本约定

| 脚本 | 根目录命令 | 说明 |
|------|-----------|------|
| `dev` | `pnpm dev` | Turbo 并行启动 api + web |
| `build` | `pnpm build` | Turbo 拓扑序构建全部 |
| `test` | `pnpm test` | Turbo 并行运行全部测试 |
| `test:unit` | `pnpm --filter @intellinvest/* test:unit` | 仅 packages/ 单元测试 |
| `typecheck` | `pnpm typecheck` | 全量 TypeScript 类型检查 |
| `lint` | `pnpm lint` | ESLint 全量（含 import 规则） |
| `seed` | `pnpm --filter @intellinvest/testing seed` | 数据库播种 |
| `db:generate` | `pnpm --filter @intellinvest/domain db:generate` | 生成 migration |
| `db:migrate` | `pnpm --filter @intellinvest/domain db:migrate` | 执行 migration |
| `validate:schemas` | `pnpm --filter @intellinvest/contracts validate:schemas` | Schema 校验 |

### 5.4 包边界规则

使用 `eslint-plugin-boundaries` 强制包依赖方向（→ ALLOC-02 §4）：

```jsonc
// .eslintrc.js (根目录)
{
  "settings": {
    "boundaries/elements": [
      { "type": "app", "pattern": "apps/*" },
      { "type": "package", "pattern": "packages/*" }
    ]
  },
  "rules": {
    "boundaries/element-types": ["error", {
      "default": "disallow",
      "rules": [
        { "from": "app", "allow": ["package"] },
        { "from": "package", "allow": ["package"] }
      ]
    }]
  }
}
```

### 5.5 共享 tsconfig

```
tsconfig.base.json       # 公共配置（strict, moduleResolution, paths）
├── tsconfig.node.json    # Node.js target (apps/api, packages/*)
└── tsconfig.web.json     # Browser target (apps/web)
```

---

## 6. 环境与密钥管理

> 引用：ADR-001、ADR-005 §3.4

### 6.1 .env 文件结构

```
.env.example          # 提交到 Git，包含所有变量名和默认值
.env.local            # 本地覆盖，.gitignore 排除
.env.test             # 测试环境（CI 用）
```

### 6.2 变量分类

| 类别 | 变量 | 示例值 | 环境 |
|------|------|--------|------|
| **DB** | `DB_DRIVER` | `sqlite` / `pg` | 全部 |
| | `DATABASE_URL` | `postgres://...` | prod |
| | `SQLITE_PATH` | `./dev.db` | dev |
| **AI** | `AI_PROVIDER` | `anthropic` | 全部 |
| | `ANTHROPIC_API_KEY` | `sk-ant-...` | 全部 |
| | `OPENAI_API_KEY` | `sk-...` | 全部（fallback） |
| **Auth** | `JWT_SECRET` | (random 256-bit) | 全部 |
| | `JWT_EXPIRY` | `15m` | 全部 |
| | `REFRESH_TOKEN_EXPIRY` | `7d` | 全部 |
| **Broker** | `BROKER_API_KEY` | — | prod |
| | `BROKER_SANDBOX` | `true` / `false` | dev/prod |
| **Feature** | `FF_COMMUNITY_ENABLED` | `false` | 全部 |
| | `FF_STREAMING_ENABLED` | `true` | 全部 |

### 6.3 Cloudflare Secrets

生产环境敏感变量通过 Cloudflare Secrets 管理：

```bash
# 设置 secret
wrangler secret put ANTHROPIC_API_KEY
wrangler secret put DATABASE_URL
wrangler secret put JWT_SECRET

# 在 wrangler.toml 中引用
# [vars]
# DB_DRIVER = "pg"
# AI_PROVIDER = "anthropic"
```

### 6.4 本地开发 Quick Start

```bash
# 1. Clone & Install
git clone <repo-url> && cd intellinvest-v3
pnpm install

# 2. Environment
cp .env.example .env.local
# 编辑 .env.local 填入 AI API key

# 3. Database Seed
pnpm seed                   # SQLite 自动创建 + 示例数据

# 4. Start Dev Server
pnpm dev                    # 同时启动 API (localhost:3000) + Web (localhost:4321)
```

### 6.5 环境变量校验

启动时使用 zod 校验环境变量，缺少必要变量立即报错：

```typescript
// packages/config/src/env.ts
import { z } from 'zod';

const envSchema = z.object({
  DB_DRIVER: z.enum(['sqlite', 'pg']).default('sqlite'),
  DATABASE_URL: z.string().optional(),
  SQLITE_PATH: z.string().default('./dev.db'),
  AI_PROVIDER: z.enum(['anthropic', 'openai']).default('anthropic'),
  ANTHROPIC_API_KEY: z.string().min(1, 'ANTHROPIC_API_KEY is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 chars'),
  // ...
});

export const env = envSchema.parse(process.env);
```

---

## 7. 代码生成管线

> 引用：JSON_SCHEMA_REGISTRY、CC-18

### 7.1 Schema 源头

所有 JSON Schema 文件存放在 `packages/contracts/schemas/`（→ JSON_SCHEMA_REGISTRY §1）：

```
packages/contracts/schemas/
├── api/           # API Envelope, Error, Pagination
├── ai/            # AIRequest, AIResponse, Use-case I/O
├── domain/        # 领域实体 Schema
└── events/        # Event Payload Schema
```

### 7.2 Type Generation 管线

```
JSON Schema (.schema.json)
       │
       ▼
json-schema-to-typescript (build step)
       │
       ▼
TypeScript types (.d.ts)         ← packages/contracts/generated/
       │
       ▼
Ajv compiled validators (.js)   ← packages/contracts/validators/
```

```jsonc
// packages/contracts/package.json
{
  "scripts": {
    "generate:types": "json2ts -i schemas/**/*.schema.json -o generated/",
    "generate:validators": "node scripts/compile-ajv.mjs",
    "validate:schemas": "ajv validate -s schemas/**/*.schema.json",
    "build": "pnpm generate:types && pnpm generate:validators && tsup"
  }
}
```

### 7.3 Ajv 验证器

构建时编译 Ajv 验证器，运行时直接调用（无解析开销）：

```typescript
// packages/contracts/scripts/compile-ajv.mjs
import Ajv from 'ajv';
import standaloneCode from 'ajv/dist/standalone/index.js';

const ajv = new Ajv({ code: { source: true }, allErrors: true });
// 加载所有 schema → 生成 standalone validator 函数
```

### 7.4 OpenAPI 生成

基于 CC-18 API 端点注册表 + JSON Schema 自动生成 OpenAPI 3.1 文档：

```bash
# CI 中运行
pnpm --filter @intellinvest/contracts run generate:openapi
# 产出：packages/contracts/dist/openapi.yaml
```

### 7.5 CI Schema 校验

TESTING_STRATEGY §4.1 Stage 1 中运行：

```bash
pnpm --filter @intellinvest/contracts validate:schemas
# 检查所有 schema 符合 JSON Schema Draft 2020-12
# 检查所有生成类型与 schema 同步
```

---

## 8. 开发工作流

> 引用：TESTING_STRATEGY §4

### 8.1 本地开发

```bash
pnpm dev
# ├─ apps/api: tsx watch → http://localhost:3000
# └─ apps/web: astro dev → http://localhost:4321
#    (proxy /api/* → localhost:3000)
```

Turbo 并行执行，文件变更自动重启。

### 8.2 热重载

| 层 | 工具 | 触发 |
|-----|------|------|
| Web (Astro/React) | Vite HMR | 文件保存 → 浏览器即时更新 |
| API (Fastify) | tsx watch | 文件保存 → 进程重启（~1s） |
| packages/* | tsup watch | 文件保存 → 重编译 → 消费者感知 |

### 8.3 分支策略

```
main                    # 生产分支（保护，需 PR 合并）
├── feature/m02-jwt-auth     # 功能分支（module-description）
├── feature/cc05-streaming   # CC 相关功能
├── fix/e3001-strategy-null  # Bug 修复（error-code-description）
└── chore/deps-update        # 维护任务
```

### 8.4 PR 检查清单

- [ ] 类型检查通过（`pnpm typecheck`）
- [ ] Lint 通过（`pnpm lint`，含 import 规则）
- [ ] 单元测试通过（覆盖率达标）
- [ ] Schema 校验通过（`pnpm validate:schemas`）
- [ ] 新增 API 端点已在 CC-18 注册
- [ ] 新增 Event 已在 CC-03 注册
- [ ] 新增错误码已在 CC-10 注册
- [ ] Migration 有对应 down migration（如涉及 DB 变更）

---

## 9. 部署管线

> 引用：ADR-001 §11、ALLOC-01 §9

### 9.1 Staging 环境

每个 PR 自动创建 Cloudflare Pages Preview Deployment：
- URL: `https://{branch}.intellinvest.pages.dev`
- API: 共享 staging 数据库（Neon branch）
- AI: 使用 staging API key（低配额）

### 9.2 Production 部署

合并到 `main` 分支后自动触发：

```
1. CI 全流程通过（lint → typecheck → build → test）
2. DB Migration（向后兼容）→ 验证成功
3. API Container 部署 → 健康检查通过
4. Frontend Pages 部署 → Smoke test 通过
5. 任一步骤失败 → 回滚当前步骤
```

### 9.3 部署顺序与回滚

| 步骤 | 部署目标 | 回滚方式 | RTO |
|------|----------|---------|-----|
| 1 | DB Migration | `drizzle-kit drop` | < 15min |
| 2 | API Container | Image tag 回退 | < 5min |
| 3 | Frontend Pages | Cloudflare 一键回滚 | < 1min |

（→ ADR-001 §11 部署回滚策略）

### 9.4 环境矩阵

| 配置项 | dev | staging | prod |
|--------|-----|---------|------|
| Frontend | Astro dev server | Cloudflare Pages Preview | Cloudflare Pages |
| API | tsx watch (localhost) | Cloudflare Containers | Cloudflare Containers |
| Database | SQLite (本地文件) | Neon branch | Neon main |
| AI Provider | Anthropic (低配额) | Anthropic (staging key) | Anthropic (prod key) |
| Cache | In-memory Map | Cloudflare KV (staging) | Cloudflare KV (prod) |
| Queue | 直接函数调用 | Cloudflare Queues | Cloudflare Queues |

---

## 10. 日志聚合策略

> **覆盖 QAR**: QA-08-L（日志策略）、QA-08-A（告警规则）

### 10.1 日志架构

```
Application Code
  ↓ 结构化 JSON 日志 (pino)
Cloudflare Workers Logpush
  ↓ 实时推送
R2 Bucket (日志归档)
  ↓ 按需查询
Cloudflare Analytics Engine (指标聚合)
```

### 10.2 日志库配置

```typescript
// packages/logging/src/logger.ts
import pino from 'pino';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  formatters: {
    level: (label) => ({ level: label }),
  },
  mixin: () => ({
    service: process.env.SERVICE_NAME,
    env: process.env.NODE_ENV,
  }),
});

// 每个请求注入 trace_id + user_id
export function createRequestLogger(traceId: string, userId: string) {
  return logger.child({ trace_id: traceId, user_id: userId });
}
```

### 10.3 Logpush 配置

| 日志源 | 目标 | 保留期 | 格式 |
|--------|------|--------|------|
| Workers 请求日志 | R2 `logs/workers/` | 90 天 | NDJSON |
| AI 调用日志 | R2 `logs/ai/` | 1 年 | NDJSON |
| 审计日志 | Neon PostgreSQL | 2 年 | DB rows |
| 前端错误 | Cloudflare Web Analytics | 30 天 | 自动 |

### 10.4 日志查询

- **实时调试**：`wrangler tail` 实时流式查看 Worker 日志
- **历史查询**：R2 日志 + `jq` 按 trace_id/user_id/时间范围过滤
- **聚合分析**：Analytics Engine SQL API 按维度聚合指标

---

## 11. 水平扩展策略

> **覆盖 QAR**: QA-09（可伸缩性）

### 11.1 当前定位

v3 初期目标 < 1,000 用户，架构**预留伸缩点但不提前实现**。以下定义各层的扩展策略和触发条件。

### 11.2 扩展触发条件

| 指标 | 当前容量 | 告警阈值 | 扩展触发 | 扩展方式 |
|------|---------|----------|---------|----------|
| API RPS | ~450 (单 Container) | > 300 RPS 持续 5min | > 400 RPS | 增加 Container 实例数 |
| DB 连接数 | 100 (Neon pooler) | > 80 | > 90 | 启用 Read Replica |
| AI 并发请求 | 10 (per provider) | > 8 | > 10 | 增加 provider 配额或负载均衡 |
| 内存使用 | 256MB (Container) | > 200MB | > 230MB | 增加 Container 内存配额 |
| 前端 CDN 带宽 | Cloudflare 无限 | N/A | N/A | 自动（Cloudflare CDN） |

### 11.3 分层扩展路径

```
Phase 1 (< 1K users): 单 Container + Neon 单实例
  ↓ 触发条件: RPS > 400 或 DB 连接 > 90
Phase 2 (1K-5K users): 多 Container + Neon Read Replica
  ↓ 触发条件: RPS > 2000 或模块间耦合成为开发瓶颈
Phase 3 (5K+ users): 模块拆分为独立服务 + 独立数据库
  ↓ 触发条件: 团队 > 10 人或需要独立扩缩
Phase 4 (10K+ users): 多区域部署 + CDN 边缘计算
```

### 11.4 模块拆分优先级（Phase 3 预案）

| 优先级 | 模块 | 拆分理由 |
|--------|------|----------|
| 1 | M-06 Market Intelligence | 独立 sync 节奏；数据量最大；可独立扩缩 |
| 2 | M-08 AI Orchestrator | AI 调用延迟高；独立资源隔离；独立 token 预算 |
| 3 | M-11 Audit & Ops | 写入量大（append-only）；可独立分区和归档 |
| 4 | 其余模块 | 按需拆分，保持单体直到有明确瓶颈 |

（→ ADR-001 §7 扩展策略、QA-09-S01~S03）

---

## 12. EventBus 与事件驱动架构

> 引用：CC-03、ADR-005 §5

### 12.1 IEventBus 接口

所有模块通过统一接口发布/订阅事件，底层可切换：

```typescript
// packages/domain/src/events/event-bus.ts
interface IEventBus {
  publish(event: DomainEvent): Promise<void>;       // fire-and-forget
  subscribe(eventType: string, handler: EventHandler): void;
  unsubscribe(eventType: string, handler: EventHandler): void;
}

type EventHandler = (event: DomainEvent) => Promise<void>;
```

### 12.2 DomainEvent 信封

```typescript
interface DomainEvent<T> {
  event_id: string;          // UUID v7
  event_type: string;        // dot notation: "strategy.version.created"
  timestamp: string;         // ISO 8601
  trace_id: string;          // from AsyncLocalStorage
  actor_id: string;          // user_id | "system"
  actor_type: 'user' | 'system' | 'ai';
  source_module: string;     // "strategy" | "task" | ...
  payload: T;
  schema_version: string;    // "1.0.0"
}
```

### 12.3 双实现切换

| 阶段 | 实现 | 包路径 | 切换方式 |
|------|------|--------|---------|
| M1-M2 | `InProcessEventBus` | `packages/domain/src/events/in-process-bus.ts` | 基于 Node.js EventEmitter |
| M5+ | `QueueEventBus` | `packages/domain/src/events/queue-bus.ts` | 基于 Cloudflare Queues |

切换通过工厂 + 环境变量 `EVENT_BUS_IMPL=in-process|queue` 控制（→ ADR-005 §3.4 Feature Flag `queue_event_bus`）。

### 12.4 DI 注册

```typescript
// apps/api/bootstrap.ts（§3 Container 中新增）
const eventBus = createEventBus(env.EVENT_BUS_IMPL);  // factory
container.register(TOKENS.EventBus, eventBus);

// 模块注册事件处理器
taskModule.registerEventHandlers(eventBus);   // subscribe to strategy.status.changed
reportModule.registerEventHandlers(eventBus); // subscribe to strategy.version.created
auditModule.registerEventHandlers(eventBus);  // subscribe to all write events
```

### 12.5 事件去重

| 层级 | 窗口 | 存储 |
|------|------|------|
| 发布侧 | 5 分钟（金融类 15-30 分钟） | 内存 Set（单实例）/ KV（多实例） |
| 消费侧 | ≥ 5 分钟 | 各消费方自维护 |

基于 `event_id` 去重。金融类事件 `execution.order.*` 去重窗口 30 分钟（→ CC-03 §8.2）。

### 12.6 Schema 校验

```typescript
// EventBus.publish 内部
import { validateEventPayload } from '@intellinvest/contracts';

async publish(event: DomainEvent): Promise<void> {
  validateEventPayload(event);          // dev: throw; prod: warn + continue
  // ... emit / enqueue
}
```

Schema 文件位于 `packages/contracts/schemas/events/{event_type}.v1.json`，CI 运行 `schema:compat` 检查向后兼容性。

---

## 13. Cloudflare 基础设施集成（KV / Queues / Cron）

> 引用：ADR-005

### 13.1 两层缓存架构

```
Request → L1 Memory (lru-cache, μs) → L2 Cloudflare KV (< 10ms) → DB (source of truth)
```

#### L1 进程内存缓存

```typescript
// packages/cache/src/memory-cache.ts
import { LRUCache } from 'lru-cache';

export function createMemoryCache<T>(config: { maxSize: number; ttlMs: number }) {
  return new LRUCache<string, T>({ max: config.maxSize, ttl: config.ttlMs, updateAgeOnGet: true });
}
```

| 实例 | maxSize | TTL | 数据 |
|------|---------|-----|------|
| promptCache | 100 | 10min | PromptSpec (active) |
| configCache | 50 | 5min | 系统配置 + Feature Flags |
| userContextCache | 500 | 30s | 热点 UserContext |

#### L2 Cloudflare KV

| Namespace | Key 格式 | TTL | 用途 |
|-----------|---------|-----|------|
| `CACHE_MARKET` | `snapshot:{date}` | 15min | 市场快照 |
| `CACHE_IMMUTABLE` | `sv:{id}:{ver}` / `rv:{id}:{ver}` | 永久 | 不可变版本 |
| `CACHE_LEADERBOARD` | `lb:{type}:{page}` | 1h | 排行榜预算 |
| `CACHE_GENERAL` | `{module}:{entity}:{id}` | 5min | 通用热数据 |

```typescript
// packages/cache/src/kv-cache.ts
export class KVCache {
  constructor(private kv: KVNamespace) {}
  async get<T>(key: string): Promise<T | null> { return await this.kv.get(key, 'json') as T | null; }
  async set<T>(key: string, value: T, ttlSeconds?: number) { await this.kv.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds }); }
  async invalidate(key: string) { await this.kv.delete(key); }
}
```

失效策略：Write-through invalidate（写后删 key）、TTL 过期、Event-driven invalidate、Immutable keying。

### 13.2 Cloudflare Queues

| Queue Name | 用途 | 并发 | 重试 |
|------------|------|------|------|
| `task-generation` | DailyTask 批量生成 | 1 (串行) | 3 次, 指数退避 |
| `report-generation` | 定时报告生成 | 3 | 2 次, 固定 30s |
| `market-refresh` | 市场数据刷新 | 1 | 2 次, 固定 10s |
| `audit-archive` | 审计数据归档 | 1 | 3 次, 指数退避 |
| `notification` | 通知发送 | 5 | 2 次, 固定 5s |

```typescript
// 消息格式
interface QueueMessage<T = unknown> {
  id: string;           // UUID v7
  type: string;         // "daily_task_generate"
  payload: T;
  trace_id: string;
  created_at: string;   // ISO 8601
  attempt: number;
}
```

消费者模式（→ ADR-005 §5.4）：重试耗尽 → DLQ `dlq-{queue_name}` → AuditEvent + 告警。

### 13.3 Cron Triggers

```toml
# wrangler.toml
[triggers]
crons = [
  "0 6 * * *",           # dailyTask 生成
  "*/15 9-16 * * 1-5",   # 市场快照刷新 (Mon-Fri)
  "0 7 * * 1",           # weekly report
  "0 7 1 * *",           # monthly report
  "0 * * * *",           # 排行榜预计算
  "0 2 1 * *",           # audit 归档
]
```

Cron Worker（`workers/cron/src/index.ts`）按 `event.cron` 分发到对应 Queue。

### 13.4 本地开发替代

| 生产 | 本地 | 说明 |
|------|------|------|
| Cloudflare KV | `Map` (in-memory) | MockKV 实现 KVNamespace 接口 |
| Cloudflare Queues | 直接函数调用 | 同步执行处理函数 |
| Cron Triggers | `pnpm run cron:{job}` | 手动触发脚本 |

---

## 14. AI Orchestrator 配置与成本控制

> 引用：CC-05、ADR-008

### 14.1 PromptSpec Registry

PromptSpec 存储在 `prompt_specs` 表，通过 L1 缓存（TTL: 5min）加速读取。

**生命周期**：`draft → active → deprecated → archived`

**PromptSpec meta.json 结构**：

```jsonc
{
  "prompt_id": "strategy-generate",
  "version": "1.2.0",
  "use_case": "strategy.generate",
  "model_preference": ["claude-sonnet-4-6", "gpt-4o"],
  "temperature": 0.7,
  "max_tokens": 4000,
  "input_schema": "$ref: ai-request-strategy-generate.schema.json",
  "output_schema": "$ref: ai-response-strategy.schema.json"
}
```

版本规则：output schema 不变 → minor（1.0→1.1）；schema 变更 → major（1.x→2.0）+ 旧版 deprecated。

### 14.2 Provider Adapter

```typescript
// packages/ai/src/providers/provider.ts
interface AIProvider {
  id: string;
  send(request: ProviderRequest): Promise<ProviderResponse>;
  stream(request: ProviderRequest): AsyncIterable<ProviderChunk>;
  healthCheck(): Promise<boolean>;
}
```

Provider 选择链：按 `model_preference` 优先级 → 检查健康状态 → unhealthy 时 fallback → 全部不可用返回 E4051。

### 14.3 SSE Streaming 协议

```
event: chunk
data: {"type": "text", "content": "Your portfolio has grown..."}

event: chunk
data: {"type": "text", "content": "I suggest rebalancing."}

event: action
data: {"action_type": "trade_propose", "label": "Buy SPY x5", ...}

event: done
data: {"message_id": "...", "ai_run_id": "...", "valid": true}
```

流式完成后拼接全部 chunks → JSON parse → output schema 校验 → AIRun 记录。校验失败时 `valid: false`，文字保留显示（降级）。心跳：每 10s `keepalive` event。客户端超时 60s。

### 14.4 Token Budget 三级模型

| 层级 | 范围 | v3 初始值 | 重置时间 |
|------|------|----------|---------|
| Global | 全平台/月 | 50,000,000 tokens | 每月 1 日 |
| Per-User Daily | 单用户/天 | 100,000 tokens | 00:00 UTC |
| Per-User Monthly | 单用户/月 | 2,000,000 tokens | 每月 1 日 |

**执行规则**：< 80% 正常 → 80-100% Soft Limit（`X-Token-Usage` 警告头）→ ≥ 100% Hard Limit（429 E5804）。

### 14.5 Pre-flight 成本估算

```typescript
// M-08 Public Contract
estimateChainCost(params: {
  use_case: string;
  chain_steps: string[];  // ['strategy.generate', 'tactic.generate', ...]
}): { estimated_tokens: number; sufficient: boolean; remaining: number }
```

`sufficient: false` 时向用户提示降级选项（仅生成策略不含 tactic/task，或等待次日重置）。

### 14.6 失败调用计费

| 失败阶段 | Input | Output | 计入预算 |
|----------|-------|--------|---------|
| Provider 超时 | ✅ | ❌ | 是 |
| Streaming 中断 | ✅ | 已接收部分 | 是 |
| Output schema 校验失败 | ✅ | ✅ | 是 |
| Fallback provider 成功 | 两次均计入 | 仅 fallback | 是 |
| 请求前校验失败 (E2xxx) | ❌ | ❌ | 否 |

核心原则：按实际消耗计量，与 Provider 计费口径一致。

---

## 15. 通信协议与安全 Headers

> 引用：CC-04

### 15.1 Error Envelope

```typescript
interface APIErrorResponse {
  success: false;
  error: {
    code: string;                          // "E3010"
    message: string;                       // 人类可读
    details?: Record<string, unknown>;     // 校验详情
  };
  meta: { trace_id: string; timestamp: string; };
}
```

错误码前缀：E1xxx 认证(401/403)、E2xxx 输入(422)、E3xxx 业务(409/422)、E4xxx 外部(502/503)、E5xxx AI(500/503)、E9xxx 内部(500)。

### 15.2 trace_id 传播

```
HTTP 入口 → X-Trace-Id header（读取或生成 UUID v7）
    → AsyncLocalStorage.run(traceId, handler)
        → 模块间调用：自动传播（同进程）
        → AI 请求：AIRequest.trace_meta.trace_id
        → 外部 API：写入请求 header
        → AuditEvent：从 context 读取
        → DomainEvent：写入 event.trace_id
```

### 15.3 超时/重试矩阵

| 外部系统 | 连接超时 | 读取超时 | 重试 | 退避 |
|----------|---------|---------|------|------|
| LLM API | 5s | 30s | 2 | 固定 2s |
| Broker API | 3s | 10s | 3 | 指数 1/2/4s |
| Market Data API | 3s | 5s | 2 | 指数 1/2s |
| News API | 3s | 5s | 1 | 无 |

重试条件：网络错误 / 408 / 429 / 5xx → 重试；400 / 401 / 403 / 404 / 422 → 不重试。

### 15.4 Security Headers

Fastify `onSend` hook 统一注入（→ CC-04 §8.3）：

| Header | 值 |
|--------|-----|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains; preload` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'nonce-{random}'; connect-src 'self' https://api.intellinvest.dev; frame-src 'none'; object-src 'none'` |

### 15.5 Rate Limiting

| 维度 | 限额 | 窗口 |
|------|------|------|
| per-IP | 100 req | 1 min |
| per-IP (login) | 5 req | 1 min |
| per-user | 300 req | 1 min |
| per-user (AI) | 10 req | 1 min |
| per-user (write) | 60 req | 1 min |

存储：生产 Cloudflare KV（`rl:{dim}:{id}:{window}`），本地内存 Map。算法：Fixed Window Counter。
超限返回 429 + `X-RateLimit-Limit` / `X-RateLimit-Remaining` / `X-RateLimit-Reset` / `Retry-After` headers。

### 15.6 CORS

白名单模式：`https://intellinvest.dev`、`https://app.intellinvest.dev`，开发环境加 `http://localhost:*`。`credentials: true`，`maxAge: 86400`。

---

## 16. 性能验证工具链

> 引用：PERFORMANCE_VERIFICATION

### 16.1 Bundle Size Gate

工具：[size-limit](https://github.com/ai/size-limit)。CI Stage 1 执行。

| 路由类型 | JS 限制 (gzipped) | 门禁 |
|----------|-------------------|------|
| SSG 页面 | < 50 KB | Error |
| SSR 页面 | < 100 KB | Error |
| 单 React Island | < 30 KB | Warn |

配置：`apps/web/.size-limit.json`。超限 → PR 自动 comment delta 报告。

### 16.2 Lighthouse CI

CI Stage 4 执行（PR only），配置 `lighthouserc.json`：

- `categories:performance` ≥ 0.8 (error)
- `categories:accessibility` ≥ 0.9 (error)
- `largest-contentful-paint` ≤ 3500ms (error)
- `cumulative-layout-shift` ≤ 0.15 (warn)

### 16.3 API Benchmark

工具：[autocannon](https://github.com/mcollina/autocannon)。Nightly Job（UTC 03:00）。

9 个场景覆盖核心端点（portfolio < 100ms, tasks < 100ms, market < 50ms, auth < 300ms 等）。
基线记录：`perf/baselines/{date}.json`。回归：p95 < 120% pass、120-150% warn、≥ 150% fail。

### 16.4 Load Testing

工具：[k6](https://k6.io/)。Pre-Milestone 执行。

| 场景 | VUs | Duration | Pass Criteria |
|------|-----|----------|---------------|
| Normal | 50 | 5 min | p95 < 200ms, err < 1% |
| Peak | 200 | 2 min | p95 < 500ms, err < 5% |
| AI Burst | 20 | 3 min | p95 < 15s, no timeout |
| Soak | 30 | 30 min | 无内存泄漏, p95 稳定 |
| Ramp-up | 0→100/5min | 10 min | 无阶梯延迟突增 |

脚本位置：`perf/k6/scenarios/`。容量基线：`perf/capacity-baseline.json`。

### 16.5 OpenTelemetry

```typescript
// apps/api/plugins/trace.ts
const sdk = new NodeSDK({
  traceExporter: new OTLPTraceExporter({ url: process.env.OTEL_ENDPOINT }),
  instrumentations: [getNodeAutoInstrumentations()],
});
```

自定义 Span：`ai.generate`（provider/model/tokens）、`db.query`（table/op/duration）、`external.api`（provider/status）。

v3 使用 Cloudflare Analytics + 结构化日志；M3+ 引入 Grafana Cloud。

---

## 17. Market Data Adapter Architecture (added 2026-03-22)

> 引用：[M-06 Market Intelligence](modules/module-market-intelligence.md) · [CC-21 Market Data Governance](cc/cc-market-data-governance.md)

### 17.1 Adapter 分层

```
apps/api/src/modules/market/routes.ts    ← API 端点 (12 endpoints)
        │
        ├── L1: MarketCache (in-memory LRU)    ← apps/api/src/utils/market-cache.ts
        │
        ├── L2: MarketRepository (SQLite)      ← packages/domain/src/repositories/market.repository.ts
        │
        └── L3: MarketAdapterManager           ← packages/connectors/src/market-adapter-manager.ts
                 │
                 ├── MarketAdapterFactory        ← 按环境变量配置 provider 链
                 │
                 ├── MarketDataAdapter[] (quotes, indices, sectors, movers)
                 │   ├── FinnhubMarketDataAdapter    (P1, 60/min)
                 │   ├── FmpMarketDataAdapter        (P1, 300/day)
                 │   ├── AlphaVantageAdapter          (P2, 25/day, sectors/movers only)
                 │   ├── TwelveDataQuoteFallback     (P2, 800/day)
                 │   └── MassiveMarketDataAdapter     (P3, 5/min, delayed)
                 │
                 ├── TechnicalIndicatorAdapter[]
                 │   └── TwelveDataIndicatorAdapter   (P1, SMA/RSI/MACD/BB)
                 │
                 ├── NewsAdapter[]
                 │   ├── NewsdataNewsAdapter           (P1, 200/day)
                 │   ├── FinnhubNewsAdapter            (P2, 60/min)
                 │   └── MarketAuxNewsAdapter          (P3, 100/day)
                 │
                 ├── SocialSentimentAdapter[]
                 │   ├── FinnhubSentimentAdapter       (P1, Reddit+Twitter)
                 │   └── StockTwitsSentimentAdapter    (P2, free no key)
                 │
                 └── MockMarketDataAdapter (P99, all capabilities)
```

### 17.2 DI 容器集成

```typescript
// apps/api/src/container.ts (简化)
const adapterManager = createMarketAdapterManager(env);  // 按 API key 自动配置
container.marketAdapterManager = adapterManager;
container.marketCache = new MarketCache({ maxSize: 500 });
container.rateTracker = new RateTracker();
```

### 17.3 Cache TTL 预设

```typescript
// apps/api/src/utils/market-cache.ts
export const CACHE_TTL = {
  QUOTE: 60,          // 1 min
  INDEX: 300,         // 5 min
  INDICATOR: 1800,    // 30 min
  NEWS: 1800,         // 30 min
  SECTOR: 86400,      // 24 h
  MOVER: 86400,       // 24 h
  SENTIMENT: 900,     // 15 min
};
```

### 17.4 新 DB Schema

```typescript
// packages/domain/src/schema/market.ts (新增 4 表)
export const stockQuotes = sqliteTable('stock_quotes', { ... });         // upsert by symbol
export const technicalIndicators = sqliteTable('technical_indicators', { ... }); // upsert by symbol
export const sectorPerformance = sqliteTable('sector_performance', { ... });   // daily append
export const marketMovers = sqliteTable('market_movers', { ... });             // daily append
```

---

## 18. Task Generation Engine (added 2026-03-22)

> 引用：[M-04 Tactic & Task](modules/module-tactic-task.md) · [CC-06 Strategy-Task Flow](cc/cc-strategy-task-flow.md)

### 18.1 纯函数生成器

```typescript
// apps/api/src/services/task-generator.ts
function generateTasksFromTactics(
  tactics: TacticInput[],
  existingTasks: ExistingTask[],
  today: string
): NewTaskSpec[]
```

- **零 I/O**，完全可测试
- 频率映射: once/daily/weekly (week start Mon)/monthly (YYYY-MM)/quarterly (YYYY-Q#)
- 优先级映射: tactic.priority ≤2 → must, =3 → should, >3 → optional
- 限制: `TASK_GENERATE_MAX_PER_TACTIC=10`, `TASK_GENERATE_MAX_TOTAL=50`

### 18.2 编排器

```typescript
// apps/api/src/services/task-generation-orchestrator.ts
async function runTaskGeneration(userId, container, opts?): Promise<TaskGenerationResult>
```

流程: 获取活跃策略 → 归一化 tactics → 获取已有任务去重 → 调用生成器 → 批量插入 tasks + daily_tasks → 发布 `task.generated` 事件

### 18.3 事件级联

```typescript
// apps/api/src/events/task-subscribers.ts
strategy.activated  → runTaskGeneration() + notify user
strategy.archived   → cancel all pending tasks for strategy
strategy.paused     → cancel all pending tasks for strategy
tactic.updated      → notify user (actual update deferred)
tactic.deleted      → cancel all tasks for tactic
task.completed      → placeholder for position update
```

---

## 19. Chat v2 HSM Pipeline (added 2026-03-23)

> 引用：[CC-11 Chat Intent Routing](cc/cc-chat-intent-routing.md) · [CC-20 Chat Strategy Command](cc/cc-chat-strategy-command.md)

### 19.1 Pipeline 架构

```
POST /v3/chat (HSM_V2_ENABLED=true)
  │
  ├── Step 1: Load/migrate session state
  ├── Step 2: Semantic evaluation (intent detection + AI confirm fallback)
  ├── Step 3: Transition engine (state machine → next state)
  ├── Step 4: Directive execution (command dispatch → module handler)
  ├── Step 5: State persistence (conversation + session_state)
  └── Step 6: Response assembly (text + card_data + follow_ups + emotion)
```

### 19.2 Command Dispatch

```typescript
// apps/api/src/modules/chat/command-dispatcher.ts
const HANDLER_MAP = {
  strategy: handleStrategyCommand,
  goal: handleGoalCommand,
  task: handleTaskCommand,
  report: handleReportCommand,
  portfolio: handlePortfolioCommand,
};
// intent.category === 'command' && intent.target_module → HANDLER_MAP[module]
```

### 19.3 降级链

```
v2 HSM Pipeline → (AI failure) → v1 inline logic → (full failure) → static response + suggested actions
```

### 19.4 功能开关

- `HSM_V2_ENABLED` — 运行时切换 v1/v2
- Intent miss 自动日志 → `intentMisses` 表 → 模式补充数据集

---

## 20. Streaming Package (added 2026-03-23)

> 引用：`packages/streaming/` · Feature flag `FF_STREAMING_ENABLED`

### 20.1 架构

```
packages/streaming/
├── adapters/
│   ├── types.ts        # StreamBus interface
│   ├── memory.ts       # Dev: EventEmitter (last 1000/topic)
│   └── kafka.ts        # Prod: KafkaJS (idempotent, consumer groups, 7d retention)
├── topics/
│   ├── chat-input.ts   # User messages → pipeline
│   └── chat-responses.ts  # AI chunks + events + metrics
└── index.ts            # createStreamBus('memory'|'kafka')
```

### 20.2 Topic Schema

| Topic | Message Types | 用途 |
|-------|--------------|------|
| `chat.input` | ChatInputMessage | 用户消息入队 |
| `chat.responses` | text / emotion / card_partial / card_done / state / done / error | SSE 推送 |
| `chat.events` | semantic events with confidence | 语义跟踪 |
| `chat.metrics` | intent, tokens, latency, provider, model | 成本/性能分析 |

---

## 21. Card Rendering Architecture (added 2026-03-23)

> 引用：`apps/web/src/lib/card-renderers/` · `apps/web/src/islands/cards/`

### 21.1 三层流处理

```
Layer 2: StreamNormalizer   — Raw SSE → NormalizedEvent (emotion/chunk/done/error/state/tool)
Layer 1: ChatStateMachine   — NormalizedEvent → UI state (ClientPhase + ServerStateMirror)
Layer 0: ChatPanel reducer  — UI state → React render
```

### 21.2 双路径渲染

```
CardRenderer.tsx
  ├── CARD_MAP (React components, 20+ interactive types)
  │   ├── CardShell.tsx (wrapper: accent, header, footer)
  │   ├── CardAction.tsx (buttons: icon + label + variant)
  │   └── useCardActions.ts (sendMessage/navigate/showToast)
  │
  └── renderCardData() (HTML string generators, 42+ static types)
      └── card-renderers/ (8 modules: chart/goal/market/portfolio/report/strategy/task/types)
```

### 21.3 CardDataStore

```typescript
// LRU cache (20 entries) preserving full CardData beyond HTML rendering
// Without this, structured data (gaps, recommendations, trades) lost after render
cardDataStore.set(cardId, cardData);
// Action handlers retrieve: cardDataStore.get(cardId).data.gaps → apply_fitness_refinement
```

### 21.4 Incremental Rendering (v0.13 StructStream)

```
card_type arrives → skeleton shell
title arrives     → render title, skeleton body
data.price        → render price field
data.indicators   → render indicators
done              → remove all skeletons, CSS transition
```
