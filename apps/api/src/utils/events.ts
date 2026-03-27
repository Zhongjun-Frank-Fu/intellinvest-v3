import type { IEventBus, DomainEvent } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';

/**
 * Publish a domain event with non-fatal error logging.
 * Event failures never break the request, but are logged for observability.
 */
export async function safePublish(
  eventBus: IEventBus,
  event: DomainEvent,
  log?: FastifyBaseLogger,
): Promise<void> {
  try {
    await eventBus.publish(event);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (log) {
      log.warn({ event_type: event.event_type, error: msg }, 'Event publish failed');
    } else {
      console.warn(`[events] Failed to publish ${event.event_type}: ${msg}`);
    }
  }
}
