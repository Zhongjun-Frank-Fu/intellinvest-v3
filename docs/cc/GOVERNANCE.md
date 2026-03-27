# GOVERNANCE — cc/

## 1. Inheritance

继承 `docs/GOVERNANCE.md` 全部规则。以下为本目录的**本地补充规则**。

## 2. Change Rules

- **新增 CC 规格**：须先检查 `docs/MODULE_CC_ALIGNMENT_ANALYSIS.md` 确认不与现有 CC 职责重叠
- **新增后必须更新**：`CC_SPEC_INDEX.md` 清单行 + `docs/README.md` 统计 + `docs/GOVERNANCE.md` 变更日志
- **CC 内容修改**：修改协议定义后，须检查所有消费方模块是否受影响（参考 CC_SPEC_INDEX §4 核心流程摘要）
- **Schema 变更**：修改 CC 中定义的 Envelope/Contract Schema 后，须同步 `docs/JSON_SCHEMA_REGISTRY.md`

## 3. Naming

- **文件名**: `cc-{kebab-name}.md`
- **CC 编号**: `CC-{NN}`（两位数字，从 01 开始顺延）
- **索引文件**: `CC_SPEC_INDEX.md`

## 4. Review Rules

**需要审查**:
- 新增或删除 CC 规格
- 修改 CC 中的 Envelope/Contract 接口定义
- 修改 CC_SPEC_INDEX 中的阶段分配

**可直接操作**:
- 补充交叉引用
- 修正拼写错误、格式问题
- 在 CC 规格中添加实现说明或示例

## 5. CC Category Reference

CC 规格按关注点分类（见 CC_SPEC_INDEX）：
- **系统基础**: CC-01 ~ CC-04（上下文、命令、事件、同步协议）
- **业务流程**: CC-05 ~ CC-09（AI 编排、策略生命周期、报告、审批、社区）
- **运行时保障**: CC-10（错误/重试/幂等性）
- **Chat 子系统**: CC-11 ~ CC-13, CC-15, CC-17（意图路由、风险、输出、情绪、记忆）
- **平台能力**: CC-14, CC-16, CC-18（通知、ML 排序、API 注册表）
