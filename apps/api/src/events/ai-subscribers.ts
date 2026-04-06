import type { DomainEvent, IEventBus } from '@intellinvest/domain/events';
import { createDomainEvent } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';
import type { Container } from '../container.js';
import { generateTacticsForVersion } from '../services/tactic-generation.js';
import { safePublish } from '../utils/events.js';

/**
 * Register AI-driven event subscribers.
 *
 * Separation of concerns:
 *   - ai-subscribers handles AI enrichment only (e.g. tactic generation via the orchestrator).
 *   - task-subscribers (in task-subscribers.ts) handles task generation via `strategy.tactics_ready` event.
 *
 * Flow: strategy.activated → [ai-subscribers: generate tactics] → strategy.tactics_ready → [task-subscribers: generate tasks]
 * This ordering prevents the race condition where tasks are generated before tactics exist.
 */
export function registerAiSubscribers(container: Container, logger: FastifyBaseLogger) {
  const { eventBus, orchestrator, strategyRepo } = container;

  // strategy.activated → generate tactics via AI, then emit strategy.tactics_ready
  eventBus.subscribe('strategy.activated', async (event: DomainEvent) => {
    const payload = event.payload as { user_id: string; strategy_id: string };
    const { user_id: userId, strategy_id: strategyId } = payload;

    if (!orchestrator) {
      logger.warn({ eventType: 'strategy.activated', strategyId }, 'ai-subscriber: AI orchestrator not available, skipping tactic generation');
      // Still emit tactics_ready so task-subscriber can try with existing tactics
      safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.tactics_ready',
        trace_id: event.trace_id,
        actor_id: userId,
        actor_type: 'system',
        source_module: 'ai-subscriber',
        payload: { user_id: userId, strategy_id: strategyId, tactics_generated: 0 },
      }), logger);
      return;
    }

    try {
      logger.info({ eventType: 'strategy.activated', strategyId }, 'ai-subscriber: generating tactics for strategy');

      // Get latest version
      const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
      const latestVersion = versions[0];
      if (!latestVersion) {
        logger.warn({ strategyId }, 'ai-subscriber: strategy has no versions, skipping');
        return;
      }

      const strategy = await strategyRepo.findById(strategyId);
      if (!strategy) return;

      // Generate tactics via shared service (includes symbol universe extraction)
      const result = await generateTacticsForVersion(
        strategy.name,
        latestVersion.id,
        latestVersion.assetAllocation as Record<string, unknown>,
        latestVersion.riskParameters as Record<string, unknown>,
        latestVersion.constraints as Record<string, unknown> | null,
        userId,
        event.trace_id,
        container,
        undefined,
        latestVersion.backtestConfig as Record<string, unknown> | null,
      );

      logger.info({ eventType: 'strategy.activated', strategyId, tacticsGenerated: result.tactics.length }, 'ai-subscriber: tactics generated, emitting strategy.tactics_ready');

      // Emit tactics_ready so task-subscriber can safely generate tasks
      safePublish(eventBus, createDomainEvent({
        event_type: 'strategy.tactics_ready',
        trace_id: event.trace_id,
        actor_id: userId,
        actor_type: 'system',
        source_module: 'ai-subscriber',
        payload: { user_id: userId, strategy_id: strategyId, tactics_generated: result.tactics.length },
      }), logger);
    } catch (err) {
      logger.error({ err, eventType: 'strategy.activated', strategyId }, 'ai-subscriber: strategy.activated failed');
    }
  });
}
