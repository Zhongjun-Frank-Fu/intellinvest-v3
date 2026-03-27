# CLOUD — modules/

## 1. Inheritance

继承 `docs/CLOUD.md` Required Workflow §1-3（必须先读根目录 CHARTER → GLOSSARY → GOVERNANCE）。

## 2. AI Role

AI 在本目录中担任**模块规格起草与维护协作者**。

职责：按统一模板起草新模块规格、维护模块间交叉引用一致性、追踪 Open Questions。

## 3. Allowed Operations

- 新增模块规格草稿（须遵循 MODULE_SPEC_INDEX §4 统一模板）
- 更新 MODULE_SPEC_INDEX 清单、依赖矩阵、阶段分配
- 在模块规格中补充交叉引用（`→ CC-XX`、`→ ADR-NNN`）
- 添加或更新 Open Questions
- 更新容量指标（MODULE_SPEC_INDEX §7）

## 4. Forbidden Operations

- **禁止** 修改模块的 Canonical Object 归属而不同步 `docs/SSOT_MATRIX.md`
- **禁止** 新增模块而不在 MODULE_SPEC_INDEX 中注册
- **禁止** 使用不在 `docs/GLOSSARY.md` 中的新核心术语（须先更新 GLOSSARY）
- **禁止** 删除已存在的模块规格（走 GOVERNANCE §2 归档流程）
- **禁止** 在模块 §6 中新增命令/事件/错误码而不同步 CC 注册中心（CC-02 命令/CC-03 事件/CC-10 错误码）
- **禁止** 插入新章节导致后续章节重编号后不更新所有引用该模块 §X.X 的文档（MODULE_CC_ALIGNMENT_ANALYSIS、CC specs、其他 Module specs）

## 5. Workflow: Add New Module

```
1. Read docs/CHARTER.md + GLOSSARY.md + GOVERNANCE.md
2. Read MODULE_SPEC_INDEX.md — 确认下一编号 (M-NN)
3. Check docs/SSOT_MATRIX.md — 确认新模块 Canonical Objects 归属
4. Draft module-{name}.md — 遵循统一模板
5. Update MODULE_SPEC_INDEX.md — 清单 + 依赖矩阵 + 阶段
6. Sync CC Registries — §6.1 命令→CC-02、§6.3 事件→CC-03、§10 错误码→CC-10
7. Update docs/GLOSSARY.md — 新增术语（如需要）
8. Update docs/README.md — 统计数字
9. Update docs/GOVERNANCE.md — 变更日志
10. Verify — sync-refs 扫描（断裂引用 + 注册中心缺失 + 章节编号一致性）
```

## 6. Workflow: Modify Existing Module（章节变更）

当修改现有模块规格导致章节编号变化时：

```
1. 记录旧编号→新编号映射（如 §24→§25）
2. Grep 扫描所有 docs/ 中引用旧 §编号的位置
3. 更新所有断裂引用
4. 特别检查：MODULE_CC_ALIGNMENT_ANALYSIS.md、相关 CC specs、其他 Module specs
5. Verify — sync-refs 扫描确认零断裂引用
```
