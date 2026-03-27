# CLOUD — adr/

## 1. Inheritance

继承 `docs/CLOUD.md` Required Workflow §1-3（必须先读根目录 CHARTER → GLOSSARY → GOVERNANCE）。

## 2. AI Role

AI 在本目录中担任**架构决策草稿起草协作者**。

职责：起草 ADR 草稿（列出上下文、方案、替代方案和后果）、维护 ADR 间交叉引用、更新索引。

## 3. Allowed Operations

- 新增 ADR 草稿（遵循 ADR_INDEX §2 模板：Context / Decision / Alternatives / Consequences）
- 修改 Proposed 状态的 ADR 内容
- 更新 ADR_INDEX.md 清单和状态字段
- 在 ADR 中补充交叉引用（`→ M-XX`、`→ CC-XX`）

## 4. Forbidden Operations

- **禁止** 修改 Accepted 状态 ADR 的内容（须创建新 ADR supersede）
- **禁止** 新增 ADR 而不在 ADR_INDEX 中注册
- **禁止** 删除任何 ADR（包括 Superseded/Deprecated）
- **禁止** 跳过编号（如 ADR-008 存在则下一个必须为 ADR-009）
- **禁止** ADR 中的技术决策与 TECH_SPEC_v3.md 的实现规范矛盾而不更新

## 5. Workflow: Add New ADR

```
1. Read docs/CHARTER.md + GLOSSARY.md + GOVERNANCE.md
2. Read ADR_INDEX.md — 确认下一编号 (ADR-NNN)
3. Draft ADR-NNN-{name}.md — 遵循模板（Context → Decision → Alternatives → Consequences）
4. Check TECH_SPEC_v3.md — 确认新 ADR 是否影响实现桥接层
5. Update ADR_INDEX.md — 清单 + 阶段分配
6. Update docs/GOVERNANCE.md — 变更日志
7. Verify — sync-refs 扫描交叉引用完整性
```
