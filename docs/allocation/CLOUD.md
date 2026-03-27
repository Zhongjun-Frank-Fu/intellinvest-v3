# CLOUD — allocation/

## 1. Inheritance

继承 `docs/CLOUD.md` Required Workflow §1-3（必须先读根目录 CHARTER → GLOSSARY → GOVERNANCE）。

## 2. AI Role

AI 在本目录中担任**分配视图维护协作者**。

职责：保持分配视图与源文档（ADR-001、MODULE_SPEC_INDEX）的一致性、更新映射表。

## 3. Allowed Operations

- 新增分配视图草稿
- 更新 ALLOCATION_SPEC_INDEX.md 清单
- 修改分配映射表（须验证源文档一致性）
- 更新容量指标、扩缩阈值

## 4. Forbidden Operations

- **禁止** 修改分配映射而不检查源文档一致性（ADR-001、MODULE_SPEC_INDEX、TECH_SPEC_v3.md）
- **禁止** 新增分配视图而不在 INDEX 中注册
- **禁止** 在分配视图中定义架构决策（属于 adr/）
- **禁止** 分配映射与 TECH_SPEC_v3.md §5 pnpm Workspace 配置矛盾

## 5. Workflow: Update Allocation

```
1. Read docs/CHARTER.md + GLOSSARY.md + GOVERNANCE.md
2. Read ALLOCATION_SPEC_INDEX.md — 确认目标文档
3. Read 源文档 — ADR-001 / MODULE_SPEC_INDEX / TECH_SPEC_v3.md（确认映射一致）
4. Update alloc-{name}.md — 修改映射表
5. Update ALLOCATION_SPEC_INDEX.md — 摘要同步
6. Update docs/GOVERNANCE.md — 变更日志
7. Verify — sync-refs 扫描交叉引用完整性
```
