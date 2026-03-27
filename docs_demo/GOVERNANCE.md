# GOVERNANCE

## 1. Governance Objective

确保 docs_demo 中的骨架文档与 `apps/web/src/` 中的实际代码保持同步，准确反映每个组件和业务流的实现结构。

## 2. Change Rules

- **New files** may be added when: 新增 demo 页面或组件时
- **Existing files** must be updated when: 对应的源代码页面结构发生变更时
- **Redundant files** should be: 合并到对应的分类文档中
- **CHARTER / GLOSSARY must be updated** when: 新增页面分类、新增业务域、新增术语

## 3. Review Rules

**Changes requiring review**:
- 新增文档文件
- 修改业务域映射关系
- 修改 MODULE_SPEC 模块依赖矩阵
- 修改 CC_SPEC 组件接口契约（Props 变更）
- 修改 TECH_SPEC 架构决策（ADR-Fxx）

**Changes allowed directly**:
- 更新页面骨架以反映源代码变更
- 修正拼写或格式错误
- 补充组件属性描述
- 更新 MODULE_SPEC 代码量统计
- 更新 CC_SPEC i18n 键列表
- 更新 TECH_SPEC 性能指标数据

## 4. Naming and Structure

- **Naming conventions**: 小写 kebab-case，以内容主题命名
- **Required file types**: CHARTER.md, GLOSSARY.md, GOVERNANCE.md, CLOUD.md
- **Archiving rules**: 被删除的 demo 页面骨架从文档中移除，不保留归档

## 5. Versioning

- **When to bump version**: Demo 大版本变更（如 v1.1 → v1.2）时
- **How to record updates**: 在 CHARTER.md 顶部标注 `<!-- Updated: YYYY-MM-DD -->`

## 6. Inheritance

- **Parent governance inherited from**: `intellinvest-v3/CLAUDE.md`
- **Local overrides**: 本目录仅包含文档，无代码构建/测试要求
