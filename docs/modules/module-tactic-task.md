# Module: Tactic & Task (M-04)

> **关联文档**: [Charter §12.4](../project/PROJECT_CHARTER_v3.md) · [GLOSSARY](../GLOSSARY.md) · [SSOT Matrix](../project/SSOT_MATRIX.md) · [CC-05 AI Orchestration Flow](../cc/cc-ai-orchestration-flow.md) · [CC-06 Strategy-Task Flow](../cc/cc-strategy-task-flow.md) · [CC-07 Report Generation](../cc/cc-report-generation-flow.md) · [M-02 Identity](module-identity-access.md) · [M-03 Strategy](module-strategy.md) · [M-05 Portfolio](module-portfolio-execution.md) · [M-06 Market](module-market-intelligence.md) · [M-08 AI Orchestration](module-ai-orchestration.md)

## 1. Purpose

将策略拆分为可操作的战术和具体任务，管理任务的日程实例化、执行跟踪与冲突检测。

## 2. Responsibilities

- 调用 AI Orchestrator 从 StrategyVersion 生成 Tactic 集合
- 调用 AI Orchestrator 从 Tactic 生成 Task 集合
- 将 Task 实例化为 DailyTask（基于频率、日期）
- **纯函数任务生成器** (`task-generator.ts`): 频率驱动 (daily/weekly/monthly/quarterly/once)，零 I/O，可测试
- **任务生成编排器** (`task-generation-orchestrator.ts`): 获取活跃策略 → 调用生成器 → 批量插入 → 发布 `task.generated` 事件
- **事件级联**: strategy.activated → 触发任务生成; strategy.archived/paused → 取消所有 pending 任务; tactic.deleted → 取消相关任务
- DailyTask 状态管理（pending → in_progress → completed / skipped / deferred）
- 多策略 DailyTask 冲突检测（方向冲突、重复、数量矛盾）
- TaskExecutionLog 记录（执行结果、偏差）
- 通过 Chat 接口支持 task patch 操作（添加、移除、修改、标记完成）
- 为 Reporting Module 提供任务完成率与偏差数据
- 支持用户自定义任务创建 (POST /daily, origin="user-manual")

## 3. Non-Responsibilities

- **不**负责策略的创建与版本管理（由 Strategy Module 负责）
- **不**负责实际交易执行（由 Portfolio & Execution Module 负责）
- **不**负责市场数据（从 Market Intelligence 读取）
- **不**直接调用 LLM SDK（通过 AI Orchestrator）
- **不**负责 DailyTask 的 UI 展示（由 Web Experience 消费）

## 4. Owned Canonical Objects

| Entity             | 描述                           | Schema                              |
| ------------------ | ------------------------------ | ----------------------------------- |
| Tactic             | 策略的可操作子计划             | domain/tactic.schema.json           |
| Task               | 战术的具体执行项               | domain/task.schema.json             |
| DailyTask          | Task 实例化到某天的可执行项    | domain/daily-task.schema.json       |
| TaskExecutionLog   | 每日任务的执行结果记录         | domain/task-execution-log.schema.json |
| TaskDeviation      | 任务执行偏差记录（从 ExecutionLog 投影） | domain/task-deviation.schema.json |

> **TaskDeviation 结构**（供 Reporting Module 消费，见 CC-07 §3.2）：
>
> ```typescript
> interface TaskDeviation {
>   daily_task_id: string;
>   task_name: string;
>   scheduled_date: string;       // ISO date
>   deviation_type: 'skipped' | 'deferred' | 'partial' | 'over_executed' | 'timing';
>   expected_action: string;      // 预期操作描述
>   actual_action?: string;       // 实际操作描述（skipped 时为 null）
>   reason?: string;              // 偏差原因
>   impact_assessment?: string;   // 影响评估（AI 报告用）
> }
> ```
>
> **派生逻辑**：`TaskDeviation` 从 `DailyTask`（status ≠ completed）和 `TaskExecutionLog`（outcome 标记偏差）投影生成。`skipped` = DailyTask.status=skipped；`deferred` = DailyTask.status=deferred；`partial/over_executed/timing` = ExecutionLog.outcome 中记录的偏差类型。

## 5. Read Models / Projections

| Projection            | 数据来源                             | 消费方               |
| --------------------- | ------------------------------------ | -------------------- |
| TodayChecklist        | DailyTask (scheduled_date = today)   | Web App (SmartDock, Dashboard) |
| WeeklyTaskSummary     | DailyTask + TaskExecutionLog         | Reporting Module     |
| TaskCompletionRate    | DailyTask (completed / total)        | Dashboard, Reporting |
| ConflictReport        | DailyTask 跨策略冲突分析             | Web App              |
| TacticGenerationStatus | Tactic (per strategy) + Task 存在性检查 | Web App（重试 UI）  |
| StrategyRegenerating  | per-strategy 级联重生成进行中标记    | Web App（过渡态 UI） |

## 6. Public Contracts

### 6.1 Commands (写操作)

| Command                | Input Schema                            | Output Schema         | 前置条件                       |
| ---------------------- | --------------------------------------- | --------------------- | ------------------------------ |
| generateTactics        | { strategy_version_id }                 | Tactic[]              | StrategyVersion 存在           |
| generateTasks          | { tactic_id }                           | Task[]                | Tactic 存在且 status = active  |
| generateDailyTasks     | { date, user_id }                       | DailyTask[]           | 有 active tasks                |
| updateDailyTaskStatus  | { daily_task_id, status, completion_note? } | DailyTask         | DailyTask 属于当前用户         |
| logTaskExecution       | { daily_task_id, action_taken, outcome, ... } | TaskExecutionLog | DailyTask 属于当前用户         |
| patchDailyPlan         | { operations: PatchOp[] }               | DailyTask[]           | 已认证                         |
| updateTacticStatus     | { tactic_id, status }                   | Tactic                | Tactic 属于当前用户            |
| updateTaskStatus       | { task_id, status }                     | Task                  | Task 属于当前用户              |
| retryTaskGeneration    | { tactic_id }                           | Task[]                | Tactic status=active 且无 active Task |
| resolveConflict        | { daily_task_id, resolution: "skip" \| "keep" \| "merge", merge_target_id? } | DailyTask | DailyTask 有 conflict 标记 |

### 6.2 Queries (读操作)

| Query                  | Input                    | Output Schema              | 缓存策略   |
| ---------------------- | ------------------------ | -------------------------- | ---------- |
| getTacticsForStrategy  | { strategy_version_id }  | Tactic[]                   | 短 TTL     |
| getTasksForTactic      | { tactic_id }            | Task[]                     | 短 TTL     |
| getDailyTasks          | { user_id, date }        | DailyTask[]                | 无缓存     |
| getDailyTasksRange     | { user_id, start, end }  | DailyTask[]                | 短 TTL     |
| getConflicts           | { user_id, date }        | Conflict[]                 | 无缓存     |
| getTaskCompletionStats | { user_id, period }      | CompletionStats            | 短 TTL     |
| getExecutionLogs       | { daily_task_ids: string[] } | TaskExecutionLog[]     | 长 TTL     |
| getTacticGenerationStatus | { strategy_id }           | TacticStatus[]         | 无缓存     |
| isStrategyRegenerating | { strategy_id }              | { regenerating: boolean } | 无缓存  |
| getTaskDeviations      | { user_id, period_start, period_end } | TaskDeviation[]     | 短 TTL  |

### 6.3 Events (发出的事件)

| Event                      | Payload Schema                             | 触发条件             |
| -------------------------- | ------------------------------------------ | -------------------- |
| tactic.batch.generated     | { strategy_version_id, tactic_ids, count } | AI 生成 Tactic 完成  |
| tactic.status.changed      | { tactic_id, old_status, new_status, strategy_id } | 战术状态变更 |
| task.batch.generated       | { tactic_id, task_ids, count }             | AI 生成 Task 完成    |
| daily-task.batch.created   | { user_id, date, count }                   | 每日任务实例化完成   |
| task.status.changed        | { task_id, old_status, new_status }        | 任务状态变更         |
| daily-task.status.changed  | { daily_task_id, old_status, new_status }  | 每日任务状态变更     |
| daily-task.conflict.detected | { user_id, date, conflicts }             | 检测到冲突           |
| daily-task.conflict.resolved | { daily_task_id, resolution, resolved_by } | 用户解决冲突       |
| tactic.generation.failed     | { strategy_id, error_code, fallback_used } | Tactic 生成完全失败 |

## 7. Inbound Dependencies

| 依赖模块            | 依赖内容                         | 通信方式       |
| ------------------- | -------------------------------- | -------------- |
| Identity & Access   | UserContext                      | 请求 middleware |
| Strategy            | StrategyVersion（生成 Tactic 时）| 同步查询       |
| Market Intelligence | MarketSnapshot（生成 Task 时）   | 同步查询       |
| Portfolio           | Position（生成 Task 时，判断当前持仓）| 同步查询   |
| Portfolio           | `execution.intent.expired` 事件（DailyTask 自动 skip） | 事件消费 |
| Connector Hub       | `execution.order.failed` 事件（DailyTask 自动 skip）  | 事件消费 |
| AI Orchestration    | Tactic/Task 生成 AI 能力         | 同步调用       |
| AI Orchestration    | Token 配额查询（链式生成预检）   | 同步查询       |

## 8. Outbound Dependencies

| 目标模块           | 提供内容                           | 通信方式       |
| ------------------ | ---------------------------------- | -------------- |
| Reporting          | 任务完成率、偏差数据               | 同步查询       |
| Portfolio          | proposeExecution（交易类任务触发审批流，见 CC-08）+ TaskExecutionLog.order_result_id 关联 | 同步调用 + 事件关联 |
| Connector Hub      | 任务提醒通知（email/push）         | 同步调用       |
| Audit & Ops        | AuditEvent                         | 事件写入       |

## 9. State Machine

### Tactic.status

```
    active ──> paused ──> active
       │          │
       └──> completed
       │          │
       └──> cancelled
              ▲
              │
    paused ───┘
```

### Task.status

```
    pending ──> active ──> completed
                  │
                  ├──> skipped
                  │
                  └──> cancelled
```

> **初始状态**：AI 生成的 Task 直接创建为 `active`（立即可实例化为 DailyTask）。用户手动创建的 Task 可为 `pending`，需调用 `updateTaskStatus` 激活。

### DailyTask.status

```
    pending ──> in_progress ──> completed
                    │
                    ├──> skipped
                    │
                    └──> deferred (移到下一工作日)
```

**Defer 规则**：
- 最大连续 defer 次数：**3 次**
- 超过 3 次自动标记为 `skipped`（附自动原因 `auto_skipped_max_defer`）
- 新 DailyTask 通过 `defer_source_id` 关联原始 DailyTask，形成追溯链
- Deferred DailyTask 移至下一工作日（跳过周末和节假日）
- **策略修订与 defer 链**：若策略修订导致 deferred DailyTask 被 cancelled，新策略生成的等效 Task 的 DailyTask defer 计数从 0 开始（视为全新任务）。这是设计意图——修订后的任务基于新策略版本，与旧 defer 链无关联

## 10. Error Modes

| 错误场景                         | 错误码   | 处理策略                           |
| -------------------------------- | -------- | ---------------------------------- |
| StrategyVersion 不存在           | E3010    | 返回 404                           |
| AI Tactic 生成失败               | E5010    | 重试 → 基于模板规则生成 fallback   |
| AI Task 生成失败                 | E5011    | 重试 → 基于 Tactic 规则生成 fallback |
| 冲突无法自动解决                 | E3011    | 返回冲突列表，用户手动解决         |
| DailyTask 状态转换非法           | E3012    | 返回 409 + 合法状态列表            |
| Patch 操作目标不存在             | E3013    | 跳过该操作，返回 partial result    |

## 11. Quality Constraints

- **性能**：DailyTask 查询 < 100ms p95；AI 生成 < 15s
- **冲突检测**：同一天内跨策略的 DailyTask 必须自动检测方向冲突（同一资产的 buy + sell）
- **幂等性**：generateDailyTasks 对同一天重复调用不产生重复任务
- **可追溯**：每个 Tactic/Task 关联 ai_run_id
- **可测试性**：
  - 单元测试：冲突检测算法（同一天、同一资产、相反方向的 DailyTask 对检测）
  - 幂等性测试：重复调用 generateDailyTasks 验证不产生重复任务
  - 集成测试：Strategy → Tactic → Task → DailyTask 完整生成链路
  - AI 测试：Tactic/Task 生成使用 mock AI adapter，验证 output schema + 任务合理性
  - Fixture：`packages/testing/fixtures/tasks.ts` 提供各状态的 DailyTask + 冲突场景数据

## 12. 安全加固规范

### 12.1 任务执行 Actor 验证

`logTaskExecution` 和 `updateDailyTaskStatus` 命令涉及任务状态变更，需严格验证操作者身份：

| 校验层 | 规则 | 错误码 |
|--------|------|--------|
| 所有权 | `DailyTask.user_id === actor_id` | E1010 |
| 策略关联 | DailyTask 所属 Strategy.user_id === actor_id（防止通过 daily_task_id 猜测访问他人任务） | E1010 |
| Actor 来源 | Chat AI 触发的 task patch 操作，actor_id 取自 JWT（不取自 ChatContext） | — |

```typescript
// apps/api/modules/task/verify-task-ownership.ts
async function verifyTaskOwnership(dailyTaskId: string, actorId: string): Promise<DailyTask> {
  const dailyTask = await getDailyTask(dailyTaskId);
  if (!dailyTask) {
    throw new AppError({ code: 'E3013', message: 'DailyTask not found' });
  }
  if (dailyTask.user_id !== actorId) {
    throw new AppError({ code: 'E1010', message: 'DailyTask does not belong to current user' });
  }
  return dailyTask;
}
```

**proposeExecution 关联验证**：当 DailyTask 类型为交易类且触发 `proposeExecution`（CC-08 流程）时，`ExecutionIntent.user_id` 必须从 JWT actor_id 取值，**不得**从 DailyTask 字段中取值（防止 DailyTask 数据被篡改后冒充其他用户提出交易意图）。

### 12.2 Strategy 依赖契约（MOD-001, MOD-007）

Task Module 通过 [M-03 §12.1 StrategyTaskContract](module-strategy.md) 消费 Strategy 数据，**不直接查询** Strategy 表。

**策略修订响应规则**：当收到 `strategy.version.created` 事件时，根据事件 payload 中的策略声明字段决定行为：

| 事件字段 | 值 | Task Module 行为 |
|----------|-----|-----------------|
| `task_regeneration` | `required` | 取消当日 pending DailyTask → 触发 Tactic/Task 重新生成 |
| `task_regeneration` | `optional` | 不重新生成，保持现有 Task |
| `defer_policy` | `reset` | 重置 defer chain 计数器 |
| `defer_policy` | `preserve` | 保留已有 defer 记录 |

### 12.3 AI 操作与用户操作边界（MOD-018）

| 操作来源 | 允许的操作 | 是否需要确认 |
|----------|-----------|-------------|
| 用户直接操作（Web UI） | 全部 DailyTask 操作（complete/skip/defer/execute） | 否（直接执行） |
| Chat AI 建议 | `task_modify` action → 前端展示 ActionCard | **是**（用户必须点击确认） |
| Chat AI 建议 | `trade_propose` action → 前端展示 ActionCard | **是**（用户确认后调用 proposeExecution） |

**规则**：Chat AI **不可**直接调用 `updateDailyTaskStatus` 或 `logTaskExecution`。所有 Chat 发起的任务变更必须通过 ActionCard 确认机制（CC-13 §12），确保用户明确授权。

---

## 13. Open Questions

- [x] DailyTask deferred 是否自动移到下一工作日？— **已决定**：是，移至下一工作日（跳过周末/节假日），最多连续 defer 3 次后自动 skip。见 §9 Defer 规则
- [x] 用户手动添加的 Task（非 AI 生成）如何标记？— **已决定**：`ai_run_id = null`，`origin = "manual"`
- [x] Task 优先级是否继承 Tactic 优先级？— **已决定**：继承，可覆盖
- [ ] 冲突检测是否需要考虑跨 Portfolio 的持仓？— 建议初期只检测同一 Portfolio
- [x] Tactic 生成失败后的标记归属？— **已决定**：由 M-04 通过 `TacticGenerationStatus` read model 管理（而非在 M-03 Strategy 上加字段）。M-04 记录每个 strategy_id 的 Tactic 生成状态，前端通过 `getTacticGenerationStatus` 查询。避免跨 bounded context 写数据
