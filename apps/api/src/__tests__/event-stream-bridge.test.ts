/**
 * EventStreamBridge — Integration Tests (P02-S9-T14)
 *
 * Tests the domain event → streaming pipeline bridge:
 * - Whitelisted events are forwarded to StreamBus
 * - Non-whitelisted events are silently ignored
 * - Publish failures are logged, never thrown
 * - start/stop lifecycle
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventStreamBridge } from '@intellinvest/domain/events';
import type { DomainEvent, IEventBus } from '@intellinvest/domain/events';
import type { StreamPublisher, BridgeLogger } from '@intellinvest/domain/events';

// ─── Mock EventBus ──────────────────────────────────────────────────────────

class MockEventBus implements IEventBus {
  private handlers = new Map<string, Set<(event: DomainEvent) => Promise<void>>>();

  async publish(event: DomainEvent): Promise<void> {
    const handlers = this.handlers.get(event.event_type);
    if (handlers) {
      for (const h of handlers) {
        await h(event);
      }
    }
  }

  subscribe(eventType: string, handler: (event: DomainEvent) => Promise<void>): void {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, new Set());
    }
    this.handlers.get(eventType)!.add(handler);
  }

  unsubscribe(eventType: string, handler: (event: DomainEvent) => Promise<void>): void {
    this.handlers.get(eventType)?.delete(handler);
  }

  getHandlerCount(eventType: string): number {
    return this.handlers.get(eventType)?.size ?? 0;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeDomainEvent(type: string, overrides?: Partial<DomainEvent>): DomainEvent {
  return {
    event_id: `evt-${Date.now()}`,
    event_type: type,
    trace_id: 'trace-1',
    actor_id: 'user-1',
    actor_type: 'user',
    source_module: 'test',
    payload: { foo: 'bar' },
    schema_version: '1',
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('EventStreamBridge', () => {
  let eventBus: MockEventBus;
  let streamBus: StreamPublisher;
  let logger: BridgeLogger;
  let publishSpy: ReturnType<typeof vi.fn>;
  let logErrorSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    eventBus = new MockEventBus();
    publishSpy = vi.fn().mockResolvedValue(undefined);
    streamBus = { publish: publishSpy };
    logErrorSpy = vi.fn();
    logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: logErrorSpy,
    };
  });

  describe('whitelisted events', () => {
    it('forwards strategy.created to StreamBus', async () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();

      const event = makeDomainEvent('strategy.created');
      await eventBus.publish(event);

      expect(publishSpy).toHaveBeenCalledTimes(1);
      expect(publishSpy).toHaveBeenCalledWith(
        'domain.events',
        'user-1',
        expect.objectContaining({ event_type: 'strategy.created' }),
      );
    });

    it('forwards goal.achieved to StreamBus', async () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();

      await eventBus.publish(makeDomainEvent('goal.achieved'));
      expect(publishSpy).toHaveBeenCalledTimes(1);
    });

    it('forwards all whitelisted event types', async () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();

      const whitelist = EventStreamBridge.getWhitelist();
      for (const eventType of whitelist) {
        await eventBus.publish(makeDomainEvent(eventType));
      }

      expect(publishSpy).toHaveBeenCalledTimes(whitelist.size);
    });

    it('includes correct payload fields in published message', async () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();

      const event = makeDomainEvent('portfolio.updated', {
        event_id: 'evt-123',
        trace_id: 'trace-abc',
        actor_id: 'user-42',
        source_module: 'portfolio',
        payload: { holdings: 5 },
      });
      await eventBus.publish(event);

      expect(publishSpy).toHaveBeenCalledWith(
        'domain.events',
        'user-42',
        expect.objectContaining({
          event_type: 'portfolio.updated',
          event_id: 'evt-123',
          trace_id: 'trace-abc',
          actor_id: 'user-42',
          source_module: 'portfolio',
          payload: { holdings: 5 },
        }),
      );
    });
  });

  describe('non-whitelisted events', () => {
    it('ignores user.logged_in event', async () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();

      await eventBus.publish(makeDomainEvent('user.logged_in'));
      expect(publishSpy).not.toHaveBeenCalled();
    });

    it('ignores notification.sent event', async () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();

      await eventBus.publish(makeDomainEvent('notification.sent'));
      expect(publishSpy).not.toHaveBeenCalled();
    });
  });

  describe('fire-and-forget semantics', () => {
    it('logs error when publish fails but does not throw', async () => {
      publishSpy.mockRejectedValue(new Error('Kafka down'));
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();

      // Should not throw
      await eventBus.publish(makeDomainEvent('strategy.created'));

      expect(logErrorSpy).toHaveBeenCalledWith(
        '[EventStreamBridge] Publish failed',
        expect.objectContaining({ error: 'Kafka down' }),
      );
    });
  });

  describe('lifecycle', () => {
    it('isActive() returns false before start()', () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      expect(bridge.isActive()).toBe(false);
    });

    it('isActive() returns true after start()', () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();
      expect(bridge.isActive()).toBe(true);
    });

    it('isActive() returns false after stop()', () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();
      bridge.stop();
      expect(bridge.isActive()).toBe(false);
    });

    it('double start() is idempotent', () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();
      bridge.start();
      expect(bridge.isActive()).toBe(true);
      // Each whitelisted event should only have 1 handler, not 2
      expect(eventBus.getHandlerCount('strategy.created')).toBe(1);
    });

    it('stop() unsubscribes all handlers', async () => {
      const bridge = new EventStreamBridge(eventBus, streamBus, logger);
      bridge.start();
      bridge.stop();

      await eventBus.publish(makeDomainEvent('strategy.created'));
      expect(publishSpy).not.toHaveBeenCalled();
    });
  });

  describe('getWhitelist()', () => {
    it('returns expected event types', () => {
      const whitelist = EventStreamBridge.getWhitelist();
      expect(whitelist.has('strategy.created')).toBe(true);
      expect(whitelist.has('goal.achieved')).toBe(true);
      expect(whitelist.has('task.completed')).toBe(true);
      expect(whitelist.has('portfolio.updated')).toBe(true);
      expect(whitelist.has('execution.proposed')).toBe(true);
      expect(whitelist.size).toBe(11);
    });
  });
});
