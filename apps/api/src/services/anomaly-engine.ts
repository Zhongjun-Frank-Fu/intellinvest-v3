import type { DomainEvent, IEventBus } from '@intellinvest/domain/events';
import type { AuditRepository } from '@intellinvest/domain/repositories';
import {
  AnomalyContext,
  DEFAULT_RULES,
  type AnomalyRule,
  type AnomalyAlert,
} from './anomaly-detector.js';

/** Minimal logger interface compatible with Fastify / console. */
interface Logger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

/** Event types the anomaly engine subscribes to. */
const SUBSCRIBED_EVENTS = [
  'auth.login.failed',
  'api.rate_limited',
  'api.forbidden',
] as const;

/** How often to run context cleanup (15 minutes). */
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;
/** Max age for sliding window entries during cleanup (15 minutes). */
const CLEANUP_MAX_AGE_MS = 15 * 60 * 1000;

/**
 * Anomaly detection engine that subscribes to audit-relevant events
 * and evaluates a set of rules against a sliding-window context.
 *
 * Fault-tolerant: errors in rule evaluation or persistence never
 * propagate to the event bus or crash the process.
 */
export class AnomalyEngine {
  private readonly context = new AnomalyContext();
  private readonly rules: AnomalyRule[];
  private readonly boundHandler: (event: DomainEvent) => Promise<void>;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  constructor(
    private readonly eventBus: IEventBus,
    private readonly auditRepo: AuditRepository | undefined,
    private readonly log: Logger,
    rules?: AnomalyRule[],
  ) {
    this.rules = rules ?? DEFAULT_RULES;
    // Bind once so we can unsubscribe the exact same reference
    this.boundHandler = this.handleEvent.bind(this);
  }

  /** Subscribe to relevant event types and start the cleanup timer. */
  start(): void {
    if (this.started) return;
    this.started = true;

    for (const eventType of SUBSCRIBED_EVENTS) {
      this.eventBus.subscribe(eventType, this.boundHandler);
    }

    this.cleanupTimer = setInterval(() => {
      try {
        this.context.cleanup(CLEANUP_MAX_AGE_MS);
      } catch {
        // Cleanup errors are non-fatal
      }
    }, CLEANUP_INTERVAL_MS);

    this.log.info({ subscribed: [...SUBSCRIBED_EVENTS] }, '[AnomalyEngine] started');
  }

  /** Unsubscribe from all event types and stop the cleanup timer. */
  stop(): void {
    if (!this.started) return;
    this.started = false;

    for (const eventType of SUBSCRIBED_EVENTS) {
      this.eventBus.unsubscribe(eventType, this.boundHandler);
    }

    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }

    this.log.info({}, '[AnomalyEngine] stopped');
  }

  /**
   * Process a single event through all rules.
   * Runs asynchronously — never blocks the event bus.
   */
  private async handleEvent(event: DomainEvent): Promise<void> {
    try {
      const alerts: AnomalyAlert[] = [];

      for (const rule of this.rules) {
        try {
          const alert = rule.evaluate(event, this.context);
          if (alert) {
            alerts.push(alert);
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.log.error(
            { rule: rule.name, event_type: event.event_type, error: msg },
            '[AnomalyEngine] Rule evaluation error',
          );
        }
      }

      for (const alert of alerts) {
        this.log.warn(
          { alert_rule: alert.rule, severity: alert.severity, actor_id: alert.actor_id },
          `[AnomalyEngine] ALERT: ${alert.message}`,
        );

        // Persist alert to audit_events if repo is available
        if (this.auditRepo) {
          try {
            await this.auditRepo.record({
              traceId: event.trace_id,
              actorId: alert.actor_id,
              actorType: 'system',
              module: 'anomaly-engine',
              action: `anomaly.${alert.rule}`,
              entityType: 'anomaly_alert',
              entityId: event.event_id,
              metadata: {
                rule: alert.rule,
                severity: alert.severity,
                message: alert.message,
                source_event_type: event.event_type,
              },
            });
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.log.error(
              { rule: alert.rule, error: msg },
              '[AnomalyEngine] Failed to persist alert',
            );
          }
        }
      }
    } catch (err) {
      // Top-level catch — engine must never crash
      const msg = err instanceof Error ? err.message : String(err);
      this.log.error(
        { event_type: event.event_type, error: msg },
        '[AnomalyEngine] Unexpected error processing event',
      );
    }
  }
}
