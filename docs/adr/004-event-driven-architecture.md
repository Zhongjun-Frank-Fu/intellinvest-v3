# ADR-004: Event-Driven Architecture with Pluggable Bus

- **Status**: Accepted
- **Date**: 2025-02-01
- **Authors**: Core Team
- **Deciders**: Core Team

## Context

IntelliInvest v3 has several cross-cutting concerns that should not create tight coupling between modules:

- When a strategy is created, AI subscribers may enrich it asynchronously
- When a task is completed, notification and sensing modules react
- When market data updates, portfolio snapshots may need recalculation
- Audit events must be recorded for all mutations without cluttering business logic

A direct function-call approach would create circular dependencies between modules and make testing difficult.

## Decision Drivers

- **Loose coupling**: Modules should not import each other directly
- **Testability**: Event handlers should be testable in isolation
- **Extensibility**: Adding new subscribers should not require modifying publishers
- **Production path**: Must support future transition to distributed messaging (Kafka) without rewriting publishers

## Considered Options

1. **In-process event bus** — Simple pub/sub within a single Node.js process
2. **Redis Pub/Sub** — Cross-process event distribution via Redis
3. **Kafka** — Full distributed event streaming platform
4. **Direct function calls with DI** — No event bus; services call each other via interfaces

## Decision

Implement a **layered event bus architecture** with pluggable backends:

### Layer A: Interface

```typescript
// packages/domain/src/events/types.ts
interface IEventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe(eventType: string, handler: Handler): void;
  unsubscribe(eventType: string, handler: Handler): void;
}
```

### Layer B: Implementations

| Implementation | Backend | Use Case |
|---------------|---------|----------|
| `InProcessEventBus` | `Map<string, Set<Handler>>` | Development, testing |
| `PersistingEventBus` | Wraps any bus + writes to `events` table | Default (audit trail) |
| Redis Bus (planned) | Redis Pub/Sub | Multi-instance deployment |

### Layer C: Selection

`EVENT_BUS_IMPL` environment variable controls which implementation is used. Factory in `container.ts` wires the chosen bus.

### Current Wiring (container.ts)

```typescript
const inProcessBus = new InProcessEventBus();
const eventBus = new PersistingEventBus(eventRepo, inProcessBus);
```

### Subscriber Registration

```typescript
// apps/api/src/server.ts
registerAiSubscribers(container);
registerTaskSubscribers(container);
registerStrategySubscribers(container);
registerSensingSubscribers(container);
registerNotificationSubscribers(container);
```

### Publishing Convention

All event publishing must use `safePublish()`:

```typescript
// Never: try { await eventBus.publish(event) } catch {}
// Always:
safePublish(eventBus, event, request.log);
```

`safePublish` ensures failures are logged with context, never silently swallowed.

## Consequences

### Positive

- **Module isolation**: Strategy module publishes `StrategyCreated`; AI, notification, and sensing modules subscribe independently
- **Audit trail**: `PersistingEventBus` writes every event to DB — complete history for compliance
- **Test simplicity**: Tests use real `InProcessEventBus` — no mocking needed
- **Future-proof**: `IEventBus` interface allows drop-in replacement with Redis/Kafka

### Negative

- **In-process limitation**: Events don't cross process boundaries — multi-instance deployment loses events
- **No guaranteed delivery**: `Promise.allSettled` in `InProcessEventBus` means handler failures are logged but events are not retried
- **Ordering not guaranteed**: Concurrent handlers may complete in any order

### Risks

- **Multi-instance event loss** — Mitigation (planned, T-003): Implement `RedisEventBus` using Redis Pub/Sub for cross-process distribution
- **Handler failure silent loss** — Mitigation: `safePublish` logs failures; `PersistingEventBus` ensures events are at least persisted to DB
- **Event schema drift** — Mitigation: Event types defined in `packages/domain/src/events/event-types.ts` with TypeScript interfaces

## Related

- Implementation: `packages/domain/src/events/`
- Bus factory: `apps/api/src/container.ts:103-105`
- Subscribers: `apps/api/src/events/*.ts`
- Safe publishing: `apps/api/src/utils/events.ts`
- Streaming pipeline: `packages/streaming/` (Kafka-ready StreamBus for market data)
- Planned changes: T-003 (Redis EventBus)
