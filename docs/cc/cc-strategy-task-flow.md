# CC-06: Strategy → Task Lifecycle Flow

> **关联文档**: [Charter §5.2](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [M-03 Strategy](../modules/module-strategy.md) · [M-04 Tactic & Task](../modules/module-tactic-task.md) · [M-08 AI Orchestration](../modules/module-ai-orchestration.md) · [CC-05 AI Orchestration Flow](cc-ai-orchestration-flow.md) · [CC-11 Chat Intent Routing](cc-chat-intent-routing.md)

> 本文档定义从用户设定目标到每日任务执行的完整生命周期流程，包括各模块的交互、状态转换与事件传播。
>
> **Chat 入口**：用户可通过 Chat 对话触发本流程中的 strategy_create / strategy_revise / task_modify 等操作。Chat 意图路由规则见 [CC-11](cc-chat-intent-routing.md)，Chat 触发的操作通过 ChatAction → BFF → Module Command 路径执行（见 CC-05 §8.2 / M-01 §25.5），最终调用本文档定义的各阶段 Module API。

---

## 1. 端到端流程总览

```
                        ┌─────────────────────────────────┐
                        │         User sets goal           │
                        └────────────┬────────────────────┘
                                     │
                 ┌───────────────────▼───────────────────┐
                 │         Phase 1: Goal & Strategy       │
                 │         (Strategy Module)              │
                 │                                        │
                 │  createGoal → generateStrategy         │
                 │  → StrategyVersion (immutable)        │
                 └───────────────────┬───────────────────┘
                                     │ strategy.version.created
                 ┌───────────────────▼───────────────────┐
                 │         Phase 2: Tactics               │
                 │         (Task Module)                  │
                 │                                        │
                 │  generateTactics → Tactic[]            │
                 └───────────────────┬───────────────────┘
                                     │ tactic.batch.generated
                 ┌───────────────────▼───────────────────┐
                 │         Phase 3: Tasks                 │
                 │         (Task Module)                  │
                 │                                        │
                 │  generateTasks → Task[]                │
                 └───────────────────┬───────────────────┘
                                     │ task.batch.generated
                 ┌───────────────────▼───────────────────┐
                 │         Phase 4: Daily Instantiation   │
                 │         (Task Module + Scheduler)      │
                 │                                        │
                 │  generateDailyTasks → DailyTask[]      │
                 │  + conflict detection                  │
                 └───────────────────┬───────────────────┘
                                     │ daily-task.batch.created
                 ┌───────────────────▼───────────────────┐
                 │         Phase 5: Execution             │
                 │         (User + Task Module)           │
                 │                                        │
                 │  User completes / skips / defers tasks │
                 │  → TaskExecutionLog                    │
                 └───────────────────┬───────────────────┘
                                     │ task.status.changed
                 ┌───────────────────▼───────────────────┐
                 │         Phase 6: Reporting             │
                 │         (Reporting Module)             │
                 │                                        │
                 │  Aggregate stats → generateReport      │
                 └───────────────────────────────────────┘
```

---

## 2. Phase 1: Goal → Strategy

### 2.1 触发条件

- 用户在 Strategy Workspace 或 Chat 中表达投资目标

### 2.2 流程步骤

```
User (via Web/Chat)
    │
    │ createGoal { title, description, target_amount?, target_return?, investment_horizon, risk_tolerance, priority }
    ▼
Strategy Module
    │
    ├─ 1. 创建 UserGoal
    │     emit: goal.created
    │
    ├─ 2. 读取 UserProfile (from Identity Module)
    │
    ├─ 3. 读取 MarketSnapshot (from Market Intelligence)
    │
    ├─ 4. 读取 Portfolio positions (from Portfolio Module)
    │
    ├─ 5. 组装 AI context:
    │     {
    │       goal: UserGoal,
    │       profile: UserProfile,
    │       market: MarketSnapshot,
    │       holdings: Position[],
    │       constraints: risk_tolerance + horizon
    │     }
    │
    ├─ 6. 调用 AI Orchestrator
    │     AIRequest { use_case: "strategy.generate", context: above }
    │
    ├─ 7. 接收 AIResponse<StrategyContent>
    │
    ├─ 8. 创建 Strategy + StrategyVersion (immutable)
    │     emit: strategy.version.created
    │
    └─ 9. 返回 Strategy 给用户
         用户可选择 activateStrategy 或 reviseStrategy
```

> **前端入口**: 用户亦可从 Dashboard 空状态 CTA 进入此流程（见 M-01 §29.2 Strategy Creation Wizard）。

### 2.3 策略修订子流程

```
User requests revision
    │
    │ reviseStrategy { strategy_id, revision_request }
    ▼
Strategy Module
    │
    ├─ 读取当前 StrategyVersion
    ├─ 读取最新 MarketSnapshot
    ├─ 调用 AI Orchestrator { use_case: "strategy.revise" }
    ├─ 创建新 StrategyVersion (immutable, version + 1)
    │   emit: strategy.version.created
    └─ 旧 version 保留不变（不可变）
```

### 2.4 策略激活

```
activateStrategy { strategy_id, auto_activate?: boolean }
    │
    ├─ 前置：strategy.status == draft 或 paused
    ├─ 获取 per-strategy 并发锁（见 §11）
    │
    ├─ 冲突预检（见 §2.5）：
    │   ├─ 读取用户已有 active 策略的 Tactic 列表
    │   ├─ 预测新策略与现有策略的潜在冲突
    │   ├─ auto_activate = true → 跳过预检（Onboarding 首策略无冲突可能）
    │   ├─ 有冲突 → 返回 { conflicts: PredictedConflict[], proceed: false }
    │   │            前端展示冲突预览，用户确认后重新调用 activateStrategy { force: true }
    │   └─ 无冲突 → 继续
    │
    ├─ 更新 Strategy.status → active
    │   emit: strategy.status.changed
    └─ 触发 Phase 2: Tactic 生成
        → 生成完成后自动触发当天 DailyTask 实例化（见 §5.4）
```

### 2.5 激活前冲突预检

> **覆盖 UX 优化**: 跨策略冲突的前置预防。将冲突发现时机从 DailyTask 生成后（被动解决）前移到策略激活前（主动预防）。

```
activateStrategy 冲突预检流程：
    │
    ├─ 1. 读取用户所有 active Strategy 的 Tactic 列表
    │     existing_tactics = flatMap(activeStrategies, s => s.tactics)
    │
    ├─ 2. 读取待激活策略的 StrategyVersion.strategy_content
    │     new_assets = strategy_content.asset_allocation[].ticker
    │
    ├─ 3. 预测冲突（轻量规则匹配，非 AI 调用）：
    │     │
    │     ├─ 方向冲突：existing_tactic.action_type=accumulate + new 含 exit_rules 涉及同一 ticker
    │     ├─ 资产重叠：new_assets ∩ existing_tactic.asset_focus → 提示潜在重复
    │     ├─ 预算压力：新策略 allocation 总额 + 现有策略日均消耗 > 月预算
    │     │
    │     └─ 输出 PredictedConflict[]：
    │         { type: "direction" | "overlap" | "budget",
    │           severity: "block" | "warn",
    │           existing_strategy: { id, title },
    │           new_strategy: { id, title },
    │           detail: string }
    │
    ├─ 4. severity=block 的冲突 → 返回预检结果，不激活
    │     severity=warn 的冲突 → 附加 warnings，但不阻止激活
    │
    └─ 5. force=true（用户已确认冲突）→ 跳过预检，直接激活
```

**前端 UX（M-01 Strategy Workspace）**：

```
用户点击 [Activate Strategy]
    │
    ├─ 调用 activateStrategy
    │
    ├─ 返回 conflicts（如有）→ 显示冲突预览对话框：
    │   ┌──────────────────────────────────────────┐
    │   │  ⚠️ Potential Conflicts Detected          │
    │   │  ──────────────────────────────────────── │
    │   │  🔴 Direction conflict with "Growth":     │
    │   │     This strategy sells SPY, but "Growth" │
    │   │     accumulates SPY weekly.               │
    │   │  🟡 Asset overlap with "Income":          │
    │   │     Both strategies allocate to QQQ.      │
    │   │  ──────────────────────────────────────── │
    │   │  [Activate Anyway] [Review Strategies]    │
    │   └──────────────────────────────────────────┘
    │
    └─ 无冲突 → 直接激活（进入 §2.4 正常流程）
```

> **跳过条件**：`auto_activate=true`（仅限 Onboarding 触发，见 §2.6）时跳过预检，因为用户首个策略不可能与现有策略冲突。

### 2.6 Onboarding 首策略自动激活

> **覆盖 UX 优化**: 新用户 Goal→Strategy→Activate 路径认知断裂修复。

Onboarding Step 6 创建 Goal 并生成 Strategy 后，新用户面临"策略是 draft，需要手动激活"的认知障碍。对于首个策略，应自动激活以确保用户立即看到 DailyTask。

```
Onboarding Step 6: 用户创建 Goal
    │
    ├─ 1. createGoal → goal_id
    ├─ 2. generateStrategy { goal_id } → Strategy(status=draft) + StrategyVersion
    │
    ├─ 3. 检查：用户是否有其他 active Strategy？
    │     ├─ 无（Onboarding 新用户必然为空）
    │     │   → 自动调用 activateStrategy { strategy_id, auto_activate: true }
    │     │   → Strategy.status = active
    │     │   → 触发链式生成（Tactic → Task → DailyTask）
    │     │   → 跳转 /strategy/[id] 展示 GenerationProgress（M-01 §21）
    │     │
    │     └─ 有（理论上 Onboarding 不会出现）
    │         → 保持 draft，跳转 /strategy/[id]
    │         → Strategy Workspace 显示 [Activate & Start] CTA
    │
    └─ 4. completeOnboarding
         emit: user.onboarding.completed
```

**M-01 Onboarding §17.3 更新后行为**：

```
Step 6 完成（或跳过）
    │
    ├─ 调用 completeOnboarding API
    ├─ 如果用户创建了 Goal：
    │   → 首策略自动激活（上述 §2.6 流程）
    │   → 跳转 /strategy/[id] 展示 GenerationProgress
    │   → GenerationProgress 完成后自动跳转 /dashboard
    │   → SmartDock 显示首批 DailyTask ← 用户立即看到"今天该做什么"
    │
    ├─ 如果用户跳过 Goal：
    │   → 跳转 /dashboard（显示 empty state + CTA）
    │
    └─ emit: user.onboarding.completed
```

> **设计约束**：`auto_activate` 参数仅在 Onboarding 和 Chat `goal_create` 后的首策略场景下使用，不暴露给通用 API 调用方。BFF 层在识别到 "用户当前无 active Strategy + 来源为 Onboarding" 时才注入此参数。

---

## 3. Phase 2: Tactics Generation

### 3.1 触发条件

- `strategy.status.changed` 事件（`new_status = active`）
- 即：用户调用 `activateStrategy` 将策略从 draft/paused 变为 active 时触发

> **触发逻辑说明**：
> - **首次激活**：监听 `strategy.status.changed`（new_status=active），读取当前 StrategyVersion，生成 Tactic/Task。
> - **Active 策略修订**：监听 `strategy.version.created`，判断 Strategy.status==active 时触发级联重新生成（见 §3.4）。
> - **Draft 策略修订**：`strategy.version.created` 发出但 status=draft，Task Module 忽略，等待后续 activate。
> - **恢复（paused→active）**：与首次激活相同事件，但增加 Task 新鲜度检查（见 §3.5）。

### 3.1.1 链式生成聚合 SLA

Tactic/Task 链式生成涉及多次 AI 调用，端到端延迟可能较长：

| 阶段 | 预估延迟 | 调用次数 |
|------|----------|----------|
| strategy.generate | ≤15s | 1 次 |
| tactic.generate | ≤15s | 1 次 |
| task.generate | ≤15s | N 次（每 Tactic 1 次） |
| **端到端总计** | **≤15 + 15 + 15×N** | N 通常 2-4 |

**聚合 SLA**：

- **典型场景**（3 个 Tactic）：≤60s
- **最大允许**：≤90s（超过 90s 前端显示超时提示 + 重试按钮）
- **前端处理**：使用 Multi-step Progress UI（M-01 §25），逐阶段反馈进度：
  - "正在生成战术方案…" → "正在生成具体任务 (1/3)…" → "完成"
- **Token 预算预检**：链式生成启动前检查剩余 Token 配额是否足够（见 §3.6）

### 3.2 流程步骤

```
Task Module
    │
    ├─ 1. 读取 StrategyVersion (from Strategy Module)
    │
    ├─ 2. 组装 AI context:
    │     {
    │       strategy_version: StrategyVersion,
    │       market: MarketSnapshot (latest)
    │     }
    │
    ├─ 3. 调用 AI Orchestrator
    │     AIRequest { use_case: "tactic.generate" }
    │
    ├─ 4. 接收 AIResponse<TacticContent[]>
    │
    ├─ 5. 创建 Tactic[] (status = active)
    │     每个 Tactic 关联 ai_run_id
    │     emit: tactic.batch.generated
    │
    └─ 6. 自动触发 Phase 3: Task 生成
```

### 3.3 Tactic 示例输出

```jsonc
{
  "tactics": [
    {
      "title": "Core ETF Position Building",
      "description": "Build diversified core portfolio using index ETFs",
      "priority": "high",
      "frequency": "weekly",
      "asset_focus": ["SPY", "QQQ", "VTI"],
      "action_type": "accumulate"
    },
    {
      "title": "Market Monitoring",
      "description": "Track key market indicators and sentiment",
      "priority": "medium",
      "frequency": "daily",
      "action_type": "monitor"
    }
  ]
}
```

### 3.4 策略修订后的 Tactic/Task 级联规则

当用户对 active 策略调用 `reviseStrategy` 时，会创建新 StrategyVersion 但策略保持 active 状态。此时需要级联处理下游 Tactic/Task：

```
reviseStrategy { strategy_id, change_reason }
    │
    ├─ 1. Strategy Module 创建新 StrategyVersion (v_new)
    │     emit: strategy.version.created
    │
    ├─ 2. Task Module 收到 strategy.version.created 事件
    │     判断：Strategy.status == active？
    │     │
    │     ├─ YES → 触发 Tactic/Task 重新生成（以下步骤）
    │     └─ NO (draft/paused) → 忽略，等待下次 activate
    │
    ├─ 3. 标记旧版本关联的 Tactic 为 cancelled
    │     旧 Tactic 下的 Task 标记为 cancelled
    │     当天已创建的 DailyTask（pending 状态）标记为 cancelled
    │     当天已开始的 DailyTask（in_progress/completed）保持不变
    │
    ├─ 4. 基于新 StrategyVersion 重新调用 AI 生成 Tactic[]
    │     → 自动链式生成 Task[]
    │
    ├─ 5. 重新实例化当天的 DailyTask（如有需要）
    │     幂等检查：只创建尚未存在的新 Task 对应的 DailyTask
    │
    └─ 6. emit: daily-task.batch.created（增量）
```

**关键规则**：

| 场景 | 旧 DailyTask 状态 | 处理 |
|------|-------------------|------|
| pending（未开始） | → cancelled | 被新 DailyTask 替代 |
| in_progress（进行中） | → 保持 in_progress | 用户可继续完成或手动取消 |
| completed / skipped | → 保持不变 | 历史记录保留 |
| deferred | → cancelled | 不再在下一日重新创建 |

> **设计考量**：修订不应打断用户正在执行的任务，但未开始的任务应立即替换为基于新版本的任务。

**保留任务的冲突再检测**：

修订后保留的 `in_progress` DailyTask 可能与新生成的 DailyTask 存在逻辑矛盾（如旧任务"Buy SPY" vs 新任务"Sell SPY"）。因此：

1. 新 DailyTask 生成后，将**保留的 in_progress DailyTask** 也纳入冲突检测范围（§5.3 规则）
2. 若检测到冲突 → emit `daily-task.conflict.detected`，前端标记冲突并提示用户处理
3. 用户可选择：手动取消 in_progress 任务、或忽略冲突继续执行

### 3.5 策略恢复的 Task 新鲜度检查

当策略从 `paused` 恢复为 `active` 时（通过 `strategy.status.changed` 事件），Task Module 执行以下逻辑：

```
strategy.status.changed (new_status = active, old_status = paused)
    │
    ├─ 1. 获取 per-strategy 并发锁（见 §11）
    │
    ├─ 2. 检查是否存在有效 Tactic/Task
    │     ├─ 无 → 触发 Tactic 全量重新生成（同首次激活）
    │     └─ 有 → 继续 Step 3
    │
    ├─ 3. Task 新鲜度检查：
    │     latest_task_created_at = MAX(Task.created_at)
    │     stale_threshold = 7 days（可配置）
    │     │
    │     ├─ (now - latest_task_created_at) > stale_threshold
    │     │   → Task 已过时，触发 Tactic/Task 重新生成
    │     │     （旧 Tactic/Task 标记 cancelled）
    │     │
    │     └─ (now - latest_task_created_at) ≤ stale_threshold
    │         → Task 仍有效，直接实例化当天 DailyTask
    │
    └─ 4. 实例化当天 DailyTask + 冲突检测
```

> **设计考量**：暂停超过 7 天的策略，其基于旧市场数据生成的 Task 可能已不适用（如价格大幅变动）。重新生成确保 Task 与当前市场状态匹配。

### 3.6 Token 预算预检

链式生成启动前，Task Module 向 AI Orchestration 查询用户剩余 Token 配额：

```
链式生成触发（首次激活 / 修订级联 / 恢复重生成）
    │
    ├─ 1. 预估本次链式消耗：
    │     estimated_tokens = tactic_generate_cost (3,500)
    │                      + task_generate_cost (2,500) × estimated_tactic_count (3)
    │                      = ~11,000 tokens
    │
    ├─ 2. 查询 AI Orchestration: getTokenUsage { user_id, date: today }
    │     remaining = daily_limit - daily_used
    │
    ├─ 3. 判断：
    │     ├─ remaining ≥ estimated_tokens → ✅ 继续
    │     ├─ remaining < estimated_tokens 但 remaining > tactic_generate_cost
    │     │   → ⚠️ 继续，但可能中途耗尽（附 warning 返回前端）
    │     └─ remaining < tactic_generate_cost
    │         → ❌ 拒绝启动，返回 E5804 + 预估消耗提示
    │
    └─ 4. 前端收到 warning 时显示：
         "今日 AI 额度剩余不足，部分任务可能无法生成。是否继续？"
```

---

## 4. Phase 3: Tasks Generation

### 4.1 流程步骤

```
Task Module (per Tactic)
    │
    ├─ 1. 读取 Tactic 详情
    │
    ├─ 2. 读取 MarketSnapshot + Position[] (当前持仓)
    │
    ├─ 3. 组装 AI context:
    │     {
    │       tactic: Tactic,
    │       market: MarketSnapshot,
    │       holdings: Position[],
    │       tactic_constraints: frequency, asset_focus
    │     }
    │
    ├─ 4. 调用 AI Orchestrator
    │     AIRequest { use_case: "task.generate" }
    │
    ├─ 5. 接收 AIResponse<TaskContent[]>
    │
    ├─ 6. 创建 Task[] (status = active)
    │     每个 Task 关联 tactic_id + ai_run_id
    │     emit: task.batch.generated
    │
    └─ 7. Task 就绪，等待 Daily 实例化
```

---

## 5. Phase 4: Daily Task Instantiation

### 5.1 触发条件

- 每日定时调度（工作日 AM）
- 用户手动触发 `generateDailyTasks { date }`

### 5.2 流程步骤

```
Scheduler / User
    │
    │ generateDailyTasks { user_id, date }
    ▼
Task Module
    │
    ├─ 1. 查找所有 active Tasks (across all active Strategies)
    │
    ├─ 2. 根据 Task.frequency 判断今日是否需要实例化
    │     daily  → 每天
    │     weekly → 每周 (配置哪天)
    │     monthly → 每月 (配置哪天)
    │     once → 仅一次
    │
    ├─ 3. 幂等检查：该 date 是否已有 DailyTask (避免重复)
    │
    ├─ 4. 创建 DailyTask[] (status = pending)
    │     每个 DailyTask 关联 task_id + scheduled_date
    │
    ├─ 5. 跨策略冲突检测
    │     │
    │     ├─ 检测同一资产的方向冲突（buy + sell）
    │     ├─ 检测重复任务（不同策略生成相同动作）
    │     ├─ 检测数量矛盾
    │     │
    │     ├─ 有冲突 → emit: daily-task.conflict.detected
    │     │            标记冲突任务，通知用户手动解决
    │     │
    │     └─ 无冲突 → 正常
    │
    ├─ 6. emit: daily-task.batch.created
    │
    └─ 7. 返回 DailyTask[] (TodayChecklist)
```

### 5.3 冲突检测规则

| 冲突类型       | 检测条件                                 | 处理方式                     |
| -------------- | ---------------------------------------- | ---------------------------- |
| 方向冲突       | 同一 symbol，一个 buy + 一个 sell        | 标记 conflict，用户选择      |
| 重复任务       | 同一 symbol + 同一 action_type           | 合并或标记重复               |
| 数量矛盾       | 同一 symbol，不同策略建议不同数量        | 标记 conflict，用户选择      |
| 预算超限       | 当日所有 buy 任务总额超过可用预算        | 标记 warning，不阻塞         |

> **范围说明**：冲突检测范围包括当天所有状态为 `pending` 和 `in_progress` 的 DailyTask（含修订后保留的 in_progress 任务）。`completed` / `skipped` / `cancelled` 的任务不参与检测。

### 5.4 激活后自动实例化当天 DailyTask

当策略首次激活或修订后重新生成 Task 时，如果当天是工作日，应**自动**触发当天的 DailyTask 实例化，而非等待次日 Scheduler：

```
Task/Tactic 生成完成
    │
    ├─ 检查：today 是否为工作日？
    │   ├─ 否 → 跳过，等待下一工作日 Scheduler
    │   └─ 是 → 继续
    │
    ├─ 调用 generateDailyTasks { user_id, date: today }
    │   （幂等：若已有当天 DailyTask 则跳过重复项）
    │
    ├─ 执行冲突检测（§5.3）
    │
    └─ emit: daily-task.batch.created
```

> **设计考量**：用户下午激活策略后，不应等到次日早晨才看到任务。自动实例化确保即时可见。

---

## 6. Phase 5: Task Execution

### 6.1 用户操作

```
User (via SmartDock / Task Tracker)
    │
    ├─ 查看 TodayChecklist (DailyTask[])
    │
    ├─ 操作选项：
    │   │
    │   ├─ updateDailyTaskStatus { status: "in_progress" }
    │   │   → 开始执行
    │   │
    │   ├─ updateDailyTaskStatus { status: "completed", completion_note }
    │   │   → 标记完成
    │   │   emit: daily-task.status.changed
    │   │
    │   ├─ updateDailyTaskStatus { status: "skipped" }
    │   │   → 跳过（记录原因）
    │   │   emit: daily-task.status.changed
    │   │
    │   └─ updateDailyTaskStatus { status: "deferred" }
    │       → 延后到下一工作日
    │       emit: daily-task.status.changed
    │       → 自动在下一工作日创建新 DailyTask
    │
    └─ 如任务涉及交易 →
        │
        ├─ Task Module 调用 Portfolio Module
        │   proposeExecution { symbol, quantity, ... }
        │   → 进入 CC-08: Execution Approval Flow
        │
        └─ 交易完成后
            logTaskExecution { daily_task_id, action_taken, outcome, order_result_id }
            → 关联 TaskExecutionLog ← OrderResult
```

### 6.2 Task Patch 操作（通过 Chat）

```
User (via Chat): "帮我把今天的 SPY 任务改成买 10 股"
    │
    ▼
Chat → Task Module: patchDailyPlan { operations: [
  { op: "update", daily_task_id: "xxx", fields: { quantity: 10 } }
] }
    │
    ▼
Task Module: 执行 patch
    │
    ├─ 对修改涉及 symbol / action_type / quantity 的任务：
    │   重新执行冲突检测（§5.3 规则）
    │   有新冲突 → emit: daily-task.conflict.detected
    │
    ├─ emit: daily-task.status.changed (per modified task)
    └─ return: updated DailyTask[] (含新冲突标记)
```

---

## 7. Phase 6: Reporting Integration

### 7.1 数据流

```
Reporting Module (定时或用户触发)
    │
    ├─ 从 Task Module 读取：
    │   getTaskCompletionStats { user_id, period }
    │   → { total_tasks, completed, skipped, deferred, completion_rate }
    │
    ├─ 从 Task Module 读取：
    │   getExecutionLogs { daily_task_ids }
    │   → TaskExecutionLog[] (含偏差记录)
    │
    ├─ 从 Strategy Module 读取：
    │   getStrategyVersion { strategy_version_id }
    │   → StrategyVersion (当前和历史)
    │
    └─ 聚合为 Report 输入 → 进入 CC-07: Report Generation Flow
```

---

## 8. 状态转换全景图

```
UserGoal.status:
    active ──abandon──> abandoned
    active ──complete──> achieved

Strategy.status:
    draft ──activate──> active ──pause──> paused ──activate──> active
               │                    │
               └──archive──> archived
                              ▲
               paused ────────┘

StrategyVersion:
    immutable (无状态转换，新版本 = 新记录)

Tactic.status:
    active ──pause──> paused ──resume──> active
      │                  │
      └──complete──> completed
      │                  │
      └──cancel──> cancelled

Task.status:
    pending ──activate──> active ──complete──> completed
                            │
                            ├──skip──> skipped
                            └──cancel──> cancelled

DailyTask.status:
    pending ──start──> in_progress ──complete──> completed
                          │
                          ├──skip──> skipped
                          └──defer──> deferred (→ 创建新 DailyTask)
```

---

## 9. 事件传播链

```
goal.created
    └──> (用户继续设置)

strategy.version.created
    ├──> Task Module: 若 Strategy.status == active → 触发 Tactic/Task 级联重新生成（§3.4）
    └──> Reporting Module: 记录策略变更

strategy.status.changed (new_status = active)
    └──> Task Module: 触发 generateTactics（首次激活）

tactic.batch.generated
    └──> Task Module: 可触发 generateTasks

task.batch.generated
    └──> (等待 daily 实例化)

daily-task.batch.created
    └──> Web App: 刷新 SmartDock / Dashboard

daily-task.status.changed
    └──> Web App: 刷新 SmartDock

daily-task.conflict.detected
    └──> Web App: 显示冲突提示，用户手动解决

execution.order.failed (from Connector Hub M-09)
    └──> Task Module: 将关联的 in_progress DailyTask → skipped (reason: execution_failed)

execution.intent.expired (from Portfolio M-05)
    └──> Task Module: 将关联的 in_progress DailyTask → skipped (reason: intent_expired)

goal.status.changed (new_status = achieved)
    └──> Web App: 提示用户"目标已达成，是否归档关联策略？"
```

---

## 10. 异常处理

| 异常场景                           | 处理策略                               |
| ---------------------------------- | -------------------------------------- |
| AI 策略生成失败                    | 重试 → 用户手动描述 → 模板策略 fallback |
| AI Tactic 生成失败                 | 重试 → 基于规则生成 fallback tactics（见 §10.1 FallbackTactic schema）。若 fallback 也失败，emit `tactic.generation.failed`，Strategy 保持 active；Task Module 通过 `TacticGenerationStatus` read model 记录失败状态（见 M-04 §5），前端通过 `getTacticGenerationStatus` 查询并显示"任务生成失败，请重试"按钮 + `retryTaskGeneration` 命令 |
| AI Task 生成失败                   | 重试 → 基于 tactic 规则生成 fallback（见 §10.2 FallbackTask schema）。Tactic 保持 active，该 Tactic 下无 Task，前端提示重试 |
| 冲突无法自动解决                   | 标记冲突，返回用户，所有冲突任务暂停   |
| DailyTask 重复生成                 | 幂等检查，跳过已存在的 date+task 组合  |
| 策略暂停时的 DailyTask             | 暂停策略下的 Task 不再实例化为 DailyTask；当天 pending DailyTask 标记为 cancelled |
| 策略恢复（paused → active）         | 检查是否存在有效 Tactic/Task：有 → 重新实例化当天 DailyTask；无 → 触发 Tactic 重新生成 |
| 策略归档                           | 归档策略；关联 Tactic 标记 cancelled；关联 Task 标记 cancelled；当天 pending/deferred DailyTask 标记 cancelled；已完成/进行中 DailyTask 保留 |
| 用户删除策略                       | 同"策略归档"处理（v3 不支持物理删除）  |
| 交易执行失败                       | M-04 消费 `execution.order.failed` 事件：将关联的 in_progress DailyTask 标记为 `skipped`（附原因 `execution_failed`），记录 TaskExecutionLog |
| ExecutionIntent 过期               | M-04 消费 `execution.intent.expired` 事件：将关联的 in_progress DailyTask 标记为 `skipped`（附原因 `intent_expired`），记录 TaskExecutionLog |
| 级联重生成中用户查看 TodayChecklist | Task Module 在级联重生成期间设置 strategy 级别的 `regenerating = true` 标记；前端检测到该标记时显示"正在重新生成任务…"过渡态；重生成完成后清除标记 |
| Token 预算不足启动链式生成          | 链式生成前预检 Token 配额（见 §3.6）；不足时返回 E5804 + 预估消耗提示 |

### 10.1 FallbackTactic Schema

当 AI Tactic 生成失败（E5010）且重试耗尽时，Task Module 使用规则引擎生成 fallback tactics：

```typescript
interface FallbackTacticRule {
  /**
   * 规则匹配条件：基于 StrategyVersion 的投资特征
   */
  match: {
    risk_tolerance: 'conservative' | 'moderate' | 'aggressive';
    investment_horizon: 'short' | 'medium' | 'long';
    asset_class?: string;       // 可选：特定资产类别
  };

  /**
   * 规则生成的 Tactic 模板
   */
  tactics: FallbackTacticTemplate[];
}

interface FallbackTacticTemplate {
  title: string;                // 固定标题（非 AI 生成）
  description: string;          // 固定描述
  priority: 'high' | 'medium' | 'low';
  frequency: 'daily' | 'weekly' | 'monthly';
  action_type: 'monitor' | 'accumulate' | 'rebalance' | 'review';
  asset_focus: string[];        // 基于 strategy 的 asset allocation 提取
}
```

**内置规则集**（v3 初始）：

| risk_tolerance | horizon | 生成的 Tactic 模板 |
|---------------|---------|-------------------|
| conservative | any | 1× "Portfolio Review"(weekly, review) + 1× "Market Monitoring"(daily, monitor) |
| moderate | short/medium | 1× "Core Position Building"(weekly, accumulate) + 1× "Market Monitoring"(daily, monitor) + 1× "Monthly Rebalance"(monthly, rebalance) |
| moderate | long | 1× "DCA Accumulation"(weekly, accumulate) + 1× "Quarterly Review"(monthly, review) |
| aggressive | any | 1× "Active Trading"(daily, accumulate) + 1× "Market Monitoring"(daily, monitor) + 1× "Weekly Rebalance"(weekly, rebalance) |

**约束**：
- Fallback tactic 标记 `source: 'rule_fallback'`（区别于 `source: 'ai_generated'`）
- 前端显示 fallback 标记："此任务由规则引擎生成，建议重新使用 AI 生成"
- 用户可随时调用 `retryTaskGeneration` 用 AI 重新生成

### 10.2 FallbackTask Schema

当 AI Task 生成失败（E5011）且重试耗尽时，基于 Tactic 属性生成 fallback tasks：

```typescript
interface FallbackTaskRule {
  /**
   * 规则匹配条件：基于 Tactic 的 action_type
   */
  match: {
    action_type: 'monitor' | 'accumulate' | 'rebalance' | 'review';
  };

  /**
   * 规则生成的 Task 模板
   */
  tasks: FallbackTaskTemplate[];
}

interface FallbackTaskTemplate {
  title_template: string;       // 支持 {asset} 占位符
  description_template: string;
  action_type: string;          // 具体动作类型
  requires_execution: boolean;  // 是否涉及交易执行
}
```

**内置规则集**（v3 初始）：

| Tactic action_type | 生成的 Task 模板 |
|-------------------|-----------------|
| monitor | "Check {asset} price & trend"（不涉及交易） |
| accumulate | "Buy {asset} — review position size"（涉及交易审批） |
| rebalance | "Review {asset} allocation vs target"（可能涉及交易） |
| review | "Review portfolio performance & strategy alignment"（不涉及交易） |

**约束**：
- `{asset}` 占位符从 Tactic.asset_focus 列表展开（每个 asset 生成一个 Task）
- Fallback task 标记 `source: 'rule_fallback'`
- `requires_execution: true` 的 Task 在 DailyTask 阶段仍走正常的 CC-08 审批流程

---

## 11. 并发控制

### 11.1 Per-Strategy 并发锁

以下操作需要获取 per-strategy 粒度的分布式锁，防止竞态条件：

```
需要加锁的操作：
    ├─ activateStrategy → Tactic/Task 生成 → DailyTask 实例化
    ├─ reviseStrategy (active) → 级联取消 + 重生成
    ├─ pauseStrategy → DailyTask 清理
    ├─ archiveStrategy → 级联清理
    └─ generateDailyTasks（Scheduler 对特定策略的 Task 实例化）

锁机制：
    ├─ 锁粒度：strategy_id
    ├─ 锁类型：互斥锁（同一策略的上述操作串行执行）
    ├─ 锁超时：90s（与链式生成 SLA 对齐）
    ├─ 获取失败：返回 409 "策略正在处理中，请稍后重试"
    └─ 实现：PostgreSQL Advisory Lock 或 Redis SETNX
```

### 11.2 Scheduler 与用户操作冲突处理

```
Scheduler 每日 AM 触发 generateDailyTasks
    │
    ├─ 遍历所有 active Strategy
    │   per strategy:
    │     ├─ 尝试获取 per-strategy 锁
    │     │   ├─ 获取成功 → 正常实例化 DailyTask
    │     │   └─ 获取失败（用户正在修订）→ 跳过此策略
    │     │       Scheduler 标记该策略为 "pending_daily_generation"
    │     │       修订完成后的自动实例化（§5.4）会覆盖此需求
    │     │
    │     └─ 释放锁
    │
    └─ 完成
```

> **设计考量**：Scheduler 对获取锁失败采取"跳过"策略而非"等待"，避免阻塞其他策略的实例化。修订流程的 §5.4 自动实例化会补偿被跳过的策略。
