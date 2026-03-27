import type { DomainEvent, IEventBus } from './types.js';

type Handler = (event: DomainEvent) => Promise<void>;

export class InProcessEventBus implements IEventBus {
  private handlers = new Map<string, Set<Handler>>();

  async publish(event: DomainEvent): Promise<void> {
    const targets = [
      ...(this.handlers.get(event.event_type) ?? []),
      ...(this.handlers.get('*') ?? []),
    ];

    const results = await Promise.allSettled(
      targets.map((handler) => handler(event)),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error(
          `[EventBus] Handler error for "${event.event_type}":`,
          result.reason,
        );
      }
    }
  }

  subscribe(eventType: string, handler: Handler): void {
    let set = this.handlers.get(eventType);
    if (!set) {
      set = new Set();
      this.handlers.set(eventType, set);
    }
    set.add(handler);
  }

  unsubscribe(eventType: string, handler: Handler): void {
    this.handlers.get(eventType)?.delete(handler);
  }
}
