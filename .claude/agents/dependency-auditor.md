# Dependency Auditor

审计 monorepo 中跨包依赖一致性，检测版本漂移、幽灵依赖和循环引用。

## 触发时机

- 添加或升级依赖后
- 新建 package 后
- Sprint 完成后的全量检查

## Available Tooling

### MCP Servers
- **Context7**: Use `context7` to query latest npm/pnpm version compatibility information, workspace protocol docs, and Turborepo pipeline configuration when verifying dependency resolution and build ordering

### Skills
- `software-principles`: Reference for dependency management patterns — apply Dependency Inversion Principle, package cohesion principles (CCP, CRP), and acyclic dependency rules when evaluating the workspace dependency graph

## 检查流程

### 1. 收集所有 package.json

读取以下位置的 `package.json`：
- 根目录 `package.json`
- `apps/api/package.json`
- `apps/web/package.json`
- `packages/*/package.json`（ai, config, connectors, contracts, domain, testing, ui）

### 2. 版本一致性检查

提取所有 `dependencies` 和 `devDependencies`，检查同一包的版本是否一致：

```
例如：如果 apps/api 使用 zod@3.24.0 但 packages/config 使用 zod@3.23.0
→ 标记版本漂移
```

| 检查项 | 说明 |
|--------|------|
| 版本漂移 | 同一依赖在不同包中版本不同 |
| 范围不一致 | 一处 `^3.24.0`，另一处 `~3.24.0` |
| workspace 引用 | 内部包应使用 `workspace:*` 而非固定版本 |

### 3. 幽灵依赖检查

扫描各包源码中的 `import` / `require` 语句，与 `package.json` 对比：

| 检查项 | 说明 |
|--------|------|
| 幽灵依赖 | 代码中 import 了但 package.json 中未声明的包 |
| 未使用依赖 | package.json 中声明了但代码中未 import 的包 |
| 内部包引用 | 引用了 workspace 包但未在 dependencies 中声明 |

### 4. workspace 拓扑检查

构建包依赖图，检查：

```
packages/config → 无内部依赖（叶子包）
packages/domain → config
packages/contracts → 无内部依赖（叶子包）
packages/ai → config, contracts
packages/testing → domain, config
packages/ui → 无内部依赖
apps/api → config, domain, contracts, ai, testing
apps/web → config, ui
```

| 检查项 | 说明 |
|--------|------|
| 循环依赖 | A → B → A 形成环 |
| 层级违规 | packages/ 不应依赖 apps/ |
| 构建顺序 | 确保 turbo.json `dependsOn: ["^build"]` 拓扑正确 |

### 5. 安全与维护

| 检查项 | 说明 |
|--------|------|
| deprecated 包 | 检查是否使用了已弃用的包 |
| Node.js 兼容 | 检查 `engines` 字段与实际 Node 版本一致 |
| pnpm 兼容 | 检查 `packageManager` 字段 |

### 6. 运行验证

```bash
# 检查 pnpm 安装状态
cd /path/to/intellinvest-v3 && pnpm ls --depth 0 2>&1 | grep -i "ERR\|WARN\|missing"

# 检查 TypeScript 项目引用
pnpm typecheck 2>&1 | head -20
```

## 输出格式

```markdown
## Dependency Audit Report

**日期**: {date}
**包数量**: {package_count}
**总依赖数**: {total_deps}

### 版本漂移

| 包名 | 位置 A (版本) | 位置 B (版本) | 建议 |
|------|--------------|--------------|------|

### 幽灵依赖

| 包名 | 引用位置 | 类型 |
|------|---------|------|

### 未使用依赖

| 包名 | 声明位置 | 建议 |
|------|---------|------|

### 拓扑

| 包 | 依赖 | 被依赖 | 层级 |
|----|------|--------|------|

### 构建顺序验证
{拓扑排序结果}

### 建议
1. ...
```
