# GOVERNANCE — allocation/

## 1. Inheritance

继承 `docs/GOVERNANCE.md` 全部规则。以下为本目录的**本地补充规则**。

## 2. Change Rules

- **新增分配视图**：须在 `ALLOCATION_SPEC_INDEX.md` 中注册 + 更新 `docs/README.md` 统计
- **修改分配映射**：修改模块→基础设施/代码包/团队映射后，须检查源文档一致性：
  - Deployment 变更 → 检查 `docs/adr/ADR-001`
  - Implementation 变更 → 检查 `docs/modules/MODULE_SPEC_INDEX.md` §3
  - Work Assignment 变更 → 检查 `docs/modules/MODULE_SPEC_INDEX.md` §1/§6

## 3. Naming

- **文件名**: `alloc-{kebab-name}.md`
- **分配编号**: `ALLOC-{NN}`（两位数字）
- **索引文件**: `ALLOCATION_SPEC_INDEX.md`

## 4. Review Rules

**需要审查**:
- 新增或删除分配视图
- 修改部署环境映射（ALLOC-01）
- 修改模块阶段分配（ALLOC-03）

**可直接操作**:
- 更新容量指标和扩缩阈值
- 修正拼写错误
- 补充交叉引用

## 5. Consistency Obligation

分配视图是派生文档。当源文档（ADR-001、MODULE_SPEC_INDEX）发生变更时，本目录文档有**同步更新义务**。
