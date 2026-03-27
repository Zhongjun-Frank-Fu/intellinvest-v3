---
name: endpoint-coverage
description: Cross-reference API route registrations against test files to find untested endpoints
disable-model-invocation: true
---

# Endpoint Coverage — API 端点覆盖率审计

交叉对比 Fastify 路由注册与测试文件，发现未测试的端点。

## Integrated Tooling

### MCP Servers
- **Context7** (`@upstash/context7-mcp`) — Fetch latest Vitest coverage configuration docs, c8/istanbul provider options, and threshold settings
- **Playwright** (`@playwright/mcp`) — Live endpoint smoke testing: hit each route via headless browser to verify 2xx responses and catch runtime errors

### Installed Skills
- **`typescript-testing`** — Coverage measurement patterns: threshold configuration, per-file coverage, and uncovered branch detection
- **`backend-fastify`** — Fastify route detection patterns: plugin-based registration, prefix resolution, and route tree introspection via `app.printRoutes()`

## 执行步骤

### 1. 提取所有注册的路由

扫描 `apps/api/src/modules/*/routes.ts` 中的路由注册：

```typescript
// 匹配模式
app.get('/path', ...)
app.post('/path', ...)
app.patch('/path', ...)
app.delete('/path', ...)
app.put('/path', ...)
```

为每个路由记录：
- HTTP method
- Path pattern（含前缀，如 `/v3/strategies/:id/activate`）
- 模块名
- 是否需要认证
- 是否有 body schema

### 2. 扫描测试文件

扫描 `apps/api/src/__tests__/*.test.ts` 中的 `app.inject()` 调用：

```typescript
// 匹配模式
app.inject({ method: 'POST', url: '/v3/...' })
inject({ method: 'GET', url: '/v3/...' })
```

为每个测试请求记录：
- HTTP method
- URL pattern
- 所在测试文件
- describe/it block 名称

### 3. 交叉对比

生成覆盖矩阵：

| 端点 | 认证测试 | Happy Path | 验证测试 | 边界测试 | 所有者检查 |
|------|---------|------------|---------|---------|-----------|
| `POST /v3/goals` | ? | ? | ? | ? | N/A |
| `GET /v3/strategies/:id` | ? | ? | N/A | ? | ? |

### 4. 识别覆盖缺口

标记以下未覆盖场景：
- **未测试端点**: 没有任何测试请求匹配的路由
- **缺少认证测试**: 需要 auth 但没有 401 测试
- **缺少验证测试**: 有 body schema 但没有 400 测试
- **缺少所有者测试**: 有 ownership check 但没有 403 测试
- **缺少分页测试**: 返回列表但没有测试 pagination

### 5. 输出报告

```markdown
## API Endpoint Coverage Report

**日期**: {date}
**总端点数**: {total_routes}
**已覆盖**: {covered_count} ({coverage_pct}%)

### 覆盖矩阵

| Module | Endpoint | Method | Auth | Happy | Validate | Owner | Pagination |
|--------|----------|--------|------|-------|----------|-------|------------|

### 未覆盖端点

| Module | Endpoint | Method | 缺失测试类型 |
|--------|----------|--------|-------------|

### 覆盖建议

按优先级排序的建议测试用例：
1. [P0] ...
2. [P1] ...

### 统计

| 模块 | 端点数 | 覆盖率 | 缺失测试数 |
|------|--------|--------|-----------|
```

## 使用示例

```
/endpoint-coverage
```
