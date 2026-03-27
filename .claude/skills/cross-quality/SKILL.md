---
name: cross-quality
description: Cross-sprint quality audit — checks schema alignment, coverage consistency, export completeness, type safety, and scenario-based quality across all packages
disable-model-invocation: true
---

# Cross-Quality — 跨 Sprint 质量审计

对已完成的 Sprint 交付物进行跨层质量检查，识别 Sprint 之间的啮合问题。

## Integrated Tooling

### MCP Servers
- **Context7** (`@upstash/context7-mcp`) — Fetch latest TypeScript/ESLint coding standards, Turborepo pipeline docs, and Vitest configuration references
- **Playwright** (`@playwright/mcp`) — Visual regression testing: capture screenshots before/after changes to detect unintended UI shifts

### Installed Skills
- **`typescript-testing`** — Coverage analysis patterns: threshold consistency checks, per-package coverage auditing, and uncovered code detection
- **`software-principles`** — Code quality validation: SOLID compliance, DRY checks, clean architecture boundary enforcement, and coupling analysis

## 参数

- `sprints`: 要审计的 Sprint 范围（如 `0-3`, `0-5`, `all`）
- `focus`: 可选聚焦维度（如 `schema`, `coverage`, `exports`, `scenarios`）

## 检查维度

### D1: Schema 三层一致性

检查 JSON Schema ↔ Drizzle Table ↔ TypeScript Mapper 三层对齐：

```
contracts/schemas/domain/*.schema.json  ←→  domain/src/schema/*.ts  ←→  domain/src/mappers/*.ts
```

对每个 domain schema：
1. 列出 JSON Schema 中所有 `properties` 的 key 和 type
2. 列出 Drizzle table 中所有 column name 和 type
3. 比对 enum 值是否完全一致
4. 检查 required/optional 是否匹配 `.notNull()` / `.default()`
5. 如果有 mapper，检查返回类型是否覆盖所有字段

### D2: 覆盖率配置一致性

```bash
# 扫描所有 vitest.config 的 thresholds
grep -r "thresholds" packages/*/vitest.config.ts apps/*/vitest.config.ts
```

确保所有有测试的包都有相同的阈值：`{ statements: 80, branches: 70, functions: 85 }`

### D3: Package 导出完整性

对每个包检查：
1. `package.json` 的 `exports` 字段列出的子路径
2. `src/index.ts` 实际导出的符号
3. `dist/` 中是否存在对应的 `.js` + `.d.ts` 文件
4. 是否有源码中 export 了但 package.json exports 未声明的子路径

### D4: tsconfig 一致性

确保所有包的 tsconfig.json：
1. 继承 `../../tsconfig.base.json`
2. 设置了 `outDir: "dist"` 和 `rootDir: "src"`
3. 设置了 `noEmit: false`（覆盖 base 的 `noEmit: true`）
4. 有 `build` script 且为 `tsc`

### D5: Turbo pipeline 正确性

检查 `turbo.json`：
1. `build.dependsOn` 包含 `["^build"]`
2. `typecheck.dependsOn` 包含 `["build"]`（确保 codegen 先运行）
3. `test.dependsOn` 包含 `["build"]`
4. 所有 task 的 `outputs` 与实际产出匹配

### D6: 情景模拟

运行以下情景检查：

| 情景 | 检查方法 |
|------|---------|
| 全新 clone 构建 | `pnpm install && pnpm build && pnpm test && pnpm typecheck` 是否零错误 |
| clean 后重建 | `pnpm clean && pnpm build` 是否成功（测试 codegen 依赖） |
| 单包 typecheck | 每个包独立 `pnpm --filter @intellinvest/{pkg} typecheck` 是否通过 |
| 缺失环境变量 | `parseEnv({})` 是否给出清晰的 ZodError |
| EventBus 错误隔离 | handler throw 是否被 catch 而非 crash |

## 输出格式

```markdown
## /cross-quality 审计报告

**范围**: Sprint {sprints}
**日期**: {date}

### 审计结果

| 维度 | 状态 | 发现数 |
|------|------|--------|
| D1: Schema 一致性 | PASS/FAIL | N |
| D2: 覆盖率配置 | PASS/FAIL | N |
| D3: 导出完整性 | PASS/FAIL | N |
| D4: tsconfig | PASS/FAIL | N |
| D5: Turbo pipeline | PASS/FAIL | N |
| D6: 情景模拟 | PASS/FAIL | N |

### CRITICAL

| # | 维度 | 位置 | 问题 | 修复建议 |
|---|------|------|------|---------|

### HIGH

| # | 维度 | 位置 | 问题 | 修复建议 |
|---|------|------|------|---------|

### LOW

| # | 维度 | 位置 | 问题 | 说明 |
|---|------|------|------|------|

### FALSE POSITIVES EXCLUDED

- 列出被排除的误报及排除理由
```

## 使用示例

```
/cross-quality 0-3
/cross-quality 0-5 --focus schema
/cross-quality all
```
