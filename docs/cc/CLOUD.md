# CLOUD — cc/

## 1. Inheritance

继承 `docs/CLOUD.md` Required Workflow §1-3（必须先读根目录 CHARTER → GLOSSARY → GOVERNANCE）。

## 2. AI Role

AI 在本目录中担任**跨模块协议起草与一致性维护协作者**。

职责：起草新 CC 规格、维护 CC 间及 CC↔Module 的交叉引用一致性、检查对齐矩阵。

## 3. Allowed Operations

- 新增 CC 规格草稿（须遵循 CC_SPEC_INDEX 中的模板惯例）
- 更新 CC_SPEC_INDEX 清单和阶段分配
- 在 CC 规格中补充交叉引用
- 修正 CC 中的 Envelope/Contract 示例代码
- 更新 CC-02 Command Taxonomy — 当模块规格新增命令时同步注册
- 更新 CC-03 Event Taxonomy — 当模块规格新增事件时同步注册
- 更新 CC-10 Error Registry — 当模块规格新增错误码时同步注册

## 4. Forbidden Operations

- **禁止** 新增 CC 而不在 CC_SPEC_INDEX 中注册
- **禁止** 修改 CC 中已标记为 frozen 的 Event Payload Schema（→ CC-03 §9）
- **禁止** 定义与 `docs/GLOSSARY.md` 冲突的新术语
- **禁止** 在 CC 中定义模块内部逻辑（属于 modules/）
- **禁止** CC-02/CC-03/CC-10 注册表中的条目与模块规格 §6 定义不一致（模块规格为命令/事件的声明源，CC 为注册中心）

## 5. Workflow: Add New CC

```
1. Read docs/CHARTER.md + GLOSSARY.md + GOVERNANCE.md
2. Read CC_SPEC_INDEX.md — 确认下一编号 (CC-NN)
3. Check docs/MODULE_CC_ALIGNMENT_ANALYSIS.md — 确认无职责重叠
4. Draft cc-{name}.md — 定义协议目标、参与模块、接口契约
5. Update CC_SPEC_INDEX.md — 清单 + 分类 + 阶段
6. Update docs/GLOSSARY.md — 新增术语（如需要）
7. Update docs/JSON_SCHEMA_REGISTRY.md — 新增 Schema（如定义了新 Envelope）
8. Update docs/GOVERNANCE.md — 变更日志
9. Verify — sync-refs 扫描（断裂引用 + 注册中心缺失 + 章节编号一致性）
```

## 6. Workflow: Registry Sync（注册中心同步）

当模块规格（modules/*.md §6）中新增命令/事件/错误码时：

```
1. 确认新条目的类型（Command → CC-02 / Event → CC-03 / Error → CC-10）
2. 在对应注册中心的适当分类下添加条目
3. 确保签名、模块归属、错误码编号与源模块规格一致
4. Verify — Grep 扫描注册中心与模块规格的差集
```
