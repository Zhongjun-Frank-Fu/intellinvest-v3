---
name: db-migrate
description: Generate, review, and validate Drizzle migrations for dual-driver compatibility (SQLite + PostgreSQL)
disable-model-invocation: true
---

# DB Migrate — 数据库迁移管理器

生成、审查并验证 Drizzle ORM 迁移文件，确保 SQLite 和 PostgreSQL 双驱动兼容性。

## Integrated Tooling

- **Context7 MCP** (`@upstash/context7-mcp`) — Fetch latest Drizzle ORM migration API docs, especially dual-driver (SQLite/PostgreSQL) column type differences and `drizzle-kit` CLI options.
- **`backend-fastify` skill** — Reference for service layer validation patterns to ensure migrations align with repository and service expectations.
- **`typescript-writing-code` skill** — Enforce migration code patterns: proper type imports, SQL template literal safety, and consistent naming.

## 参数

- `action`: 操作类型 — `generate`（生成迁移）、`review`（审查现有迁移）、`push`（推送 schema 变更）
- `--dry-run`: 仅显示将执行的 SQL，不实际执行

## 执行步骤

### 1. 读取当前 Schema 状态

读取 `packages/domain/src/schema/` 下所有 table 定义文件，了解当前数据模型。

### 2. 检查 JSON Schema 源

对比 `packages/contracts/schemas/domain/*.schema.json` 中的字段定义与 Drizzle schema 是否一致。
如有偏差，提示先运行 `/drizzle-gen` 同步。

### 3. 生成迁移

```bash
cd packages/domain && pnpm db:generate
```

### 4. 双驱动兼容性审查

审查生成的 SQL 迁移文件（`packages/domain/drizzle/` 目录）：

| 检查项 | SQLite 限制 | PostgreSQL 差异 |
|--------|-------------|-----------------|
| ALTER TABLE | 不支持 DROP COLUMN、RENAME COLUMN (旧版) | 完整支持 |
| 数据类型 | TEXT/INTEGER/REAL/BLOB | varchar, timestamp, jsonb 等 |
| DEFAULT 表达式 | 不支持函数调用 | 支持 `now()`, `gen_random_uuid()` |
| JSON 操作 | `json_extract()` | `->`, `->>` 操作符 |
| 索引 | 不支持 partial index (旧版) | 完整支持 |

标记不兼容项并提供替代方案。

### 5. 验证迁移可执行

```bash
# SQLite 测试
DB_DRIVER=sqlite SQLITE_PATH=:memory: cd packages/domain && pnpm db:push

# 检查是否有错误
echo $?
```

### 6. 输出报告

```markdown
## Migration Report

**日期**: {date}
**变更表**: {table_names}

### 变更摘要
| 表名 | 操作 | 字段 | SQLite 兼容 | PG 兼容 |
|------|------|------|-------------|---------|

### 生成的文件
- `packages/domain/drizzle/{timestamp}_migration.sql`

### 兼容性问题
- ...

### 下一步
- [ ] 审查 SQL 文件
- [ ] 运行 `pnpm --filter @intellinvest/domain db:push` 应用变更
- [ ] 更新 seed 数据（如需要）
```

## 使用示例

```
/db-migrate generate
/db-migrate review
/db-migrate generate --dry-run
```
