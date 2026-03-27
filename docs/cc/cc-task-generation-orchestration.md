# CC-22: Task Generation Orchestration

> **关联文档**: [CC-03 Event Taxonomy](cc-event-taxonomy.md) · [CC-06 Strategy→Task Flow](cc-strategy-task-flow.md) · [M-04 Task](../modules/module-tactic-task.md) · [M-08 AI](../modules/module-ai-orchestration.md)

## 1. Purpose

定义 `strategy.activated` 事件触发后，多个订阅者如何协调任务生成，防止重复任务和竞态条件。

## 2. Event Subscriber Registry

当 `strategy.activated` 事件发布时，以下订阅者并行执行：

| # | Subscriber | File | 逻辑 | 优先级 |
|---|-----------|------|------|--------|
| 1 | Task Subscriber | `events/task-subscribers.ts` | 基于规则引擎的确定性任务生成 | Primary |
| 2 | AI Subscriber | `events/ai-subscribers.ts` | AI 生成战术 + 任务（补充规则引擎不足） | Fallback |
| 3 | Sensing Subscriber | `events/sensing-subscribers.ts` | 上下文感知的市场驱动任务（可选） | Optional |

## 3. Deduplication Strategy

任务唯一键 = `{ strategy_id, tactic_id, scheduled_date, action_type, target_asset }`

生成前检查：如果已存在相同唯一键且状态为 `pending` 或 `active` 的任务，跳过创建。

## 4. Version Change Flow

当 `strategy.version.created` 事件发布时：

1. Task Subscriber 取消旧版本关联的 pending 任务
2. 基于新旧版本 diff 决定是否重新生成
3. 仅为变更的 tactic 重新生成任务

## 5. Idempotency

- 每次 `strategy.activated` 带有 `trace_id`
- 任务生成结果记录在 `task_generation_runs` 表
- 同一 `trace_id` 不会重复生成
