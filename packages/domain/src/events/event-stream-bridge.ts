/**
 * EventStreamBridge — Bridges domain events to the streaming pipeline.
 *
 * P02-S6-T02: subscribe('*') on IEventBus → whitelist filter → StreamBus.publish (fire-and-forget)
 *
 * Only whitelisted domain events are forwarded to the streaming bus.
 * Publish failures are logged, never thrown — fire-and-forget semantics.
 */

import type { DomainEvent, IEventBus } from './types.js';

/**
 * Minimal StreamBus interface (avoids circular dependency on @intellinvest/streaming).
 * Only the publish method is needed.
 */
export interface StreamPublisher {
  publish(topic: string, key: string, value: unknown): Promise<void>;
}

/**
 * Logger interface — avoids dependency on specific logging library.
 */
export interface BridgeLogger {
  info(msg: string, data?: Record<string, unknown>): void;
  warn(msg: string, data?: Record<string, unknown>): void;
  error(msg: string, data?: Record<string, unknown>): void;
}

/** Default no-op logger */
const NOOP_LOGGER: BridgeLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

/**
 * Whitelisted domain event types that should be forwarded to the streaming pipeline.
 * These are the events that external consumers (analytics, notifications, etc.) need.
 */
const EVENT_WHITELIST = new Set([
  'strategy.created',
  'strategy.updated',
  'strategy.activated',
  'goal.created',
  'goal.updated',
  'goal.achieved',
  'task.completed',
  'task.skipped',
  'execution.proposed',
  'execution.approved',
  'portfolio.updated',
]);

/** Streaming topic for domain events */
const TOPIC_DOMAIN_EVENTS = 'domain.events';

export class EventStreamBridge {
  private started = false;
  private handlers: Array<{
    eventType: string;
    handler: (event: DomainEvent) => Promise<void>;
  }> = [];

  constructor(
    private readonly eventBus: IEventBus,
    private readonly streamBus: StreamPublisher,
    private readonly logger: BridgeLogger = NOOP_LOGGER,
  ) {}

  /**
   * Start bridging events from IEventBus to StreamBus.
   * Subscribes a handler for each whitelisted event type.
   */
  start(): void {
    if (this.started) return;
    this.started = true;

    for (const eventType of EVENT_WHITELIST) {
      const handler = async (event: DomainEvent): Promise<void> => {
        try {
          await this.streamBus.publish(
            TOPIC_DOMAIN_EVENTS,
            event.actor_id,
            {
              event_type: event.event_type,
              event_id: event.event_id,
              trace_id: event.trace_id,
              actor_id: event.actor_id,
              source_module: event.source_module,
              payload: event.payload,
              created_at: event.created_at,
            },
          );
        } catch (err) {
          // Fire-and-forget: log but don't propagate
          this.logger.error('[EventStreamBridge] Publish failed', {
            event_type: event.event_type,
            event_id: event.event_id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      };

      this.eventBus.subscribe(eventType, handler);
      this.handlers.push({ eventType, handler });
    }

    this.logger.info('[EventStreamBridge] Started', {
      whitelisted_events: Array.from(EVENT_WHITELIST),
    });
  }

  /**
   * Stop bridging — unsubscribes all handlers.
   */
  stop(): void {
    if (!this.started) return;

    for (const { eventType, handler } of this.handlers) {
      this.eventBus.unsubscribe(eventType, handler);
    }

    this.handlers = [];
    this.started = false;
    this.logger.info('[EventStreamBridge] Stopped');
  }

  /** Check if the bridge is currently active */
  isActive(): boolean {
    return this.started;
  }

  /** Get the set of whitelisted event types (for testing/debugging) */
  static getWhitelist(): ReadonlySet<string> {
    return EVENT_WHITELIST;
  }
}
