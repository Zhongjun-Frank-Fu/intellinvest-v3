---
name: gen-test
description: Generate integration tests for a Fastify API module using light-my-request, in-memory SQLite, and contract validators
disable-model-invocation: true
---

# Gen Test — API 模块测试生成器

从 Fastify route 定义自动生成 `light-my-request` 集成测试。

## Integrated Tooling

### MCP Servers
- **Context7** (`@upstash/context7-mcp`) — Fetch latest Vitest API docs, assertion patterns, and testing best practices
- **Playwright** (`@playwright/mcp`) — Capture live API behavior by navigating to endpoints and observing responses, useful for generating realistic test fixtures

### Installed Skills
- **`typescript-testing`** — TypeScript test code quality patterns: type-safe assertions, test organization, and mock typing
- **`backend-fastify`** — Fastify 5.x test patterns: `light-my-request` usage, plugin testing, lifecycle hooks, and decorator testing
- **`playwright-skill`** — E2E test architecture reference: Page Object Model, test isolation, CI integration, and parallel execution strategies

## 参数

- `module`: 模块名（如 `identity`, `strategy`, `task`, `portfolio`）
- `focus`: 可选聚焦（如 `auth` 只生成认证测试，`validation` 只生成校验测试）

## 执行步骤

### 1. 读取模块 routes

读取 `apps/api/src/modules/{module}/routes.ts`，提取所有注册的路由：
- HTTP method (GET/POST/PATCH/DELETE)
- Path pattern (含路径参数如 `:id`)
- Request body schema（如果使用了 assertValid）
- 是否需要认证（检查 `onRequest` 或 `preHandler` 中的 auth hook）

### 2. 读取测试基础设施

检查是否存在 `apps/api/src/__tests__/setup.ts`：
- 如果存在，导入其 `createTestApp()` helper
- 如果不存在，生成 setup.ts：

```typescript
// apps/api/src/__tests__/setup.ts
import Fastify from 'fastify';
import { createTestDb } from '@intellinvest/domain';
import { InProcessEventBus } from '@intellinvest/domain/events';

export async function createTestApp() {
  const db = createTestDb();
  // Run migrations via raw SQL...
  const eventBus = new InProcessEventBus();
  const container = { db, eventBus, /* repos */ };

  const app = Fastify();
  // Register plugins + module routes
  return { app, container, db };
}
```

### 3. 生成测试文件

为每个路由生成测试 case：

```typescript
// apps/api/src/modules/{module}/__tests__/{module}.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createTestApp } from '../../../__tests__/setup.js';

describe('{module} module', () => {
  let app: ReturnType<typeof createTestApp>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.app.close();
  });

  // 对每个路由生成 3 类测试：

  // A. Happy path
  describe('POST /v3/{module}/...', () => {
    it('returns 200/201 with valid data', async () => {
      const res = await app.app.inject({
        method: 'POST',
        url: '/v3/{module}/...',
        payload: { /* valid data from contract schema */ },
        headers: { authorization: 'Bearer test-token' },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().success).toBe(true);
    });
  });

  // B. Auth guard (if route requires auth)
  it('returns 401 without auth token', async () => {
    const res = await app.app.inject({
      method: 'GET',
      url: '/v3/{module}/...',
    });
    expect(res.statusCode).toBe(401);
  });

  // C. Validation error (if route has body schema)
  it('returns 400 with invalid body', async () => {
    const res = await app.app.inject({
      method: 'POST',
      url: '/v3/{module}/...',
      payload: {},
      headers: { authorization: 'Bearer test-token' },
    });
    expect(res.statusCode).toBe(400);
  });
});
```

### 4. 填充测试数据

从 `packages/contracts/schemas/` 中读取对应的 JSON Schema：
- 提取 `properties` 中每个字段的类型和约束
- 生成符合 schema 的 valid payload
- 生成违反 required 约束的 invalid payload

### 5. 运行验证

```bash
pnpm --filter @intellinvest/api run test
```

确保生成的测试至少能编译通过。对于需要 seed 数据的测试（如 GET by id），在 `beforeAll` 中插入测试数据。

## 约定

- 每个模块一个测试文件，放在 `__tests__/{module}.test.ts`
- 使用 `app.inject()` (light-my-request)，不启动真实网络端口
- 使用 in-memory SQLite (`createTestDb()`)，每个 describe block 独立数据库
- Mock AI provider（返回固定结构化响应）
- 响应断言基于 envelope 格式：`{ success, data, meta? }`

## 使用示例

```
/gen-test identity
/gen-test strategy --focus auth
/gen-test task
/gen-test portfolio --focus validation
```
