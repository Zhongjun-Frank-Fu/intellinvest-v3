/**
 * AlertConsumer Tests — P04-S12-T02
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AlertConsumer } from '../consumers/alert-consumer.js';

function createMockStreamBus() {
  const handlers = new Map<string, (msg: any) => Promise<void>>();
  return {
    subscribe: vi.fn(async (topic: string, _groupId: string, handler: any) => {
      handlers.set(topic, handler);
    }),
    _handlers: handlers,
    async simulateMessage(topic: string, msg: any) {
      const handler = handlers.get(topic);
      if (handler) await handler(msg);
    },
  };
}

function createMockNotificationRepo() {
  return {
    create: vi.fn(async () => ({ id: 'notif-1' })),
  };
}

function createMockLogger() {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as any;
}

describe('AlertConsumer', () => {
  let bus: ReturnType<typeof createMockStreamBus>;
  let notifRepo: ReturnType<typeof createMockNotificationRepo>;
  let logger: ReturnType<typeof createMockLogger>;
  let consumer: AlertConsumer;

  beforeEach(() => {
    bus = createMockStreamBus();
    notifRepo = createMockNotificationRepo();
    logger = createMockLogger();
    consumer = new AlertConsumer(bus, notifRepo, logger);
  });

  it('subscribes to all 5 alert topics on start', async () => {
    await consumer.start();
    expect(bus.subscribe).toHaveBeenCalledTimes(5);
    expect(bus._handlers.size).toBe(5);
  });

  it('does not double-start', async () => {
    await consumer.start();
    await consumer.start();
    expect(bus.subscribe).toHaveBeenCalledTimes(5); // Not 10
  });

  it('creates notification on rapid-fire alert', async () => {
    await consumer.start();
    await bus.simulateMessage('chat.alerts.rapid-fire', {
      key: 'user-1',
      value: { userId: 'user-1', window_start: '2026-03-28T10:00:00Z', window_end: '2026-03-28T10:05:00Z' },
      timestamp: Date.now(),
    });

    expect(notifRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: 'error', // CRITICAL → error type
        title: '高频消息检测',
      }),
    );
  });

  it('creates notification on intent-oscillation alert (INFO)', async () => {
    await consumer.start();
    await bus.simulateMessage('chat.alerts.intent-oscillation', {
      key: 'user-2',
      value: { userId: 'user-2', window_start: '2026-03-28T10:00:00Z', window_end: '2026-03-28T10:05:00Z', distinct_intents: 7 },
      timestamp: Date.now(),
    });

    expect(notifRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-2',
        type: 'info',
      }),
    );
  });

  it('escalates CRITICAL alerts with error log', async () => {
    await consumer.start();
    await bus.simulateMessage('chat.alerts.command-flood', {
      key: 'user-3',
      value: { userId: 'user-3', window_start: '2026-03-28T10:00:00Z', window_end: '2026-03-28T10:05:00Z', cmd_count: 25 },
      timestamp: Date.now(),
    });

    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ topic: 'chat.alerts.command-flood' }),
      'CRITICAL alert — admin escalation',
    );
  });

  it('handles notification creation failure gracefully', async () => {
    notifRepo.create.mockRejectedValueOnce(new Error('DB error'));

    await consumer.start();
    // Should not throw
    await bus.simulateMessage('chat.alerts.rapid-fire', {
      key: 'user-1',
      value: { userId: 'user-1', window_start: '2026-03-28T10:00:00Z', window_end: '2026-03-28T10:05:00Z' },
      timestamp: Date.now(),
    });

    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ topic: 'chat.alerts.rapid-fire' }),
      'AlertConsumer handler error',
    );
  });

  it('maps severity correctly for all topics', () => {
    expect(AlertConsumer.getSeverity('chat.alerts.rapid-fire')).toBe('critical');
    expect(AlertConsumer.getSeverity('chat.alerts.command-flood')).toBe('critical');
    expect(AlertConsumer.getSeverity('chat.alerts.rapid-strategy')).toBe('warning');
    expect(AlertConsumer.getSeverity('chat.alerts.intent-oscillation')).toBe('info');
    expect(AlertConsumer.getSeverity('chat.alerts.low-confidence')).toBe('info');
    expect(AlertConsumer.getSeverity('unknown-topic')).toBe('info');
  });

  it('returns all alert topics', () => {
    const topics = AlertConsumer.getAlertTopics();
    expect(topics).toHaveLength(5);
    expect(topics).toContain('chat.alerts.rapid-fire');
    expect(topics).toContain('chat.alerts.command-flood');
  });

  it('tracks active state correctly', async () => {
    expect(consumer.isActive()).toBe(false);
    await consumer.start();
    expect(consumer.isActive()).toBe(true);
    await consumer.stop();
    expect(consumer.isActive()).toBe(false);
  });

  it('creates warning notification for rapid-strategy', async () => {
    await consumer.start();
    await bus.simulateMessage('chat.alerts.rapid-strategy', {
      key: 'user-4',
      value: { userId: 'user-4', window_start: '2026-03-28T10:00:00Z', window_end: '2026-03-28T10:10:00Z', strategy_changes: 4 },
      timestamp: Date.now(),
    });

    expect(notifRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'warning',
        title: '频繁策略修改',
      }),
    );
  });
});
