import type { DomainEvent, IEventBus } from './types.js';
import type { EventRepository } from '../repositories/event.repository.js';

/**
 * PersistingEventBus wraps an inner IEventBus (typically InProcessEventBus).
 * On publish: persist to DB first, then dispatch to in-memory handlers.
 * Graceful fallback: if DB insert fails, still dispatches (logs error).
 */
export class PersistingEventBus implements IEventBus {
  constructor(
    private eventRepo: EventRepository,
    private inner: IEventBus,
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    const now = new Date().toISOString();
    const occurredAt = event.occurred_at ?? event.created_at;

    // Step 1: Persist event (best-effort — never blocks dispatch)
    try {
      await this.eventRepo.insertEvent({
        id: event.event_id,
        eventType: event.event_type,
        traceId: event.trace_id,
        actorId: event.actor_id,
        actorType: event.actor_type,
        sourceModule: event.source_module,
        payload: event.payload as Record<string, unknown>,
        schemaVersion: event.schema_version,
        occurredAt,
        recordedAt: now,
      });
    } catch (err) {
      console.error(
        `[PersistingEventBus] Failed to persist event "${event.event_type}":`,
        err instanceof Error ? err.message : err,
      );
    }

    // Step 2: Dispatch to in-memory handlers
    await this.inner.publish(event);

    // Step 3: Mark as processed (best-effort)
    try {
      await this.eventRepo.markProcessed(event.event_id);
    } catch {
      // Non-critical — event was already dispatched
    }
  }

  subscribe(
    eventType: string,
    handler: (event: DomainEvent) => Promise<void>,
  ): void {
    this.inner.subscribe(eventType, handler);
  }

  unsubscribe(
    eventType: string,
    handler: (event: DomainEvent) => Promise<void>,
  ): void {
    this.inner.unsubscribe(eventType, handler);
  }
}
