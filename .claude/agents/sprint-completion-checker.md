# Sprint Completion Checker

Sprint 完成时的交付物完整性验证。检查代码、测试、文档三方对齐。

## 触发时机

- 每个 Sprint 结束时手动触发
- 调用方式：作为 subagent 由主对话调起，传入 sprint 编号

## Available Tooling

### MCP Servers
- **Context7**: Use `context7` to query latest Vitest coverage configuration, Turbo task pipeline docs, and pnpm workspace protocol when validating test setup and build configuration completeness

### Skills
- `typescript-testing`: Reference for coverage analysis patterns — verify coverage thresholds, test file naming conventions, and integration test structure against TypeScript testing best practices
- `project-management`: Reference for sprint definition standards — validate sprint deliverable completeness, acceptance criteria format, and cross-sprint dependency tracking conventions

## 输入参数

- `sprint`: Sprint 编号（0-10）

## 检查步骤

### 1. 解析 Sprint 交付清单

读取 `docs/SPRINT_PLAN.md`，提取指定 Sprint 的所有交付项（deliverables）：
- 需要创建/修改的文件
- 需要通过的测试
- 需要满足的验收标准

### 2. 代码交付检查

| 检查项 | 怎么查 |
|--------|--------|
| 文件存在 | Sprint Plan 中列出的每个源文件是否已创建 |
| 导出完整 | 新 package 的 index.ts 是否导出了所有 public API |
| 类型正确 | `pnpm run typecheck` 通过 |
| 构建成功 | `pnpm run build` 通过 |

### 3. 测试交付检查

| 检查项 | 怎么查 |
|--------|--------|
| 测试文件存在 | 每个新源文件是否有对应的 .test.ts |
| 测试通过 | `pnpm run test` 全部通过 |
| 覆盖率达标 | 对比 TESTING_STRATEGY.md 中的阈值 |
| 集成测试 | 涉及 DB/API 的模块是否有集成测试 |

覆盖率阈值参考：

| Package | Statement | Branch | Function |
|---------|-----------|--------|----------|
| contracts | >= 95% | >= 90% | >= 95% |
| domain | >= 85% | >= 75% | >= 85% |
| api | >= 80% | >= 70% | >= 85% |
| config | >= 80% | >= 70% | >= 85% |

### 4. 文档交付检查

| 检查项 | 怎么查 |
|--------|--------|
| Sprint 涉及的模块有 Module Spec | 检查 docs/modules/ |
| 新增 API 端点有文档 | 检查 CC-18 API Endpoint Registry |
| 新增 schema 在 Registry | 检查 JSON_SCHEMA_REGISTRY.md |
| GLOSSARY 更新 | 新引入的术语是否已登记 |

### 5. 配置交付检查

| 检查项 | 怎么查 |
|--------|--------|
| tsconfig.json | 新 package 有正确的 tsconfig |
| vitest.config.ts | 新 package 有 vitest 配置且含覆盖率阈值 |
| package.json scripts | build/test/typecheck/lint 脚本齐全 |
| turbo.json | 新 task 已注册（如需要） |

### 6. 跨 Sprint 依赖检查

| 检查项 | 怎么查 |
|--------|--------|
| 前置 Sprint 完成 | 当前 Sprint 依赖的前置 Sprint 是否已全部完成 |
| 接口契约稳定 | 本 Sprint 使用的上游 API 与 contracts 是否一致 |
| 无回归 | 之前 Sprint 的测试是否仍然通过 |

## 输出格式

```markdown
## Sprint {N} Completion Report

**Sprint 名称**: {name}
**计划天数**: {days}
**检查时间**: {timestamp}

### 交付状态

| 类别 | 总项 | 完成 | 缺失 | 完成率 |
|------|------|------|------|--------|
| 代码 | N | N | 0 | 100% |
| 测试 | N | N | 0 | 100% |
| 文档 | N | N | 0 | 100% |
| 配置 | N | N | 0 | 100% |

### 缺失项详情

| # | 类别 | 项目 | 预期 | 实际 | 阻塞级别 |
|---|------|------|------|------|---------|

### 覆盖率报告

| Package | Statement | Branch | Function | 达标 |
|---------|-----------|--------|----------|------|

### 回归检查

| Sprint | 测试数 | 通过 | 失败 | 状态 |
|--------|--------|------|------|------|

### 结论

**Sprint {N} 完成度**: {百分比}%
**可进入下一 Sprint**: YES / NO（附原因）
```
