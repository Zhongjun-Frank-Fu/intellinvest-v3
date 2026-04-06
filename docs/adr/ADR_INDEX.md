# IntelliInvestment v3 — Architecture Decision Record Index

> 本文档是所有 ADR 的索引。ADR 记录关键架构决策的上下文、决定和后果。

### 关联文档

| 文档 | 路径 |
|------|------|
| Project Charter §11 | [PROJECT_CHARTER_v3.md](../project/PROJECT_CHARTER_v3.md) |
| CC Spec Index | [CC_SPEC_INDEX.md](../cc/CC_SPEC_INDEX.md) |
| Module Spec Index | [MODULE_SPEC_INDEX.md](../modules/MODULE_SPEC_INDEX.md) |

---

## 1. ADR 清单

| #       | 文档名                              | 决策主题                               | 状态   |
| ------- | ----------------------------------- | -------------------------------------- | ------ |
| ADR-001 | ADR-001-deployment-topology.md      | 部署拓扑（Cloudflare Pages + Workers） | 已写   |
| ADR-002 | ADR-002-ai-platform-boundary.md     | AI 平台边界与 Provider Adapter 模式    | 已写   |
| ADR-003 | ADR-003-canonical-domain-model.md   | 规范领域模型与 SSOT 原则              | 已写   |
| ADR-004 | ADR-004-database-strategy.md        | 数据库选型（Phase 1）                  | 已写   |
| ADR-005 | ADR-005-cache-queue-strategy.md     | 缓存与队列策略（Phase 1）             | 已写   |
| ADR-006 | ADR-006-prompt-evaluation.md        | Prompt 评估与质量保障机制             | 已写   |
| ADR-007 | ADR-007-ai-streaming.md             | AI 流式响应（streaming）架构          | 已写   |
| ADR-008 | ADR-008-token-budget.md             | AI 成本控制与 Token 预算              | 已写   |

---

## 2. ADR 模板

每份 ADR 应包含以下节：

1. **标题** — `ADR-NNN: <决策主题>`
2. **状态** — Proposed → Accepted → Superseded / Deprecated
3. **上下文** — 驱动此决策的技术与业务背景
4. **决策** — 选择的方案及理由
5. **替代方案** — 被否决的选项及否决原因
6. **后果** — 正面与负面影响，以及后续需要做的事

---

## 3. 优先级

| Phase | ADR                                                         |
| ----- | ----------------------------------------------------------- |
| M0    | ADR-001 (deployment), ADR-002 (AI boundary), ADR-003 (domain model) |
| M1    | ADR-004 (database), ADR-005 (cache/queue)                   |
| M2    | ADR-006 (prompt eval), ADR-007 (streaming), ADR-008 (token budget) |
