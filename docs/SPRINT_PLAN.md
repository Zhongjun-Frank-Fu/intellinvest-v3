# IntelliInvestment v3 — Sprint Plan

| 字段 | 值 |
|------|------|
| 状态 | Active — Sprint 0-7 已完成，S8-S10 进行中 |
| 版本 | 1.2.0 |
| 创建 | 2026-03-13 |
| 最后更新 | 2026-03-30（部署计划制定 + 配置文件就位） |
| 前提 | 架构文档体系 77 份已完成，代码骨架 5%（仅 monorepo 框架 + 46 JSON Schema） |

### 关联文档

| 文档 | 关联内容 |
|------|----------|
| [TECH_SPEC_v3.md](TECH_SPEC_v3.md) | §1-§16 实现指引 |
| [PROJECT_CHARTER_v3.md](PROJECT_CHARTER_v3.md) | 里程碑定义 M1-M5 |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | CI Pipeline 5 阶段 |
| [PERFORMANCE_VERIFICATION.md](PERFORMANCE_VERIFICATION.md) | 性能验证基准 |
| [ADR-004](adr/ADR-004-database-strategy.md) | Drizzle ORM 配置 |
| [ALLOC-02](allocation/alloc-implementation.md) | Monorepo 包依赖图 |

---

## 总览

### 现有资产

```
intellinvest-v3/
├── package.json              ✅ monorepo 根配置（turbo + pnpm 9.15）
├── pnpm-workspace.yaml       ✅ apps/* + packages/*
├── tsconfig.base.json        ✅ ES2022 + strict
├── turbo.json                ✅ build/dev/test/lint/typecheck/clean
├── apps/
│   ├── api/package.json      ✅ fastify 5.2 + tsx + vitest
│   └── web/package.json      ✅ astro 5.5 + react 19 + tailwind 4
├── packages/
│   ├── contracts/
│   │   ├── package.json      ✅ ajv 8.17 + json-schema-to-typescript 15
│   │   ├── schemas/          ✅ 46 个 .schema.json（ai/domain/events/api）
│   │   └── scripts/          ✅ compile-validators.mjs + validate-schemas.mjs
│   ├── domain/package.json   ✅ 依赖 contracts
│   ├── ai/package.json       ✅ 依赖 contracts + domain
│   ├── config/package.json   ✅ 零依赖
│   ├── connectors/package.json ✅ 依赖 contracts + domain
│   ├── testing/package.json  ✅ 依赖 contracts + domain
│   └── ui/package.json       ✅ 依赖 contracts，peer react 19
└── docs/                     ✅ 77 份架构文档
```

### 缺失资产（本计划交付目标）— 2026-03-17 更新

```
✅ 所有 src/ 目录（46+ 源文件 in apps/api, 44 in packages/domain, 20 in packages/ai）
✅ tsconfig.json per package
✅ vitest.config.ts
✅ .env.example
⚠️ wrangler.toml（需验证）
✅ .github/workflows/ci.yml
✅ Drizzle schema .ts 文件（15 表定义）
✅ TypeScript 类型生成产物（58 文件, 50+ 类型）
✅ Ajv validator 编译产物
```

### Sprint 时间线（2026-03-17 状态更新）

```
Sprint 0  ──  基础设施与依赖        (3 天)  ✅ 完成
Sprint 1  ──  contracts 代码生成管线  (2 天)  ✅ 完成（58 文件, 50+ 类型）
Sprint 2  ──  domain 数据层          (4 天)  ✅ 完成（15 表, 14 repos）
Sprint 3  ──  config + EventBus      (2 天)  ✅ 完成
Sprint 4  ──  API 骨架与 DI 容器     (4 天)  ✅ 完成（8 插件, DI 容器）
Sprint 5  ──  核心模块 CRUD          (5 天)  ✅ 完成（12 模块, 60+ 端点，远超目标）
Sprint 6  ──  AI Orchestrator        (5 天)  ✅ 完成（11 prompts, 2 providers, SSE）
Sprint 7  ──  前端骨架               (4 天)  ✅ 完成（41 页面, 13 islands）
Sprint 8  ──  CI/CD + 部署           (3 天)  ⚠️ 部分（CI yml ✅, deploy.yml ✅, fly.toml ✅, wrangler.toml ✅, 待实际部署验证）
Sprint 9  ──  集成测试 + E2E         (4 天)  ⚠️ 部分（14 测试文件，无 Playwright E2E）
Sprint 10 ──  性能基线 + 收尾        (2 天)  🔲 未开始
                                    ────────
                              已完成约 30/38 天
```

---

## Sprint 0: 基础设施与依赖 (3 天) ✅ 完成

> **目标**：补齐所有缺失的依赖声明、tsconfig、vitest 配置和环境变量模板，使 `pnpm install && pnpm typecheck` 零错误通过。

### S0-1: 补充缺失依赖 (Day 1)

**apps/api/package.json 新增**：

| 包 | 版本 | 用途 |
|----|------|------|
| `@fastify/cookie` | `^11.0.0` | Cookie 解析（JWT refresh） |
| `@fastify/sensible` | `^6.0.0` | 标准化错误响应 |
| `@fastify/rate-limit` | `^10.2.0` | 速率限制 |
| `pino` | `^9.6.0` | 结构化日志 |
| `pino-pretty` | `^13.0.0` (dev) | 开发日志格式化 |

**packages/domain/package.json 新增**：

| 包 | 版本 | 用途 |
|----|------|------|
| `drizzle-orm` | `^0.39.0` | ORM |
| `better-sqlite3` | `^11.8.0` | 开发环境 DB |
| `@neondatabase/serverless` | `^0.10.0` | 生产环境 DB |
| `@types/better-sqlite3` | `^7.6.0` (dev) | 类型定义 |
| `drizzle-kit` | `^0.30.0` (dev) | Migration 工具 |

**packages/config/package.json 新增**：

| 包 | 版本 | 用途 |
|----|------|------|
| `zod` | `^3.24.0` | 环境变量校验 |

**packages/ai/package.json 新增**：

| 包 | 版本 | 用途 |
|----|------|------|
| `@anthropic-ai/sdk` | `^0.39.0` | Claude API |
| `openai` | `^4.80.0` | GPT-4o Fallback |

**packages/ui/package.json 新增**：

| 包 | 版本 | 用途 |
|----|------|------|
| `nanostores` | `^0.11.0` | 跨 island 状态管理 |
| `@nanostores/react` | `^0.8.0` | React 绑定 |

**apps/web/package.json 新增**：

| 包 | 版本 | 用途 |
|----|------|------|
| `nanostores` | `^0.11.0` | 跨 island 状态 |
| `@nanostores/react` | `^0.8.0` | React 绑定 |

**根 package.json devDependencies 新增**：

| 包 | 版本 | 用途 |
|----|------|------|
| `@biomejs/biome` | `^1.9.0` | Lint + Format（替代 eslint+prettier 简化配置） |
| `size-limit` | `^11.2.0` | Bundle size gate |
| `@size-limit/file` | `^11.2.0` | size-limit 插件 |

### S0-2: tsconfig per package (Day 1)

每个 package/app 创建 `tsconfig.json`，继承根 `tsconfig.base.json`：

```
apps/api/tsconfig.json          → extends ../../tsconfig.base.json, outDir: dist, paths: @intellinvest/*
apps/web/tsconfig.json          → extends ../../tsconfig.base.json (Astro 管理)
packages/contracts/tsconfig.json → extends, rootDir: src, outDir: dist
packages/domain/tsconfig.json   → extends, rootDir: src, outDir: dist
packages/ai/tsconfig.json       → extends, rootDir: src, outDir: dist
packages/config/tsconfig.json   → extends, rootDir: src, outDir: dist
packages/connectors/tsconfig.json → extends, rootDir: src, outDir: dist
packages/testing/tsconfig.json  → extends, rootDir: src, outDir: dist
packages/ui/tsconfig.json       → extends, jsx: react-jsx, rootDir: src, outDir: dist
```

### S0-3: vitest 配置 (Day 2)

**根 vitest.workspace.ts**：

```typescript
export default [
  'apps/api',
  'packages/contracts',
  'packages/domain',
  'packages/ai',
  'packages/connectors',
  'packages/ui',
];
```

**每个 testable package 创建 vitest.config.ts**：

```typescript
// 示例：packages/domain/vitest.config.ts
import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      thresholds: { statements: 80, branches: 70, functions: 85 },
    },
  },
});
```

### S0-4: 环境变量模板 (Day 2)

**创建 `.env.example`**：

```env
# ─── Database ───
DB_DRIVER=sqlite
DATABASE_URL=
SQLITE_PATH=./dev.db

# ─── AI Providers ───
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=
OPENAI_API_KEY=

# ─── Auth ───
JWT_SECRET=change-me-in-production-at-least-32-chars
JWT_EXPIRY=15m
REFRESH_TOKEN_EXPIRY=7d

# ─── Feature Flags ───
FF_COMMUNITY_ENABLED=false
FF_STREAMING_ENABLED=true
EVENT_BUS_IMPL=in-process

# ─── Logging ───
LOG_LEVEL=info
SERVICE_NAME=intellinvest-api
NODE_ENV=development
```

**更新 `.gitignore`** 追加：

```
.env.local
*.db
dist/
coverage/
.astro/
.turbo/
node_modules/
```

### S0-5: 空 src 入口文件 (Day 2-3)

每个 package 创建 `src/index.ts` 占位，确保 `pnpm typecheck` 通过：

```
packages/contracts/src/index.ts    → export {} (待 Sprint 1 填充)
packages/domain/src/index.ts       → export {}
packages/ai/src/index.ts           → export {}
packages/config/src/index.ts       → export {}
packages/connectors/src/index.ts   → export {}
packages/testing/src/index.ts      → export {}
packages/ui/src/index.ts           → export {}
apps/api/src/server.ts             → console.log('API placeholder')
```

### S0 验收标准

```bash
pnpm install                    # ✅ 零错误
pnpm typecheck                  # ✅ 零错误
pnpm test                       # ✅ 零测试但不报错
cp .env.example .env.local      # ✅ 环境模板可用
```

---

## Sprint 1: contracts 代码生成管线 (2 天) ✅ 完成

> **目标**：从 46 个 JSON Schema 生成 TypeScript 类型 + Ajv validator，`pnpm --filter @intellinvest/contracts run build` 成功。

### S1-1: 类型生成 (Day 1)

```bash
cd packages/contracts
pnpm run generate:types
```

**产出**：`packages/contracts/types/` 下 ~46 个 `.d.ts` 文件

**验证**：

```typescript
// packages/contracts/src/types/index.ts — 重新导出所有生成类型
export type { User } from '../../types/domain/User.js';
export type { Strategy } from '../../types/domain/Strategy.js';
export type { Portfolio } from '../../types/domain/Portfolio.js';
// ... 所有 domain/ai/api/event 类型
```

### S1-2: Validator 编译 (Day 1)

```bash
pnpm run compile:validators
```

**产出**：`packages/contracts/validators/index.ts`

**验证**：

```typescript
import { validateDomainUser, assertValid } from '@intellinvest/contracts/validators';

const valid = validateDomainUser(data);
// 或
assertValid<User>('domain.user', data); // 不合规则抛 ValidationError
```

### S1-3: contracts 入口文件 (Day 2)

**packages/contracts/src/index.ts**：

```typescript
// 类型导出
export * from './types/index.js';

// Validator 导出
export { assertValid, getValidator } from '../validators/index.js';

// Schema ID 常量
export { SCHEMA_IDS } from './schema-ids.js';
```

**packages/contracts/src/schema-ids.ts**：

```typescript
export const SCHEMA_IDS = {
  DOMAIN_USER: 'domain.user',
  DOMAIN_STRATEGY: 'domain.strategy',
  // ... 所有 46 个 schema ID
} as const;
```

### S1-4: 第一个测试 (Day 2)

**packages/contracts/src/__tests__/validators.test.ts**：

```typescript
import { describe, it, expect } from 'vitest';
import { assertValid } from '../index.js';

describe('assertValid', () => {
  it('should validate a well-formed User', () => {
    const user = { id: '...', email: 'a@b.com', /* ... */ };
    expect(() => assertValid('domain.user', user)).not.toThrow();
  });

  it('should throw on invalid User', () => {
    expect(() => assertValid('domain.user', {})).toThrow();
  });
});
```

### S1 验收标准

```bash
pnpm --filter @intellinvest/contracts run build        # ✅ 类型生成+validator编译+tsc
pnpm --filter @intellinvest/contracts run test          # ✅ validator 测试通过
pnpm --filter @intellinvest/contracts run validate:schemas  # ✅ schema 完整性通过
```

---

## Sprint 2: domain 数据层 (4 天) ✅ 完成

> **目标**：Drizzle ORM schema 定义、双方言连接、seed 脚本、基础 repository 模式。

### S2-1: Drizzle 表定义 (Day 1-2)

**packages/domain/src/schema/** 下创建 10 个文件：

| 文件 | 表 | 核心字段 | 引用 |
|------|-----|---------|------|
| `users.ts` | users, user_sessions | id, email, display_name, role, status, created_at | TECH_SPEC §2 |
| `strategies.ts` | user_goals, strategies, strategy_versions | id, user_id, name, status, risk_level, metadata | domain/strategy.schema.json |
| `tactics.ts` | tactics | id, strategy_version_id, name, type, parameters | domain/tactic.schema.json |
| `tasks.ts` | tasks, daily_tasks | id, user_id, tactic_id, target_date, status | domain/task.schema.json |
| `portfolios.ts` | portfolios, positions | id, user_id, base_currency, cash_balance | domain/portfolio.schema.json |
| `executions.ts` | execution_intents, order_requests, order_results | id, portfolio_id, intent_type, status | domain/execution-intent.schema.json |
| `market.ts` | market_snapshots, news_items, sentiment_snapshots | id, symbol, snapshot_date, price | domain/market-snapshot.schema.json |
| `reports.ts` | reports | id, user_id, report_type, period_start, content | domain/report.schema.json |
| `ai.ts` | ai_runs | id, user_id, use_case, input_tokens, output_tokens, status | domain/ai-run.schema.json |
| `audit.ts` | audit_events | id, user_id, action, entity_type, entity_id, created_at | domain/audit-event.schema.json |

**所有表共享约定**：

```typescript
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js'; // UUID v7

// 示例：users 表
export const users = sqliteTable('users', {
  id: text('id').primaryKey().$defaultFn(createId),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role', { enum: ['user', 'admin'] }).notNull().default('user'),
  status: text('status', { enum: ['active', 'suspended', 'deleted'] }).notNull().default('active'),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
});
```

**注意**：所有表使用 SQLite 方言定义（开发环境），生产环境通过 Drizzle 的 `pgTable` 别名或双方言映射处理。

### S2-2: 双方言连接 (Day 2)

**packages/domain/src/db.ts**：

```typescript
import { drizzle as drizzleSqlite } from 'drizzle-orm/better-sqlite3';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http';
import Database from 'better-sqlite3';
import { neon } from '@neondatabase/serverless';
import * as schema from './schema/index.js';

export type DatabaseClient = ReturnType<typeof createDb>;

export function createDb(config: { driver: 'sqlite' | 'pg'; url: string }) {
  if (config.driver === 'sqlite') {
    const sqlite = new Database(config.url);
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    return drizzleSqlite(sqlite, { schema });
  }
  const sql = neon(config.url);
  return drizzleNeon(sql, { schema });
}
```

### S2-3: Repository 基类 (Day 3)

**packages/domain/src/repositories/base.ts**：

```typescript
export interface Repository<T, CreateDTO, UpdateDTO> {
  findById(id: string): Promise<T | null>;
  findMany(filter: Record<string, unknown>): Promise<T[]>;
  create(data: CreateDTO): Promise<T>;
  update(id: string, data: UpdateDTO): Promise<T>;
  delete(id: string): Promise<void>;
}
```

**第一个具体 Repository**：

**packages/domain/src/repositories/user.repository.ts**：

```typescript
import { eq } from 'drizzle-orm';
import { users } from '../schema/users.js';
import type { DatabaseClient } from '../db.js';

export class UserRepository {
  constructor(private db: DatabaseClient) {}

  async findById(id: string) {
    return this.db.query.users.findFirst({ where: eq(users.id, id) });
  }

  async findByEmail(email: string) {
    return this.db.query.users.findFirst({ where: eq(users.email, email) });
  }

  async create(data: { email: string; displayName: string }) {
    const [user] = await this.db.insert(users).values(data).returning();
    return user;
  }
}
```

### S2-4: Seed 脚本 (Day 3)

**packages/domain/src/seed.ts**：

```typescript
import { createDb } from './db.js';
import { users, strategies, portfolios } from './schema/index.js';

export async function seed(db: DatabaseClient) {
  // 1. Demo user
  await db.insert(users).values({
    email: 'demo@intellinvest.dev',
    displayName: 'Demo User',
  });
  // 2. Sample strategy + portfolio
  // ...
}
```

**scripts 命令**（domain/package.json）：

```json
{
  "scripts": {
    "db:push": "drizzle-kit push",
    "db:generate": "drizzle-kit generate",
    "db:migrate": "drizzle-kit migrate",
    "db:seed": "tsx src/seed.ts",
    "db:studio": "drizzle-kit studio"
  }
}
```

### S2-5: Domain 单元测试 (Day 4)

**packages/domain/src/__tests__/user.repository.test.ts**：

- 使用内存 SQLite 数据库
- 测试 CRUD 操作
- 测试 unique email 约束
- 测试 findByEmail

### S2-6: UUID v7 工具 (Day 4)

**packages/domain/src/utils/id.ts**：

```typescript
// 使用 crypto.randomUUID() 生成 UUID v7（时间排序）
// 或引入轻量库 uuidv7
export function createId(): string {
  return crypto.randomUUID(); // Node 20+ 原生支持
}
```

### S2 验收标准

```bash
pnpm --filter @intellinvest/domain run db:push      # ✅ SQLite 表创建成功
pnpm --filter @intellinvest/domain run db:seed       # ✅ 种子数据插入
pnpm --filter @intellinvest/domain run test          # ✅ Repository 测试通过
pnpm --filter @intellinvest/domain run typecheck     # ✅ 类型检查通过
```

---

## Sprint 3: config + EventBus (2 天) ✅ 完成

> **目标**：环境变量校验模块 + EventBus 抽象层 + InProcess 实现。

### S3-1: config 包 (Day 1)

**packages/config/src/env.ts**：

```typescript
import { z } from 'zod';

const envSchema = z.object({
  // DB
  DB_DRIVER: z.enum(['sqlite', 'pg']).default('sqlite'),
  DATABASE_URL: z.string().optional(),
  SQLITE_PATH: z.string().default('./dev.db'),
  // AI
  AI_PROVIDER: z.enum(['anthropic', 'openai']).default('anthropic'),
  ANTHROPIC_API_KEY: z.string().min(1),
  OPENAI_API_KEY: z.string().optional(),
  // Auth
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRY: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRY: z.string().default('7d'),
  // Feature Flags
  FF_COMMUNITY_ENABLED: z.coerce.boolean().default(false),
  FF_STREAMING_ENABLED: z.coerce.boolean().default(true),
  EVENT_BUS_IMPL: z.enum(['in-process', 'queue']).default('in-process'),
  // Logging
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  SERVICE_NAME: z.string().default('intellinvest-api'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export type Env = z.infer<typeof envSchema>;
export function parseEnv(raw: Record<string, string | undefined> = process.env): Env {
  return envSchema.parse(raw);
}
```

### S3-2: EventBus 抽象 (Day 1-2)

**packages/domain/src/events/types.ts**：

```typescript
export interface DomainEvent<T = unknown> {
  event_id: string;
  event_type: string;       // dot notation: strategy.version.created
  trace_id: string;
  actor_id: string;
  actor_type: 'user' | 'system' | 'ai';
  source_module: string;
  payload: T;
  schema_version: string;
  created_at: string;       // ISO 8601
}

export interface IEventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe(eventType: string, handler: (event: DomainEvent) => Promise<void>): void;
  unsubscribe(eventType: string, handler: (event: DomainEvent) => Promise<void>): void;
}
```

**packages/domain/src/events/in-process-bus.ts**：

```typescript
import { EventEmitter } from 'node:events';
import type { DomainEvent, IEventBus } from './types.js';

export class InProcessEventBus implements IEventBus {
  private emitter = new EventEmitter();

  async publish(event: DomainEvent): Promise<void> {
    this.emitter.emit(event.event_type, event);
    this.emitter.emit('*', event); // wildcard for audit
  }

  subscribe(eventType: string, handler: (event: DomainEvent) => Promise<void>): void {
    this.emitter.on(eventType, handler);
  }

  unsubscribe(eventType: string, handler: (event: DomainEvent) => Promise<void>): void {
    this.emitter.off(eventType, handler);
  }
}
```

### S3-3: DomainEvent 工厂 (Day 2)

**packages/domain/src/events/factory.ts**：

```typescript
import { createId } from '../utils/id.js';

export function createDomainEvent<T>(params: {
  event_type: string;
  trace_id: string;
  actor_id: string;
  actor_type: 'user' | 'system' | 'ai';
  source_module: string;
  payload: T;
}): DomainEvent<T> {
  return {
    event_id: createId(),
    ...params,
    schema_version: '1.0.0',
    created_at: new Date().toISOString(),
  };
}
```

### S3 验收标准

```bash
pnpm --filter @intellinvest/config run typecheck    # ✅
pnpm --filter @intellinvest/domain run test         # ✅ EventBus 单测通过
# 手动验证: parseEnv() 缺必填字段时抛 ZodError
```

---

## Sprint 4: API 骨架与 DI 容器 (4 天) ✅ 完成

> **目标**：Fastify 服务器启动、插件链、DI 容器、模块加载器、health check 端点可访问。

### S4-1: DI 容器 (Day 1)

**apps/api/src/container.ts**：

```typescript
import { createDb, type DatabaseClient } from '@intellinvest/domain';
import { InProcessEventBus, type IEventBus } from '@intellinvest/domain/events';
import { parseEnv, type Env } from '@intellinvest/config';
import { UserRepository } from '@intellinvest/domain/repositories';

export interface Container {
  env: Env;
  db: DatabaseClient;
  eventBus: IEventBus;
  // Repositories
  userRepo: UserRepository;
  // Services（Sprint 5 填充）
}

export function createContainer(): Container {
  const env = parseEnv();
  const db = createDb({ driver: env.DB_DRIVER, url: env.SQLITE_PATH });
  const eventBus = new InProcessEventBus();
  const userRepo = new UserRepository(db);

  return { env, db, eventBus, userRepo };
}
```

### S4-2: Fastify 服务器入口 (Day 1-2)

**apps/api/src/server.ts**：

```typescript
import Fastify from 'fastify';
import { createContainer } from './container.js';
import { registerPlugins } from './plugins/index.js';
import { registerModules } from './modules/index.js';

async function main() {
  const container = createContainer();
  const app = Fastify({ logger: { level: container.env.LOG_LEVEL } });

  // 注入 container 到 Fastify 实例
  app.decorate('container', container);

  // 插件注册（顺序固定）
  await registerPlugins(app, container);

  // 模块路由注册
  await registerModules(app, container);

  // 启动
  const port = Number(process.env.PORT ?? 3001);
  await app.listen({ port, host: '0.0.0.0' });
  console.log(`API ready on http://localhost:${port}`);

  // 优雅停机
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, async () => {
      await app.close();
      process.exit(0);
    });
  }
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
```

### S4-3: 插件注册 (Day 2)

**apps/api/src/plugins/index.ts**：

```
plugins/
├── index.ts          # 按顺序注册所有插件
├── sensible.ts       # @fastify/sensible
├── cookie.ts         # @fastify/cookie
├── cors.ts           # @fastify/cors（白名单配置）
├── trace.ts          # trace_id 注入（AsyncLocalStorage）
├── auth.ts           # JWT 验证（@fastify/jwt）
├── rate-limit.ts     # @fastify/rate-limit
└── audit.ts          # AuditEvent onResponse 钩子
```

**注册顺序**（严格按 TECH_SPEC §1.2）：

```typescript
export async function registerPlugins(app: FastifyInstance, container: Container) {
  await app.register(sensiblePlugin);
  await app.register(cookiePlugin);
  await app.register(corsPlugin, { origin: getAllowedOrigins(container.env) });
  await app.register(tracePlugin);
  await app.register(authPlugin, { secret: container.env.JWT_SECRET });
  await app.register(rateLimitPlugin);
  await app.register(auditPlugin, { eventBus: container.eventBus });
}
```

### S4-4: 模块加载器 (Day 3)

**apps/api/src/modules/index.ts**：

```typescript
import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';

// 静态导入（v3 不使用动态 import，保持类型安全）
import { identityModule } from './identity/index.js';
import { strategyModule } from './strategy/index.js';
import { taskModule } from './task/index.js';
// ... 其他模块

export interface ModuleDefinition {
  name: string;
  prefix: string;
  register: (app: FastifyInstance, container: Container) => Promise<void>;
}

const modules: ModuleDefinition[] = [
  identityModule,
  strategyModule,
  taskModule,
  // Sprint 5 逐步填充
];

export async function registerModules(app: FastifyInstance, container: Container) {
  for (const mod of modules) {
    await app.register(
      async (scoped) => mod.register(scoped, container),
      { prefix: `/v3/${mod.prefix}` }
    );
  }
}
```

### S4-5: Health Check 端点 (Day 3)

**apps/api/src/modules/health/index.ts**：

```typescript
export const healthModule: ModuleDefinition = {
  name: 'health',
  prefix: 'health',
  register: async (app) => {
    app.get('/', async () => ({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '0.1.0',
    }));
  },
};
```

### S4-6: API 启动测试 (Day 4)

**apps/api/src/__tests__/server.test.ts**：

- 使用 `light-my-request`（Fastify 内置）
- 测试 `GET /v3/health` 返回 200
- 测试 未认证请求返回 401
- 测试 CORS headers

### S4 验收标准

```bash
cp .env.example .env.local
pnpm --filter @intellinvest/api run dev   # ✅ 服务启动 localhost:3001
curl http://localhost:3001/v3/health      # ✅ {"status":"ok",...}
pnpm --filter @intellinvest/api run test  # ✅ 启动测试通过
```

---

## Sprint 5: 核心模块 CRUD (5 天) ✅ 完成（远超目标：12 模块 60+ 端点）

> **目标**：实现 Identity、Strategy、Task、Portfolio 四个核心模块的基础 CRUD，覆盖 M1 核心用户旅程。

### S5-1: Identity 模块 (Day 1)

**apps/api/src/modules/identity/**：

```
identity/
├── index.ts           # ModuleDefinition
├── routes.ts          # POST /register, POST /login, GET /me, PATCH /me
├── service.ts         # UserService（注册、登录、JWT 签发）
└── __tests__/
    └── identity.test.ts
```

**核心端点**：

| 方法 | 路径 | 认证 | 功能 |
|------|------|------|------|
| POST | `/v3/identity/register` | 无 | 用户注册 |
| POST | `/v3/identity/login` | 无 | 登录（返回 JWT） |
| GET | `/v3/identity/me` | 需 JWT | 获取当前用户 |
| PATCH | `/v3/identity/me` | 需 JWT | 更新用户资料 |

### S5-2: Strategy 模块 (Day 2)

**apps/api/src/modules/strategy/**：

```
strategy/
├── index.ts
├── routes.ts          # CRUD for goals + strategies
├── service.ts         # StrategyService
└── __tests__/
    └── strategy.test.ts
```

**核心端点**：

| 方法 | 路径 | 功能 |
|------|------|------|
| POST | `/v3/strategies/goals` | 创建投资目标 |
| GET | `/v3/strategies/goals` | 列出用户目标 |
| POST | `/v3/strategies` | 创建策略（触发 AI 生成） |
| GET | `/v3/strategies` | 列出用户策略 |
| GET | `/v3/strategies/:id` | 策略详情（含版本历史） |
| PATCH | `/v3/strategies/:id/activate` | 激活策略 |
| PATCH | `/v3/strategies/:id/pause` | 暂停策略 |

### S5-3: Task 模块 (Day 3)

**apps/api/src/modules/task/**：

| 方法 | 路径 | 功能 |
|------|------|------|
| GET | `/v3/tasks/daily` | 今日任务列表 |
| GET | `/v3/tasks/daily/:id` | 任务详情 |
| PATCH | `/v3/tasks/daily/:id/complete` | 标记完成 |
| PATCH | `/v3/tasks/daily/:id/skip` | 跳过任务 |

### S5-4: Portfolio 模块 (Day 4)

**apps/api/src/modules/portfolio/**：

| 方法 | 路径 | 功能 |
|------|------|------|
| GET | `/v3/portfolios` | 用户持仓列表 |
| GET | `/v3/portfolios/:id` | 持仓详情（含 positions） |
| GET | `/v3/portfolios/:id/positions` | 持仓明细 |
| POST | `/v3/portfolios/:id/sync` | 触发持仓同步 |

### S5-5: 集成 + 重构 (Day 5)

- 确保 4 个模块共享统一的响应信封（`{ success, data, meta }`）
- 添加 pagination 支持（offset/limit，参考 api/pagination.schema.json）
- 补充 request body 的 Ajv 校验（使用 contracts 的 assertValid）
- Service 层发布 DomainEvent（strategy.created, task.completed 等）

### S5 验收标准

```bash
# 可运行完整 CRUD 流程：
# 注册 → 登录 → 创建目标 → 创建策略 → 查看今日任务 → 完成任务 → 查看持仓
pnpm --filter @intellinvest/api run test   # ✅ 所有模块测试通过
```

---

## Sprint 6: AI Orchestrator (5 天) ✅ 完成

> **目标**：实现 AI Provider Adapter、PromptSpec Registry、strategy.generate 用例端到端，Chat BFF SSE streaming。

### S6-1: Provider Adapter (Day 1)

**packages/ai/src/providers/**：

```
providers/
├── types.ts           # AIProvider 接口（send/stream/healthCheck）
├── anthropic.ts       # Claude Sonnet adapter
├── openai.ts          # GPT-4o adapter
└── registry.ts        # ProviderRegistry（primary + fallback 链）
```

### S6-2: PromptSpec Registry (Day 2)

**packages/ai/src/prompts/**：

```
prompts/
├── types.ts           # PromptSpec 接口（system_prompt, user_template, output_schema, model, max_tokens）
├── registry.ts        # PromptRegistry map
├── strategy-generate.ts
├── tactic-generate.ts
├── task-generate.ts
├── report-generate.ts
├── chat-respond.ts
└── market-interpret.ts
```

### S6-3: AI Orchestrator 核心 (Day 3)

**packages/ai/src/orchestrator.ts**：

```typescript
export class AIOrchestrator {
  constructor(
    private providers: ProviderRegistry,
    private prompts: PromptRegistry,
    private tokenTracker: TokenTracker,
  ) {}

  async execute<TInput, TOutput>(params: {
    use_case: string;
    input: TInput;
    user_id: string;
    trace_id: string;
  }): Promise<TOutput> {
    // 1. Token budget 预检
    // 2. 获取 PromptSpec
    // 3. 渲染 prompt
    // 4. 调用 provider（primary → fallback）
    // 5. Schema 校验输出
    // 6. 记录 AIRun
    // 7. 返回结果
  }
}
```

### S6-4: Token Budget 预检 (Day 3-4)

**packages/ai/src/budget/**：

```
budget/
├── tracker.ts         # TokenTracker（查询 + 记录 AIRun）
├── checker.ts         # BudgetChecker（daily 100K / monthly 2M）
└── estimator.ts       # estimateChainCost 实现
```

### S6-5: Chat BFF + SSE Streaming (Day 4-5)

**apps/api/src/modules/chat/**：

| 方法 | 路径 | 功能 |
|------|------|------|
| POST | `/v3/chat` | 发送消息（SSE 流式响应） |
| GET | `/v3/chat/history` | 对话历史 |

SSE 事件协议：

```
event: chunk
data: {"text": "部分文本"}

event: action
data: {"type": "navigate", "target": "/strategies/123"}

event: done
data: {"usage": {"input_tokens": 800, "output_tokens": 500}}
```

### S6-6: Strategy Generate 端到端 (Day 5)

连通：`POST /v3/strategies` → StrategyService → AIOrchestrator.execute('strategy.generate') → 存储 StrategyVersion → 发布 strategy.version.created 事件。

### S6 验收标准

```bash
# strategy.generate 端到端：创建策略 → AI 生成 → 返回结构化结果
# chat SSE：发送消息 → 流式返回 → done 事件
pnpm --filter @intellinvest/ai run test      # ✅ Provider mock 测试通过
pnpm --filter @intellinvest/api run test     # ✅ Chat + Strategy AI 集成测试通过
```

---

## Sprint 7: 前端骨架 (4 天) ✅ 完成

> **目标**：Astro 项目结构、布局、核心页面、React Islands、API 客户端、nanostores 状态管理。

### S7-1: Astro 项目结构 (Day 1)

```
apps/web/src/
├── pages/
│   ├── index.astro            # 落地页 (SSG)
│   ├── dashboard.astro        # 用户面板 (SSR)
│   ├── strategies/
│   │   └── [id].astro         # 策略详情 (SSR)
│   ├── tasks.astro            # 任务列表 (SSR)
│   ├── portfolio.astro        # 持仓 (SSR)
│   ├── reports.astro          # 报告 (SSR)
│   ├── community.astro        # 社区 (SSR)
│   └── settings.astro         # 设置 (SSR)
├── layouts/
│   ├── BaseLayout.astro       # HTML head + footer
│   └── AppLayout.astro        # 认证布局 + 侧边栏
├── components/
│   ├── Header.astro
│   ├── Sidebar.astro
│   └── Footer.astro
├── islands/
│   ├── ChatPanel.tsx          # client:load
│   ├── TaskTracker.tsx        # client:visible
│   ├── PortfolioChart.tsx     # client:visible
│   └── StrategyWorkspace.tsx  # client:load
├── stores/
│   ├── auth.ts                # $currentUser, $isAuthenticated
│   └── notifications.ts      # $notifications
├── lib/
│   └── api-client.ts          # fetch wrapper + 类型安全
└── astro.config.mjs           # Cloudflare adapter + React + Tailwind
```

### S7-2: astro.config.mjs (Day 1)

```javascript
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import cloudflare from '@astrojs/cloudflare';
import tailwind from '@astrojs/tailwind';

export default defineConfig({
  output: 'hybrid',       // SSG default + SSR opt-in
  adapter: cloudflare(),
  integrations: [react(), tailwind()],
});
```

### S7-3: API Client (Day 2)

**apps/web/src/lib/api-client.ts**：

```typescript
import type { User, Strategy, DailyTask, Portfolio } from '@intellinvest/contracts';

const BASE_URL = import.meta.env.PUBLIC_API_URL ?? 'http://localhost:3001';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}/v3${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) throw new ApiError(res.status, await res.json());
  const json = await res.json();
  return json.data as T;
}

export const api = {
  auth: {
    login: (email: string, password: string) => request<{ token: string }>('/identity/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
    me: () => request<User>('/identity/me'),
  },
  strategies: {
    list: () => request<Strategy[]>('/strategies'),
    get: (id: string) => request<Strategy>(`/strategies/${id}`),
    create: (data: unknown) => request<Strategy>('/strategies', { method: 'POST', body: JSON.stringify(data) }),
  },
  tasks: {
    daily: () => request<DailyTask[]>('/tasks/daily'),
    complete: (id: string) => request<void>(`/tasks/daily/${id}/complete`, { method: 'PATCH' }),
  },
  portfolio: {
    list: () => request<Portfolio[]>('/portfolios'),
  },
};
```

### S7-4: nanostores 状态 (Day 2)

**apps/web/src/stores/auth.ts**：

```typescript
import { atom, computed } from 'nanostores';
import type { User } from '@intellinvest/contracts';

export const $currentUser = atom<User | null>(null);
export const $isAuthenticated = computed($currentUser, (u) => u !== null);
```

### S7-5: Dashboard + Islands (Day 3-4)

- `dashboard.astro`：SSR 页面，加载用户数据，嵌入 TaskTracker + ChatPanel islands
- `ChatPanel.tsx`：SSE 连接，流式渲染 AI 响应
- `TaskTracker.tsx`：今日任务列表，完成/跳过操作

### S7 验收标准

```bash
pnpm --filter @intellinvest/web run dev      # ✅ localhost:4321 可访问
pnpm --filter @intellinvest/web run build    # ✅ 构建成功
# 落地页 SSG 渲染 ✅
# Dashboard SSR 渲染 ✅（需登录）
# ChatPanel island 加载 ✅
```

### S7 补充：DemoV1.1 前端实装进度（2026-03-17）

> DemoV1.1 为独立的 UI 原型层，使用静态 mock 数据，用于验证交互模式和视觉设计。
> 以下为已完成的前端交互系统（不涉及真实 API 对接）。

**已完成组件**:
- ✅ `islands/Toast.tsx` — 全局 toast 通知（success/info/warning/error）
- ✅ `islands/TaskTracker.tsx` — 任务追踪器（完成/跳过 + 退出动画）
- ✅ `islands/SidebarToggle.tsx` — 移动端侧边栏折叠
- ✅ `components/EmptyState.astro` — 统一空状态组件

**已完成交互**:
- ✅ 12 个页面的非功能按钮全部修复（toast/导航/状态变更）
- ✅ Strategy/Execution 卡片 opacity crossfade 过渡（替换 display:none）
- ✅ Portfolio donut chart spin-in 动画
- ✅ Market 卡片 hover lift 效果
- ✅ TaskTracker 退出动画（exiting state → translateX + opacity）
- ✅ Chat 消息发送 + 20 个 AI 响应模板（含 6 种专业图表：K线/OHLC/砖型/平均K线/足迹/卡吉）
- ✅ 11 个建议提示按钮 + 中英文关键词路由

**详见**: [FRONTEND_UX_OPTIMIZATION_ANALYSIS.md](FRONTEND_UX_OPTIMIZATION_ANALYSIS.md) 末尾 "DemoV1.1 前端实装记录"

---

## Sprint 8: CI/CD + 部署 (3 天) ⚠️ 部分完成

> **目标**：GitHub Actions CI 管线、wrangler.toml、Cloudflare Pages 部署。

### S8-1: GitHub Actions (Day 1)

**.github/workflows/ci.yml**：

```yaml
name: CI
on: [push, pull_request]
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: pnpm }
      - run: pnpm install --frozen-lockfile

      # Stage 1: Static Analysis
      - run: pnpm typecheck
      - run: pnpm --filter @intellinvest/contracts run validate:schemas

      # Stage 2: Unit Tests
      - run: pnpm test -- --coverage

      # Stage 3: Build
      - run: pnpm build

      # Stage 4: Bundle Size (PR only)
      - run: pnpm size-limit
        if: github.event_name == 'pull_request'
```

### S8-2: wrangler.toml (Day 2)

```toml
name = "intellinvest-api"
main = "dist/server.js"
compatibility_date = "2026-03-01"

[vars]
SERVICE_NAME = "intellinvest-api"

[[kv_namespaces]]
binding = "CACHE_KV"
id = "xxx"

[[queues.producers]]
queue = "task-generation"
binding = "TASK_QUEUE"
```

### S8-3: Bundle Size Gate (Day 2)

**apps/web/.size-limit.json**：

```json
[
  { "path": "dist/client/**/*.js", "limit": "100 KB", "gzip": true },
  { "path": "dist/client/**/*.css", "limit": "30 KB", "gzip": true }
]
```

### S8-4: Cloudflare Pages 配置 (Day 3)

- `apps/web` → Cloudflare Pages（前端）
- `apps/api` → Cloudflare Workers（API，后续迁移）
- 预览部署：per PR 自动创建预览 URL

### S8 验收标准

```bash
# GitHub Actions CI 全部 green
# wrangler deploy --dry-run 成功
# size-limit 不超限
```

---

## Sprint 9: 集成测试 + E2E (4 天) ⚠️ 部分完成（14 测试文件，无 Playwright）

> **目标**：API 集成测试套件、Playwright E2E、合约测试。

### S9-1: API 集成测试 (Day 1-2)

**apps/api/src/__tests__/integration/**：

```
integration/
├── setup.ts           # 创建测试 Fastify 实例 + 内存 SQLite + seed
├── identity.test.ts   # 注册→登录→获取用户 全流程
├── strategy.test.ts   # 创建目标→创建策略→AI 生成→激活 全流程
├── task.test.ts       # 获取今日任务→完成→验证状态
└── portfolio.test.ts  # 获取持仓→同步
```

**测试模式**：

- 每个测试文件独立的内存 SQLite 数据库
- AI Provider 使用 mock（固定返回结构化响应）
- 使用 `light-my-request`（不启动实际网络端口）

### S9-2: 合约测试 (Day 2-3)

**packages/contracts/src/__tests__/contract/**：

```
contract/
├── schema-consistency.test.ts   # JSON Schema 与 Drizzle 表结构一致性
├── api-response.test.ts         # API 响应符合 envelope.schema.json
└── event-payload.test.ts        # 事件 payload 符合 events/*.schema.json
```

### S9-3: Playwright E2E (Day 3-4)

**apps/web/e2e/**：

```
e2e/
├── playwright.config.ts
├── fixtures/
│   └── test-user.ts
├── onboarding.spec.ts    # 注册 → 创建目标 → 首策略 → 看到 DailyTask
├── task-flow.spec.ts     # 登录 → 任务列表 → 完成任务
└── chat.spec.ts          # 打开 Chat → 发送消息 → 收到流式回复
```

### S9 验收标准

```bash
pnpm --filter @intellinvest/api run test:integration   # ✅ 集成测试通过
pnpm --filter @intellinvest/contracts run test          # ✅ 合约测试通过
pnpm --filter @intellinvest/web run test:e2e            # ✅ E2E 核心旅程通过
# Coverage: stmt ≥ 80%, branch ≥ 70%, fn ≥ 85%
```

---

## Sprint 10: 性能基线 + 收尾 (2 天) 🔲 未开始

> **目标**：建立性能基准、Lighthouse 评分、文档更新。

### S10-1: API Benchmark 基线 (Day 1)

```bash
# autocannon 基准测试
npx autocannon -c 10 -d 30 http://localhost:3001/v3/health
npx autocannon -c 10 -d 30 http://localhost:3001/v3/strategies  # 需认证
npx autocannon -c 10 -d 30 http://localhost:3001/v3/tasks/daily
```

**输出**：`perf/baselines/2026-03-xx.json`

### S10-2: Lighthouse CI (Day 1)

```bash
npx lhci autorun --config=lighthouserc.json
# 目标：Performance ≥ 90, Accessibility ≥ 90, Best Practices ≥ 90
```

### S10-3: 文档同步 (Day 2)

- 更新 `TECH_SPEC_v3.md` 中的代码示例（如有偏差）
- 更新 `README.md` 添加 Quick Start 指引
- 更新 `PROJECT_CHARTER_v3.md` M1 状态
- GOVERNANCE 变更日志记录 Sprint 0-10 产出

### S10 验收标准

```
✅ API p95 < 200ms（health/CRUD 端点）
✅ Lighthouse Performance ≥ 90（SSG 页面）
✅ 文档与代码一致
✅ pnpm install && pnpm dev → API + Web 同时启动
✅ pnpm test → 全部通过
✅ pnpm build → 全部通过
```

---

## 依赖关系图

```
S0 ─────┬──→ S1 ──→ S2 ──→ S3 ──→ S4 ──→ S5 ──┬──→ S6
        │                                       │
        │                                       ├──→ S7 ──→ S9
        │                                       │
        └─────────────────────────────────────── ├──→ S8
                                                 │
                                                 └──→ S10

可并行：
  S6 (AI) 与 S7 (前端) 可并行（不同开发者）
  S8 (CI/CD) 可在 S5 完成后随时开始
```

---

## 风险与缓解

| 风险 | 影响 | 缓解 |
|------|------|------|
| Drizzle SQLite↔PG 方言差异 | S2 延期 | 优先 SQLite 开发，PG 适配推迟到 S8 |
| AI Provider API 变更 | S6 返工 | Provider Adapter 隔离层 + mock 测试 |
| Astro 5.5 + React 19 兼容性 | S7 阻塞 | 锁定版本，发现问题降级到 Astro 5.4 |
| Cloudflare Workers 限制（CPU/内存） | S8 部署失败 | 本地 Node.js 部署作为 fallback |
| Bundle size 超限 | S8/S10 | 延迟加载 + 代码分割 |

---

## M1+ Status: DONE

```
DONE: register/login, goals/strategies(AI), daily tasks, portfolio, AI chat(SSE),
      chat intent engine(27 intents, 100/100 audit), icon animations, new user onboarding(11 pages),
      API research + recommended stack, market data integration(8 adapters, 3-level cache, 7 new endpoints),
      task generation engine(pure fn + orchestrator + event cascades), market dashboard(10 components + 5 pages),
      production track pages(dashboard/portfolio/strategies/tasks/reports/chat subpages fully built),
      Chat v2 HSM + Streaming + Eval(6-step pipeline, 11 endpoints, 42+ cards, 4 prompts)
WIP:  CI(yml exists, needs verification), tests(14 files, no E2E), perf baseline(not started)
      Chat→Strategy Phase 2-3(~2.5d)
```

Originally out-of-scope but implemented: reports(3), community(7), connector(6), market(12 endpoints), user memory, rich cards(20), intent engine(27), market data adapters(8+1 mock), task generation engine, 10 market UI components. Not done: i18n.

---

## Remaining Work Breakdown (~7d)

### A. Sprint Closeout (S8-S10, ~5d)

| Sprint | Task | Est |
|--------|------|-----|
| S8 | CI pipeline end-to-end verification | 0.5d |
| S8 | wrangler.toml verification + dry-run | 0.5d |
| S9 | Playwright E2E (register -> strategy -> task -> complete) | 2d |
| S9 | packages/testing factories + fixtures | 1d |
| S10 | autocannon benchmark p95 | 0.5d |
| S10 | Lighthouse CI >= 90 | 0.5d |

### B. Independent Infrastructure (~3d)

| ID | Task | Est |
|----|------|-----|
| INFRA-1a | React Error Boundary | 0.5d |
| INFRA-1b | Route guards (unauthenticated -> /login) | 0.5d |
| ~~INFRA-2~~ | ~~packages/connectors implementation~~ | ~~1d~~ | ✅ BrokerAdapter+MockBroker+AlpacaBroker done |
| TWEAK-1 | AI-9 per-use-case budget refinement | 0.5d |
| TWEAK-2 | snake_case <-> camelCase api-client transform | 0.5d |

### C. Independent Product Feature (parallel, ~5d)

**FEAT-1: Chat Rich Card Parameterization CARD-1~6** ✅ 完成（2026-03-17）

| Task | Est | 状态 |
|------|-----|------|
| CARD-1 Template parameterization (20 templates -> placeholders) | 2d | ✅ CardData schema (49th) + 14 card components + 6 chart components |
| CARD-2+3 Symbol extraction + demo data table | 1d | ✅ extractSymbols() + 25-symbol demo data + MarketDataResolver |
| CARD-4+5 AI card_data + frontend injection | 1d | ✅ PromptSpec v1.2 + backend injection + ChatPanel CardRenderer |
| CARD-6 Chart SVG parameterization | 1d | ✅ 6 data-driven SVG charts (Candlestick/OHLC/Renko/HA/Footprint/Kagi) |

**FEAT-2: OpenAI 接入 + Demo 实时化** ✅ 完成（2026-03-18）

| Task | 状态 |
|------|------|
| OpenAI GPT-4o provider 接入 | ✅ AI_PROVIDER=openai |
| Demo auto-login（注册+JWT） | ✅ 页面加载自动完成 |
| renderCardData() 20 种卡片（vanilla JS） | ✅ 9 数据 + 5 扩展 + 6 SVG 图表 |
| PromptSpec v1.2（9 few-shot + chart routing） | ✅ |
| server.ts .env 自动加载 | ✅ |

**FEAT-3: UX 优化** ✅ 完成（2026-03-18）

| Task | 状态 |
|------|------|
| API 状态 badge（AI Live / Demo Mode） | ✅ |
| 建议按钮自动发送（11 按钮） | ✅ |
| 模板预加载（requestIdleCallback） | ✅ |

**FEAT-4: Chat Intent 引擎** ✅ 完成（2026-03-19）

| Task | 状态 |
|------|------|
| 27 intent 关键词路由 + 优先级规则 | ✅ detectIntent() with domain keyword guards |
| 公司名→ticker 映射（24 条 COMPANY_NAMES） | ✅ Google→GOOGL, Apple→AAPL etc. |
| extractTicker() 多格式支持 | ✅ 公司名 + ticker 列表 + $TICKER |
| getIntro() 上下文敏感回复 | ✅ 估值/技术面/经济/对比等场景 |
| ACTION_MAP + FOLLOW_UP_MAP 全覆盖 | ✅ 27 intent |
| 10×10 语义审计 100/100 | ✅ LLM 级评估通过 |

**FEAT-5: Icon Hover 动画 + 新用户初始界面** ✅ 完成（2026-03-19）

| Task | 状态 |
|------|------|
| 侧栏 + Tab icon hover 动画 | ✅ nav-icon-wiggle + group-hover:scale+rotate |
| IS_NEW_USER 模式切换 | ✅ mock-data.ts 全局开关 |
| EmptyState.astro 通用组件 | ✅ icon + title + desc + CTA + float 动画 |
| Dashboard Getting Started | ✅ Welcome hero + 6 步 checklist + Quick Actions |
| 11 页面空状态 | ✅ goals/strategies/tasks/portfolio/reports/execution/activity/community/market/chat |

**FEAT-6: 真实数据 API 调研** ✅ 完成（2026-03-20）

| Task | 状态 |
|------|------|
| 20+ 金融 API 横向对比 | ✅ Tier 1/2/3 三层分类 |
| 27 intent → API 映射表 | ✅ |
| 推荐组合确定 | ✅ FMP($19) + Twelve Data(免费) + Finnhub(免费) + Alpaca(已有) + StockTwits(免费) |
| 5 阶段实现路线图 | ✅ MarketDataService → FMP → Twelve Data → Finnhub → Chat 路由接入 |

**FEAT-7: 市场数据集成 + 任务生成引擎** ✅ 完成（2026-03-22）

| Task | 状态 |
|------|------|
| 8 个真实 API 适配器 (Finnhub/FMP/TwelveData/AlphaVantage/StockTwits/Newsdata/MarketAux/Massive) | ✅ |
| MarketAdapterManager 优先级故障转移 + 3 次失败熔断 | ✅ |
| MarketAdapterFactory 环境变量自动配置 | ✅ |
| 3 级缓存 (L1 内存 LRU → L2 SQLite → L3 外部 API) | ✅ |
| RateTracker 8 provider 免费层速率追踪 | ✅ |
| 7 个新 API 端点 (quote/quotes/indicators/sectors/movers/state + news 增强) | ✅ |
| 4 张新 DB 表 (stockQuotes/technicalIndicators/sectorPerformance/marketMovers) | ✅ |
| MarketRepository upsert 方法 + 去重 | ✅ |
| 纯函数任务生成器 (频率驱动: daily/weekly/monthly/quarterly/once) | ✅ |
| 任务生成编排器 (DB 包装器 + 批量插入 + 事件发布) | ✅ |
| 事件级联 (strategy.activated→生成, strategy.archived→取消) | ✅ |
| 4 个新 Task 端点 (upcoming/stats/generate/POST create) | ✅ |
| Task 生成常量 (MAX_PER_TACTIC=10, MAX_TOTAL=50, UPCOMING_DAYS=7) | ✅ |
| MarketDashboard + 10 市场子组件 (HeroCarousel/MarketMovers/SectorHeatmap 等) | ✅ |
| 5 个新市场页面 (market + movers/news/sectors/stock) | ✅ |
| 12 个 Production 页面更新 (dashboard/portfolio/strategies/tasks/reports/chat subpages) | ✅ |
| StrategyPortfolioLink 跨 Tab 同步 (localStorage + DOM events) | ✅ |
| ReportDetail island (指标网格 + 图表 + 导出) | ✅ |
| api-client.ts Market 模块 + mock-data.ts 扩展 | ✅ |
| CC-20 市场数据渲染治理文档 | ✅ |

**FEAT-7.5: Chat v2 HSM + Streaming + Eval** ✅ 完成（2026-03-23）

| Task | 状态 |
|------|------|
| Chat v2 HSM 6 步管线 (chat-handler-v2.ts) | ✅ |
| CommandDispatcher 统一路由 + GoalHandler 桥接 | ✅ |
| Conversation 模块 (6 CRUD 端点) | ✅ |
| Eval 模块 (5 端点: 仪表板/对比/回归检测) | ✅ |
| packages/streaming (Memory/Kafka + 3 topics) | ✅ |
| 4 新 prompts (goal-setup/intent-confirm/chat-compress/strategy-evaluate) | ✅ |
| Vercel AI SDK 适配 + sliding window 压缩 | ✅ |
| 3 新 DB 表 + ConversationRepository | ✅ |
| Strategy fitness scoring + Goal 级联事件 | ✅ |
| 卡片基础设施 + 8 Renderer 模块 (42+ types) | ✅ |
| Action Handlers (25+) + ChatStateMachine + StreamNormalizer | ✅ |
| ChatPanel 重构 + GoalDetail island | ✅ |

**FEAT-8: Chat→Strategy 连通** ⬜ 待实现（2026-03-20 设计完成）

> 设计文档: [STRATEGY_CHAT_WORKFLOW.md](STRATEGY_CHAT_WORKFLOW.md)

| ID | Task | 文件 | Est | 状态 |
|----|------|------|-----|------|
| **Phase 1: 基础连通 (~2d)** | | | | |
| CS-1 | 创建 `strategy-setup` PromptSpec | `packages/ai/src/prompts/strategy-setup.ts` | 0.25d | ⬜ |
| CS-2 | 创建 strategy-setup-response JSON Schema | `packages/contracts/schemas/ai/strategy-setup-response.schema.json` | 0.25d | ⬜ |
| CS-3 | 注册到 PromptRegistry | `packages/ai/src/prompts/registry.ts` | 0.1d | ⬜ |
| CS-4 | 实现 strategy-handler.ts（参数提取→Goal 创建→策略生成→DB 写入） | `apps/api/src/modules/chat/strategy-handler.ts` | 0.5d | ⬜ |
| CS-5 | 增强 chat/routes.ts 命令分发（intent.category=command 检测） | `apps/api/src/modules/chat/routes.ts` | 0.25d | ⬜ |
| CS-6 | 增强 chat-respond Prompt 命令检测（generate-strategy 触发词） | `packages/ai/src/prompts/chat-respond.ts` | 0.25d | ⬜ |
| CS-7 | 集成测试（chat→strategy 端到端） | `apps/api/src/__tests__/chat-strategy.test.ts` | 0.5d | ⬜ |
| **Phase 2: 前端卡片 (~1.5d)** | | | | |
| CS-8 | `strategy_setup_form` 卡片渲染（参数收集状态） | `apps/web/src/lib/chat-cards.ts` | 0.5d | ⬜ |
| CS-9 | `strategy_setup_result` 卡片渲染（策略生成结果 + Action Bar） | `apps/web/src/lib/chat-cards.ts` | 0.5d | ⬜ |
| CS-10 | ChatPanel action 执行逻辑（activate_strategy/generate_tasks） | `apps/web/src/islands/ChatPanel.tsx` | 0.25d | ⬜ |
| CS-11 | Intent 检测中文关键词扩展 | `apps/web/src/lib/chat-intents.ts` | 0.25d | ⬜ |
| **Phase 3: 多轮 + 优化 (~1d)** | | | | |
| CS-12 | 会话状态累加（multi-turn 参数合并 via _setup_state） | `apps/api/src/modules/chat/strategy-handler.ts` | 0.5d | ⬜ |
| CS-13 | 从现有 Goal 生成（existing_goal_name 名称匹配） | `apps/api/src/modules/chat/strategy-handler.ts` | 0.25d | ⬜ |
| CS-14 | GenerationProgress 嵌入 Chat（任务生成进度条） | `apps/web/src/islands/ChatPanel.tsx` | 0.25d | ⬜ |

**FEAT-7 关键设计决策**:
- D1: strategy.setup 独立 PromptSpec（temperature=0.1, max_tokens=1024），不混入 chat.respond
- D2: Chat 内自动创建 Goal（一站式体验，用户无需跳转 Goals 页面）
- D3: 不自动链式执行 generate-tasks（额外 ~4500 tokens，由用户 action button 按需触发）
- Token 预算: 单轮 ~6100 tokens, 含任务生成 ~10600 tokens

### Remaining Work (updated 2026-03-23)

```
INFRA-1  Error Boundary + Route guards  (1d)
TWEAK    AI budget + case transform     (1d)
~~API-1~5  MarketDataService + Adapters~~   ✅ FEAT-7 完成
~~CS-1~7   Chat→Strategy Phase 1~~          ✅ FEAT-7.5 完成
CS-8~11  Chat→Strategy Phase 2          (1.5d)
CS-12~14 Chat→Strategy Phase 3          (1d)
S8       CI pipeline 验证               (0.5d)
S9       Playwright E2E                 (2d)
S10      Performance baseline           (1d)
                                        ────
                                        ~7d (was ~10d, -3d from FEAT-7.5)
```
