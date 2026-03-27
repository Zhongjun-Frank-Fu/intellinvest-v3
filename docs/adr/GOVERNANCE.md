# GOVERNANCE — adr/

## 1. Inheritance

继承 `docs/GOVERNANCE.md` 全部规则。以下为本目录的**本地补充规则**。

## 2. ADR Lifecycle

```
Proposed → Accepted → Superseded (by ADR-NNN)
                    → Deprecated
```

- **Proposed**: 草稿状态，可自由修改
- **Accepted**: 决策生效，内容冻结；修改需创建新 ADR supersede
- **Superseded**: 被新 ADR 替代，保留但标注 `Superseded by ADR-NNN`
- **Deprecated**: 决策不再适用，无替代 ADR

## 3. Change Rules

- **新增 ADR**：须在 `ADR_INDEX.md` 中注册 + 更新 `docs/README.md` 统计 + `docs/GOVERNANCE.md` 变更日志
- **修改 Proposed ADR**：可直接修改
- **修改 Accepted ADR**：禁止直接修改；须创建新 ADR 并 supersede 旧 ADR
- **Supersede 流程**：新 ADR 的 §1 背景中引用旧 ADR 编号；旧 ADR 状态字段更新为 `Superseded by ADR-NNN`

## 4. Naming

- **文件名**: `ADR-{NNN}-{kebab-name}.md`（三位数字编号）
- **索引文件**: `ADR_INDEX.md`

## 5. Review Rules

**需要审查**:
- 新增 ADR
- ADR 状态从 Proposed 变更为 Accepted
- Supersede 操作

**可直接操作**:
- Proposed ADR 内容修改
- 补充交叉引用
- 修正拼写错误
