# CHARTER

## 1. Folder Identity

- **Name**: `docs/`
- **Parent Folder**: `intellinvest-v3/`
- **Archetype**: Planning v0.1

## 2. Purpose

本目录是 IntelliInvest v3 的**唯一架构文档源**（Single Source of Architecture Truth）。

所有模块规格、跨模块通信协议、架构决策记录、质量属性需求、领域模型定义和 JSON Schema 注册均在此目录下维护。代码实现必须以本目录内容为准；当文档与代码不一致时，以文档为权威来源，代码需修正。

## 3. Scope

**Included**:
- 模块规格说明（Module Specs, M-01 ~ M-11）
- 通信与控制规格（C&C Specs, CC-01 ~ CC-18）
- 架构分配视图（Allocation Views, ALLOC-01 ~ ALLOC-03）
- 架构决策记录（ADR-001 ~ ADR-008）
- 质量属性需求与差距分析（QAR / GAP / Improvement Plan）
- 领域术语表、SSOT 归属矩阵、JSON Schema 注册表
- Open Questions 注册表、对齐分析、前端 UX 分析
- 目录治理文件（CHARTER / GLOSSARY / GOVERNANCE / CLOUD）

**Excluded**:
- 源代码、测试代码、构建配置
- UI 设计稿 / Figma 文件
- 运维 runbook、部署脚本
- 会议记录、个人笔记
- API 文档（由代码自动生成，不手工维护）

## 4. Contents

**治理文件**:
- `CHARTER.md` — 本文件，目录身份
- `GLOSSARY.md` — 领域术语表（117 条）
- `GOVERNANCE.md` — 目录治理规则
- `CLOUD.md` — AI 操作协议
- `README.md` — 导航入口

**注册表与矩阵**:
- `PROJECT_CHARTER_v3.md` — 项目章程（愿景、范围、里程碑）
- `SSOT_MATRIX.md` — Single Source of Truth 归属矩阵
- `JSON_SCHEMA_REGISTRY.md` — ~59 JSON Schemas 注册表 (含 Data Architecture v0.2 新增 11 schema)
- `OQ_REGISTRY.md` — Open Questions 统一追踪

**质量与分析**:
- `QUALITY_ATTRIBUTE_REQUIREMENTS.md` — 12 项质量属性
- `QAR_GAP_ANALYSIS.md` — 质量差距分析（50+ gaps）
- `QAR_IMPROVEMENT_PLAN.md` — 三阶段差距闭合计划
- `TESTING_STRATEGY.md` — 测试策略
- `MODULE_CC_ALIGNMENT_ANALYSIS.md` — 模块×CC 对齐分析（166 项）
- `FRONTEND_UX_OPTIMIZATION_ANALYSIS.md` — 前端 UX 优化分析

**桥接与验证**:
- `TECH_SPEC_v3.md` — 技术规格（架构→代码桥接层）
- `PERFORMANCE_VERIFICATION.md` — 性能验证规范

**进度追踪**:
- `DATA_ARCH_UPGRADE_TECH_SPEC.md` — Data Architecture v0.2 升级技术规格
- `CHANGELOG_2026-03-24.md` — Data Architecture v0.2 变更日志
- `IMPLEMENTATION_STATUS.md` — 实现状态快照（~95% 完成 + M12 Data Arch v0.2）
- `SPRINT_PLAN.md` — Sprint 0-10 计划 + FEAT 1-6 产品特性
- `DEPLOYMENT_PLAN.md` — 部署计划（CF Pages + Fly.io + Neon 混合架构）
- `DEPLOYMENT_TICKETS.md` — 部署 Tickets 分布（39 tickets, Phase 1-5）
- `TODO_BACKEND_P0.md` — P0 核心业务链条（已完成）
- `PROJECT_IMPROVEMENT_PLAN.md` — 基于 Gap Analysis 的演进路线
- `QAR_CROSS_AUDIT_S0_S7.md` — Sprint 0-7 质量交叉审计

**子目录**（每个子目录含 CHARTER/GOVERNANCE/CLOUD/GLOSSARY 治理文件）:
- `adr/` — 8 份架构决策记录（索引: ADR_INDEX.md）
- `allocation/` — 3 份架构分配视图（索引: ALLOCATION_SPEC_INDEX.md）
- `cc/` — 18 份 C&C 规格（索引: CC_SPEC_INDEX.md）
- `modules/` — 11 份模块规格（索引: MODULE_SPEC_INDEX.md）

## 5. Relationships

- **Upstream Dependencies**: 产品需求（外部，非版本控制）、技术选型决策
- **Downstream Dependencies**: `packages/` 源代码实现、CI/CD 配置、测试用例
- **Neighbor Folders**: `src/`（代码实现）、`.claude/`（AI 工作空间）

## 6. Boundary Notes

- **不应放在此目录**: 自动生成的 API 文档（由 TypeDoc/OpenAPI 生成到 `dist/` 或 CI）、运行时配置文件
- **迁移触发**: 当某份文档超过 100 KB 且包含可独立的子主题时，应拆分为子文档或新子目录
- **归档**: 被 Superseded 的 ADR 保留在 `adr/` 中但标记 `Superseded by ADR-NNN`
