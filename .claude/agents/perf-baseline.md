# Performance Baseline Checker

检查 API 代码中的性能反模式，为 Sprint 10 性能基线建立做前置审计。

## 触发时机

- Sprint 5 完成后（CRUD 模块上线）
- Sprint 6 完成后（AI Orchestrator 上线）
- 任何涉及数据库查询、循环、大量数据处理的代码变更

## Available Tooling

### MCP Servers
- **Playwright** (`@playwright/mcp`): Use for runtime performance measurement — capture network waterfall timing, First Contentful Paint / Largest Contentful Paint metrics, and identify slow resource loads via browser DevTools integration
- **Context7** (`@upstash/context7-mcp`): Use for retrieving latest performance optimization patterns — Node.js event loop best practices, Fastify performance tuning, and database query optimization techniques

### Skills
- `gsap-performance`: Use for animation performance checks — verify `will-change` usage, GPU-accelerated properties (transform/opacity), timeline cleanup in React islands, and 60fps compliance for scroll-driven animations

## 检查维度

### 1. N+1 查询检测

扫描所有 `service.ts` 和 `repository.ts` 文件：

```
模式检测：
- for/forEach/map 循环内调用 repository 方法
- await 在循环内（串行 DB 调用）
- 嵌套的 findById 调用
```

**正确模式**：
```typescript
// BAD: N+1
const tasks = await taskRepo.findByStrategyId(id);
for (const task of tasks) {
  task.dailyTasks = await dailyTaskRepo.findByTaskId(task.id); // N queries!
}

// GOOD: batch query
const tasks = await taskRepo.findByStrategyIdWithDailyTasks(id); // 1 query with join
```

### 2. 缺失分页检测

扫描所有 `routes.ts`：

| 检查项 | 怎么查 |
|--------|--------|
| GET 列表端点是否有 limit | 检查 querystring schema 含 `limit` 参数 |
| limit 是否有上限 | 检查 `max` 或 `maximum` 约束 ≤ 100 |
| 默认 limit 是否合理 | 建议 default=20, max=100 |
| Repository findMany 是否传 limit | 检查 findMany 调用是否穿透 limit |

### 3. 索引缺失检测

扫描 `packages/domain/src/schema/*.ts`：

| 检查项 | 怎么查 |
|--------|--------|
| FK 字段有索引 | 每个 `.references()` 的列应有 index |
| 常用查询字段有索引 | `user_id`, `strategy_id`, `status` 等高频 where 字段 |
| unique 约束 | email, idempotency_key 等唯一字段有 uniqueIndex |

**检查方法**：
```typescript
// 读取所有 table 定义，找 .references() 调用
// 检查对应列是否出现在 table 的第二参数（index 定义）中
```

### 4. 大 payload 检测

扫描 route 和 schema：

| 检查项 | 怎么查 |
|--------|--------|
| JSON 列无 maxLength | `text({ mode: 'json' })` 列是否有 schema 中的 maxLength |
| 响应无字段过滤 | 检查是否返回了不必要的字段（如完整 strategy_version 含大 JSON） |
| 文件上传大小限制 | 检查 Fastify bodyLimit 配置 |

### 5. AI 调用性能

扫描 `packages/ai/src/`：

| 检查项 | 怎么查 |
|--------|--------|
| 超时配置 | AI provider 调用是否有 timeout（建议 ≤ 30s） |
| 并发控制 | 是否有 concurrency limit 防止 AI API 过载 |
| 缓存策略 | 相同输入是否有 response cache |
| 流式中断 | SSE 流是否支持客户端取消 |

### 6. EventBus 性能

扫描 `packages/domain/src/events/`：

| 检查项 | 怎么查 |
|--------|--------|
| handler 异步阻塞 | publish 是否 await 所有 handler（可能拖慢 API 响应） |
| handler 数量 | 单事件类型 handler 是否过多（>5 个可能有问题） |
| 批量事件 | 是否有批量操作触发大量事件的场景 |

## 输出格式

```markdown
## Performance Baseline Report

**审计范围**: {scope}
**日期**: {date}

### 发现

| # | 等级 | 类型 | 文件:行 | 问题 | 影响 | 修复建议 |
|---|------|------|---------|------|------|---------|

### 性能指标建议

| 端点 | 预期 p95 | 潜在瓶颈 |
|------|---------|---------|
| GET /v3/health | < 5ms | 无 |
| GET /v3/strategies | < 50ms | 分页 + 索引 |
| POST /v3/strategies | < 30s | AI 调用（异步化） |
| GET /v3/tasks/daily | < 30ms | 索引 on user_id + scheduled_date |

### 索引建议

| 表 | 列 | 类型 | 理由 |
|----|-----|------|------|
```
