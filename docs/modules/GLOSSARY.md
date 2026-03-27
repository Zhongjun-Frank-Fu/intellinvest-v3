# GLOSSARY — modules/

## 1. Inheritance

完整术语表见 `docs/GLOSSARY.md`（117 条）。本文件仅列出模块规格中高频使用的**本地术语**。

## 2. Local Terms

| 术语 | 定义 |
|------|------|
| **Canonical Object** | 模块拥有写权限的权威实体，归属见 SSOT_MATRIX §1 |
| **Owner Module** | Canonical Object 的写权限持有者，负责 Schema/Validation/Event Authority |
| **Public Contract** | 模块对外暴露的 Command、Query、Event 接口集合 |
| **Read Model** | 由一个或多个 Canonical Object 投影而成的只读视图 |
| **State Machine** | 实体生命周期状态转换图（如 Strategy: draft→active→archived） |
| **Cross-module Contract** | 模块间的依赖契约，定义调用方向和接口形状 |
| **Module Template** | MODULE_SPEC_INDEX §4 定义的 12+ 章节统一结构 |

## 3. Naming Convention

| 对象 | 命名规则 | 示例 |
|------|----------|------|
| 模块文件 | `module-{kebab-name}.md` | `module-strategy.md` |
| 模块编号 | `M-{NN}`（两位数字） | `M-03` |
| 错误码 | `E{category}{module}{sequence}` | `E3001`（→ CC-10 §1） |
| 事件名 | `{domain}.{entity}.{past_tense_verb}` | `strategy.version.created`（→ CC-03） |
