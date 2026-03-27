import type { DomainEvent, IEventBus } from './types.js';

type Handler = (event: DomainEvent) => Promise<void>;

/**
 * Redis Pub/Sub event bus (T-003).
 * Distributes events across multiple process instances via Redis channels.
 * Local handlers are still invoked via an in-process registry.
 *
 * Uses a generic Redis interface to avoid hard-coupling to ioredis types.
 */
export interface RedisLike {
  publish(channel: string, message: string): Promise<number>;
  subscribe(channel: string): Promise<void>;
  on(event: 'message', callback: (channel: string, message: string) => void): void;
  /** Redis clients used for subscribe cannot issue other commands; callers must provide a dedicated subscriber client. */
  duplicate(): RedisLike;
}

export class RedisEventBus implements IEventBus {
  private handlers = new Map<string, Set<Handler>>();
  private subscriber: RedisLike;
  private publisher: RedisLike;
  private subscribedChannels = new Set<string>();
  private channelPrefix: string;

  constructor(redis: RedisLike, channelPrefix = 'intellinvest:events:') {
    this.publisher = redis;
    this.subscriber = redis.duplicate();
    this.channelPrefix = channelPrefix;

    // Listen for messages from Redis and dispatch to local handlers
    this.subscriber.on('message', (channel: string, message: string) => {
      const eventType = channel.replace(this.channelPrefix, '');
      this.dispatchLocally(eventType, message).catch((err) => {
        console.error(`[RedisEventBus] Error dispatching "${eventType}":`, err);
      });
    });
  }

  async publish(event: DomainEvent): Promise<void> {
    const message = JSON.stringify(event);

    // Publish to specific event type channel
    await this.publisher.publish(
      this.channelPrefix + event.event_type,
      message,
    );

    // Also publish to wildcard channel for '*' subscribers
    await this.publisher.publish(
      this.channelPrefix + '*',
      message,
    );
  }

  subscribe(eventType: string, handler: Handler): void {
    let set = this.handlers.get(eventType);
    if (!set) {
      set = new Set();
      this.handlers.set(eventType, set);
    }
    set.add(handler);

    // Subscribe to Redis channel if not already subscribed
    const channel = this.channelPrefix + eventType;
    if (!this.subscribedChannels.has(channel)) {
      this.subscribedChannels.add(channel);
      this.subscriber.subscribe(channel).catch((err) => {
        console.error(`[RedisEventBus] Failed to subscribe to "${channel}":`, err);
      });
    }
  }

  unsubscribe(eventType: string, handler: Handler): void {
    this.handlers.get(eventType)?.delete(handler);
  }

  private async dispatchLocally(eventType: string, message: string): Promise<void> {
    let event: DomainEvent;
    try {
      event = JSON.parse(message) as DomainEvent;
    } catch {
      console.error(`[RedisEventBus] Failed to parse event message for "${eventType}"`);
      return;
    }

    // Gather handlers for this specific event type + wildcard handlers
    const targets = [
      ...(this.handlers.get(eventType) ?? []),
      // Only add wildcard handlers if this isn't already the wildcard channel
      ...(eventType !== '*' ? (this.handlers.get('*') ?? []) : []),
    ];

    const results = await Promise.allSettled(
      targets.map((handler) => handler(event)),
    );

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error(
          `[RedisEventBus] Handler error for "${eventType}":`,
          result.reason,
        );
      }
    }
  }
}
