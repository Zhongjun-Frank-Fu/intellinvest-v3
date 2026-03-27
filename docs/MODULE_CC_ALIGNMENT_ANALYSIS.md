# Module ↔ C&C Alignment Analysis

> 系统性交叉引用分析：11 个 Module Spec (M-01 ~ M-11) 与 10 个 C&C 文档 (CC-01 ~ CC-10) 之间的啮合问题。

> **关联文档**: [Charter](PROJECT_CHARTER_v3.md) · [GLOSSARY](GLOSSARY.md) · [SSOT Matrix](SSOT_MATRIX.md) · [Module Spec Index](modules/MODULE_SPEC_INDEX.md) · [CC Spec Index](cc/CC_SPEC_INDEX.md) · [QAR](QUALITY_ATTRIBUTE_REQUIREMENTS.md)

| 字段     | 值           |
| -------- | ------------ |
| 创建日期 | 2026-03-12   |
| 分析范围 | Module Specs × C&C Documents |
| Round 1  | 18 项 — ✅ All Fixed |
| Round 2  | 8 项 — ✅ All Fixed  |
| Round 3  | 21 项 — ✅ All Fixed |
| Round 4 (UX) | 22 项 — ✅ All Applied |
| Round 5 (Auth) | 10 项 — ✅ All Applied |
| Round 6 (Chat) | 8 项 — ✅ All Applied |
| Round 7 (Cross-Feature) | 12 项 — ✅ All Applied |
| Round 8 (Strategy Biz Logic) | 11 项 — ✅ All Applied |
| Round 9 (Scenario Quality) | 17 项 — ✅ All Applied |
| Round 10 (Report Interface) | 11 项 — ✅ All Applied |
| Round 11 (Chat Interface) | 8 项 — ✅ All Applied |
| Round 12 (Report Quality Scenario) | 10 项 — ✅ All Applied |
| Round 13 (Chat Quality Scenario) | 10 项 — ✅ All Applied |
| 总计     | 166 项       |

---

## 1. 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 |
|---|--------|------|------|----------|
| A-01 | 🔴 Critical | Error Code Conflict | E5001/E5002 在 M-03 和 M-08 间冲突 | M-03, M-08, CC-10 |
| A-02 | 🔴 Critical | Event Producer Ambiguity | execution.order.submitted/failed 归属不明 | M-05, M-09, CC-03, CC-08 |
| A-03 | 🔴 Critical | Schema Mismatch | createGoal 输入字段 M-03 vs CC-06 不一致 | M-03, CC-06 |
| A-04 | 🔴 Critical | Missing Module | chat.respond 无后端模块承载 | M-01, M-08, CC-05 |
| A-05 | 🔴 Critical | Command Not Exist | Community clone 调用 Strategy.createStrategy 不存在 | M-03, M-10, CC-09 |
| A-06 | 🟠 High | Missing Domain Section | CC-03 缺少 Community Domain 整节 | M-10, CC-03 |
| A-07 | 🟠 High | Missing Domain Section | CC-03 缺少 Audit & Ops Domain 整节 | M-11, CC-03 |
| A-08 | 🟠 High | Missing Dependency | M-03 未声明 Portfolio 为 inbound dependency | M-03, M-05, CC-06 |
| A-09 | 🟠 High | Missing Event | M-04 有 updateTacticStatus 命令但未发 tactic.status.changed 事件 | M-04, CC-03 |
| A-10 | 🟠 High | Missing Dependency (双向) | M-10 未声明 AI Orchestration 依赖；M-08 未声明 Community inbound | M-08, M-10, CC-05 |
| A-11 | 🟠 High | Missing Dependency | M-04 未声明 Connector Hub 为 outbound dependency | M-04, M-09 |
| A-12 | 🟠 High | Missing Events in Registry | M-09 多个事件未注册到 CC-03 | M-09, CC-03 |
| A-13 | 🟠 High | Missing Error Codes | CC-10 缺少 M-03 错误码 E3001-E3003 和 CC-04 限流码 E1020-E1022 | M-03, CC-04, CC-10 |
| A-14 | 🟡 Medium | Event Name Mismatch | M-09 connector.action.submitted vs CC-03 connector.action.sent | M-09, CC-03 |
| A-15 | 🟡 Medium | Command Classification | CC-02 将 generateDailyTasks 归为 AI Generate，实际是规则实例化 | M-04, CC-02 |
| A-16 | 🟡 Medium | Communication Pattern Conflict | CC-03 说 Reporting 消费事件，M-07 仅声明同步查询 | M-07, CC-03 |
| A-17 | 🟡 Medium | Context Data Gap | CC-06 策略生成含 holdings 但 CC-05/M-03 未提及 | M-03, M-05, CC-05, CC-06 |
| A-18 | 🟡 Medium | Missing Event in CC-03 | M-06 market.data-source.unhealthy 未注册 | M-06, CC-03 |

---

## 2. 详细分析

### A-01 🔴 Error Code Conflict: E5001/E5002

**问题：** M-03 (Strategy) 和 M-08 (AI Orchestration) 使用了相同的错误码。

| 错误码 | M-03 含义 | M-08 含义 |
|--------|-----------|-----------|
| E5001  | AI 生成 schema 校验失败 | use_case 未注册 (404) |
| E5002  | AI provider 超时 | Provider 返回非 JSON |

CC-10 的错误码注册表应作为唯一真相来源，但当前无法同时容纳两组定义。

**修复方案：** 按 CC-10 的编码规则 `E{category}{module}{sequence}`，M-03 应使用 `E53xx`（AI+Strategy），M-08 使用 `E58xx`（AI+AI-Orchestration）。重新分配：
- M-08: E5801 (use_case 未注册), E5802 (非 JSON), E5803 (JSON 不合规), E5804 (token 超限), E5805 (prompt version 不存在)
- M-03: E5301 (AI schema 校验失败), E5302 (AI provider 超时)

**修复文档：** M-03 §Error Modes, M-08 §Error Modes, CC-10 §Error Registry

---

### A-02 🔴 Event Producer Ambiguity: execution.order.*

**问题：** `execution.order.submitted` 和 `execution.order.failed` 事件的生产者归属冲突。

| 文档 | 声称的 Producer |
|------|----------------|
| M-05 (Portfolio & Execution) | 自己（列在 §Events） |
| CC-03 (Event Taxonomy) | Connector Hub |
| CC-08 (Execution Approval Flow) | Connector Hub（步骤 4.3） |
| M-09 (Connector Hub) | 列了 connector.action.submitted（不同名称！） |

**分析：** 从业务流来看，提交订单到券商是 Connector Hub 的职责，所以 `execution.order.submitted/completed/failed` 应由 M-09 生产。M-05 应只负责 `execution.intent.*` 和 `execution.order.approved/rejected`（审批相关）。

**修复方案：**
1. M-05: 移除 execution.order.submitted/completed/failed 的 Producer 声明，改为 Consumer
2. M-09: 增加 execution.order.submitted/completed/failed 事件定义（替代或补充 connector.action.*）
3. CC-03: 明确 Producer = Connector Hub
4. 统一事件名称（见 A-14）

**修复文档：** M-05 §Events, M-09 §Events, CC-03 §Execution Domain

---

### A-03 🔴 Schema Mismatch: createGoal Input

**问题：** M-03 和 CC-06 对 createGoal 输入定义不一致。

| 字段 | M-03 (Module Spec) | CC-06 (Strategy-Task Flow) |
|------|--------------------|-----------------------------|
| 投资目标金额 | `target_amount` | `target_return` |
| 时间范围 | `target_date` (日期) | `horizon` (枚举: short/medium/long) |
| 风险偏好 | — (不在 createGoal) | `risk_tolerance` (枚举) |
| 优先级 | `priority` | — |

**分析：** CC-06 的字段更符合投资领域语义（return 而非 amount，horizon 枚举而非 date）。但 M-03 作为模块 Spec 应是 canonical source。

**修复方案：** 统一为以下字段集，以 M-03 为主更新：
- `target_amount` → 保留（具体金额目标）
- `target_return` → 新增（年化回报率目标，与 amount 二选一）
- `investment_horizon` → 使用枚举 (short ≤1y / medium 1-5y / long >5y)
- `risk_tolerance` → 提升到 UserGoal 级别（从 UserProfile 关联）
- `priority` → 保留
- `target_date` → 移除（由 horizon 替代）

**修复文档：** M-03 §Commands, CC-06 §Phase 1, domain/user-goal.schema.json

---

### A-04 🔴 Missing Module: chat.respond Backend

**问题：** CC-05 注册了 `chat.respond` use_case，caller 为 Web Experience (M-01)。但 M-01 是纯前端模块（Astro + React Islands），没有后端 API 路由能力。且不存在独立的 Chat 模块来承载对话管理。

**影响：**
- 对话历史存储（最近 5 轮）无归属模块
- Chat API 路由无定义方
- Context 组装逻辑无负责方

**修复方案（选一）：**
1. **Option A：归入 AI Orchestration (M-08)**  — Chat 仅是 AI 请求的薄包装，context 组装在 orchestrator 层完成
2. **Option B：归入 Web Experience (M-01) 后端部分** — 在 M-01 中增加 BFF (Backend for Frontend) 职责，增加 §Chat API
3. **Option C：新建 M-12 Chat Module** — 独立模块管理对话历史和 context 组装

**推荐 Option A**（M-08 + 轻量 BFF 路由在 M-01），理由是 Chat 的核心逻辑就是 AI 调用，对话历史只是 context 组装的一部分。

**修复文档：** M-08 §Inbound Dependencies (新增 Web Experience / Chat), M-01 §新增 Chat BFF Route, CC-05 §chat.respond caller 说明

---

### A-05 🔴 Command Not Exist: Strategy.createStrategy

**问题：** CC-09 (Community Publication Flow) 的 Clone 流程调用 `Strategy.createStrategy(clonedData)`，但 M-03 没有 `createStrategy` 命令。M-03 只有：
- `generateStrategy` — 需要 AI 参与
- `reviseStrategy` — 需要现有 strategy

Clone 场景需要从已有 JSON 直接创建 Strategy 记录，不经过 AI 生成。

**修复方案：** 在 M-03 中新增 `importStrategy` 命令：

```
| Command         | Input               | Output          | 前置条件              |
| importStrategy  | ImportStrategyInput  | StrategyVersion | 有效 goal_id + 合法 JSON |
```

- 接受完整的 strategy JSON（schema 校验）
- 标记 `origin: "clone"` 和 `source_strategy_id`
- 不调用 AI，直接存储
- 触发 `strategy.created` 事件（含 clone metadata）

**修复文档：** M-03 §Commands (新增 importStrategy), CC-09 §Clone Flow (更新命令名), domain/strategy.schema.json (增加 origin 字段)

---

### A-06 🟠 Missing Domain Section: Community in CC-03

**问题：** CC-03 (Event Taxonomy) 有 9 个 Domain 段落（Strategy, Task, Portfolio, Execution, Market, Reporting, AI, Connector, Identity），但**完全缺少 Community Domain**。

M-10 定义了 7 个事件：
- community.strategy.published
- community.strategy.unpublished
- community.strategy.cloned
- community.strategy.reviewed
- community.strategy.reported
- community.leaderboard.updated
- community.review.flagged

这些事件全部未注册到全局 Event Taxonomy。

**修复方案：** 在 CC-03 中新增 §2.10 Community Domain，注册所有 7 个事件，定义 payload schema 和消费者关系。

**修复文档：** CC-03 §2.10 (新增)

---

### A-07 🟠 Missing Domain Section: Audit & Ops in CC-03

**问题：** M-11 (Audit & Ops) 定义了 4 个事件：
- audit.event.recorded
- ops.alert.triggered
- ops.alert.resolved
- ops.health.degraded

CC-03 中无 Audit & Ops Domain 段落。

**修复方案：** 在 CC-03 中新增 §2.11 Audit & Ops Domain。

**修复文档：** CC-03 §2.11 (新增)

---

### A-08 🟠 Missing Dependency: M-03 ← Portfolio

**问题：** CC-06 Strategy-Task Flow 的策略生成步骤明确包含：

```
context: {
  profile: UserProfile,
  goal: UserGoal,
  holdings: Position[],    // ← 来自 Portfolio (M-05)
  market: MarketSnapshot
}
```

但 M-03 的 §Inbound Dependencies 中只列了 Identity & Access、Market Intelligence、AI Orchestration，**没有 Portfolio & Execution (M-05)**。

**修复方案：**
1. M-03 §Inbound Dependencies: 新增 Portfolio & Execution → 提供 Position[] (当前持仓)
2. CC-05 strategy.generate 的 context 描述中补充 holdings 数据源

**修复文档：** M-03 §Inbound Dependencies, CC-05 §Use Case Registry (strategy.generate)

---

### A-09 🟠 Missing Event: tactic.status.changed

**问题：** M-04 定义了 `updateTacticStatus` 命令（可将 tactic 标记为 completed/abandoned），CC-03 也在 Task Domain 列了 `tactic.status.changed` 事件。但 M-04 的 §Events 中**未声明发出此事件**。

M-04 当前事件列表：tactic.batch.generated, task.batch.generated, daily-task.batch.created, task.status.changed, daily-task.status.changed, daily-task.conflict.detected

**修复方案：** M-04 §Events 新增 `tactic.status.changed`，payload 含 tactic_id, old_status, new_status, strategy_id。

**修复文档：** M-04 §Events

---

### A-10 🟠 Missing Dependency (Bidirectional): Community ↔ AI Orchestration

**问题：**
- CC-05 注册了 `community.review_content` use_case（用 AI 审核社区内容）
- 但 M-10 (Community) 没有声明对 M-08 (AI Orchestration) 的依赖
- M-08 也没有把 Community 列为 inbound caller

**修复方案：**
1. M-10 §Outbound Dependencies: 新增 AI Orchestration (内容审核调用)
2. M-08 §Inbound Dependencies: 新增 Community (community.review_content)

**修复文档：** M-10 §Outbound Dependencies, M-08 §Inbound Dependencies

---

### A-11 🟠 Missing Dependency: M-04 → Connector Hub

**问题：** M-09 (Connector Hub) 声称 Task Module 通过它发送通知邮件/消息。但 M-04 的 §Outbound Dependencies 完全不包含 Connector Hub。

**修复方案：** M-04 §Outbound Dependencies 新增 Connector Hub → 任务提醒通知（email/push）。

**修复文档：** M-04 §Outbound Dependencies

---

### A-12 🟠 Missing Events in CC-03 Registry: Connector Hub

**问题：** M-09 定义了以下事件，但部分未出现在 CC-03：

| M-09 Event | CC-03 状态 |
|------------|-----------|
| connector.account.connected | ✅ 已注册 |
| connector.account.disconnected | ✅ 已注册 |
| connector.account.error | ❌ 缺失 |
| connector.action.submitted | ⚠️ 名称不同 (见 A-14) |
| connector.action.succeeded | ❌ 缺失 |
| connector.action.failed | ✅ 已注册 |
| connector.sync.completed | ❌ 缺失 |

**修复方案：** CC-03 §Connector Domain 补注册缺失的 3 个事件。

**修复文档：** CC-03 §2.8 Connector Domain

---

### A-13 🟠 Missing Error Codes in CC-10 Registry

**问题：** CC-10 (Error & Retry & Idempotency) 维护全局错误码表，但缺少：

| 来源 | 缺失错误码 | 含义 |
|------|-----------|------|
| M-03 | E3001 | Goal 不存在 |
| M-03 | E3002 | Strategy 状态不允许操作 |
| M-03 | E3003 | 已达最大 active strategy 数 |
| CC-04 (Rate Limiting, Phase 2 新增) | E1020 | IP rate limit exceeded |
| CC-04 | E1021 | User rate limit exceeded |
| CC-04 | E1022 | Endpoint rate limit exceeded |

**修复方案：** CC-10 §Error Registry 中补充上述 6 个错误码。

**修复文档：** CC-10 §Error Code Registry

---

### A-14 🟡 Event Name Mismatch: connector.action.*

**问题：** M-09 使用 `connector.action.submitted`，CC-03 使用 `connector.action.sent`。语义相同，名称不同。

**修复方案：** 统一为 `connector.action.submitted`（与 M-09 一致，submitted 更符合命令模式语义）。

**修复文档：** CC-03 §Connector Domain

---

### A-15 🟡 Command Classification: generateDailyTasks

**问题：** CC-02 将 `generateDailyTasks` 归类为 "Generate" 类型（AI 驱动），但根据 M-04 描述，dailyTask 生成是**规则实例化**（基于 cron/频率将 Task 展开为当天待办），不涉及 AI 调用。

**影响：** Generate 类型命令有 AI 相关的重试和 fallback 策略，但 dailyTask 不需要。

**修复方案：** CC-02 §Command Registry 中将 generateDailyTasks 重新归类为 "Execute" 类型（系统触发的确定性操作），或新增 "Instantiate" 子类型说明。

**修复文档：** CC-02 §Command Registry

---

### A-16 🟡 Communication Pattern Conflict: Reporting Event vs Sync

**问题：** CC-03 §Consumer Relationships 表中，Reporting (M-07) 被列为 `daily-task.status.changed` 事件的消费者。但 M-07 自身的 §Inbound Dependencies 全部声明为**同步查询**（调用其他模块的 Query 接口拉取数据）。

**分析：** M-07 的设计是"触发时拉取"（report generation 时主动查询各模块），而非"事件推送"。

**修复方案：**
1. CC-03: 移除 Reporting 作为 daily-task.status.changed 消费者
2. 或 M-07: 如确需事件驱动（如增量报告），则显式声明事件消费

**推荐方案 1**（移除），因为 M-07 的 pull 模式已经完整。

**修复文档：** CC-03 §Consumer Relationships

---

### A-17 🟡 Context Data Gap: Strategy Generation Holdings

**问题：** CC-06 策略生成的 context 包含 `holdings: Position[]`，但：
- CC-05 (AI Orchestration Flow) 的 strategy.generate 描述中未提及 holdings
- M-03 的 generateStrategy 输入中未包含 holdings 参数

Holdings 对于个性化投资策略生成很重要（需要知道用户当前持仓来避免重复建议）。

**修复方案：**
1. M-03 generateStrategy input schema: 增加 optional `current_holdings: Position[]`
2. CC-05 strategy.generate context 描述: 增加 holdings 数据源
3. 与 A-08 合并修复（M-03 新增 Portfolio 依赖）

**修复文档：** M-03 §Commands (generateStrategy input), CC-05 §strategy.generate

---

### A-18 🟡 Missing Event: market.data-source.unhealthy

**问题：** M-06 定义了 `market.data-source.unhealthy` 事件（数据源不可用时发出），但 CC-03 Market Domain 中未注册此事件。

**修复方案：** CC-03 §Market Domain 补注册 market.data-source.unhealthy。

**修复文档：** CC-03 §2.5 Market Domain

---

## 3. 修复优先级与执行计划

### Phase 1: Critical（阻塞开发）

| # | 修复项 | 影响文档 | 工作量 |
|---|--------|----------|--------|
| A-01 | 重新分配错误码 | M-03, M-08, CC-10 | 小 |
| A-02 | 统一 execution.order.* 生产者 | M-05, M-09, CC-03, CC-08 | 中 |
| A-03 | 统一 createGoal schema | M-03, CC-06, JSON schema | 中 |
| A-04 | 确定 chat.respond 归属 | M-01, M-08, CC-05 | 小 |
| A-05 | 新增 importStrategy 命令 | M-03, CC-09, JSON schema | 中 |

### Phase 2: High（影响完整性）

| # | 修复项 | 影响文档 | 工作量 |
|---|--------|----------|--------|
| A-06 | CC-03 新增 Community Domain | CC-03 | 中 |
| A-07 | CC-03 新增 Audit & Ops Domain | CC-03 | 小 |
| A-08 | M-03 新增 Portfolio 依赖 | M-03, CC-05 | 小 |
| A-09 | M-04 补 tactic.status.changed | M-04 | 小 |
| A-10 | Community ↔ AI 双向依赖 | M-08, M-10 | 小 |
| A-11 | M-04 补 Connector Hub 依赖 | M-04 | 小 |
| A-12 | CC-03 补 Connector 缺失事件 | CC-03 | 小 |
| A-13 | CC-10 补缺失错误码 | CC-10 | 小 |

### Phase 3: Medium（提升一致性）

| # | 修复项 | 影响文档 | 工作量 |
|---|--------|----------|--------|
| A-14 | 统一 connector.action 事件名 | CC-03 | 小 |
| A-15 | 修正 generateDailyTasks 分类 | CC-02 | 小 |
| A-16 | 移除 Reporting 事件消费声明 | CC-03 | 小 |
| A-17 | Strategy 生成补 holdings context | M-03, CC-05 | 小 |
| A-18 | CC-03 补 market 缺失事件 | CC-03 | 小 |

---

## 4. 修复后预期状态

修复全部 18 项后：
- **错误码**：全局唯一，无冲突，CC-10 覆盖所有模块
- **事件注册**：CC-03 覆盖全部 11 个模块的所有事件，producer/consumer 关系明确
- **依赖声明**：所有跨模块调用在双方文档中同时声明
- **命令契约**：Module Spec 命令与 C&C Flow 调用一一对应，输入 schema 一致
- **分类准确**：CC-02 命令分类反映实际实现方式

---
---

# Round 2: 二次交叉引用

> Round 1 修复后，对全部 21 个文档进行二次交叉引用，发现遗漏的对齐问题。

## 5. Round 2 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 |
|---|--------|------|------|----------|
| B-01 | 🔴 Critical | Event Producer Residual | CC-08 §7.1/§7.3 仍显示 Portfolio Module 发出 execution.order.completed/failed | CC-08 |
| B-02 | 🟠 High | Stale Error Code | CC-04 §3.2 示例仍使用 E5001 (应为 E5801) | CC-04 |
| B-03 | 🟡 Medium | Error Code Convention | E5xxx 子范围命名约定不一致（E53xx/E58xx vs E5010/E5030/E5040） | CC-10 |
| B-04 | 🟡 Medium | Stale Consumer | CC-06 §9 仍列 Reporting Module 消费 daily-task.status.changed | CC-06 |
| B-05 | 🟠 High | Missing Dependency | M-07 §8 Outbound 缺少 Community Module | M-07 |
| B-06 | 🟡 Medium | Ownership Blur | CC-08 §6.2 Connector Hub 直接更新 OrderRequest.status，但 OrderRequest 归 Portfolio 所有 | CC-08 |
| B-07 | 🔴 Critical | Error Code Conflict | M-02 §10 E1001-E1006 含义与 CC-10 §1.3 完全冲突 | M-02, CC-10 |
| B-08 | 🟠 High | Dependency Asymmetry | M-06 §7 列 Connector Hub 为依赖，但 M-09 §7 未列 Market Intelligence 为 caller | M-06, M-09 |

---

## 6. Round 2 详细分析

### B-01 🔴 CC-08 §7.1/§7.3: execution.order.* 事件归属残留

**问题：** Round 1 的 A-02 修复更新了 M-05、M-09、CC-03，但**遗漏了 CC-08**。CC-08 §7.1（成功完成）和 §7.3（失败）的流程图仍然显示 `Portfolio Module` 发出 `execution.order.completed` 和 `execution.order.failed`，与 A-02 确立的"Connector Hub 是 canonical producer"相矛盾。

**修复：** CC-08 §7.1 和 §7.3 流程描述改为：Connector Hub 发出 execution.order.completed/failed 事件，Portfolio Module 作为消费方接收后更新 Position。

---

### B-02 🟠 CC-04 §3.2: E5001 未更新为 E5801

**问题：** A-01 修复将 AI Orchestration 的 use_case 未注册错误码从 E5001 改为 E5801，但 CC-04 §3.2 错误码映射示例表仍写 `E5001 (use_case not found)`。

**修复：** CC-04 §3.2 中 `E5001` → `E5801`。

---

### B-03 🟡 E5xxx 子范围命名约定不一致

**问题：** CC-10 的 E5xxx 区段包含两种命名约定：
- 新约定：`E5{module_number}xx` — E5301 (Strategy), E5801 (AI Orchestration)
- 旧约定：`E50{module_number}x` — E5010/E5011 (Task), E5030/E5031 (Market), E5040/E5041 (Reporting)

无实际冲突，但约定不一致影响可维护性。

**修复：** 在 CC-10 E5xxx 区段添加注释说明两种约定及其适用范围，明确后续新增错误码应使用 `E5{module}xx` 约定。

---

### B-04 🟡 CC-06 §9: Reporting 消费 daily-task.status.changed 残留

**问题：** A-16 修复移除了 CC-03 中 Reporting Module 作为 `daily-task.status.changed` 消费者的记录，但 CC-06 §9 事件传播链中仍然保留了 `daily-task.status.changed ├──> Reporting Module: 更新完成率`。

**修复：** CC-06 §9 移除 Reporting Module 作为 daily-task.status.changed 的消费者。

---

### B-05 🟠 M-07 §8 Outbound Dependencies 缺少 Community Module

**问题：** M-10 (Community) 在排行榜功能中读取策略绩效数据，这些数据由 M-07 (Reporting) 的 PerformanceTrend projection 提供。但 M-07 §8 Outbound Dependencies 未列出 Community Module。

**修复：** M-07 §8 新增 Community Module 为 outbound 依赖。

---

### B-06 🟡 CC-08 §6.2: OrderRequest.status 更新所有权模糊

**问题：** CC-08 §6.2 的流程图显示 `Connector Hub` 直接执行"更新 OrderRequest.status → submitted"。但 OrderRequest 是 Portfolio Module (M-05) 的 canonical object，按照模块所有权原则，只有 canonical owner 可以更新其实体。

**修复：** CC-08 §6.2 改为：Connector Hub 返回提交结果后，Portfolio Module 根据结果更新自己的 OrderRequest.status。

---

### B-07 🔴 M-02 §10 vs CC-10 §1.3: E1xxx 错误码含义冲突

**问题：** M-02 (Identity & Access) §10 Error Modes 与 CC-10 (全局注册表) §1.3 E1xxx 对同一错误码赋予完全不同的含义：

| 错误码 | M-02 含义 | CC-10 含义 |
|--------|-----------|------------|
| E1001 | Email 已注册 | JWT 无效或过期 |
| E1002 | 密码错误 | 权限不足 |
| E1003 | Token 过期 | 用户已被停用 |
| E1005 | 账户 suspended | 账户不存在 |
| E1006 | 密码不符合策略 | 密码错误 |

CC-10 是系统级权威注册表，M-02 应与之对齐。M-02 §10 的部分含义需要重新映射到正确的 CC-10 错误码。

**修复：** M-02 §10 Error Modes 重写，对齐 CC-10 权威注册表。新增缺失的模块级错误码 E1007-E1009。

---

### B-08 🟠 M-06 ↔ M-09 市场数据 API 依赖方向不对称

**问题：** M-06 (Market Intelligence) §7 Inbound Dependencies 列 `Connector Hub | 外部市场数据 API 适配 | 同步调用`，表示 M-06 通过 Connector Hub 调用市场 API。但 M-09 (Connector Hub) §7 Inbound Dependencies 只列了 Portfolio 和 Task 模块，**未列 Market Intelligence**。

**分析：** M-09 的设计目标是封装 Broker、邮件、消息等 **有状态** 的外部连接（需要 OAuth、凭证管理）。市场数据 API 是**无状态**的公共 API（API key 鉴权），不需要 Connector Hub 的 ConnectorAccount 管理。M-06 应直接调用市场数据 API。

**修复：** M-06 §7 移除 Connector Hub 依赖，改为直接依赖外部市场数据 API（由 M-06 内部的 Data Source Adapter 管理）。

---

## 7. Round 2 修复执行计划

### Critical

| # | 修复项 | 影响文档 | 工作量 |
|---|--------|----------|--------|
| B-01 | CC-08 §7.1/§7.3 event producer 修正 | CC-08 | 中 |
| B-07 | M-02 §10 错误码对齐 CC-10 | M-02 | 中 |

### High

| # | 修复项 | 影响文档 | 工作量 |
|---|--------|----------|--------|
| B-02 | CC-04 §3.2 E5001→E5801 | CC-04 | 小 |
| B-05 | M-07 §8 补 Community 依赖 | M-07 | 小 |
| B-08 | M-06 §7 移除 Connector Hub 依赖 | M-06 | 小 |

### Medium

| # | 修复项 | 影响文档 | 工作量 |
|---|--------|----------|--------|
| B-03 | CC-10 E5xxx 约定说明注释 | CC-10 | 小 |
| B-04 | CC-06 §9 移除 Reporting 消费 | CC-06 | 小 |
| B-06 | CC-08 §6.2 OrderRequest 更新所有权 | CC-08 | 小 |

---

## 8. Round 3 问题汇总

> Round 3 聚焦于事件 payload 字段级对齐、遗漏错误码注册、过期错误码引用与依赖对称性。

| # | 严重度 | 类别 | 简述 | 涉及文档 | 修复状态 |
|---|--------|------|------|----------|----------|
| C-01 | 🟠 High | Unregistered Error Code | E1011, E1012 未注册到 CC-10 | M-02, CC-10 | ✅ Fixed |
| C-02 | 🟠 High | Unregistered Error Code | E4050, E4051 未注册到 CC-10 | M-08, CC-10 | ✅ Fixed |
| C-03 | 🟠 High | Stale Error Reference | M-08 §12.4 使用 E5004（应为 E5804） | M-08 | ✅ Fixed |
| C-04 | 🟠 High | Stale Error Reference | CC-05 §2 Step 2 使用 E5005（应为 E5805）| CC-05 | ✅ Fixed |
| C-05 | 🟡 Medium | Missing Event Registration | M-02 `user.status.changed` 未注册到 CC-03 | M-02, CC-03 | ✅ Fixed |
| C-06 | 🟡 Medium | Missing Event Registration | M-08 `ai.prompt.registered` 未注册到 CC-03 | M-08, CC-03 | ✅ Fixed |
| C-07 | 🟡 Medium | Payload Mismatch | `strategy.created` CC-03 缺 `version`，M-03 缺 `user_id` | M-03, CC-03 | ✅ Fixed |
| C-08 | 🔵 Low | Payload Mismatch | `strategy.version.created` M-03 缺 `ai_run_id` | M-03 | ✅ Fixed |
| C-09 | 🔵 Low | Payload Field Name | `portfolio.position.updated` CC-03 `change` vs M-05 `change_type` | CC-03 | ✅ Fixed |
| C-10 | 🔵 Low | Payload Mismatch | `portfolio.synced` M-05 缺 `sync_source` | M-05 | ✅ Fixed |
| C-11 | 🟡 Medium | Payload Mismatch | `execution.order.rejected` CC-03 缺 `reason` | CC-03 | ✅ Fixed |
| C-12 | 🔵 Low | Payload Field Name | `market.data-source.unhealthy` CC-03 `source_id` vs M-06 `source_name` | CC-03 | ✅ Fixed |
| C-13 | 🟡 Medium | Payload Mismatch | `report.generation.started` M-07 `period` vs CC-03 `period_start, period_end` | M-07 | ✅ Fixed |
| C-14 | 🔵 Low | Payload Mismatch | `ai.provider.unhealthy` M-08 缺 `last_success_at` | M-08 | ✅ Fixed |
| C-15 | 🟡 Medium | Payload Mismatch | `audit.event.recorded` CC-03 与 M-11 字段不一致 | CC-03 | ✅ Fixed |
| C-16 | 🟠 High | Payload Mismatch | `ops.alert.triggered` CC-03 与 M-11 完全不同 | CC-03 | ✅ Fixed |
| C-17 | 🟡 Medium | Payload Mismatch | `ops.alert.resolved` CC-03 与 M-11 字段不一致 | CC-03 | ✅ Fixed |
| C-18 | 🟡 Medium | Payload Mismatch | `ops.health.degraded` CC-03 与 M-11 字段不一致 | CC-03 | ✅ Fixed |
| C-19 | 🟡 Medium | Asymmetric Dependency | M-03 依赖 M-05 但 M-05 未列 Strategy 为 outbound | M-05 | ✅ Fixed |
| C-20 | 🔵 Low | State Machine Naming | CC-06 Strategy `resume` vs M-03 `activate` | CC-06 | ✅ Fixed |
| C-21 | 🟠 High | Stale Error Reference | CC-05 §7 AIRun error_code 示例 E5002（应为 E5802）| CC-05 | ✅ Fixed |

---

## 9. Round 3 修复详情

### C-01 / C-02: 未注册错误码 → CC-10

**问题**：M-02 §12.5 使用 E1011（非资源所有者）和 E1012（Admin 代审批），M-08 §10 使用 E4050（Provider 超时）和 E4051（所有 Provider 不可用），但均未注册到 CC-10 全局注册表。

**修复**：
- CC-10 E1xxx 段：E1010 后新增 E1011、E1012
- CC-10 E4xxx 段：E4040 后新增 E4050、E4051

### C-03 / C-04 / C-21: 过期错误码引用

**问题**：Round 1 修复后 E5xxx 编码已迁移到 `E5{module}xx` 约定，但 M-08 §12.4 和 CC-05 §2/§7 仍有旧编码残留。

**修复**：
- M-08 §12.4：E5004 → E5804（2 处）
- CC-05 §2 Step 2：E5005 → E5805
- CC-05 §7 AIRun 记录：error_code 示例 E5002 → E5802

### C-05 / C-06: 缺失事件注册 → CC-03

**问题**：M-02 声明 `user.status.changed` 事件、M-08 声明 `ai.prompt.registered` 事件，但 CC-03 全局注册表均未收录。

**修复**：
- CC-03 §2.9 Identity Domain：新增 `user.status.changed` 行
- CC-03 §2.7 AI Domain：新增 `ai.prompt.registered` 行

### C-07 ~ C-18: 事件 Payload 字段对齐

**原则**：CC-03 为事件 payload 权威来源；当模块侧有更丰富/准确的字段时，更新 CC-03；当 CC-03 更完整时，更新模块侧。

| 事件 | 修复方向 | 变更内容 |
|------|----------|----------|
| `strategy.created` | 双向 | CC-03 加 `version`；M-03 加 `user_id` |
| `strategy.version.created` | M-03 ← CC-03 | M-03 加 `ai_run_id` |
| `portfolio.position.updated` | CC-03 ← M-05 | `change` → `change_type` |
| `portfolio.synced` | M-05 ← CC-03 | M-05 加 `sync_source` |
| `execution.order.rejected` | CC-03 ← M-05 | 加 `reason` |
| `market.data-source.unhealthy` | CC-03 ← M-06 | `source_id` → `source_name` |
| `report.generation.started` | M-07 ← CC-03 | `period` → `period_start, period_end` |
| `ai.provider.unhealthy` | M-08 ← CC-03 | M-08 加 `last_success_at` |
| `audit.event.recorded` | CC-03 ← M-11 | 对齐为 `event_id, module, action, entity_type` |
| `ops.alert.triggered` | CC-03 ← M-11 | 对齐为 `alert_rule_id, metric, current_value, threshold` |
| `ops.alert.resolved` | CC-03 ← M-11 | 对齐为 `alert_rule_id, metric, resolved_at` |
| `ops.health.degraded` | CC-03 ← M-11 | 对齐为 `component, status, details` |

### C-19: 非对称依赖

**问题**：M-03 §7 列 Portfolio & Execution 为 inbound（读取 Position[] 生成策略），但 M-05 §8 未列 Strategy 为 outbound。

**修复**：M-05 §8 新增一行 `Strategy | Position[]（策略生成时当前持仓）| 同步查询`。

### C-20: 状态机命名不一致

**问题**：CC-06 §8 Strategy 状态转换 `paused ──resume──> active`，但 M-03 §9 和 §6.1 中对应命令名为 `activateStrategy`，不存在 `resumeStrategy`。

**修复**：CC-06 §8 `resume` → `activate`，与 M-03 命令命名一致。

---
---

# Round 4: Frontend & UX Flow Optimization

> 对前端配置（M-01）和用户交互体验流（CC-06/07/08）进行优化分析，识别 UX 缺口并补充规范。

## 10. Round 4 问题汇总

| # | 优先级 | 类别 | 简述 | 涉及文档 |
|---|--------|------|------|----------|
| UX-01 | P0 | Timeout Mismatch | 客户端 15s 超时 vs 报告生成 30s | CC-04, CC-07, M-01 |
| UX-02 | P0 | Missing Notification | 审批通知仅 Dashboard 可见，缺全局机制 | M-01 |
| UX-03 | P1 | Missing Flow | Onboarding 流程完全未定义 | M-01, M-02 |
| UX-04 | P1 | Missing UI | 跨策略冲突解决 UI 未定义 | M-01, CC-06 |
| UX-05 | P1 | Missing UI | 策略→战术→任务三步 AI 生成无连贯进度 UI | M-01, CC-06 |
| UX-06 | P0 | Open Question | SSE vs Polling 实时策略未决 | M-01 |
| UX-07 | P2 | Missing Flow | 审批通知无推送/邮件/深链 | CC-08 |
| UX-08 | P2 | Missing UI | 报告就绪通知 UI 未定义 | M-01 |
| UX-09 | P2 | Missing UI | 市场数据陈旧无视觉指示 | M-01 |
| UX-10 | P2 | Missing UI | 策略修订对比视图缺失 | M-01 |
| UX-11 | P2 | Insufficient Context | 审批决策辅助信息不足 | CC-08 |
| UX-12 | P1 | Missing Flow | 任务执行→审批流页面跳转断裂 | CC-08, M-01 |
| UX-13 | P2 | Missing UI | 报告内容导航组件未定义 | M-01 |
| UX-14 | P2 | Missing UI | Chat 内操作确认交互未规范 | M-01 |
| UX-15 | P1 | Missing Pattern | 表单验证模式未规范 | M-01 |
| UX-16 | P3 | Missing Pattern | 移动端交互模式缺失 | M-01 |
| UX-17 | P3 | Missing Pattern | 导航结构与面包屑未定义 | M-01 |
| UX-18 | P3 | Open Question | Dark Mode 未规划 | M-01 |
| UX-19 | P3 | Incomplete | 空状态未连接到引导流 | M-01 |
| UX-20 | P2 | Missing Config | SWR 配置未标准化 | M-01 |
| UX-21 | P2 | Performance | SSR 渐进式渲染可优化 | M-01 |
| UX-22 | P0 | Open Question | 状态管理库决策未关闭 | M-01 |

## 11. Round 4 修复详情

### 修复方式汇总

| 修改文件 | 修改内容 |
|----------|----------|
| CC-04 (cc-sync-protocols.md) | 新增 §1.4 长时操作通信模式（SSE + Async Job 模式定义） |
| CC-07 (cc-report-generation-flow.md) | §2.2 改为非阻塞返回 + 新增 §2.4 客户端交互模式（Async Job + Polling 序列图） |
| CC-08 (cc-execution-approval-flow.md) | §4.1 增强审批界面（迷你图表 + 组合影响 + 风险 badge + 快捷拒绝）；新增 §11 通知交付链；新增 §12 任务→审批内联过渡 |
| M-01 (module-web-experience.md) | Islands 表更新（SmartDock 扩展 + GenerationProgress 新增）；关闭 4 个 Open Questions；新增 §16-§22 共 7 个新章节 |

### M-01 新增章节索引

| 章节 | 覆盖 UX 项 | 内容 |
|------|-----------|------|
| §16 Global Notification & SmartDock Extension | UX-02, UX-08 | SmartDock 结构扩展、通知 badge、事件→通知映射 |
| §17 Onboarding Flow | UX-03, UX-19 | 6 步引导流程、路由守卫、完成后行为 |
| §18 Conflict Resolution UI | UX-04 | 冲突展示、类型→UI 规则、解决流程 |
| §19 Real-time Update Strategy | UX-06, UX-09, UX-20 | 4 层实时策略、SWR 配置矩阵、陈旧指示器 |
| §20 State Management | UX-22, UX-18 | SWR + Zustand 决策、Dark Mode CSS 预留、Auth 状态 |
| §21 Multi-step AI Generation UI | UX-05, UX-10 | 生成管道进度 UI、策略修订 UX |
| §22 Additional UI Patterns | UX-13-17 | 表单验证、Chat 操作、报告查看器、导航结构、渐进 SSR |

---
---

# Round 5: Auth & User Logistics

> 审查用户 Logistics 界面（登录、注册、账户信息、用户设置）在 Module Spec 和 C&C Spec 上的覆盖度。

## 12. Round 5 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 | 修复状态 |
|---|--------|------|------|----------|----------|
| AUTH-01 | 🔴 Critical | Missing Pages | M-01 §6.1 缺少 /login、/register、/forgot-password、/onboarding 路由定义 | M-01 | ✅ Fixed |
| AUTH-02 | 🔴 Critical | Missing Command | M-02 §6.1 缺少 `logout` 命令；同时缺少 `requestPasswordReset` / `resetPassword` 命令 | M-02 | ✅ Fixed |
| AUTH-03 | 🟠 High | Missing Commands | M-02 状态机有 suspend/delete 转换但无对应 admin 命令 | M-02 | ✅ Fixed |
| AUTH-04 | 🟠 High | Missing Structure | M-01 Settings 页面 `/settings/*` 无子页面定义 | M-01 | ✅ Fixed |
| AUTH-05 | 🟠 High | Incomplete Schema | M-02 UserProfile schema 不完整（仅 `risk_tolerance, horizon, budget, ...`） | M-02 | ✅ Fixed |
| AUTH-06 | 🟡 Medium | Missing CC Flow | 无 Auth Lifecycle 专属 CC 文档，流程散落多处 | CC-04 | ✅ Fixed (交叉引用表) |
| AUTH-07 | 🟡 Medium | Missing Cross-ref | CC-04 §1.2 JWT 引用过于简略，缺 M-02 §13 交叉引用 | CC-04 | ✅ Fixed |
| AUTH-08 | 🟡 Medium | Missing UI Pattern | 密码变更 UI 模式未定义（表单结构、强度指示器、成功行为） | M-01 | ✅ Fixed |
| AUTH-09 | 🟡 Medium | Not Addressed | Email 验证流程在所有文档中均未提及 | M-02 | ✅ Fixed (Open Question) |
| AUTH-10 | 🟡 Medium | Incomplete State | M-01 §9 认证状态机未包含 onboarding 子状态 | M-01 | ✅ Fixed |

## 13. Round 5 修复详情

### 修改文件汇总

| 修改文件 | 修改内容 |
|----------|----------|
| **M-01** (module-web-experience.md) | §6.1 新增 Login/Register/Forgot Password/Onboarding 4 个页面路由；§9 扩展认证状态机含 onboarding 子状态；新增 §23 Settings Page Structure（子页面定义 + 导航布局 + 密码变更 UI + Login/Register 页面结构与交互流程） |
| **M-02** (module-identity-access.md) | §6.1 新增 `logout`/`requestPasswordReset`/`resetPassword` 命令 + Admin Commands 子表（suspend/reactivate/delete）；新增 §4.1 UserProfile 完整 schema（14 个字段）；§6.3 新增 3 个事件（logged_out/password.changed/password_reset.requested）；§10 新增 E1013 错误码；§13 新增 §13.5 Logout 流程 + §13.6 Password Reset 流程；§14 新增 Email 验证 Open Question |
| **CC-04** (cc-sync-protocols.md) | §1.2 JWT 描述增加 M-02 §13 交叉引用；新增 §1.5 认证流程跨文档引用表（6 个关键流程指向 M-02 具体章节） |
| **CC-03** (cc-event-taxonomy.md) | §2.9 Identity Domain 新增 `user.logged_out`、`user.password.changed`、`user.password_reset.requested` 3 个事件 |
| **CC-10** (cc-error-retry-idempotency.md) | E1xxx 段新增 E1013（密码重置 token 无效/过期） |

### AUTH-06 决策说明

**结论：不新建 CC-11 Auth Lifecycle Flow 文档。** 原因：
1. Auth flow 是单模块职责（M-02），不涉及多模块编排（对比 CC-08 审批流需要 M-04→M-05→M-09 三方协作）
2. M-02 §13 已有详尽的 JWT lifecycle 定义（token 结构、rotation、revocation、cookie、DB 模型）
3. 在 CC-04 §1.5 新增认证流程跨文档引用表，提供统一索引入口，足以满足可发现性需求

---
---

# Round 6: Chat System Specification

> 审查 Chatbot 接口在 Module Spec 和 C&C Spec 上的覆盖度，补全会话管理、UI 细节、上下文组装、Action 集成、流式错误处理。

## 14. Round 6 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 | 修复状态 |
|---|--------|------|------|----------|----------|
| CHAT-01 | 🔴 Critical | Missing Backend | Chat BFF 路由无定义（chat.respond 无后端承载） | M-01, M-08 | ✅ Fixed |
| CHAT-02 | 🔴 Critical | Missing Events | CC-03 无 Chat 领域事件 | CC-03 | ✅ Fixed |
| CHAT-03 | 🟠 High | Missing UI | ChatPanel UI 细节缺失（输入框、消息渲染、错误态） | M-01 | ✅ Fixed |
| CHAT-04 | 🟠 High | Missing Spec | 多轮上下文组装未规范（如何从各模块构建 context） | M-08, CC-05 | ✅ Fixed |
| CHAT-05 | 🟠 High | Missing Flow | Chat Action Card 与后端审批/执行流程衔接不明 | M-01, CC-05 | ✅ Fixed |
| CHAT-06 | 🟠 High | Missing Spec | 会话生命周期未定义（session ID、TTL、存储、清除） | M-01, M-08 | ✅ Fixed |
| CHAT-07 | 🟡 Medium | Missing Schema | AI 输出中 actionable suggestion 结构化格式未定义 | CC-05 | ✅ Fixed |
| CHAT-08 | 🟡 Medium | Missing Spec | SSE 流式传输中 schema 校验失败/连接中断处理未明确 | M-08, CC-10 | ✅ Fixed |

## 15. Round 6 修复详情

### 修改文件汇总

| 修改文件 | 修改内容 |
|----------|----------|
| **M-01** (module-web-experience.md) | 新增 §25 Chat System Specification：§25.1 Chat BFF 路由定义（3 个端点 + 请求/响应 schema）；§25.2 会话生命周期（单会话、30 天 TTL、200 条上限）；§25.3 ChatPanel UI 详情（ASCII 布局 + 交互规则 + 流式错误态 4 种）；§25.4 上下文组装规范（ChatContext schema + 查询策略矩阵）；§25.5 Chat Action 集成（ChatAction schema + 4 种 action_type + 交互流程）；关闭 §15 Chat 多会话 Open Question |
| **M-08** (module-ai-orchestration.md) | §3 Non-Responsibilities 更新 context 组装归属说明；新增 §14 Streaming Error Handling（错误分类 + schema 校验流程 + SSE 心跳超时）；关闭 §15 streaming schema 校验 Open Question |
| **CC-03** (cc-event-taxonomy.md) | §1.1 domain 列表新增 `chat`；新增 §2.11 Chat Domain（7 个事件：message.sent/received、action.proposed/confirmed/dismissed、session.created/cleared）；§4.2 消费关系新增 2 行 |
| **CC-05** (cc-ai-orchestration-flow.md) | §5 Use Case 注册表 chat.respond 行更新（指向 §8）；新增 §8 Chat Context Assembly & Action Schema（§8.1 ChatContext 结构 + 组装时序、§8.2 ChatResponse/ChatAction 输出 schema、§8.3 Streaming Action 传输协议 + 校验规则） |
| **CC-10** (cc-error-retry-idempotency.md) | E5xxx 段新增 E5806（Chat streaming 中断）、E5807（Chat streaming schema 校验失败） |

### A-04 最终解决方案

Round 1 的 A-04 识别了 "chat.respond 无后端模块" 问题并提出三个选项。Round 6 采用**混合方案（Option A + B）**：
1. **Chat BFF 路由**（apps/api）承载会话管理、历史持久化、上下文组装 — 不新建独立模块
2. **AI Orchestration (M-08)** 继续提供 `chat.respond` use case 的 AI 调用能力
3. **CC-05 §8** 定义上下文组装规范和输出 schema，作为 BFF 与 M-08 的桥接契约
4. **M-01 §24** 定义前端 ChatPanel 完整 UI 规范，与 BFF 路由完整对接

---
---

# Round 7: Cross-Feature Interface Alignment

> 审查 Chatbot、策略制定、社区、报告生成四大功能系统的跨模块接口一致性，聚焦 Module Spec 与 C&C 文档之间的接口定义差异。

## 16. Round 7 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 | 修复状态 |
|---|--------|------|------|----------|----------|
| CROSS-01 | 🔴 Critical | Schema Duplication | ChatContext 在 M-01 §25.4（嵌套对象）与 CC-05 §8.1（扁平字符串）定义冲突 | M-01, CC-05 | ✅ Fixed |
| CROSS-02 | 🔴 Critical | Format Conflict | SSE action 事件格式：M-01 用 `event: chunk + type: action` vs CC-05 用 `event: action` | M-01, CC-05 | ✅ Fixed |
| CROSS-03 | 🟠 High | Missing Consumption | CC-03 §4.2 缺少 `strategy.status.changed → Task Module` 事件消费记录 | CC-03 | ✅ Fixed |
| CROSS-04 | 🟠 High | Missing Query | M-07 缺少 `getReportStatus` 查询（CC-07 轮询模式所需） | M-07 | ✅ Fixed |
| CROSS-05 | 🟠 High | Missing Type | ReportStatus 接口（含 progress 0-100）在 M-07 中未定义 | M-07 | ✅ Fixed |
| CROSS-06 | 🟠 High | Missing Query | M-07 缺少 `getStrategyPerformance` 查询（M-10 排行榜所需） | M-07 | ✅ Fixed |
| CROSS-07 | 🟡 Medium | Input Mismatch | `getExecutionLogs` 输入单数 vs 批量（Reporting 需要批量查询） | M-04 | ✅ Fixed |
| CROSS-08 | 🟡 Medium | Missing Field | Strategy entity 描述缺少 `cloned_from` 字段 | M-03 | ✅ Fixed |
| CROSS-09 | 🟡 Medium | Missing Type | ContentReviewResult / ContentRiskFlag 类型在 CC-05 中未定义 | CC-05 | ✅ Fixed |
| CROSS-10 | 🟡 Medium | Unclosed Question | M-07 §12 日报调度 Open Question 已被 CC-07 §2.1 解决但未关闭 | M-07 | ✅ Fixed |
| CROSS-11 | 🟡 Medium | Missing Dependency | M-07 §8 Outbound 缺少 Connector Hub（报告就绪通知） | M-07 | ✅ Fixed |
| CROSS-12 | 🟡 Medium | Duplicate Dependency | M-10 §8 Outbound 重复列出 importStrategy（已在 §7 Inbound 正确声明） | M-10 | ✅ Fixed |

## 17. Round 7 修复详情

### 修改文件汇总

| 修改文件 | 修改内容 |
|----------|----------|
| **M-01** (module-web-experience.md) | §25.4 重写为 CC-05 §8.1 引用 + 上下文查询映射表；§25.1 SSE action 格式改为独立 `event: action` |
| **CC-03** (cc-event-taxonomy.md) | §4.2 Event Consumption 新增 `strategy.status.changed → Task Module` |
| **M-07** (module-reporting.md) | §6.2 新增 `getReportStatus` 和 `getStrategyPerformance` 两个查询；§9 新增 ReportStatus 接口（含 progress 阶段定义）和 StrategyPerformance 接口；§8 新增 Connector Hub outbound 依赖；§12 关闭日报调度 Open Question |
| **M-04** (module-tactic-task.md) | §6.2 `getExecutionLogs` 输入从 `daily_task_id` 改为 `daily_task_ids: string[]` |
| **M-03** (module-strategy.md) | §4 Strategy entity 描述补充 `cloned_from` 引用；§6.1 `importStrategy` 输入字段改为 `source_published_strategy_id` |
| **CC-05** (cc-ai-orchestration-flow.md) | §5 后新增 ContentReviewResult 和 ContentRiskFlag TypeScript 接口定义 |
| **M-10** (module-community.md) | §8 Outbound Dependencies 移除重复的 Strategy importStrategy 行 |

### 关键设计决策

1. **ChatContext 权威来源**：CC-05 §8.1 为唯一权威定义（扁平字符串结构），M-01 §25.4 作为 BFF 查询→组装的映射参考
2. **SSE 事件格式统一**：所有 AI 流式输出统一使用三种独立事件类型（`chunk` / `action` / `done`），不在 `chunk` 内嵌套 type 字段
3. **StrategyPerformance 跨用户查询**：排行榜需要的策略绩效查询不受 user_id 隔离限制，但仅返回聚合指标，不暴露隐私数据
4. **ReportStatus progress**：分 4 个阶段（数据聚合 0-30 / 输入快照 30-40 / AI 生成 40-90 / 版本化存储 90-100），客户端每 3s 轮询

---
---

# Round 8: Strategy Formulation Business Logic

> 审查策略制定功能（Goal → Strategy → Tactic → Task → DailyTask → Execution）的端到端业务逻辑完整性，识别流程断裂、状态矛盾和未定义场景。

## 18. Round 8 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 | 修复状态 |
|---|--------|------|------|----------|----------|
| BIZ-01 | 🔴 Critical | Trigger Contradiction | CC-06 §3.1 Tactic 触发用 strategy.version.created 但 §2.4 用 strategy.status.changed | CC-06 | ✅ Fixed |
| BIZ-02 | 🔴 Critical | Missing Flow | reviseStrategy 对已有 Tactic/Task 的级联影响完全未定义 | CC-06 | ✅ Fixed |
| BIZ-03 | 🟠 High | Unclosed Rule | Goal ↔ Strategy active 限制 Open Question 未关闭，与冲突检测设计前提矛盾 | M-03 | ✅ Fixed |
| BIZ-04 | 🟠 High | Missing Fallback | Tactic 生成完全失败后 Strategy 处于"active 空壳"状态，无回退规则 | CC-06 | ✅ Fixed |
| BIZ-05 | 🟠 High | Unbounded Loop | DailyTask defer 可无限递归生成新任务，缺少次数限制 | M-04 | ✅ Fixed |
| BIZ-06 | 🟠 High | Missing Cleanup | 策略暂停/归档时 pending DailyTask 和 Tactic/Task 级联清理未定义 | CC-06 | ✅ Fixed |
| BIZ-07 | 🟡 Medium | State Contradiction | Task 创建时 CC-06 说 active、M-04 状态机起始 pending，矛盾 | M-04 | ✅ Fixed |
| BIZ-08 | 🟡 Medium | Missing Dependency | M-04 §8 未声明对 Portfolio proposeExecution 的同步调用依赖 | M-04 | ✅ Fixed |
| BIZ-09 | 🟡 Medium | Missing Step | CC-09 克隆流程缺少 Goal 选择步骤，importStrategy 需要 goal_id | CC-09, M-10 | ✅ Fixed |
| BIZ-10 | 🟡 Medium | Missing Command | UserGoal achieved 转换无对应 achieveGoal 命令 | M-03 | ✅ Fixed |
| BIZ-11 | 🟡 Medium | Missing Re-check | patchDailyPlan 修改任务后不重新触发冲突检测 | CC-06 | ✅ Fixed |

## 19. Round 8 修复详情

### 修改文件汇总

| 修改文件 | 修改内容 |
|----------|----------|
| **CC-06** (cc-strategy-task-flow.md) | §3.1 触发条件重写（区分首次激活 vs active 修订 vs draft 修订）；新增 §3.4 策略修订级联规则（含 DailyTask 处理矩阵）；§6.2 patchDailyPlan 增加冲突重新检测步骤；§9 事件传播链更新；§10 异常处理表扩充（Tactic 失败保持 active + 前端重试、暂停/归档级联清理、恢复时 Tactic 复用逻辑） |
| **M-03** (module-strategy.md) | §6.1 新增 `achieveGoal` 命令；§9 UserGoal 状态机补充 achieved 触发说明；§12 关闭 Goal↔Strategy active 限制 Open Question（每 Goal 限 1 个 active，跨 Goal 多策略并存） |
| **M-04** (module-tactic-task.md) | §9 Task.status 补充初始状态说明（AI 生成=active，手动创建=pending）；§9 DailyTask 新增 Defer 规则（最大 3 次，超限自动 skip）；§8 Portfolio outbound 补充 proposeExecution 调用；§12 关闭 3 个 Open Questions |
| **CC-09** (cc-community-publication-flow.md) | §5.1 克隆流程新增 Step 0 Goal 校验；cloneStrategy input 增加 goal_id |
| **M-10** (module-community.md) | §6.1 cloneStrategy input 增加 goal_id + 前置条件扩充 |

### 关键设计决策

1. **Tactic 生成双触发机制**：首次激活监听 `strategy.status.changed`；active 策略修订监听 `strategy.version.created` + status==active 条件判断
2. **修订级联规则**：pending DailyTask → cancelled（被新任务替代）；in_progress/completed → 保持不变（不打断用户操作）
3. **Defer 限制**：最大 3 次连续 defer，超限自动 skip，通过 `defer_source_id` 保持追溯链
4. **Goal achieved**：v3 手动标记，未来版本可基于 Portfolio 收益自动提示
5. **每 Goal 限 1 active Strategy**：通过 E3003 强制；跨 Goal 多策略并存由冲突检测保障

---

## 20. Round 9: 基于情景的质量效应分析 (Scenario Quality)

### 分析方法

构建 12 个具体用户场景，端到端走通所有策略制定相关模块（M-03, M-04, M-05, M-06, M-08, M-09, M-01, M-07, M-10, CC-05, CC-06, CC-08, CC-09），识别跨模块质量缺口。

### 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 | 修复方案 |
|---|--------|------|------|----------|----------|
| SQ-01 | 🟠 | Activation Gap | 激活当天 DailyTask 不自动创建，用户需等到次日 Scheduler | M-04, CC-06 | CC-06 新增 §5.4 激活后自动实例化当天 DailyTask |
| SQ-02 | 🟠 | Missing SLA | 链式 AI 生成（Strategy→Tactic→Task）无端到端 SLA，最长可达 75s | M-03, M-04, M-08, CC-06 | CC-06 新增 §3.1.1 聚合 SLA（典型 60s / 最大 90s）+ M-01 Multi-step Progress UI |
| SQ-03 | 🟡 | Token Budget Gap | 全链消耗 ~16K tokens 但无用户可见文档，日限 100K 仅支持 ~6 次全链 | M-08 | M-08 §12.2.1 新增链式消耗预估表 + 等效操作次数表 |
| SQ-04 | 🟠 | UI Transition | 级联重生成期间 TodayChecklist 显示碎片状态，无"重生成中"过渡态 | M-04, M-01, CC-06 | M-04 新增 `StrategyRegenerating` read model + `isStrategyRegenerating` 查询；CC-06 §10 新增异常场景 |
| SQ-05 | 🔴 | Conflict Gap | 保留的 in_progress DailyTask 不与修订后新生成任务做冲突检测 | M-04, CC-06 | CC-06 §3.4 新增"保留任务冲突再检测"规则；§5.3 范围说明扩展 |
| SQ-06 | 🔴 | Bounded Context Violation | `needs_tactics` 标志在 CC-06 定义但归属不明，放 M-03 违反边界 | M-03, M-04, CC-06 | M-04 新增 `TacticGenerationStatus` read model 替代 `needs_tactics`；CC-06 §10 引用 M-04 §5 |
| SQ-07 | 🟡 | Missing Retry UI | Task 部分生成失败后无法定位失败 Tactic 并重试 | M-04, M-01 | M-04 新增 `getTacticGenerationStatus` 查询 + `retryTaskGeneration` 命令 |
| SQ-08 | 🟠 | Missing Command | 冲突解决无专用命令，skip/keep/merge 操作路径不清 | M-04, CC-06 | M-04 新增 `resolveConflict` 命令 + `daily-task.conflict.resolved` 事件 |
| SQ-09 | 🔴 | Feedback Loop Broken | execution.order.failed 不回传 M-04，DailyTask 永停 in_progress | M-04, M-05, M-09, CC-06 | M-04 新增消费 `execution.order.failed` + `execution.intent.expired` 事件；CC-06 §10 新增异常场景 |
| SQ-10 | 🟠 | Intent Expiry Gap | ExecutionIntent 过期后关联 DailyTask 无清理 | M-04, M-05, CC-08 | 同 SQ-09，DailyTask 自动 skip (reason: intent_expired) |
| SQ-11 | 🟠 | Token Mid-Chain Failure | 链式生成中途 Token 耗尽导致半成品 Tactic/Task 状态 | M-04, M-08, CC-06 | CC-06 新增 §3.6 Token 预算预检；M-08 新增 `estimateChainCost` + `getRemainingBudget` 查询 |
| SQ-12 | 🟡 | Stale Data Opaque | MarketSnapshot stale 标记不传递给消费方，AI 基于过时数据生成策略 | M-03, M-04, M-06 | M-06 getLatestSnapshot 输出增加 `is_stale` + `data_age_minutes` 字段；E4032 处理说明细化 |
| SQ-13 | 🔴 | Stale Task on Resume | 策略暂停 2 周后恢复，直接复用过时 Task（基于旧市场数据） | M-04, CC-06 | CC-06 新增 §3.5 Task 新鲜度检查（7 天阈值），过期触发重新生成 |
| SQ-14 | 🔴 | Race Condition | Scheduler 与用户修订同时操作同一策略，无并发保护 | M-04, CC-06 | CC-06 新增 §11 Per-Strategy 并发锁（PostgreSQL Advisory Lock / Redis SETNX，90s 超时） |
| SQ-15 | 🟡 | Clone Compatibility | 克隆策略与用户风险偏好/持仓不做兼容性校验 | M-10, CC-09 | CC-09 §5.1 新增 Step 2.5 兼容性提示（非阻断 warning） |
| SQ-16 | 🟠 | Goal-Strategy Disconnect | Goal 达成不通知用户归档策略，DailyTask 可能无限生成 | M-03, M-04, M-01 | M-03 §9 扩展 achieved 说明，前端收到 goal.status.changed 事件后弹窗提示归档；CC-06 §9 事件链新增 |
| SQ-17 | 🟡 | Defer Chain Reset | 策略修订导致 defer 计数链断裂可重置 | M-04, CC-06 | M-04 §9 Defer 规则新增设计说明（修订后视为全新任务，defer 链断裂属设计意图） |

### 修改文件清单

| 文件 | 修改内容 |
|------|----------|
| **CC-06** (cc-strategy-task-flow.md) | §2.4 激活后触发当日实例化引用；§3.1.1 新增聚合 SLA；§3.4 新增保留任务冲突再检测；§3.5 新增 Task 新鲜度检查；§3.6 新增 Token 预算预检；§5.3 冲突检测范围说明；§5.4 新增激活后自动实例化；§9 事件链新增 execution 反馈 + goal.status.changed；§10 新增 5 个异常场景；§11 新增并发控制 |
| **M-04** (module-tactic-task.md) | §5 新增 TacticGenerationStatus / StrategyRegenerating read model；§6.1 新增 retryTaskGeneration / resolveConflict 命令；§6.2 新增 getTacticGenerationStatus / isStrategyRegenerating 查询；§6.3 新增 daily-task.conflict.resolved / tactic.generation.failed 事件；§7 新增 execution 事件消费 + Token 配额查询依赖；§9 Defer 规则新增策略修订说明 |
| **M-03** (module-strategy.md) | §9 UserGoal.status achieved 说明扩展（goal.status.changed 事件 + 前端弹窗提示归档） |
| **M-06** (module-market-intelligence.md) | §6.2 getLatestSnapshot 输出增加 is_stale + data_age_minutes；§10 E4032 处理说明细化 |
| **M-08** (module-ai-orchestration.md) | §6.2 新增 getRemainingBudget / estimateChainCost 查询；§12.2.1 新增链式消耗预估表 + 等效操作次数 |
| **CC-09** (cc-community-publication-flow.md) | §5.1 新增 Step 2.5 兼容性提示（非阻断 warning） |

### 关键设计决策

1. **Per-Strategy 并发锁**：使用 PostgreSQL Advisory Lock 或 Redis SETNX，锁粒度为 strategy_id，超时 90s。Scheduler 获取锁失败时跳过该策略，由修订流程的自动实例化（§5.4）补偿
2. **执行失败反馈回路**：M-04 新增消费 `execution.order.failed` 和 `execution.intent.expired` 事件，自动将关联 DailyTask 标记为 skipped（附原因），闭合 Task↔Execution 生命周期
3. **Task 新鲜度阈值**：暂停策略恢复时检查 Task 创建时间，超过 7 天视为过时并触发重新生成。阈值可配置
4. **TacticGenerationStatus 归属 M-04**：避免跨 bounded context 写数据。M-04 通过 read model 管理 Tactic 生成状态，前端通过 M-04 查询获取
5. **Token 预检而非预扣**：链式生成前预估消耗并检查配额，配额不足时 warning 或拒绝。不做预扣（因实际消耗可能少于预估）
6. **冲突检测范围扩展**：包含保留的 in_progress DailyTask，确保修订后保留任务与新任务之间的逻辑矛盾被检测

---

## 21. Round 10: Report Interface Analysis（功能 2：报告生成与数据收集 — 接口分析）

### 分析方法

系统性交叉引用 CC-07（报告生成流程）§3.1 数据收集矩阵与所有数据源模块的 Public Contracts（§6.2 Queries），验证接口存在性、Schema 一致性、事件契约和依赖对称性。

### 问题汇总

| # | 严重度 | 类别 | 问题 | 涉及文档 |
|---|--------|------|------|----------|
| IA-01 | 🔴 Critical | Missing Query | CC-07 引用 `Position + MarketSnapshot → P&L` 但 M-05 无 `getPnL` 查询接口，ReportInput.portfolio.pnl 的 4 个字段无数据来源 | M-05 §6.2, CC-07 §3.1/§3.2 |
| IA-02 | 🔴 Critical | Undefined Type | CC-07 ReportInput 使用 `TaskDeviation[]` 类型，但 M-04 未定义此类型，与 `TaskExecutionLog` 的映射关系不明确 | M-04 §4/§6.2, CC-07 §3.2 |
| IA-03 | 🟡 Major | Missing Query | ReportInput 需要 `market.period_return.sp500/nasdaq`，但 M-06 无指数期间收益率计算接口 | M-06 §6.2, CC-07 §3.2 |
| IA-04 | 🟡 Major | Incomplete Interface | CC-07 引用 `getStrategy + versions` 获取变更历史，实际需额外调用 `getStrategyHistory`；`version_changes` 无直接查询 | M-03 §6.2, CC-07 §3.1/§3.2 |
| IA-05 | 🟡 Major | Event Consumer Gap | CC-07 §7 声明 Connector Hub 消费 `report.version.generated` 发送通知，但 M-09 §7 未列 Reporting 为依赖源 | M-07 §8, M-09 §7, CC-07 §7 |
| IA-06 | 🟡 Major | Missing Dependency | M-07 §8 声明 Connector Hub 为 Outbound（事件驱动），但 M-09 §7 Inbound 未列出 Reporting Module | M-07 §8, M-09 §7 |
| IA-07 | 🟢 Minor | Event Consumer Gap | `report.generation.started` 和 `report.generation.failed` 无消费方声明，需标注用途（Audit 追踪） | M-07 §6.3 |
| IA-08 | 🟢 Minor | Query Scope Ambiguity | CC-07 §3.1 Portfolio 查询以 `portfolio_id` 为粒度，多 Portfolio 聚合流程未体现 | M-05 §6.2, CC-07 §3.1 |
| IA-09 | 🟢 Minor | Data Freshness | 日报在收盘后 1h 生成时 M-06 可能处于低频刷新阶段，sentiment 可能 stale，CC-07 未说明处理策略 | M-06 §6.2, CC-07 §2.1 |
| IA-10 | 🟢 Minor | Scheduler Undefined | CC-07 §2.1 定义日报/周报/月报调度，但 M-07 §7 未声明 Scheduler 作为 Inbound Dependency | M-07 §7, CC-07 §2.1 |
| IA-11 | 🟢 Minor | Regeneration Scope | `regenerateReport` 重新执行 Phase 1-4 但未明确是重新收集数据还是复用原 snapshot | CC-07 §2.3/§4 |

### 修复详情

| # | 修复操作 | 修改文件 |
|---|----------|----------|
| IA-01 | M-05 §6.2 新增 `getPortfolioPnL(portfolio_id, period_start, period_end)` 查询，返回 `PortfolioPnL` 结构（含 total_return/realized_pnl/unrealized_pnl）；CC-07 §3.1 数据收集矩阵替换 `Position + MarketSnapshot → P&L` 为明确接口引用 | M-05, CC-07 |
| IA-02 | M-04 §4 新增 `TaskDeviation` entity 定义（含 TypeScript 接口 + 派生逻辑说明）；M-04 §6.2 新增 `getTaskDeviations(user_id, period_start, period_end)` 查询；CC-07 §3.1 替换 `getExecutionLogs` 为 `getTaskDeviations` | M-04, CC-07 |
| IA-03 | CC-07 §3.1 新增注释说明 M-07 自行从 `getSnapshotRange` 首尾快照计算指数期间收益率，M-06 不提供预计算接口 | CC-07 |
| IA-04 | CC-07 §3.1 数据收集矩阵拆分 Strategy 为两行：`getStrategy` (当前版本) + `getStrategyHistory` (变更历史)；新增注释说明 `version_changes` 计算方式 | CC-07 |
| IA-05/06 | M-09 §7 Inbound Dependencies 新增 `Reporting | report.version.generated 事件（报告就绪通知触发）| 事件消费` | M-09 |
| IA-07 | M-07 §6.3 Events 表新增"消费方"列，标注各事件的消费方（started/failed → Audit & Ops；generated → Connector Hub + Web App + Audit） | M-07 |
| IA-08 | CC-07 §3.1 新增多 Portfolio 聚合说明（先 `listPortfolios(user_id)` 再逐个查询聚合） | CC-07 |
| IA-09 | CC-07 §3.1 新增 stale data 处理注释；CC-07 §3.2 ReportInput 新增 `market.sentiment_stale: boolean` 字段 | CC-07 |
| IA-10 | M-07 §7 Inbound Dependencies 新增 `Scheduler | 定时触发 generateReport | Cron 调度` | M-07 |
| IA-11 | CC-07 §2.3 新增注释说明重新生成语义：始终重新收集数据，原 snapshot 保留在旧版本供对比 | CC-07 |

### 修改文件清单

| 文件 | 修改内容 |
|------|----------|
| **M-05** (module-portfolio-execution.md) | §6.2 新增 `getPortfolioPnL` 查询 + `PortfolioPnL` 接口定义（含计算逻辑说明） |
| **M-04** (module-tactic-task.md) | §4 新增 `TaskDeviation` entity + TypeScript 接口 + 派生逻辑；§6.2 新增 `getTaskDeviations` 查询 |
| **M-09** (module-connector-hub.md) | §7 Inbound Dependencies 新增 Reporting 事件消费行 |
| **M-07** (module-reporting.md) | §6.3 Events 表新增"消费方"列；§7 Inbound 更新 Portfolio/Task 依赖描述 + 新增 Scheduler 行 |
| **CC-07** (cc-report-generation-flow.md) | §2.3 新增重新生成语义说明；§3.1 重写数据收集矩阵（新增 listPortfolios/getPortfolioPnL/getTaskDeviations/getStrategyHistory，新增多 Portfolio 聚合/指数计算/stale 处理注释）；§3.2 ReportInput 新增 `sentiment_stale` 字段 |

### 关键设计决策

1. **P&L 查询独立化**：M-05 新增 `getPortfolioPnL` 专用查询而非在 `PortfolioSummary` 中嵌入 P&L——因为 P&L 需要 period 参数，而 Summary 是即时快照
2. **TaskDeviation 作为投影**：`TaskDeviation` 从 `DailyTask` + `TaskExecutionLog` 投影派生，而非独立 Entity——避免数据冗余，M-04 内部管理投影逻辑
3. **指数收益率由 M-07 自算**：不在 M-06 新增接口，因为这是 Reporting 的特定需求，且计算简单（首尾快照差值比）
4. **多 Portfolio 聚合在 M-07**：M-05 按 portfolio_id 粒度提供数据，跨 Portfolio 聚合由消费方（M-07）负责——符合 bounded context 原则
5. **regenerateReport = 重新收集**：重新生成始终拉取最新数据，原快照保留在旧 ReportVersion 中供审计对比
6. **Stale Sentiment 标记透传**：M-07 将 `is_stale` 透传为 `sentiment_stale` 字段，交由 AI 在报告中注明数据时效性，不阻断生成

---

## 22. Round 11: Chat Interface Analysis（功能 3：Chatbot — 接口分析）

### 分析方法

系统性交叉引用 CC-05 §8（Chat Context Assembly & Action Schema）与 M-01 §24（Chat System Specification）以及所有数据源模块的 Public Contracts（M-02, M-03, M-04, M-05, M-06），验证查询名称一致性、查询存在性、Payload 字段匹配和定义一致性。

### 问题汇总

| # | 严重度 | 类别 | 问题 | 涉及文档 |
|---|--------|------|------|----------|
| IA-01 | 🟡 Major | Query Name Mismatch | CC-05 §8.1 使用 `getActiveStrategy`（单数），M-03 §6.2 实际为 `getActiveStrategies`（复数，返回数组） | CC-05 §8.1, M-03 §6.2 |
| IA-02 | 🟡 Major | Query Name Mismatch | CC-05 §8.1 使用 `getTodayTasks`，M-04 §6.2 实际为 `getDailyTasks(user_id, date)` | CC-05 §8.1, M-04 §6.2 |
| IA-03 | 🔴 Critical | Missing Query | CC-05 §8.1 和 M-01 §25.4 引用 `countPendingApprovals`，但 M-05 §6.2 仅有 `listPendingApprovals` | CC-05 §8.1, M-01 §25.4, M-05 §6.2 |
| IA-04 | 🟡 Major | Query Scope Ambiguity | Chat 需用户级 portfolio_summary，但 `getPortfolioSummary` 要求 `portfolio_id`，多 Portfolio 聚合未文档化 | CC-05 §8.1, M-05 §6.2 |
| IA-05 | 🔴 Critical | Payload Mismatch | `TradePayload` 缺少 M-05 `proposeExecution` 必需的 `portfolio_id`；字段名不匹配（side vs intent_type, reason vs rationale） | CC-05 §8.2, M-05 §6.1 |
| IA-06 | 🟡 Major | Payload Mismatch | `TaskModifyPayload { daily_task_id, changes }` 与 M-04 `patchDailyPlan { operations: PatchOp[] }` 不匹配，BFF 转换逻辑未文档化 | CC-05 §8.2, M-01 §25.5, M-04 §6.1 |
| IA-07 | 🟢 Minor | Schema Inconsistency | M-01 §25.5 `ChatAction` 含 `action_id` 字段，CC-05 §8.2 `ChatAction` 不含。两处定义不一致 | CC-05 §8.2, M-01 §25.5 |
| IA-08 | 🟢 Minor | Missing Reference | CC-05 §8.1 未引用 M-01 §25.2 的会话约束（30 天 TTL、200 条上限、并发保护），影响上下文组装的完整理解 | CC-05 §8.1, M-01 §25.2 |

### 修复详情

| # | 修复操作 | 修改文件 |
|---|----------|----------|
| IA-01 | CC-05 §8.1 上下文组装时序中 `getActiveStrategy` 更正为 `getActiveStrategies(user_id)` | CC-05 |
| IA-02 | CC-05 §8.1 上下文组装时序中 `getTodayTasks` 更正为 `getDailyTasks(user_id, today)` | CC-05 |
| IA-03 | M-05 §6.2 新增 `countPendingApprovals({ user_id }) → { count: number }` 查询（无缓存）。专用计数查询比 `listPendingApprovals.length` 更高效，适合 Chat 上下文 2s 超时场景 | M-05 |
| IA-04 | CC-05 §8.1 组装时序中更新 Portfolio 查询为 `listPortfolios(user_id) → 各 portfolio getPortfolioSummary`；补充多 Portfolio 聚合说明注释 | CC-05 |
| IA-05 | CC-05 §8.2 `TradePayload` 新增 `portfolio_id` 字段 + 字段映射注释（side→intent_type, reason→rationale）；新增 BFF Payload→Command 映射表 | CC-05 |
| IA-06 | CC-05 §8.2 Payload 定义后新增 BFF 映射表，说明 `TaskModifyPayload.changes` 对象展开为 `PatchOp[]` 数组的转换规则 | CC-05 |
| IA-07 | M-01 §25.5 `ChatAction` 接口中 `action_id` 字段补充注释说明由 BFF 生成（非 AI 输出）；新增说明段落解释两处定义的差异 | M-01 |
| IA-08 | CC-05 §8.1 组装时序后新增注释，引用 M-01 §25.2 会话约束（TTL、消息上限、并发保护） | CC-05 |

### 修改文件清单

| 文件 | 修改内容 |
|------|----------|
| **CC-05** (cc-ai-orchestration-flow.md) | §8.1 修正 3 个查询名称 + 补充多 Portfolio 聚合步骤 + 会话约束引用注释；§8.2 TradePayload 新增 portfolio_id + 字段映射注释 + BFF Payload→Command 映射表 |
| **M-05** (module-portfolio-execution.md) | §6.2 新增 `countPendingApprovals` 查询行 |
| **M-01** (module-web-experience.md) | §25.5 ChatAction 接口 action_id 注释说明 + 差异解释段落 |

### 关键设计决策

1. **countPendingApprovals 独立查询**：新增专用计数查询而非复用 `listPendingApprovals().length`——Chat 上下文组装有 2s 超时限制，传输完整 ExecutionIntent 列表只为取 count 是资源浪费
2. **TradePayload 增加 portfolio_id**：AI 需输出明确的目标 Portfolio；用户仅 1 个 Portfolio 时 BFF 可自动填充
3. **BFF 负责 Payload 转换**：AI 输出的 ChatAction Payload 与后端 Module Command 之间的字段映射/结构转换由 Chat BFF 统一处理，不要求 AI 输出与 Module 接口完全一致
4. **action_id 由 BFF 生成**：AI 不生成 action_id（无需关心前端状态追踪），BFF 在流结束时为每个 action 分配 UUID v7
5. **ChatContext 查询名以 Module 合约为准**：CC-05 是权威的上下文结构定义，但具体查询名称必须与各 Module §6.2 的 Public Contracts 保持一致

---

## 23. Round 12: Report Generation Quality Scenario Analysis（功能 2：报告生成 — 质量效应分析）

### 分析方法

对报告生成功能（CC-07 + M-07）进行基于情景的质量属性分析，交叉引用 QAR 中的质量约束，识别性能、可靠性、安全性、可审计性、可观测性和可修改性方面的缺口。

### 问题汇总

| # | 严重度 | 类别 | 简述 | 涉及文档 | 修复状态 |
|---|--------|------|------|----------|----------|
| QS-01 | 🔴 Critical | Performance | Phase 1 数据聚合无并行化策略，3N+9 查询可能超 5s 预算；全局 timeout 各阶段分配不现实（P1=5s+P3=25s=30s，无 P2/P4 余量） | CC-07 §3.1, §10 | ✅ Fixed |
| QS-02 | 🟡 Major | Reliability | 多数据源部分失败时无 MVD（最低可行数据集）定义，无法判断哪些必需、哪些可降级 | CC-07 §3.1, §9 | ✅ Fixed |
| QS-03 | 🟡 Major | Reliability | generateReport 无去重逻辑，Scheduler+手动并发触发可产生重复 Report | CC-07 §2.2, M-07 §6.1 | ✅ Fixed |
| QS-04 | 🟡 Major | Reliability | 后台进程崩溃时 Report.status 永久卡在 generating，无 TTL 回收机制 | CC-07 §9, M-07 §9 | ✅ Fixed |
| QS-05 | 🟡 Major | Reliability | Cron 触发失败导致报告静默丢失，无 catch-up 或健康检查机制 | CC-07 §2.1 | ✅ Fixed |
| QS-06 | 🟡 Major | Security | getStrategyPerformance 无合约层面校验 strategy_ids 必须为已发布策略 | M-07 §6.2 | ✅ Fixed |
| QS-07 | 🟢 Minor | Auditability | Scheduler 触发的报告 actor_id 未定义（应为 "system:scheduler"） | CC-07 §2.1 | ✅ Fixed |
| QS-08 | 🟢 Minor | Observability | QAR 观测指标缺少报告生成分阶段耗时追踪 | QAR §QA-08-M | ✅ Fixed |
| QS-09 | 🟢 Minor | Modifiability | 无新增报告类型的扩展清单（如季报），开发者缺乏指引 | CC-07 §8 | ✅ Fixed |
| QS-10 | 🟢 Minor | Usability | report.generation.failed 事件无用户通知路径，Scheduler 触发失败时用户无感知 | CC-07 §7, M-07 §6.3 | ✅ Fixed |

### 修复详情

| # | 修复操作 | 修改文件 |
|---|----------|----------|
| QS-01 | CC-07 §3.1 新增 §3.1.1 并行化策略（Promise.allSettled，Group A/B 并行，子查询独立超时）；§10 重写性能约束表（分 4 Phase 预算：4s/0.5s/24s/0.5s=29s+1s 缓冲）；新增 §10.1 全局超时协调（PHASE_TIMEOUTS + AbortController） | CC-07 |
| QS-02 | CC-07 §3.1 新增 §3.1.2 MVD 定义表（Portfolio Summary/PnL/Strategy 为必需，其余可降级）+ 降级策略说明 | CC-07 |
| QS-03 | CC-07 §2.2 新增去重检查步骤 + 语义说明；M-07 §6.1 generateReport 前置条件补充去重约束；§10 Error Modes 新增去重行 | CC-07, M-07 |
| QS-04 | CC-07 §9 新增 §9.1 卡住任务恢复（5min Sweeper + 10min TTL + E9041 错误码）；M-07 §9 状态机补充 stale 转换路径；§10 Error Modes 新增 E9041 行 | CC-07, M-07 |
| QS-05 | CC-07 §2.1 新增调度可靠性段落（6h 健康检查 + catch-up 机制 + scheduler 健康指标） | CC-07 |
| QS-06 | M-07 §6.2 getStrategyPerformance 补充 published-only 前置条件；§9 StrategyPerformance 注释扩展（JOIN PublishedStrategy 过滤） | M-07 |
| QS-07 | CC-07 §2.1 新增调度身份段落（actor_id = "system:scheduler"，trace_meta 结构定义含 trigger 字段） | CC-07 |
| QS-08 | QAR §QA-08-M 新增 6 行报告相关指标（report.phase1/phase3/e2e.duration_ms, stale_job.recovered, generation.failure_rate, scheduler.missed_count） | QAR |
| QS-09 | CC-07 §8 新增 §8.1 扩展清单（10 步 checklist，覆盖类型枚举→调度→Prompt→MVD→性能→Schema→测试→文档） | CC-07 |
| QS-10 | CC-07 §7 重构为 §7.1 成功通知 + §7.2 失败通知（Web App Dashboard banner + Connector Hub 仅 Scheduler 触发失败时通知）；M-07 §6.3 report.generation.failed 消费方扩展为 3 方 + payload 增加 trigger 字段 | CC-07, M-07 |

### 修改文件清单

| 文件 | 修改内容 |
|------|----------|
| **CC-07** (cc-report-generation-flow.md) | §2.1 新增调度身份 + 调度可靠性（catch-up 机制）；§2.2 新增去重检查步骤；§3.1 新增 §3.1.1 并行化策略 + §3.1.2 MVD 定义；§7 重构为 §7.1/§7.2（成功/失败通知）；§8 新增 §8.1 扩展清单；§9 新增 §9.1 卡住任务恢复；§10 重写性能约束（4-Phase Budget）+ §10.1 全局超时协调 |
| **M-07** (module-reporting.md) | §6.1 generateReport 前置条件补充去重；§6.2 getStrategyPerformance 前置条件补充 published-only；§6.3 report.generation.failed 消费方扩展 + payload 增加 trigger；§9 状态机补充 stale 转换；§10 Error Modes 新增去重/E9041 行 |
| **QAR** (QUALITY_ATTRIBUTE_REQUIREMENTS.md) | §QA-08-M 新增 6 行报告生成观测指标 |

### 关键设计决策

1. **Promise.allSettled 而非 Promise.all**：Phase 1 数据聚合使用 `allSettled` 确保部分数据源超时/失败不阻断整体流程，配合 MVD 规则降级
2. **4-Phase Timeout Budget**：将原先隐含的 "5s+25s=30s" 拆解为 4s/0.5s/24s/0.5s=29s 显式分配，预留 1s 缓冲，各阶段设独立 hard timeout
3. **MVD 三必需原则**：Portfolio Summary + Portfolio PnL + Strategy 为必需数据源，其余 8 个数据源均可降级——确保核心财务数据存在时报告始终可生成
4. **去重 = 返回已有 report_id**：同一 (user_id, report_type, period) 若有 generating 状态的 Report，不创建新 Report 而是返回已有 ID，客户端继续轮询
5. **Sweeper 而非 heartbeat**：选择定期 Sweeper（5min 间隔，10min TTL）回收卡住任务，而非进程 heartbeat——因 Cloudflare Workers 无长驻进程，Sweeper 更适合 serverless 架构
6. **Scheduler 失败 catch-up**：每 6h 健康检查发现缺失报告后自动补生成，actor_id 标记为 "system:catch-up" 以区分正常调度
7. **失败通知分场景**：手动触发失败由客户端轮询直接感知；Scheduler 触发失败需通过 Connector Hub 推送通知，因用户不在线

---

## 24. Round 13: Chat Quality Scenario — 10 项

> 基于场景的质量属性分析，针对 Chatbot 功能（Feature 3）。交叉引用 CC-05 §8、M-01 §24、M-08 §12/§14、QAR。

### 问题汇总

| # | 严重度 | 质量属性 | 问题简述 | 涉及文档 |
|---|--------|---------|----------|----------|
| QS-01 | 🔴 Critical | Performance + Reliability | CC-05 §8.1 上下文组装无 MVD 定义 + 多 Portfolio 2s 超时过紧 | CC-05, M-01 |
| QS-02 | 🔴 Critical | Reliability | SSE 连接中断无恢复机制 + 服务端断连行为未定义 | M-01, M-08 |
| QS-03 | 🟡 Major | Reliability | Streaming 并发锁（1 per user）无 TTL，崩溃后锁泄漏 | M-01 |
| QS-04 | 🟡 Major | Security + Reliability | ChatAction trade_propose AI 输出无业务合理性验证链 | CC-05, M-01 |
| QS-05 | 🟡 Major | Security | Chat 消息存储无加密/PII 策略 | M-01 |
| QS-06 | 🟡 Major | Reliability + Usability | Token 预算流式耗尽行为未定义 | M-08 |
| QS-07 | 🟢 Minor | Observability | QAR 无 Chat 专属可观测性指标 | QAR |
| QS-08 | 🟢 Minor | Modifiability | 无 ChatAction 类型扩展清单 | CC-05 |
| QS-09 | 🟢 Minor | Performance + Cost | 固定 5 轮上下文窗口可能浪费 tokens 或丢失关键信息 | CC-05 |
| QS-10 | 🟢 Minor | Usability | Suggested Prompts 数据源未定义 | M-01 |

### 修复详情

| # | 修复操作 | 修改文件 |
|---|----------|----------|
| QS-01 | CC-05 §8.1 新增 §8.1.1 Chat Context MVD 表（conversation_history 必需，user_profile 必需但可用默认值，其余 5 项可选）+ portfolio_summary 超时独立为 3s | CC-05, M-01 |
| QS-02 | M-01 §25.3 新增 SSE 断连恢复机制（客户端自动重试 2 次 + offline 检测 + 不续传策略）；M-08 §14 新增 §14.4 服务端断连行为（abort 上游 + 释放锁 + partial 不持久化） | M-01, M-08 |
| QS-03 | M-01 §25.2 新增 Streaming 并发锁规范表（60s TTL + advisory lock + E5810 错误码 + 超时自动释放） | M-01 |
| QS-04 | CC-05 §8 新增 §8.4 ChatAction 三层验证链（Schema → 引用完整性 → 业务合理性），丢弃不合理 action 而非阻断响应 | CC-05 |
| QS-05 | M-01 §25.2 新增 §25.2.1 Chat 隐私约束表（列级加密 + PII 脱敏 + 日志脱敏 + 数据隔离 + 保留策略） | M-01 |
| QS-06 | M-08 §14 新增 §14.5 Token 流式耗尽处理（不中断进行中流式 + 完成后阻止后续请求 + done event 附加 token_warning） | M-08 |
| QS-07 | QAR §QA-08-M 新增 6 行 Chat 指标（context_assembly.duration_ms, context.degraded_count, streaming.success_rate, streaming.e2e_duration_ms, action.execution_rate, lock.active_count） | QAR |
| QS-08 | CC-05 §8 新增 §8.5 ChatAction 扩展清单（10 步 checklist：枚举→映射→验证→UI→Prompt→QAR→Test→Glossary） | CC-05 |
| QS-09 | CC-05 §8.1 新增 §8.1.2 对话上下文窗口策略（默认 5 轮 + token soft limit 时缩减至 3 轮 + 丰富上下文时缩减至 4 轮） | CC-05 |
| QS-10 | M-01 §25.3 新增 §25.3.1 Suggested Prompts 定义（静态模板 + 上下文推断 + AI 生成三种来源 + 推断规则代码示例） | M-01 |

### 修改文件清单

| 文件 | 修改内容 |
|------|----------|
| **CC-05** (cc-ai-orchestration-flow.md) | §8.1 ChatContext 注释更新（动态窗口）；新增 §8.1.1 Chat Context MVD 表（7 数据源分类 + portfolio 3s 超时）；新增 §8.1.2 对话上下文窗口策略（Token 感知动态调整）；新增 §8.4 ChatAction 三层验证链；新增 §8.5 ChatAction 扩展清单（10 步） |
| **M-01** (module-web-experience.md) | §25.2 新增 Streaming 并发锁规范表（TTL 60s + E5810）；新增 §25.2.1 Chat 隐私约束表（5 项约束）；§25.3 流式错误态扩展（E5810 + SSE 断连恢复机制全流程图）；新增 §25.3.1 Suggested Prompts 定义（3 种来源 + 推断规则）；§25.4 超时说明更新（portfolio 3s + MVD 引用） |
| **M-08** (module-ai-orchestration.md) | §10 Error Modes 新增 E5806/E5810 行；新增 §14.4 客户端断连服务端行为（abort 上游 + 释放锁）；新增 §14.5 Token 流式耗尽处理（不中断 + 完成后阻止 + warning） |
| **QAR** (QUALITY_ATTRIBUTE_REQUIREMENTS.md) | §QA-08-M 新增 6 行 Chat 可观测性指标 |

### 关键设计决策

1. **不实现 SSE 续传**：断连后重新生成完整响应而非续传——AI 生成有状态，续传需缓存中间结果，复杂度过高且 Chat 场景延迟（~5-10s）可接受
2. **三层验证链 + 丢弃而非阻断**：ChatAction 验证失败时丢弃该 action 而非阻断整个响应——用户仍收到文字回复，只是不显示不合理的 ActionCard
3. **Token 不中断流式**：流式中途不切断——中途切断导致不完整回复，用户体验极差；允许单次超出 daily_limit（~1,300 tokens 误差可接受），但立即阻止后续请求
4. **portfolio_summary 独立 3s 超时**：多 Portfolio 用户需要 listPortfolios → N×getPortfolioSummary 链式调用，2s 太紧张；独立超时不影响其他数据源的 2s 约束
5. **固定窗口 + Token 感知**：v3 不实现 semantic compression，固定 5 轮窗口 + soft limit 时缩减即可覆盖绝大多数场景；M2+ 可考虑会话摘要机制
6. **列级加密 chat_messages.content**：AES-256-GCM 加密存储，防止 DB 泄露后明文暴露；日志中仅记录 message_id + content_length
7. **Streaming lock 60s TTL**：使用 PostgreSQL advisory lock 或 Cloudflare KV，60s TTL 足以覆盖最长的 Chat 流式响应（通常 < 30s），崩溃后自动释放
