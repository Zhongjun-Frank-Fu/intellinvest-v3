# GOVERNANCE — modules/

## 1. Inheritance

继承 `docs/GOVERNANCE.md` 全部规则。以下为本目录的**本地补充规则**，不可与父级规则冲突。

## 2. Change Rules

- **新增模块规格**：须先在 `docs/SSOT_MATRIX.md` 中确认 Canonical Object 归属，再创建文件
- **新增后必须更新**：`MODULE_SPEC_INDEX.md` 清单行 + `docs/README.md` 统计数字 + `docs/GOVERNANCE.md` 变更日志
- **模块规格内容修改**：修改 Public Contract（Command/Query/Event）后，必须检查 `docs/cc/CC_SPEC_INDEX.md` 中相关 CC 是否受影响
- **跨模块契约变更**：修改模块的 Cross-module Contract 章节后，须通知关联模块 Owner

## 3. Naming

- **文件名**: `module-{kebab-name}.md`
- **模块编号**: `M-{NN}`（两位数字，从 01 开始顺延）
- **索引文件**: `MODULE_SPEC_INDEX.md`

## 4. Review Rules

**需要审查**:
- 新增或删除模块规格
- 修改模块的 Canonical Object 或 Public Contract
- 修改 MODULE_SPEC_INDEX 中的依赖矩阵（§2）
- 修改模块的阶段分配（§6）

**可直接操作**:
- 补充 Open Questions
- 修正拼写错误、格式问题
- 在模块规格内补充交叉引用
- 更新容量指标（§7）

## 5. Template Compliance

所有模块规格必须包含 MODULE_SPEC_INDEX §4 定义的统一模板章节：
Purpose → Responsibilities → Non-Responsibilities → Canonical Objects → Read Models → Public Contracts → Dependencies → State Machine → Error Modes → Quality Constraints → Open Questions
