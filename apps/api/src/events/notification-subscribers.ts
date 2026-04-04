import type { Container } from '../container.js';
import type { DomainEvent } from '@intellinvest/domain/events';

/**
 * CC-24: Notification Event Bridge
 *
 * Subscribes to domain events and creates persistent notifications
 * for the affected user. SSE streaming handled separately in notification/routes.ts.
 */

/** Event types that generate user notifications (CC-24 §3) */
const EVENT_NOTIFICATION_MAP: Record<string, {
  type: 'info' | 'success' | 'warning' | 'error' | 'action';
  title: (p: Record<string, unknown>) => string;
  description?: (p: Record<string, unknown>) => string;
}> = {
  'strategy.activated': {
    type: 'success',
    title: () => 'Strategy activated',
    description: (p) => `Your investment strategy is now active and generating tasks.`,
  },
  'strategy.paused': {
    type: 'info',
    title: () => 'Strategy paused',
    description: () => 'Your strategy has been paused. Tasks will not be generated.',
  },
  'task.generated': {
    type: 'info',
    title: (p) => `${p.tasks_created ?? 0} new tasks generated`,
    description: () => 'Check your task list for today\'s action items.',
  },
  'task.completed': {
    type: 'success',
    title: () => 'Task completed',
  },
  'execution.proposed': {
    type: 'action',
    title: (p) => `New trade proposal: ${p.symbol ?? 'unknown'}`,
    description: () => 'Review and approve this trade in the Execution Center.',
  },
  'execution.approved': {
    type: 'success',
    title: (p) => `Trade approved: ${p.symbol ?? ''}`,
  },
  'execution.filled': {
    type: 'success',
    title: () => 'Order filled',
    description: (p) => `Filled ${p.filled_quantity ?? ''} shares at $${p.filled_price ?? ''}`,
  },
  'report.generated': {
    type: 'info',
    title: (p) => `Report ready: ${p.type ?? 'report'}`,
    description: () => 'Your AI-generated report is ready for review.',
  },
};

/** Events that should NOT generate notifications (audit/internal only) */
const SILENT_EVENTS = new Set([
  'audit.api_request',
  'market.regime.changed',
  'market.snapshot.updated',
  'market.news.ingested',
  'sentiment.snapshot.updated',
  'strategy.version.created',  // Internal — user sees strategy.refined/activated instead
]);

/** Per-user rate limiting: max 1 notification per event type per 5 minutes */
const rateLimitMap = new Map<string, number>();
const RATE_LIMIT_MS = 5 * 60 * 1000;
const RATE_LIMIT_CLEANUP_INTERVAL = 10 * 60 * 1000; // sweep every 10 min
const RATE_LIMIT_MAX_SIZE = 10_000; // hard cap to prevent OOM

// Periodic cleanup of expired entries to prevent unbounded growth
setInterval(() => {
  const now = Date.now();
  for (const [key, ts] of rateLimitMap) {
    if (now - ts > RATE_LIMIT_MS) rateLimitMap.delete(key);
  }
}, RATE_LIMIT_CLEANUP_INTERVAL).unref();

function isRateLimited(userId: string, eventType: string): boolean {
  const key = `${userId}:${eventType}`;
  const last = rateLimitMap.get(key);
  const now = Date.now();
  if (last && now - last < RATE_LIMIT_MS) return true;
  // Hard cap: if map is too large, evict oldest entries
  if (rateLimitMap.size >= RATE_LIMIT_MAX_SIZE) {
    const iter = rateLimitMap.keys();
    for (let i = 0; i < 1000; i++) {
      const oldest = iter.next();
      if (oldest.done) break;
      rateLimitMap.delete(oldest.value);
    }
  }
  rateLimitMap.set(key, now);
  return false;
}

export function registerNotificationSubscribers(container: Container) {
  const { eventBus, notificationRepo } = container;

  // Subscribe to all events, filter and create notifications
  eventBus.subscribe('*', async (event: DomainEvent) => {
    // Skip silent/internal events
    if (SILENT_EVENTS.has(event.event_type)) return;

    // Extract user ID from payload or actor
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    const userId = (payload.user_id as string) ?? event.actor_id;
    if (!userId || userId === 'system') return;

    // Check if this event type has a notification mapping
    const mapping = EVENT_NOTIFICATION_MAP[event.event_type];
    if (!mapping) return;

    // Rate limit
    if (isRateLimited(userId, event.event_type)) return;

    // Create persistent notification
    try {
      await notificationRepo.create({
        userId,
        type: mapping.type,
        title: mapping.title(payload),
        description: mapping.description?.(payload) ?? '',
      });
    } catch {
      // Fire-and-forget — don't break the event pipeline
    }
  });
}
