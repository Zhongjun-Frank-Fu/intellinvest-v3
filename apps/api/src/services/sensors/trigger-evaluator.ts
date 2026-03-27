/**
 * S4: Trigger Evaluator — Decides whether a task generation run should fire.
 *
 * Evaluates incoming events against:
 *   1. Event type → trigger mapping
 *   2. Per-user cooldown (no spam)
 *   3. Feature flag gate
 *
 * Returns a TriggerDecision: { should_fire, trigger, reason }.
 */

import type { Container } from '../../container.js';
import type { GenerationTrigger } from '@intellinvest/domain';
import { TRIGGER_COOLDOWN_MS } from '@intellinvest/config';

// ── Public API ───────────────────────────────────────────

export interface TriggerDecision {
  should_fire: boolean;
  trigger: GenerationTrigger;
  reason: string;
}

export interface TriggerInput {
  userId: string;
  eventType: string;
  /** Optional override — skip cooldown check */
  force?: boolean;
}

/**
 * Evaluate whether a generation run should fire for the given event.
 */
export async function evaluateTrigger(
  input: TriggerInput,
  container: Container,
): Promise<TriggerDecision> {
  const { userId, eventType, force } = input;

  // 1. Map event type → generation trigger
  const trigger = mapEventToTrigger(eventType);
  if (!trigger) {
    return {
      should_fire: false,
      trigger: 'manual_recompute',
      reason: `Unknown event type: ${eventType}`,
    };
  }

  // 2. Feature flag gate
  const enabled = await isGenerationEnabled(userId, container);
  if (!enabled) {
    return {
      should_fire: false,
      trigger,
      reason: 'Task generation v2 disabled by feature flag',
    };
  }

  // 3. Cooldown check (skip if forced)
  if (!force) {
    const onCooldown = await isOnCooldown(userId, trigger, container);
    if (onCooldown) {
      return {
        should_fire: false,
        trigger,
        reason: `User ${userId} is within cooldown window for trigger ${trigger}`,
      };
    }
  }

  // 4. Record this trigger timestamp for future cooldown checks
  recordTrigger(userId, trigger);

  return {
    should_fire: true,
    trigger,
    reason: `Trigger ${trigger} approved for event ${eventType}`,
  };
}

// ── Event → Trigger Mapping ──────────────────────────────

const EVENT_TRIGGER_MAP: Record<string, GenerationTrigger> = {
  // Portfolio events
  'portfolio.updated': 'portfolio_change',
  'portfolio.position.added': 'portfolio_change',
  'portfolio.position.removed': 'portfolio_change',
  'portfolio.rebalanced': 'portfolio_change',

  // Market events
  'market.snapshot.created': 'market_event',
  'market.regime.changed': 'market_event',

  // Strategy events
  'strategy.activated': 'strategy_changed',
  'strategy.version.created': 'strategy_changed',
  'strategy.refined': 'strategy_changed',

  // Goal events
  'goal.updated': 'goal_changed',
  'goal.created': 'goal_changed',

  // User events
  'user.app.opened': 'user_open_app',
  'chat.session.started': 'user_chat_request',

  // Scheduled
  'cron.daily.tasks': 'scheduled_refresh',

  // Manual
  'manual.recompute': 'manual_recompute',
};

function mapEventToTrigger(eventType: string): GenerationTrigger | undefined {
  return EVENT_TRIGGER_MAP[eventType];
}

// ── Cooldown ─────────────────────────────────────────────

// In-memory cooldown store (per-user, per-trigger)
// Production: replace with Redis or DB-backed store
const cooldownStore = new Map<string, number>();

function cooldownKey(userId: string, trigger: GenerationTrigger): string {
  return `${userId}:${trigger}`;
}

async function isOnCooldown(
  userId: string,
  trigger: GenerationTrigger,
  _container: Container,
): Promise<boolean> {
  const key = cooldownKey(userId, trigger);
  const lastFired = cooldownStore.get(key);
  if (!lastFired) return false;
  return Date.now() - lastFired < TRIGGER_COOLDOWN_MS;
}

function recordTrigger(userId: string, trigger: GenerationTrigger): void {
  cooldownStore.set(cooldownKey(userId, trigger), Date.now());
}

/** Reset cooldown for a user+trigger (useful for tests). */
export function resetCooldown(userId: string, trigger: GenerationTrigger): void {
  cooldownStore.delete(cooldownKey(userId, trigger));
}

/** Clear all cooldowns (useful for tests). */
export function clearAllCooldowns(): void {
  cooldownStore.clear();
}

// ── Feature Flag Gate ────────────────────────────────────

async function isGenerationEnabled(
  userId: string,
  container: Container,
): Promise<boolean> {
  try {
    const flag = await container.featureFlagRepo.getFlag('task_generation_v2');
    if (!flag) return true; // No flag = enabled by default
    if (!flag.enabled) return false;

    // Check user-level override if flag has allowlist
    const metadata = flag.metadata as Record<string, unknown> | null;
    if (metadata?.allowlist) {
      const allowlist = metadata.allowlist as string[];
      return allowlist.includes(userId);
    }

    return true;
  } catch {
    return true; // Default enabled on error
  }
}
