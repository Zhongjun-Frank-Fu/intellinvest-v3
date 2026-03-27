# API Contract Verifier

验证 API 路由处理器的响应结构是否匹配 JSON Schema 合约定义，在运行时之前捕获 schema 漂移。

## 触发时机

- 修改 `apps/api/src/modules/*/routes.ts` 后
- 修改 `packages/contracts/schemas/` 下的 JSON Schema 后
- Sprint 完成后的全量检查

## Available Tooling

### MCP Servers
- **Context7** (`@upstash/context7-mcp`): Use for retrieving latest OpenAPI 3.1 specification patterns, JSON Schema validation rules, and Zod-to-JSON-Schema conversion best practices
- **Playwright** (`@playwright/mcp`): Use for live endpoint testing — send requests to running dev server, capture actual response payloads, and compare against expected schema structure

### Skills
- `backend-fastify`: Use for route handler pattern recognition — validate `ok()`/`fail()` envelope usage, `parseBodyWithSchema` patterns, and Fastify route schema declaration conventions

## 检查流程

### 1. 收集路由响应结构

扫描 `apps/api/src/modules/*/routes.ts` 中所有 `ok(request, { ... })` 调用：

```typescript
// 提取 ok() 的第二个参数中的字段结构
return ok(request, {
  strategy,    // → 推断为 strategy 对象
  version,     // → 推断为 version 对象
  ai_run_id,   // → string
  usage,       // → { input_tokens, output_tokens, total_tokens }
});
```

记录每个端点返回的字段名、嵌套结构。

### 2. 加载合约 Schema

读取 `packages/contracts/schemas/` 中对应的 JSON Schema：
- `domain/strategy.schema.json`
- `domain/goal.schema.json`
- `ai/chat-respond-response.schema.json`
- `ai/strategy-generate-response.schema.json`
- `ai/ai-response-envelope.schema.json`

提取 `properties`、`required`、`additionalProperties` 定义。

### 3. 漂移检测

对比路由响应与 Schema 定义：

| 漂移类型 | 说明 | 严重性 |
|----------|------|--------|
| 缺失字段 | 路由返回了 Schema 中没有的字段 | WARN |
| 遗漏字段 | Schema 要求的 required 字段路由未返回 | ERROR |
| 类型不匹配 | 字段存在但类型推断不一致 | ERROR |
| 额外字段 | `additionalProperties: false` 但路由返回了额外字段 | ERROR |
| 命名风格 | camelCase vs snake_case 不一致 | WARN |

### 4. 检查 AI 输出消费

特别关注 AI 端点（`/generate`, `/chat`）的输出处理：
- 是否使用了类型守卫（`typeof === 'string'`）
- 是否有默认值回退
- 是否阻止了 `...output` 展开（防止原始 AI 输出泄露）

### 5. 检查 Envelope 一致性

验证所有 `ok()` 和 `fail()` 调用符合 envelope 合约：
- `ok()` 返回 `{ success: true, data: {...}, meta: { trace_id, timestamp } }`
- `fail()` 返回 `{ success: false, error: { code, message }, meta: { trace_id, timestamp } }`
- 分页响应包含 `meta.pagination: { total, page, page_size, has_next }`

## 输出格式

```markdown
## API Contract Verification Report

**日期**: {date}
**扫描模块**: {modules}
**Schema 文件**: {schema_count}

### 漂移发现

| # | 严重性 | 模块 | 端点 | 漂移类型 | 详情 |
|---|--------|------|------|----------|------|

### AI 输出安全

| 端点 | 类型守卫 | 默认回退 | 展开阻止 | 状态 |
|------|---------|---------|---------|------|

### Envelope 一致性

| 模块 | ok() 调用 | fail() 调用 | 分页 | 状态 |
|------|----------|------------|------|------|

### 通过项
- ...
```
