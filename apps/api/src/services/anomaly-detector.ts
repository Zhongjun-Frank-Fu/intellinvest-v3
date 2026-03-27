import type { DomainEvent } from '@intellinvest/domain/events';

// ── Types ────────────────────────────────────────────────────

export interface AnomalyAlert {
  rule: string;
  severity: 'low' | 'medium' | 'high';
  message: string;
  actor_id: string;
  timestamp: string;
}

/**
 * Sliding-window counter entry: stores event timestamps per actor
 * so rules can count occurrences within a rolling window.
 */
export interface SlidingWindowEntry {
  timestamps: number[];
}

/**
 * In-memory context holding per-actor sliding window counters,
 * keyed by `${eventType}::${actorId}`.
 */
export class AnomalyContext {
  private windows = new Map<string, SlidingWindowEntry>();

  /** Record an event occurrence and return the count within the window. */
  record(key: string, now: number, windowMs: number): number {
    let entry = this.windows.get(key);
    if (!entry) {
      entry = { timestamps: [] };
      this.windows.set(key, entry);
    }
    entry.timestamps.push(now);
    // Evict entries outside the window
    const cutoff = now - windowMs;
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);
    return entry.timestamps.length;
  }

  /** Periodic cleanup — remove keys with no recent entries. */
  cleanup(maxAgeMs: number): void {
    const now = Date.now();
    for (const [key, entry] of this.windows) {
      entry.timestamps = entry.timestamps.filter((t) => t > now - maxAgeMs);
      if (entry.timestamps.length === 0) {
        this.windows.delete(key);
      }
    }
  }
}

export interface AnomalyRule {
  name: string;
  evaluate(event: DomainEvent, context: AnomalyContext): AnomalyAlert | null;
}

// ── Built-in Rules ───────────────────────────────────────────

/**
 * Flags if the same actor has more than 5 failed logins in 10 minutes.
 */
export class BruteForceLoginRule implements AnomalyRule {
  readonly name = 'BruteForceLogin';
  private readonly threshold = 5;
  private readonly windowMs = 10 * 60 * 1000; // 10 minutes

  evaluate(event: DomainEvent, context: AnomalyContext): AnomalyAlert | null {
    if (event.event_type !== 'auth.login.failed') return null;

    const key = `auth.login.failed::${event.actor_id}`;
    const count = context.record(key, Date.now(), this.windowMs);

    if (count > this.threshold) {
      return {
        rule: this.name,
        severity: 'high',
        message: `Actor ${event.actor_id} has ${count} failed logins in the last 10 minutes (threshold: ${this.threshold})`,
        actor_id: event.actor_id,
        timestamp: new Date().toISOString(),
      };
    }
    return null;
  }
}

/**
 * Flags if the same actor hits more than 20 rate-limit errors in 5 minutes.
 */
export class RateLimitBypassRule implements AnomalyRule {
  readonly name = 'RateLimitBypass';
  private readonly threshold = 20;
  private readonly windowMs = 5 * 60 * 1000; // 5 minutes

  evaluate(event: DomainEvent, context: AnomalyContext): AnomalyAlert | null {
    if (event.event_type !== 'api.rate_limited') return null;

    const key = `api.rate_limited::${event.actor_id}`;
    const count = context.record(key, Date.now(), this.windowMs);

    if (count > this.threshold) {
      return {
        rule: this.name,
        severity: 'medium',
        message: `Actor ${event.actor_id} has ${count} rate-limit hits in the last 5 minutes (threshold: ${this.threshold})`,
        actor_id: event.actor_id,
        timestamp: new Date().toISOString(),
      };
    }
    return null;
  }
}

/**
 * Flags if the same actor gets more than 10 forbidden (403) responses in 5 minutes.
 */
export class Repeated403Rule implements AnomalyRule {
  readonly name = 'Repeated403';
  private readonly threshold = 10;
  private readonly windowMs = 5 * 60 * 1000; // 5 minutes

  evaluate(event: DomainEvent, context: AnomalyContext): AnomalyAlert | null {
    if (event.event_type !== 'api.forbidden') return null;

    const key = `api.forbidden::${event.actor_id}`;
    const count = context.record(key, Date.now(), this.windowMs);

    if (count > this.threshold) {
      return {
        rule: this.name,
        severity: 'medium',
        message: `Actor ${event.actor_id} has ${count} forbidden responses in the last 5 minutes (threshold: ${this.threshold})`,
        actor_id: event.actor_id,
        timestamp: new Date().toISOString(),
      };
    }
    return null;
  }
}

/** All built-in anomaly detection rules. */
export const DEFAULT_RULES: AnomalyRule[] = [
  new BruteForceLoginRule(),
  new RateLimitBypassRule(),
  new Repeated403Rule(),
];
