/**
 * Sensing Event Subscribers — Bridges domain events to the S4 Trigger Evaluator
 * and triggers downstream task generation when meaningful changes are detected.
 *
 * When a relevant event fires, S4 decides whether to launch a full
 * context-aware task generation run (S5 → M2 → M3 → M4 → M5).
 *
 * Events that trigger task generation:
 *   portfolio.updated / portfolio.position.added / portfolio.position.removed
 *   market.regime.changed
 *   goal.updated
 *
 * Events handled by sensing (context build only, no task generation):
 *   strategy.activated / strategy.version.created
 *   — These already trigger task generation via task-subscribers.ts
 */

import type { DomainEvent } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';
import type { Container } from '../container.js';
import { evaluateTrigger } from '../services/sensors/trigger-evaluator.js';
import { buildTaskGenerationContext } from '../services/sensors/snapshot-manager.js';
import { runTaskGeneration } from '../services/task-generation-orchestrator.js';
import { createId } from '@intellinvest/domain';
import { TRIGGER_COOLDOWN_MS } from '@intellinvest/config';

/**
 * Events that should trigger downstream task generation after context build.
 * strategy.activated and strategy.version.created are excluded because
 * task-subscribers.ts already handles task generation for those events.
 */
const TASK_GENERATION_EVENTS = new Set([
  'portfolio.updated',
  'portfolio.position.added',
  'portfolio.position.removed',
  'market.regime.changed',
  'goal.updated',
]);

/**
 * In-memory cooldown map: userId → last task generation timestamp.
 * Prevents event storms from triggering excessive AI calls.
 * Uses TRIGGER_COOLDOWN_MS (5 minutes) as the cooldown window.
 */
const taskGenCooldowns = new Map<string, number>();
const COOLDOWN_CLEANUP_INTERVAL = 10 * 60 * 1000; // sweep every 10 min

// Periodic cleanup to prevent unbounded growth
setInterval(() => {
  const now = Date.now();
  for (const [key, ts] of taskGenCooldowns) {
    if (now - ts > TRIGGER_COOLDOWN_MS) taskGenCooldowns.delete(key);
  }
}, COOLDOWN_CLEANUP_INTERVAL).unref();

function isOnCooldown(userId: string): boolean {
  const lastRun = taskGenCooldowns.get(userId);
  if (!lastRun) return false;
  return Date.now() - lastRun < TRIGGER_COOLDOWN_MS;
}

function markCooldown(userId: string): void {
  taskGenCooldowns.set(userId, Date.now());
}

/**
 * Check whether the built context indicates a meaningful change worth
 * triggering task generation for. Avoids unnecessary AI calls when
 * the sensing snapshot shows no actionable drift or violations.
 */
function hasActionableChange(context: {
  drift_report: { total_drift_score: number };
  constraint_evaluation: { violations: { length: number } };
  market: { relevant_signals: { length: number } };
}): boolean {
  // Any constraint violations are actionable
  if (context.constraint_evaluation.violations.length > 0) return true;
  // Meaningful drift (> 5% total drift score)
  if (context.drift_report.total_drift_score > 5) return true;
  // Relevant market signals present
  if (context.market.relevant_signals.length > 0) return true;
  return false;
}

export function registerSensingSubscribers(container: Container, logger: FastifyBaseLogger) {
  const { eventBus } = container;

  // All events the sensing pipeline listens to (including strategy events for context building)
  const sensingEvents = [
    'portfolio.updated',
    'portfolio.position.added',
    'portfolio.position.removed',
    'market.regime.changed',
    'strategy.activated',
    'strategy.version.created',
    'goal.updated',
  ] as const;

  for (const eventType of sensingEvents) {
    eventBus.subscribe(eventType, async (event: DomainEvent) => {
      const payload = event.payload as Record<string, unknown>;
      const userId = String(payload.user_id ?? event.actor_id ?? '');
      const strategyId = String(payload.strategy_id ?? '');

      if (!userId) {
        logger.warn({ eventType }, 'sensing-subscriber: missing user_id, skipping');
        return;
      }

      try {
        // S4: Evaluate whether we should fire
        const decision = await evaluateTrigger(
          { userId, eventType },
          container,
        );

        if (!decision.should_fire) {
          logger.info({ eventType, reason: decision.reason }, 'sensing-subscriber: trigger skipped');
          return;
        }

        // Resolve strategy ID if not in payload
        const resolvedStrategyId = strategyId || await resolveDefaultStrategy(userId, container);
        if (!resolvedStrategyId) {
          logger.info({ eventType, userId }, 'sensing-subscriber: no active strategy for user');
          return;
        }

        const generationRunId = `sensing_${createId().slice(0, 12)}`;

        // S5: Build the immutable context snapshot
        const context = await buildTaskGenerationContext(
          {
            userId,
            strategyId: resolvedStrategyId,
            generationRunId,
            trigger: decision.trigger,
          },
          container,
        );

        // Log context creation
        logger.info(
          {
            eventType,
            contextId: context.context_id,
            trigger: context.trigger,
            driftScore: context.drift_report.total_drift_score,
            violationCount: context.constraint_evaluation.violations.length,
            signalCount: context.market.relevant_signals.length,
          },
          'sensing-subscriber: context snapshot built',
        );

        // ── Downstream task generation ──────────────────────────
        // Only trigger for events not already handled by task-subscribers.ts
        if (!TASK_GENERATION_EVENTS.has(eventType)) {
          logger.debug(
            { eventType, userId },
            'sensing-subscriber: skipping task generation (handled by task-subscribers)',
          );
          return;
        }

        // Guard: only trigger if context indicates meaningful change
        if (!hasActionableChange(context)) {
          logger.info(
            { eventType, userId, driftScore: context.drift_report.total_drift_score },
            'sensing-subscriber: no actionable change detected, skipping task generation',
          );
          return;
        }

        // Cooldown: prevent re-triggering within TRIGGER_COOLDOWN_MS for the same user
        if (isOnCooldown(userId)) {
          logger.info(
            { eventType, userId },
            'sensing-subscriber: task generation on cooldown, skipping',
          );
          return;
        }

        // Mark cooldown before firing (prevents concurrent triggers)
        markCooldown(userId);

        // Fire-and-forget: trigger task generation without blocking the event handler
        runTaskGeneration(userId, container, {
          strategyId: resolvedStrategyId,
          traceId: generationRunId,
        })
          .then((result) => {
            logger.info(
              {
                eventType,
                userId,
                strategyId: resolvedStrategyId,
                tasksCreated: result.tasksCreated,
                source: result.source,
                traceId: generationRunId,
              },
              'sensing-subscriber: task generation completed',
            );
          })
          .catch((err) => {
            logger.error(
              { err, eventType, userId, traceId: generationRunId },
              'sensing-subscriber: task generation failed',
            );
          });
      } catch (err) {
        logger.error({ err, eventType, userId }, 'sensing-subscriber: event handling failed');
      }
    });
  }
}

// ── Helpers ──────────────────────────────────────────────

async function resolveDefaultStrategy(
  userId: string,
  container: Container,
): Promise<string | undefined> {
  try {
    const strategies = await container.strategyRepo.findActiveByUserId(userId);
    return strategies[0]?.id;
  } catch {
    return undefined;
  }
}
