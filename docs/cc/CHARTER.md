# CHARTER — cc/

## 1. Folder Identity

- **Name**: `docs/cc/`
- **Parent Folder**: `docs/`
- **Archetype**: Planning v0.1（继承自 `docs/CHARTER.md`）

## 2. Purpose

本目录存放 IntelliInvest v3 的**通信与控制规格**（Communication & Control Specifications）。

每份 CC 规格定义一个跨模块关注点的协议、流程或约束。CC 规格确保多个模块在特定场景下的协作行为一致、可预测。

## 3. Scope

**Included**:
- CC 规格文件（`cc-{kebab-name}.md`，CC-01 ~ CC-18）
- CC 规格索引（`CC_SPEC_INDEX.md`）
- 本目录治理文件（CHARTER / GOVERNANCE / CLOUD / GLOSSARY）

**Excluded**:
- 模块内部逻辑（属于 `modules/`）
- 架构决策记录（属于 `adr/`）
- 源代码实现

## 4. Contents

| 文件 | 说明 |
|------|------|
| `CC_SPEC_INDEX.md` | 18 CC 索引 + 命令/事件分类 + 核心流程摘要 + 阶段优先级 |
| `cc-system-context.md` | CC-01 系统上下文 |
| `cc-command-taxonomy.md` | CC-02 命令分类体系 |
| `cc-event-taxonomy.md` | CC-03 事件分类体系 |
| `cc-sync-protocols.md` | CC-04 同步协议 |
| `cc-ai-orchestration-flow.md` | CC-05 AI 编排流程 |
| `cc-strategy-task-flow.md` | CC-06 策略→任务生命周期 |
| `cc-report-generation-flow.md` | CC-07 报告生成流程 |
| `cc-execution-approval-flow.md` | CC-08 执行审批流程 |
| `cc-community-publication-flow.md` | CC-09 社区发布流程 |
| `cc-error-retry-idempotency.md` | CC-10 错误处理/重试/幂等性 |
| `cc-chat-intent-routing.md` | CC-11 Chat 意图路由 |
| `cc-chat-risk-evaluation.md` | CC-12 Chat 风险评估 |
| `cc-chat-structured-output.md` | CC-13 Chat 结构化输出 |
| `cc-notification-strategy.md` | CC-14 通知策略 |
| `cc-chat-emotion-adaptive.md` | CC-15 Chat 情绪自适应 |
| `cc-community-ml-ranking.md` | CC-16 社区 ML 排序 |
| `cc-user-memory-rag.md` | CC-17 用户记忆 RAG |
| `cc-api-endpoint-registry.md` | CC-18 API 端点注册表 |

## 5. Relationships

- **Upstream**: `docs/PROJECT_CHARTER_v3.md`（系统能力定义）、`docs/adr/`（架构约束）
- **Downstream**: 模块实现中的跨模块调用逻辑、`packages/contracts/`（接口类型）
- **Sibling**: `modules/`（CC 规格的消费方）、`adr/`（CC 的架构约束源）

## 6. Boundary Notes

- CC 规格定义**跨模块行为**，单模块内部行为属于模块规格
- 新 CC 须经 `docs/MODULE_CC_ALIGNMENT_ANALYSIS.md` 对齐检查
- CC 编号两位数顺延（CC-19, CC-20 ...），不可复用
