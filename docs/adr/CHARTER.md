# CHARTER — adr/

## 1. Folder Identity

- **Name**: `docs/adr/`
- **Parent Folder**: `docs/`
- **Archetype**: Planning v0.1（继承自 `docs/CHARTER.md`）

## 2. Purpose

本目录存放 IntelliInvest v3 的**架构决策记录**（Architecture Decision Records）。

每份 ADR 记录一个关键技术决策的上下文、方案选择、替代方案对比和后果分析。ADR 是架构约束的权威来源，模块规格和 CC 规格中的技术选型必须与 ADR 一致。

## 3. Scope

**Included**:
- ADR 文件（`ADR-{NNN}-{kebab-name}.md`，ADR-001 ~ ADR-008+）
- ADR 索引（`ADR_INDEX.md`）
- 本目录治理文件（CHARTER / GOVERNANCE / CLOUD / GLOSSARY）

**Excluded**:
- 模块规格、CC 规格（属于 `modules/`、`cc/`）
- 日常技术讨论记录（不属于架构级决策）

## 4. Contents

| 文件 | 说明 |
|------|------|
| `ADR_INDEX.md` | 8 ADR 索引 + 模板 + 阶段优先级 |
| `ADR-001-deployment-topology.md` | 部署拓扑（Cloudflare 全栈） |
| `ADR-002-ai-platform-boundary.md` | AI 平台边界与 Provider Adapter |
| `ADR-003-canonical-domain-model.md` | 规范领域模型与 SSOT 原则 |
| `ADR-004-database-strategy.md` | 数据库选型（Neon PostgreSQL） |
| `ADR-005-cache-queue-strategy.md` | 缓存与队列策略（KV + Queues） |
| `ADR-006-prompt-evaluation.md` | Prompt 评估与质量保障 |
| `ADR-007-ai-streaming.md` | AI 流式响应架构（SSE） |
| `ADR-008-token-budget.md` | AI 成本控制与 Token 预算 |

## 5. Relationships

- **Upstream**: `docs/PROJECT_CHARTER_v3.md`（技术方向）、`docs/QUALITY_ATTRIBUTE_REQUIREMENTS.md`（质量驱动）
- **Downstream**: `modules/`（受 ADR 约束）、`cc/`（受 ADR 约束）、`allocation/`（部署视图依赖 ADR-001）
- **Sibling**: `modules/`、`cc/`、`allocation/`

## 6. Boundary Notes

- ADR 编号三位数顺延（ADR-009, ADR-010 ...），不可复用
- Accepted 状态的 ADR 内容冻结，修改需创建新 ADR 并标记旧 ADR 为 Superseded
- Superseded ADR 保留在本目录，不删除
