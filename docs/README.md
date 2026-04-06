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

## 目录结构

```
docs/
├── project/          # 项目基础（章程、技术规格、路线图、状态）
├── features/         # 功能规范（FEAT-7 ~ FEAT-15，workflow/tech-spec/sprint）
├── quality/          # 质量保证（QAR、测试策略、性能、审计）
├── infrastructure/   # 部署 & 升级（部署计划、Streaming升级、P0实施、Sprint）
├── adr/              # 架构决策记录（ADR-001 ~ ADR-009）
├── cc/               # CC 规格（25 份跨切面契约）
├── modules/          # 模块规格（16 份模块定义）
├── allocation/       # 分配视图（部署、实施、工作分配）
├── ux/               # UX 规范（无障碍、移动端、动效、View Transitions）
├── specs/            # 独立技术 spec
├── maintenance/      # 维护记录（数据库审计、更新计划）
├── test-reports/     # 测试报告
├── changelog/        # 变更日志
└── _archive/         # 归档（废弃文档）
```

## 项目基础 → `project/`

| 文档 | 用途 |
|------|------|
| [PROJECT_CHARTER_v3.md](project/PROJECT_CHARTER_v3.md) | 项目章程：愿景、范围、里程碑、风险 |
| [TECH_SPEC_v3.md](project/TECH_SPEC_v3.md) | 技术规格：架构→代码桥接层（Fastify/Drizzle/DI/Astro/pnpm） |
| [ROADMAP_LITE_v0.14.md](project/ROADMAP_LITE_v0.14.md) | 精简路线图 |
| [IMPLEMENTATION_STATUS.md](project/IMPLEMENTATION_STATUS.md) | **实现状态快照**（~95% 完成） |
| [SSOT_MATRIX.md](project/SSOT_MATRIX.md) | Single Source of Truth 归属矩阵 |
| [JSON_SCHEMA_REGISTRY.md](project/JSON_SCHEMA_REGISTRY.md) | JSON Schema 注册表（~48 schemas） |
| [OQ_REGISTRY.md](project/OQ_REGISTRY.md) | Open Questions 统一追踪表 |
| [PROJECT_IMPROVEMENT_PLAN.md](project/PROJECT_IMPROVEMENT_PLAN.md) | 项目改进计划 |
| [governance-new-user.md](project/governance-new-user.md) | 新用户治理流程 |

## 功能规范 → `features/`

| 文档 | 用途 |
|------|------|
| [FEAT_INDEX.md](features/FEAT_INDEX.md) | Feature 规范索引（FEAT-7 ~ FEAT-15，20+ 份文档） |

详细清单见 [FEAT_INDEX.md](features/FEAT_INDEX.md)。

## 质量与改进 → `quality/`

| 文档 | 用途 |
|------|------|
| [QUALITY_ATTRIBUTE_REQUIREMENTS.md](quality/QUALITY_ATTRIBUTE_REQUIREMENTS.md) | 12 项质量属性需求 |
| [QAR_GAP_ANALYSIS.md](quality/QAR_GAP_ANALYSIS.md) | 质量差距分析（50+ gaps） |
| [QAR_IMPROVEMENT_PLAN.md](quality/QAR_IMPROVEMENT_PLAN.md) | 三阶段差距闭合计划 |
| [QAR_CROSS_AUDIT_S0_S7.md](quality/QAR_CROSS_AUDIT_S0_S7.md) | Sprint 0-7 质量属性交叉审计 |
| [TESTING_STRATEGY.md](quality/TESTING_STRATEGY.md) | 测试策略 |
| [TEST_PLAN_COMPREHENSIVE.md](quality/TEST_PLAN_COMPREHENSIVE.md) | 综合测试计划 |
| [PERFORMANCE_BASELINE.md](quality/PERFORMANCE_BASELINE.md) | 性能基线 |
| [PERFORMANCE_VERIFICATION.md](quality/PERFORMANCE_VERIFICATION.md) | 性能验证规范 |
| [FRONTEND_UX_OPTIMIZATION_ANALYSIS.md](quality/FRONTEND_UX_OPTIMIZATION_ANALYSIS.md) | 前端 UX 优化分析 |
| [MODULE_CC_ALIGNMENT_ANALYSIS.md](quality/MODULE_CC_ALIGNMENT_ANALYSIS.md) | 模块×CC 对齐分析（166 项） |
| [audit-chat-business-flows.md](quality/audit-chat-business-flows.md) | Chat 业务流审计 |

## 部署 & 升级 → `infrastructure/`

| 文档 | 用途 |
|------|------|
| [DEPLOYMENT_PLAN.md](infrastructure/DEPLOYMENT_PLAN.md) | 部署计划 |
| [DEPLOYMENT_TICKETS.md](infrastructure/DEPLOYMENT_TICKETS.md) | 部署工单 |
| [STREAMING_UPGRADE_PLAN.md](infrastructure/STREAMING_UPGRADE_PLAN.md) | Streaming 升级计划 |
| [STREAMING_UPGRADE_PLAN_REVIEW.md](infrastructure/STREAMING_UPGRADE_PLAN_REVIEW.md) | Streaming 升级评审 |
| [STREAMING_UPGRADE_V_P0-*.md](infrastructure/) | Streaming 升级验证（P0-1/2/4） |
| [P0-*_IMPL_PLAN_AND_EVAL.md](infrastructure/) | P0 实施计划与评估 |
| [TODO_BACKEND_P0.md](infrastructure/TODO_BACKEND_P0.md) | 后端 P0 待办 |
| [SPRINT_PLAN.md](infrastructure/SPRINT_PLAN.md) | Sprint 计划 |
| [AUTOMATION_TOOLING.md](infrastructure/AUTOMATION_TOOLING.md) | 自动化工具 |

## UX 规范 → `ux/`

| 文档 | 用途 |
|------|------|
| [accessibility-baseline.md](ux/accessibility-baseline.md) | 无障碍基线（WCAG 2.1 AA） |
| [mobile-interaction-spec.md](ux/mobile-interaction-spec.md) | 移动端交互规范 |
| [motion-design-guide.md](ux/motion-design-guide.md) | 动效设计指南 |
| [VIEW_TRANSITIONS_SCRIPT_GUIDE.md](ux/VIEW_TRANSITIONS_SCRIPT_GUIDE.md) | View Transitions 脚本指南 |
| [BIT15-reports-dashboard.md](ux/BIT15-reports-dashboard.md) | Reports Dashboard UX |

## 子目录索引

| 目录 | 索引 | 内容 |
|------|------|------|
| [adr/](adr/ADR_INDEX.md) | ADR_INDEX.md | 8 份 ADR + 4 治理文件 |
| [allocation/](allocation/ALLOCATION_SPEC_INDEX.md) | ALLOCATION_SPEC_INDEX.md | 3 份分配视图 + 4 治理文件 |
| [cc/](cc/CC_SPEC_INDEX.md) | CC_SPEC_INDEX.md | 25 份 CC 规格 + 4 治理文件 |
| [modules/](modules/MODULE_SPEC_INDEX.md) | MODULE_SPEC_INDEX.md | 16 份模块规格 + 4 治理文件 |
| [specs/](specs/) | — | 独立技术 spec |
| [maintenance/](maintenance/) | — | 维护记录 |
| [test-reports/](test-reports/) | — | 测试报告 |
| [changelog/](changelog/) | — | 变更日志 |
| [_archive/](_archive/) | — | 归档废弃文档 |

## 最近变更

| 日期 | 变更 |
|------|------|
| 2026-04-06 | 文档目录重组：根目录文件按主题分入 project/features/quality/infrastructure/changelog |
| 2026-03-24 | [2026-03-24.md](changelog/2026-03-24.md) |
| 2026-03-23 | [2026-03-23.md](changelog/2026-03-23.md) |
| 2026-03-22 | [2026-03-22.md](changelog/2026-03-22.md) |

---

**统计**: 90+ 份文档 · ~50K lines · Archetype: Planning v0.1 · 上次治理更新 2026-04-06
