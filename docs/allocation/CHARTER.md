# CHARTER — allocation/

## 1. Folder Identity

- **Name**: `docs/allocation/`
- **Parent Folder**: `docs/`
- **Archetype**: Planning v0.1（继承自 `docs/CHARTER.md`）

## 2. Purpose

本目录存放 IntelliInvest v3 的**架构分配视图**（Allocation Views）。

分配视图回答三个核心问题：模块部署在哪里（Deployment）、模块对应哪些代码包（Implementation）、模块由谁在何时交付（Work Assignment）。

## 3. Scope

**Included**:
- 分配视图文件（`alloc-{name}.md`，ALLOC-01 ~ ALLOC-03）
- 分配视图索引（`ALLOCATION_SPEC_INDEX.md`）
- 本目录治理文件（CHARTER / GOVERNANCE / CLOUD / GLOSSARY）

**Excluded**:
- 部署拓扑决策的详细论证（属于 `adr/ADR-001`）
- 模块内部代码结构（属于 TECH_SPEC）
- CI/CD 管线配置细节

## 4. Contents

| 文件 | 说明 |
|------|------|
| `ALLOCATION_SPEC_INDEX.md` | 3 分配视图索引 + 摘要表 |
| `alloc-deployment.md` | ALLOC-01 部署分配（模块→基础设施） |
| `alloc-implementation.md` | ALLOC-02 实现分配（模块→代码包） |
| `alloc-work-assignment.md` | ALLOC-03 工作分配（模块→团队/阶段） |

## 5. Relationships

- **Upstream**: `docs/adr/ADR-001`（部署拓扑）、`docs/modules/MODULE_SPEC_INDEX.md`（模块清单）
- **Downstream**: 开发团队的任务规划、CI/CD 配置
- **Sibling**: `modules/`、`cc/`、`adr/`

## 6. Boundary Notes

- 分配视图是 ADR 和模块规格的**派生视图**，当源文档变更时须同步更新
- ALLOC 编号两位数顺延（ALLOC-04, ALLOC-05 ...）
- 分配视图定义映射关系，不定义架构决策（决策属于 ADR）
