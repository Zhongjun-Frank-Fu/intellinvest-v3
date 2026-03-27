---
name: new-module
description: Scaffold a new Fastify API module with routes, service, tests, and auto-registration
disable-model-invocation: true
---

# New Module — API 模块脚手架

根据模块名和端点定义，在 `apps/api/src/modules/` 下生成标准化的模块结构。

## Integrated Tooling

- **Context7 MCP** (`@upstash/context7-mcp`) — Fetch latest Fastify 5.x plugin API and Drizzle ORM repository patterns before generating module code.
- **`backend-fastify` skill** — Reference for Fastify module patterns: DI container wiring, plugin registration, lifecycle hooks, and route prefixing.
- **`typescript-writing-code` skill** — Enforce generated code quality: strict types, ESM imports with `.js` extensions, consistent naming conventions.
- **`software-principles` skill** — Apply SOLID and clean architecture principles to module design: single-responsibility services, dependency inversion via Container.

## 参数

- `name`: 模块名（kebab-case，如 `identity`, `strategy`, `portfolio`）
- `endpoints`: 端点列表（可选，如 `GET /me, POST /register, PATCH /me`）
- `entity`: 主实体名（可选，如 `User`, `Strategy`，用于生成 Repository 依赖）

## 生成结构

```
apps/api/src/modules/{name}/
├── index.ts           # ModuleDefinition export
├── routes.ts          # Fastify route handlers
├── service.ts         # Business logic service class
└── __tests__/
    └── {name}.test.ts # light-my-request integration test
```

## 执行步骤

### 1. 验证前置条件

```bash
# 确认 modules 目录存在
ls apps/api/src/modules/index.ts
```

如果 `apps/api/src/modules/index.ts` 不存在，先创建模块加载器骨架。

### 2. 生成 index.ts

```typescript
// apps/api/src/modules/{name}/index.ts
import type { ModuleDefinition } from '../index.js';

export const {name}Module: ModuleDefinition = {
  name: '{name}',
  prefix: '{name}',
  register: async (app, container) => {
    const { register{Name}Routes } = await import('./routes.js');
    register{Name}Routes(app, container);
  },
};
```

其中 `{Name}` 是 PascalCase 形式。

### 3. 生成 service.ts

```typescript
// apps/api/src/modules/{name}/service.ts
import type { Container } from '../../container.js';

export class {Name}Service {
  constructor(private container: Container) {}

  // 根据 endpoints 参数生成方法签名
  // 每个端点对应一个 async 方法
}
```

### 4. 生成 routes.ts

```typescript
// apps/api/src/modules/{name}/routes.ts
import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { {Name}Service } from './service.js';

export function register{Name}Routes(app: FastifyInstance, container: Container) {
  const service = new {Name}Service(container);

  // 根据 endpoints 参数生成路由
  // 每个路由调用对应的 service 方法
  // 使用 contracts 的 assertValid 校验 request body
}
```

### 5. 生成测试文件

```typescript
// apps/api/src/modules/{name}/__tests__/{name}.test.ts
import { describe, it, expect } from 'vitest';

describe('{name} module', () => {
  // 使用 light-my-request 测试每个端点
  // 基于 in-memory SQLite + seed
});
```

### 6. 注册到模块加载器

在 `apps/api/src/modules/index.ts` 中添加导入和注册：

```typescript
import { {name}Module } from './{name}/index.js';

// 添加到 modules 数组
const modules: ModuleDefinition[] = [
  // ... existing modules
  {name}Module,
];
```

### 7. 如果指定了 entity

检查 `packages/domain/src/repositories/` 下是否有对应的 repository。如果没有：
- 提示用户先创建 repository（给出文件路径建议）
- 或自动生成基础 repository（参照 `user.repository.ts` 模式）

## 约定

- 所有路由前缀为 `/v3/{name}`（在 modules/index.ts 注册时添加）
- 响应信封格式：`{ success: boolean, data: T, meta?: { total?, page?, limit? } }`
- Request body 使用 `@intellinvest/contracts` 的 `assertValid` 校验
- Service 层操作成功后发布 DomainEvent（通过 `container.eventBus`）
- 测试使用 `light-my-request`，不启动真实网络端口

## 使用示例

```
/new-module identity --endpoints "POST /register, POST /login, GET /me, PATCH /me" --entity User
/new-module strategy --endpoints "POST /, GET /, GET /:id, PATCH /:id/activate" --entity Strategy
/new-module portfolio --endpoints "GET /, GET /:id, POST /:id/sync" --entity Portfolio
```
