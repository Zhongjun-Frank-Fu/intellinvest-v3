# Module: Strategy (M-03)

> **关联文档**: [Charter §12.3](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-05 AI Orchestration Flow](../cc/cc-ai-orchestration-flow.md) · [CC-06 Strategy-Task Flow](../cc/cc-strategy-task-flow.md) · [CC-09 Community Publication](../cc/cc-community-publication-flow.md) · [M-02 Identity](module-identity-access.md) · [M-04 Task](module-tactic-task.md) · [M-05 Portfolio](module-portfolio-execution.md) · [M-06 Market](module-market-intelligence.md) · [M-08 AI Orchestration](module-ai-orchestration.md)

## 1. Purpose

管理从用户目标到投资策略的完整生命周期，包括目标录入、策略生成、版本管理与策略状态控制。

## 2. Responsibilities

- UserGoal 的创建、修改、状态管理
- 调用 AI Orchestrator 生成策略
- Strategy 的创建与状态管理（draft / active / paused / archived）
- StrategyVersion 的版本化管理（每次修改创建新版本）
- 策略的不可变版本历史维护
- 策略变更原因记录
- 为下游模块（Tactic & Task）提供当前有效策略版本

## 3. Non-Responsibilities

- **不**负责策略拆分为战术/任务（由 Tactic & Task Module 负责）
- **不**负责策略执行与交易（由 Portfolio & Execution Module 负责）
- **不**负责策略社区发布（由 Community Module 负责）
- **不**直接调用 LLM SDK（通过 AI Orchestrator）
- **不**负责市场数据采集（从 Market Intelligence 读取）

## 4. Owned Canonical Objects

| Entity           | 描述                             | Schema                                |
| ---------------- | -------------------------------- | ------------------------------------- |
| UserGoal         | 用户声明的财务目标               | domain/user-goal.schema.json          |
| Strategy         | 投资策略容器（含状态和当前版本，克隆策略含 `cloned_from` 引用） | domain/strategy.schema.json           |
| StrategyVersion  | 策略的不可变版本快照             | domain/strategy-version.schema.json   |

## 5. Read Models / Projections

| Projection           | 数据来源                           | 消费方                   |
| -------------------- | ---------------------------------- | ------------------------ |
| ActiveStrategyView   | Strategy (status=active) + latest StrategyVersion | Web App, Tactic Module |
| StrategyHistoryView  | Strategy + all StrategyVersions    | Web App                  |
| GoalProgressView     | UserGoal + Strategy.status         | Dashboard (read model)   |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command             | Input Schema                            | Output Schema       | 前置条件                     |
| ------------------- | --------------------------------------- | ------------------- | ---------------------------- |
| createGoal          | { title, description, target_amount?, target_return?, investment_horizon, risk_tolerance, priority } | UserGoal  | 已认证 |
| updateGoal          | { goal_id, ...partial fields }          | UserGoal            | 目标属于当前用户             |
| abandonGoal         | { goal_id }                             | UserGoal            | 目标 status = active         |
| achieveGoal         | { goal_id }                             | UserGoal            | 目标 status = active         |
| generateStrategy    | { goal_id }                             | Strategy + StrategyVersion | 目标存在；调用 AI Orchestrator |
| reviseStrategy      | { strategy_id, change_reason, user_adjustments? } | StrategyVersion (new) | 策略 status ≠ archived  |
| activateStrategy    | { strategy_id }                         | Strategy            | 策略 status = draft/paused   |
| pauseStrategy       | { strategy_id }                         | Strategy            | 策略 status = active         |
| archiveStrategy     | { strategy_id }                         | Strategy            | 策略 status ≠ archived       |
| importStrategy      | { goal_id, strategy_content, origin: "clone", source_published_strategy_id? } | Strategy + StrategyVersion | 有效 goal_id + 合法 JSON；克隆时 Strategy.cloned_from = source_published_strategy_id（见 CC-09 §5.1） |

> **`strategy_content` 结构定义（CF-06）**：StrategyVersion 的核心字段存储在 Drizzle schema 的独立列中（非嵌套 JSON）：
> ```typescript
> // Actual schema (packages/domain/src/schema/strategies.ts — strategyVersions table)
> {
>   methodology: string;                  // 投资方法论描述（对应文档概念 investment_approach）
>   assetAllocation: {                    // JSON 列 — 资产配置
>     allocations: Array<{
>       asset_type: string;               // e.g. "ETF", "Stock", "Bond"
>       ticker?: string;
>       allocation_pct: number;           // 0-100
>       rationale: string;
>     }>;
>   };
>   riskParameters: {                     // JSON 列 — 风险参数
>     risk_level: "conservative" | "moderate" | "aggressive";
>     rebalancing_frequency: "monthly" | "quarterly" | "semi-annually" | "annually";
>     entry_rules?: string[];
>     exit_rules?: string[];
>     constraints?: string[];
>   };
>   rationale: string | null;             // 整体策略理由
>   constraints: object | null;           // JSON 列 — 额外约束
> }
> ```
> **字段映射**：文档概念 `investment_approach` → 代码字段 `methodology`；`entry_rules/exit_rules` → 嵌入 `riskParameters` JSON 中。
> 克隆场景（CC-09 §5.1）：Community Module 从源 PublishedStrategy 的 StrategyVersion 读取 `strategy_content`，原样传递给 importStrategy，不做修改。
>
> **输入净化（QS-F4F1-06）**：importStrategy 接收 `strategy_content` 时，对所有 string 类型字段（`investment_approach`, `rationale`, `entry_rules[]`, `exit_rules[]`, `constraints[]`）执行 DOMPurify 过滤。虽然克隆来源已经过发布审核（CC-09 §2.1 步骤 3），但 defense-in-depth 原则要求 Strategy Module 不信任外部输入。

### 6.2 Queries (读操作)

| Query                    | Input              | Output Schema                | 缓存策略     |
| ------------------------ | ------------------ | ---------------------------- | ------------ |
| listGoals                | { user_id }        | UserGoal[]                   | 短 TTL       |
| getGoal                  | { goal_id }        | UserGoal                     | 短 TTL       |
| getStrategy              | { strategy_id }    | Strategy + StrategyVersion   | 短 TTL       |
| getActiveStrategies      | { user_id }        | (Strategy + StrategyVersion)[] | 短 TTL     |
| getStrategyHistory       | { strategy_id }    | StrategyVersion[]            | 长 TTL       |
| getCurrentStrategyVersion | { strategy_id }   | StrategyVersion              | 短 TTL       |

### 6.3 Events (发出的事件)

| Event                      | Payload Schema                           | 触发条件                 |
| -------------------------- | ---------------------------------------- | ------------------------ |
| goal.created               | { goal_id, user_id, title }              | 新目标创建               |
| goal.status.changed        | { goal_id, old_status, new_status }      | 目标状态变更             |
| strategy.created           | { strategy_id, goal_id, user_id, version } | 新策略创建（AI 生成后）|
| strategy.version.created   | { strategy_id, version, change_reason, ai_run_id } | 新版本创建       |
| strategy.status.changed    | { strategy_id, old_status, new_status }  | 策略状态变更             |

## 7. Inbound Dependencies

| 依赖模块             | 依赖内容                       | 通信方式       |
| -------------------- | ------------------------------ | -------------- |
| Identity & Access    | UserContext（当前用户身份）     | 请求 middleware |
| Market Intelligence  | MarketSnapshot（生成策略时）   | 同步查询       |
| Portfolio & Execution| Position[]（生成策略时，当前持仓）| 同步查询     |
| AI Orchestration     | 策略生成 AI 能力               | 同步调用       |

## 8. Outbound Dependencies

| 目标模块           | 提供内容                         | 通信方式       |
| ------------------ | -------------------------------- | -------------- |
| Tactic & Task      | 当前有效 StrategyVersion         | 同步查询       |
| Reporting          | 策略版本历史                     | 同步查询       |
| Community          | StrategyVersion（发布时）        | 同步查询       |
| Audit & Ops        | AuditEvent                       | 事件写入       |

## 9. State Machine

### UserGoal.status

```
    active ──achieve──> achieved
       │
       └──abandon──> abandoned
```

> **achieved 触发**：v3 阶段仅支持用户手动调用 `achieveGoal` 标记目标达成。未来版本可基于 Portfolio 收益率与 `target_return`/`target_amount` 的对比自动提示。

> **Goal 达成后的 Strategy 处理**：`achieveGoal` 成功后 emit `goal.status.changed { goal_id, old_status: active, new_status: achieved }`。前端收到此事件后弹窗提示用户"目标已达成，是否归档关联策略？"。若用户忽略，策略保持 active，DailyTask 继续生成——不自动归档（尊重用户选择）。

### Strategy.status

```
                generateStrategy
    (none) ─────────────────────> draft
                                    │
                    activate        │
                ┌───────────────────▼
                │               active ◄────────┐
                │                 │              │
                │      pause      │   activate   │
                │   ┌─────────────▼──────────────┘
                │   │          paused
                │   │             │
                │   │             │ archive
                │   │             ▼
                │   └──────> archived
                │                ▲
                │  archive       │
                └────────────────┘

    draft ──archive──> archived
```

### StrategyVersion

```
    StrategyVersion 无状态机。
    一旦创建即不可变（immutable）。
    修改策略 = 创建新 StrategyVersion + 更新 Strategy.current_version。
```

## 10. Error Modes

| 错误场景                       | 错误码   | 处理策略                           |
| ------------------------------ | -------- | ---------------------------------- |
| 目标不存在                     | E3001    | 返回 404                           |
| 目标不属于当前用户             | E1010    | 返回 403                           |
| 策略已 archived，不可修改      | E3002    | 返回 409 conflict                  |
| AI 策略生成失败                | E5301    | 返回错误 + fallback 模板策略       |
| AI 输出 schema 校验失败        | E5302    | 重试一次 → fallback 模板策略       |
| 同一 goal 已有 active strategy | E3003    | 返回 409，要求先 pause/archive 旧策略 |

## 11. Quality Constraints

- **性能**：目标/策略 CRUD < 200ms p95；AI 策略生成 < 15s（含 AI 延迟）
- **一致性**：StrategyVersion 不可变性必须在 DB 层保证（无 UPDATE 语句）
- **可追溯**：每个 StrategyVersion 必须关联 ai_run_id 或 change_reason
- **隔离**：所有查询必须 filter by user_id
- **可测试性**：
  - 单元测试：Goal/Strategy 状态机转换（active↔paused→archived, achieve/abandon）
  - 集成测试：完整链路 createGoal → generateStrategy → activateStrategy → reviseStrategy
  - AI 测试：Strategy 生成使用录制的 AIRun 快照回放，验证 output schema 合规
  - 不可变性测试：验证 StrategyVersion 表无 UPDATE 语句（DB 层约束）
  - Fixture：`packages/testing/fixtures/strategies.ts` 提供各状态的 Strategy + StrategyVersion

## 12. 跨模块接口契约（MOD-001, MOD-007）

### 12.1 Strategy→Task 单向契约

> Strategy Module 向 Task Module 暴露的消费接口。依赖方向：Task → Strategy（单向），Strategy 不依赖 Task。

```typescript
// packages/contracts/src/strategy-task-contract.ts
interface StrategyTaskContract {
  /** Task Module 消费的 StrategyVersion 精简视图 */
  getStrategyVersionForTaskGeneration(versionId: string): Promise<StrategyVersionView>;
}

/** 精简视图 — 仅包含 Task 生成所需字段，不暴露完整 StrategyVersion */
interface StrategyVersionView {
  strategy_version_id: string;
  strategy_id: string;
  user_id: string;
  investment_approach: string;
  asset_allocation: AssetAllocationEntry[];
  entry_rules: string[];
  exit_rules: string[];
  constraints: string[];
  version_number: number;
}
```

### 12.2 策略修订事件策略声明

当 Strategy 产生新版本时，事件 `strategy.version.created` 的 payload 中包含以下策略声明字段，供下游消费方（Task Module）决定行为：

| 字段 | 类型 | 说明 |
|------|------|------|
| `defer_policy` | `"reset" \| "preserve"` | 下游 Task 的 defer chain 处理策略：`reset` = 重置计数（默认），`preserve` = 保留已有 defer 记录 |
| `task_regeneration` | `"required" \| "optional"` | 是否要求 Task Module 重新生成 Tactic/Task：`required` = 策略内容变更需重新生成（默认），`optional` = 仅元信息变更 |

---

## 13. Open Questions

- [x] 是否限制每个 goal 的 active strategy 数量？— **已决定**：每个 Goal 限 1 个 active Strategy（E3003 强制）。用户可有多个 Goal 各自拥有 1 个 active Strategy，跨 Goal 的多策略并存通过 DailyTask 冲突检测处理（见 CC-06 §5.3）
- [ ] 策略模板（v2 的 StrategyTemplate）是否合并到 Community 的 PublishedStrategy？— 建议是：系统预置模板 = system user 发布的策略
- [ ] 策略是否支持手动创建（不经过 AI）？— 建议支持 draft 状态的手动创建
