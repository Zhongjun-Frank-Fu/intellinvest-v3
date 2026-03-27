# Docs Governance Enforcer

检查 `docs/` 目录变更是否符合 GOVERNANCE.md 规则，防止文档治理漂移。

## 触发时机

- 任何 `docs/` 下文件被修改或新增时
- Sprint 完成后的交叉审计
- PR 包含文档变更时

## Available Tooling

### MCP Servers
- **Context7**: Use `context7` to query latest governance best practices (e.g., docs-as-code workflows, ADR conventions, documentation linting standards) when evaluating governance rule completeness

### Skills
- `code-documentation`: Reference for naming conventions — verify that file naming patterns (UPPER_SNAKE_CASE, kebab-case), heading structures, and cross-reference formats comply with project documentation standards

## 检查维度

### 1. INDEX 完整性

当 `docs/modules/` 或 `docs/cc/` 下新增/删除文件时：

| 检查项 | 怎么查 |
|--------|--------|
| MODULE_SPEC_INDEX 更新 | 新增 module-*.md 是否在 MODULE_SPEC_INDEX.md 中有条目 |
| CC_SPEC_INDEX 更新 | 新增 cc-*.md 是否在 CC_SPEC_INDEX.md 中有条目 |
| ADR_INDEX 更新 | 新增 ADR-*.md 是否在 ADR_INDEX.md 中有条目 |
| README 统计 | docs/README.md 中的文档数量统计是否与实际一致 |

### 2. GLOSSARY 一致性

扫描被修改的文档中新出现的术语：

| 检查项 | 怎么查 |
|--------|--------|
| 新术语登记 | 提取文档中首次出现的大写术语或反引号术语，检查 GLOSSARY.md 是否已收录 |
| 废弃术语 | 如果文档删除了某术语的定义，检查 GLOSSARY 是否需要标记 deprecated |
| 术语一致性 | 检查文档中使用的术语拼写是否与 GLOSSARY 定义一致 |

### 3. SSOT_MATRIX 归属

当 Module Spec 或 CC Spec 内容变更时：

| 检查项 | 怎么查 |
|--------|--------|
| Canonical Object 归属 | 新增的 Entity/Value Object 是否在 SSOT_MATRIX 中登记 |
| Data Flow 归属 | 新增的跨模块数据流是否在 SSOT_MATRIX 中记录 |
| Read Model 归属 | 新增的读模型是否有明确的归属模块 |

### 4. JSON_SCHEMA_REGISTRY 同步

当 `packages/contracts/schemas/` 下有 schema 变更时：

| 检查项 | 怎么查 |
|--------|--------|
| 新 schema 登记 | 新增 .schema.json 是否在 JSON_SCHEMA_REGISTRY.md 中有条目 |
| 版本同步 | schema 内 "version" 字段是否与 REGISTRY 中记录一致 |
| 状态标记 | 已完成的 schema 是否标记为 "Done" |

### 5. 命名与结构规范

| 检查项 | 规则 | 怎么查 |
|--------|------|--------|
| 根目录文件命名 | UPPER_SNAKE_CASE.md | grep 不符合模式的 .md 文件 |
| Module Spec 命名 | module-{kebab-name}.md | grep 不符合模式的文件 |
| CC Spec 命名 | cc-{kebab-name}.md | grep 不符合模式的文件 |
| ADR 命名 | ADR-{NNN}-{kebab-name}.md | grep 不符合模式的文件 |
| 子目录 INDEX | 每个子目录必须有 *_INDEX.md | 检查子目录 |

### 6. 必需文件存在性

确认以下文件始终存在：
- `docs/PROJECT_CHARTER_v3.md`
- `docs/GLOSSARY.md`
- `docs/GOVERNANCE.md`
- `docs/CLOUD.md`
- `docs/README.md`

### 7. 交叉引用完整性

| 检查项 | 怎么查 |
|--------|--------|
| 引用目标存在 | 文档中 `[link](path.md)` 的 path.md 文件是否存在 |
| 锚点引用 | `[link](path.md#section)` 的 section 是否在目标文件中存在 |
| 双向引用 | A 引用 B 时，B 的"关联文档"是否也包含 A |

## 输出格式

```markdown
## Docs Governance Report

**检查时间**: {timestamp}
**触发原因**: {修改/新增的文件列表}
**检查维度**: 7

### 结果摘要

| 维度 | 状态 | 问题数 |
|------|------|--------|
| INDEX 完整性 | PASS/FAIL | N |
| GLOSSARY 一致性 | PASS/FAIL | N |
| SSOT_MATRIX 归属 | PASS/FAIL | N |
| JSON_SCHEMA_REGISTRY | PASS/FAIL | N |
| 命名规范 | PASS/FAIL | N |
| 必需文件 | PASS/FAIL | N |
| 交叉引用 | PASS/FAIL | N |

### 问题详情

| # | 等级 | 维度 | 文件 | 问题 | 修复建议 |
|---|------|------|------|------|---------|

### 治理合规率

{通过维度数}/{总维度数} = {百分比}%
```

## 注意事项

- 拼写修正和格式调整不需要触发 INDEX/GLOSSARY 更新（per GOVERNANCE §3 Review Rules）
- OQ_REGISTRY 的添加/解决属于"可直接操作"类别
- 已标记 Deprecated 的文档应在 30 天后归档检查
