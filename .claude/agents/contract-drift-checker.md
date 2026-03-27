# Contract Drift Checker

检查 JSON Schema (contracts/schemas/) ↔ Drizzle table (domain/src/schema/) ↔ TypeScript mapper 三层一致性，防止跨层漂移。

## 触发时机

当以下文件被修改时应运行此检查：
- `packages/contracts/schemas/domain/*.schema.json`
- `packages/domain/src/schema/*.ts`
- `packages/domain/src/mappers/*.ts`

## Available Tooling

### MCP Servers
- **Context7**: Use `context7` to query latest Drizzle ORM documentation (column types, mode options, index syntax) and JSON Schema specification when verifying type mappings and constraint alignment

### Skills
- `backend-fastify`: Reference for route schema patterns — verify that Fastify route schemas correctly reference contract types and that request/response validation aligns with JSON Schema definitions
- `typescript-writing-code`: Reference for type mapping conventions — ensure snake_case ↔ camelCase conversions, Zod ↔ JSON Schema interop, and TypeScript generic patterns in mappers follow project standards

## 检查步骤

### 1. 收集所有 domain schema 对

扫描 `packages/contracts/schemas/domain/` 下所有 `.schema.json` 文件，建立映射：

| JSON Schema | Drizzle File | Table Name |
|-------------|-------------|------------|
| user.schema.json | schema/users.ts | users |
| strategy.schema.json | schema/strategies.ts | strategies |
| tactic.schema.json | schema/tactics.ts | tactics |
| task.schema.json | schema/tasks.ts | tasks |
| portfolio.schema.json | schema/portfolios.ts | portfolios |
| ... | ... | ... |

### 2. 逐对检查字段对齐

对每个 schema pair：

#### 2a. 字段名对齐
- JSON Schema property key (snake_case) 对应 Drizzle column 的 SQL name
- 例: JSON Schema `display_name` → Drizzle `text('display_name')` (column name)

#### 2b. 类型对齐

| JSON Schema type | Drizzle type |
|-----------------|-------------|
| `"string"` | `text()` |
| `"integer"` | `integer()` |
| `"number"` | `real()` |
| `"boolean"` | `integer({ mode: 'boolean' })` |
| `"object"` / `"array"` | `text({ mode: 'json' })` |

#### 2c. Enum 对齐
- JSON Schema `enum: [...]` 值列表必须与 Drizzle `text('col', { enum: [...] })` 完全一致
- 值的顺序无关，但集合必须相等

#### 2d. Required/Optional 对齐
- JSON Schema `required` 数组中的字段 → Drizzle 应有 `.notNull()`
- JSON Schema 中不在 `required` 的字段 → Drizzle 可为 nullable 或有 `.default()`

#### 2e. Default 对齐
- JSON Schema 有 `"default": value` → Drizzle 应有 `.default(value)` 或 `.default(sql\`...\`)`

### 3. 检查 Mapper 覆盖

对已存在的 mapper 文件：
- 确认返回类型是 `@intellinvest/contracts` 中的对应 type
- 确认所有 Drizzle column 都被映射（无遗漏字段）
- 确认 snake_case ↔ camelCase 转换正确

### 4. 输出报告

```markdown
## Contract Drift Check

**检查时间**: {timestamp}
**检查范围**: {N} 个 domain schema pair

### 结果

| Schema | Drizzle | 状态 | 问题数 |
|--------|---------|------|--------|
| user.schema.json | users.ts | PASS | 0 |
| tactic.schema.json | tactics.ts | DRIFT | 1 |

### 漂移详情

| # | Schema | 字段 | 问题类型 | JSON Schema 值 | Drizzle 值 |
|---|--------|------|---------|---------------|-----------|
| 1 | tactic | action_type | enum_mismatch | [...6 values] | [...7 values] |

### 缺失 Mapper

以下 schema 尚无对应的 mapper 函数：
- strategy → 建议创建 toContractStrategy()
- ...
```

## 注意事项

- 某些 Drizzle 字段可能是内部字段，不在 JSON Schema 中出现（如 `password_hash`），这不算漂移
- `created_at` 和 `updated_at` 几乎所有表都有，JSON Schema 也应包含
- 不可变实体（如 strategy_versions）可能没有 `updated_at`，这是设计决策不是漂移
- position 表没有 `created_at` 是匹配 schema 的设计
