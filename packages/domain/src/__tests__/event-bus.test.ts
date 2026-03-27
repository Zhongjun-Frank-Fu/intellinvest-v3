import { describe, it, expect, vi } from 'vitest';
import { InProcessEventBus } from '../events/in-process-bus.js';
import { createDomainEvent } from '../events/factory.js';
import type { DomainEvent } from '../events/types.js';

function makeEvent(overrides: Partial<DomainEvent> = {}): DomainEvent {
  return createDomainEvent({
    event_type: 'test.happened',
    trace_id: 'trace-1',
    actor_id: 'user-1',
    actor_type: 'user',
    source_module: 'test',
    payload: { foo: 'bar' },
    ...overrides,
  });
}

describe('InProcessEventBus', () => {
  it('delivers events to subscribers', async () => {
    const bus = new InProcessEventBus();
    const handler = vi.fn<(event: DomainEvent) => Promise<void>>().mockResolvedValue(undefined);

    bus.subscribe('test.happened', handler);
    await bus.publish(makeEvent());

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0]![0].event_type).toBe('test.happened');
  });

  it('does not deliver events to unrelated subscribers', async () => {
    const bus = new InProcessEventBus();
    const handler = vi.fn<(event: DomainEvent) => Promise<void>>().mockResolvedValue(undefined);

    bus.subscribe('other.event', handler);
    await bus.publish(makeEvent());

    expect(handler).not.toHaveBeenCalled();
  });

  it('supports wildcard * subscription', async () => {
    const bus = new InProcessEventBus();
    const handler = vi.fn<(event: DomainEvent) => Promise<void>>().mockResolvedValue(undefined);

    bus.subscribe('*', handler);
    await bus.publish(makeEvent({ event_type: 'a.event' }));
    await bus.publish(makeEvent({ event_type: 'b.event' }));

    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('does not crash when handler throws synchronously', async () => {
    const bus = new InProcessEventBus();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const badHandler = vi.fn<(event: DomainEvent) => Promise<void>>().mockRejectedValue(new Error('boom'));
    const goodHandler = vi.fn<(event: DomainEvent) => Promise<void>>().mockResolvedValue(undefined);

    bus.subscribe('test.happened', badHandler);
    bus.subscribe('test.happened', goodHandler);

    await expect(bus.publish(makeEvent())).resolves.not.toThrow();
    expect(goodHandler).toHaveBeenCalledTimes(1);
    expect(errSpy).toHaveBeenCalled();
    errSpy.mockRestore();
  });

  it('logs error with event type when handler rejects', async () => {
    const bus = new InProcessEventBus();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const badHandler = vi.fn<(event: DomainEvent) => Promise<void>>().mockRejectedValue(new Error('async fail'));

    bus.subscribe('order.placed', badHandler);
    await bus.publish(makeEvent({ event_type: 'order.placed' }));

    expect(errSpy).toHaveBeenCalledWith(
      expect.stringContaining('order.placed'),
      expect.any(Error),
    );
    errSpy.mockRestore();
  });

  it('unsubscribes correctly', async () => {
    const bus = new InProcessEventBus();
    const handler = vi.fn<(event: DomainEvent) => Promise<void>>().mockResolvedValue(undefined);

    bus.subscribe('test.happened', handler);
    bus.unsubscribe('test.happened', handler);
    await bus.publish(makeEvent());

    expect(handler).not.toHaveBeenCalled();
  });
});

describe('createDomainEvent', () => {
  it('generates event_id and created_at automatically', () => {
    const event = makeEvent();

    expect(event.event_id).toBeDefined();
    expect(event.event_id.length).toBeGreaterThan(0);
    expect(event.created_at).toBeDefined();
    expect(event.schema_version).toBe('1.0.0');
  });

  it('preserves provided fields', () => {
    const event = makeEvent({
      actor_id: 'admin-99',
      actor_type: 'system',
    });

    expect(event.actor_id).toBe('admin-99');
    expect(event.actor_type).toBe('system');
    expect(event.event_type).toBe('test.happened');
  });
});
