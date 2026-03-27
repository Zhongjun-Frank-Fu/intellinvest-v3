---
name: drizzle-gen
description: Generate Drizzle ORM table definitions from JSON Schema files in packages/contracts/schemas/domain/
disable-model-invocation: true
---

# Drizzle Gen — JSON Schema to Drizzle Table Generator

从 `packages/contracts/schemas/domain/*.schema.json` 自动生成 `packages/domain/src/schema/*.ts` Drizzle ORM table 定义。

## Integrated Tooling

- **Context7 MCP** (`@upstash/context7-mcp`) — Fetch latest Drizzle ORM column type docs (`sqliteTable`, `text`, `integer`, `real`, mode options) to ensure generated schemas use current API.
- **`typescript-writing-code` skill** — Enforce generated code style: explicit type annotations, consistent import ordering, `.js` ESM extensions.
- **`backend-fastify` skill** — Reference for repository pattern generation: ensure generated table types align with repository `$inferSelect`/`$inferInsert` usage.

## 参数

- `entity`: 实体名（如 `user`, `strategy`, `tactic`, `task`, `portfolio`）
- `--force`: 如果目标文件已存在，覆盖（默认跳过）

## 执行步骤

### 1. 读取 JSON Schema

读取 `packages/contracts/schemas/domain/{entity}.schema.json`，提取：
- `properties`: 字段名、类型、enum 值、default 值
- `required`: 必需字段列表
- 嵌套 `$ref` 引用（展开为 inline）

### 2. 类型映射

将 JSON Schema 类型转换为 Drizzle 列类型：

| JSON Schema | Drizzle Column | 说明 |
|-------------|----------------|------|
| `"type": "string"` | `text('field_name')` | 通用文本 |
| `"type": "string", "enum": [...]` | `text('field_name', { enum: [...] })` | 枚举文本 |
| `"type": "string", "format": "date-time"` | `text('field_name')` | ISO 日期字符串 |
| `"type": "string", "format": "uuid"` | `text('field_name')` | UUID 字符串 |
| `"type": "integer"` | `integer('field_name')` | 整数 |
| `"type": "number"` | `real('field_name')` | 浮点数 |
| `"type": "boolean"` | `integer('field_name', { mode: 'boolean' })` | 布尔（SQLite 兼容） |
| `"type": "object"` / `"type": "array"` | `text('field_name', { mode: 'json' })` | JSON 列 |

### 3. 约束映射

| JSON Schema | Drizzle 约束 |
|-------------|-------------|
| field in `required[]` | `.notNull()` |
| `"default": value` | `.default(value)` |
| `"default": "now()"` | `.default(sql\`CURRENT_TIMESTAMP\`)` |
| field name = `id` | `.primaryKey()` |
| field name ends with `_id` | 候选外键（生成注释提示） |

### 4. 生成 Table 定义

```typescript
// packages/domain/src/schema/{entities}.ts
import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const {entities} = sqliteTable('{entities}', {
  id: text('id').primaryKey().notNull(),
  // ... generated columns
  created_at: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
  updated_at: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

// Type inference helpers
export type {Entity} = typeof {entities}.$inferSelect;
export type New{Entity} = typeof {entities}.$inferInsert;
```

### 5. 生成索引建议

基于字段分析自动建议索引：

| 条件 | 索引建议 |
|------|---------|
| 字段名以 `_id` 结尾 | 普通索引（外键查询） |
| 字段名为 `email` | 唯一索引 |
| 字段名为 `status` | 普通索引（筛选查询） |
| 字段名为 `user_id` + `scheduled_date` | 复合索引（任务查询） |

索引以注释形式生成在文件底部：

```typescript
// Suggested indexes (uncomment and add to table definition):
// (table) => ({
//   userIdIdx: index('idx_{entities}_user_id').on(table.user_id),
//   statusIdx: index('idx_{entities}_status').on(table.status),
// })
```

### 6. 验证

生成后运行：
1. `pnpm --filter @intellinvest/domain run typecheck` — 确保类型正确
2. 与 contract-drift-checker 交叉验证 — 确保新生成的 table 与 JSON Schema 对齐

## 约定

- 表名使用复数形式（user → users, strategy → strategies）
- 列名使用 snake_case（与 JSON Schema property key 一致）
- 所有表默认包含 `created_at` 和 `updated_at`（除非 schema 中明确不含）
- `id` 字段类型为 `text`（UUID 字符串），不使用自增整数
- 外键引用以注释标注，不在生成阶段自动添加 `.references()`

## 使用示例

```
/drizzle-gen user
/drizzle-gen strategy --force
/drizzle-gen tactic
/drizzle-gen task
/drizzle-gen portfolio
```
