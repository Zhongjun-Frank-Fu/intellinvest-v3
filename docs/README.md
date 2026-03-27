# IntelliInvestment v3 — 架构文档导航

> 本目录包含 IntelliInvest v3 的全部架构文档。以下索引帮助快速定位。
>
> **AI 入口协议**: 进入本目录时先读 CHARTER → GLOSSARY → GOVERNANCE → CLOUD（见 [CLOUD.md](CLOUD.md) §5）

---

## 目录治理（Planning Archetype v0.1）

| 文件 | 层级 | 用途 |
|------|------|------|
| [CHARTER.md](CHARTER.md) | 身份层 | 目录是什么、为什么存在、边界定义 |
| [GLOSSARY.md](GLOSSARY.md) | 语义层 | 领域术语表（117 条）+ 命名规范 + 保留词 |
| [GOVERNANCE.md](GOVERNANCE.md) | 制度层 | 变更规则、审查流程、版本管理 |
| [CLOUD.md](CLOUD.md) | AI 执行层 | AI 操作协议、允许/禁止操作、工作流 |

## 项目基础

| 文档 | 用途 |
|------|------|
| [PROJECT_CHARTER_v3.md](PROJECT_CHARTER_v3.md) | 项目章程：愿景、范围、里程碑、风险 |
| [TECH_SPEC_v3.md](TECH_SPEC_v3.md) | 技术规格：架构→代码桥接层（Fastify/Drizzle/DI/Astro/pnpm） |
| [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) | **实现状态快照**（2026-03-20 更新，~95% 完成） |
| [SSOT_MATRIX.md](SSOT_MATRIX.md) | Single Source of Truth 归属矩阵 |
| [JSON_SCHEMA_REGISTRY.md](JSON_SCHEMA_REGISTRY.md) | JSON Schema 注册表（~48 schemas） |
| [OQ_REGISTRY.md](OQ_REGISTRY.md) | Open Questions 统一追踪表 |

## 质量与改进

| 文档 | 用途 |
|------|------|
| [QUALITY_ATTRIBUTE_REQUIREMENTS.md](QUALITY_ATTRIBUTE_REQUIREMENTS.md) | 12 项质量属性需求 |
| [QAR_GAP_ANALYSIS.md](QAR_GAP_ANALYSIS.md) | 质量差距分析（50+ gaps） |
| [QAR_IMPROVEMENT_PLAN.md](QAR_IMPROVEMENT_PLAN.md) | 三阶段差距闭合计划 |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | 测试策略 |
| [PERFORMANCE_VERIFICATION.md](PERFORMANCE_VERIFICATION.md) | 性能验证规范（Budget/Benchmark/CI Gates/Load Test） |
| [QAR_CROSS_AUDIT_S0_S7.md](QAR_CROSS_AUDIT_S0_S7.md) | **Sprint 0-7 质量属性交叉审计**（2026-03-17，18 项 action items） |

## 分析

| 文档 | 用途 |
|------|------|
| [MODULE_CC_ALIGNMENT_ANALYSIS.md](MODULE_CC_ALIGNMENT_ANALYSIS.md) | 模块×CC 对齐分析（166 项） |
| [FRONTEND_UX_OPTIMIZATION_ANALYSIS.md](FRONTEND_UX_OPTIMIZATION_ANALYSIS.md) | 前端 UX 优化分析 |

## 功能规范

| 文档 | 用途 |
|------|------|
| [FEAT_INDEX.md](FEAT_INDEX.md) | Feature 规范索引（FEAT-7 ~ FEAT-14，16 份文档） |

## UX 规范

| 文档 | 用途 |
|------|------|
| [ux/accessibility-baseline.md](ux/accessibility-baseline.md) | 无障碍基线（WCAG 2.1 AA） |
| [ux/mobile-interaction-spec.md](ux/mobile-interaction-spec.md) | 移动端交互规范 |
| [ux/motion-design-guide.md](ux/motion-design-guide.md) | 动效设计指南 |

## 子目录索引

| 目录 | 索引 | 内容 |
|------|------|------|
| [adr/](adr/ADR_INDEX.md) | ADR_INDEX.md | 8 份 ADR + 4 治理文件 |
| [allocation/](allocation/ALLOCATION_SPEC_INDEX.md) | ALLOCATION_SPEC_INDEX.md | 3 份分配视图 + 4 治理文件 |
| [cc/](cc/CC_SPEC_INDEX.md) | CC_SPEC_INDEX.md | 25 份 CC 规格 + 4 治理文件 |
| [modules/](modules/MODULE_SPEC_INDEX.md) | MODULE_SPEC_INDEX.md | 16 份模块规格（含 M-01 拆分 4 子文档）+ 4 治理文件 |
| [ux/](ux/) | — | 4 份 UX 规范 |

## 最近变更

| 日期 | 变更 |
|------|------|
| 2026-03-24 | [CHANGELOG_2026-03-24.md](CHANGELOG_2026-03-24.md) |
| 2026-03-23 | [CHANGELOG_2026-03-23.md](CHANGELOG_2026-03-23.md) |
| 2026-03-22 | [CHANGELOG_2026-03-22.md](CHANGELOG_2026-03-22.md) |

---

**统计**: 90+ 份文档 · ~50K lines · Archetype: Planning v0.1 · 上次治理更新 2026-03-25
