# CHARTER — modules/

## 1. Folder Identity

- **Name**: `docs/modules/`
- **Parent Folder**: `docs/`
- **Archetype**: Planning v0.1（继承自 `docs/CHARTER.md`）

## 2. Purpose

本目录存放 IntelliInvest v3 的**模块规格说明**（Module Specifications）。

每份模块规格定义一个业务模块的职责边界、领域模型、Public Contract（Command/Query/Event）、状态机、错误码和质量约束。模块规格是代码实现的权威依据。

## 3. Scope

**Included**:
- 模块规格文件（`module-{kebab-name}.md`，M-01 ~ M-11）
- 模块规格索引（`MODULE_SPEC_INDEX.md`）
- 本目录治理文件（CHARTER / GOVERNANCE / CLOUD / GLOSSARY）

**Excluded**:
- 跨模块通信协议（属于 `cc/`）
- 架构决策记录（属于 `adr/`）
- 模块源代码实现（属于 `apps/` 和 `packages/`）
- 分配视图（属于 `allocation/`）

## 4. Contents

| 文件 | 说明 |
|------|------|
| `MODULE_SPEC_INDEX.md` | 11 模块索引 + 依赖矩阵 + 统一模板 + 阶段优先级 |
| `module-web-experience.md` | M-01 Web Experience 层 |
| `module-identity-access.md` | M-02 Identity & Access |
| `module-strategy.md` | M-03 Strategy Management |
| `module-tactic-task.md` | M-04 Tactic & Task Management |
| `module-portfolio-execution.md` | M-05 Portfolio & Execution |
| `module-market-intelligence.md` | M-06 Market Intelligence |
| `module-reporting.md` | M-07 Reporting & Analytics |
| `module-ai-orchestration.md` | M-08 AI Orchestration |
| `module-connector-hub.md` | M-09 Connector Hub |
| `module-community.md` | M-10 Community & Strategy Sharing |
| `module-audit-ops.md` | M-11 Audit & Ops |

## 5. Relationships

- **Upstream**: `docs/PROJECT_CHARTER_v3.md` §12（模块定义）、`docs/SSOT_MATRIX.md`（归属矩阵）
- **Downstream**: `apps/api/modules/`（代码实现）、`packages/domain/`（领域实体）
- **Sibling**: `cc/`（跨模块协议消费方）、`adr/`（架构约束来源）、`allocation/`（部署/实现映射）

## 6. Boundary Notes

- 每份模块规格遵循 MODULE_SPEC_INDEX §4 定义的统一模板（12+ 章节）
- 模块规格定义 **What**（职责、契约），不定义 **How**（代码实现细节属于 TECH_SPEC）
- 新增模块编号顺延（M-12, M-13 ...），不可复用已分配编号
