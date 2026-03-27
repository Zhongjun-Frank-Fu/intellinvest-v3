---
name: api-doc
description: Generate or update OpenAPI 3.1 spec from Fastify routes and contract JSON Schemas
---

# API Doc — OpenAPI 规范生成器

从 Fastify route 定义和 contracts JSON Schema 自动生成 OpenAPI 3.1 规范文件。

## Integrated Tooling

### MCP Servers
- **Context7** (`@upstash/context7-mcp`) — Fetch latest OpenAPI 3.1 specification docs, JSON Schema 2020-12 compatibility notes, and Redocly linting rules
- **Playwright** (`@playwright/mcp`) — Live endpoint verification: hit each documented route to confirm response structure matches the generated spec

### Installed Skills
- **`backend-fastify`** — Fastify route pattern reference: route registration, schema serialization, prefix handling, and `@fastify/swagger` integration patterns

## 参数

- `module`: 可选，只生成指定模块的文档（如 `identity`, `strategy`）
- `output`: 输出路径（默认 `docs/api/openapi.yaml`）
- `format`: `yaml` 或 `json`（默认 `yaml`）

## 执行步骤

### 1. 扫描所有 API 模块

读取 `apps/api/src/modules/index.ts`，提取所有已注册模块及其 prefix。

对每个模块读取 `routes.ts`，提取：
- HTTP method + path
- Route prefix（从 ModuleDefinition 的 `prefix` 字段）
- Request body schema reference（从 assertValid 调用中提取 schema ID）
- Response type（从 service 方法返回类型推断）
- Auth requirement（是否有 auth preHandler）
- Query parameters（从 querystring schema 提取）

### 2. 映射 Contract Schemas

将 route 中引用的 schema ID 映射到 `packages/contracts/schemas/` 下的 JSON Schema 文件：

```
domain.user → schemas/domain/user.schema.json
api.login-request → schemas/api/login-request.schema.json
```

将 JSON Schema 转换为 OpenAPI 3.1 components/schemas（JSON Schema 2020-12 ≈ OpenAPI 3.1）。

### 3. 生成 OpenAPI spec

```yaml
openapi: "3.1.0"
info:
  title: IntelliInvest API
  version: "3.0.0"
  description: AI-driven investment management API

servers:
  - url: http://localhost:3001/v3
    description: Development
  - url: https://api.intellinvest.dev/v3
    description: Production

paths:
  /identity/register:
    post:
      tags: [identity]
      summary: Register new user
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/RegisterRequest"
      responses:
        "201":
          description: User created
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/EnvelopeUser"
        "400":
          $ref: "#/components/responses/ValidationError"
        "409":
          description: Email already exists

  # ... more paths

components:
  schemas:
    # Imported from contracts JSON Schemas
    User:
      $ref: "./schemas/domain/user.schema.json"
    # ...

  responses:
    ValidationError:
      description: Request body validation failed
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/ErrorEnvelope"
    Unauthorized:
      description: Missing or invalid auth token

  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
```

### 4. 信封类型生成

为标准响应信封生成 schema：

```yaml
EnvelopeUser:
  type: object
  properties:
    success: { type: boolean, const: true }
    data: { $ref: "#/components/schemas/User" }
    meta: { type: object, nullable: true }
  required: [success, data]

ErrorEnvelope:
  type: object
  properties:
    success: { type: boolean, const: false }
    error:
      type: object
      properties:
        code: { type: string }
        message: { type: string }
        details: { type: array, items: { type: object } }
      required: [code, message]
  required: [success, error]
```

### 5. 输出和验证

1. 写入到 `{output}` 路径
2. 使用 `npx @redocly/cli lint docs/api/openapi.yaml` 验证（如果可用）
3. 输出端点统计：`{N} paths, {M} schemas, {K} security-protected`

## 约定

- OpenAPI 3.1 格式（兼容 JSON Schema 2020-12）
- 所有 mutation 端点 (POST/PATCH/DELETE) 标记为 security: bearerAuth
- 响应统一使用 envelope 格式
- Tag 按模块名分组
- 路径参数使用 `{id}` 格式

## 使用示例

```
/api-doc
/api-doc identity
/api-doc --format json --output docs/api/openapi.json
```
