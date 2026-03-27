# CC-24: Notification Event Bridge

> **关联文档**: [M-14 Notification](../modules/module-notification.md) · [CC-03 Event Taxonomy](cc-event-taxonomy.md)

## 1. Purpose

定义 Notification 模块作为全局事件消费者的行为，将后端域事件转化为面向用户的实时通知。

## 2. Architecture

```
Any Module
    ↓ safePublish(eventBus, event)
EventBus
    ↓ (all events)
Notification Event Bridge
    ↓ filter by user_id
NotificationRepository.create()
    ↓
SSE Stream → Web Frontend
```

## 3. Event-to-Notification Mapping

| Domain Event | Notification Type | Title Template | 目标用户 |
|-------------|-------------------|----------------|----------|
| `strategy.activated` | success | "Strategy activated: {name}" | event.actor_id |
| `strategy.paused` | info | "Strategy paused: {name}" | event.actor_id |
| `task.generated` | info | "{count} new tasks generated" | payload.user_id |
| `task.completed` | success | "Task completed: {title}" | payload.user_id |
| `execution.proposed` | action | "New trade proposal: {symbol}" | payload.user_id |
| `execution.approved` | success | "Trade approved: {symbol}" | payload.user_id |
| `report.generated` | info | "Report ready: {type}" | payload.user_id |

## 4. SSE Payload Schema

```typescript
{
  event_type: string;
  notification_id: string;
  title: string;
  description: string;
  type: 'info' | 'success' | 'warning' | 'error' | 'action';
  unread_count: number;
  created_at: string;
}
```

## 5. Rate Limiting

- 同一用户同一事件类型：5 分钟内最多 1 条（防刷）
- SSE 推送频率：最快 1s 间隔（防客户端洪泛）

## 6. Non-Notification Events

以下事件不生成用户通知（仅审计）：
- `audit.api_request`
- `market.regime.changed`（市场模块内部）
- `connector.*`（后台操作）

## 7. Code Location

| Component | Path |
|-----------|------|
| Notification routes | `apps/api/src/modules/notification/routes.ts` |
| Event subscription | `apps/api/src/modules/notification/routes.ts` (SSE endpoint) |
| Repository | `NotificationRepository` |
