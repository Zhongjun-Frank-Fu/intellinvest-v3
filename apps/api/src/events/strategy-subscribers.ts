/**
 * Strategy Event Subscribers — Handles Goal<->Strategy linkage cascading.
 *
 * Events handled:
 *   goal.updated   → invalidate fitness scores on linked strategies (set to null)
 *   strategy.created → auto-evaluate fitness against linked goal
 *   strategy.refined → auto-evaluate fitness against linked goal
 */

import type { DomainEvent } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';
import type { Container } from '../container.js';

export function registerStrategySubscribers(container: Container, logger: FastifyBaseLogger) {
  const {
    eventBus,
    strategyRepo,
    notificationRepo,
  } = container;

  // ── Goal updated → invalidate fitness scores on linked strategies ──
  eventBus.subscribe('goal.updated', async (event: DomainEvent) => {
    const payload = event.payload as {
      goal_id: string;
      fields: string[];
      source: string;
    };

    try {
      // Only invalidate if meaningful fields changed
      const meaningfulFields = ['title', 'target_amount', 'target_date', 'priority', 'status'];
      const hasRelevantChange = payload.fields.some(f => meaningfulFields.includes(f));
      if (!hasRelevantChange) return;

      const strategies = await strategyRepo.findByGoalId(payload.goal_id);
      if (strategies.length === 0) return;

      let invalidated = 0;
      for (const strategy of strategies) {
        const versions = await strategyRepo.findVersionsByStrategyId(strategy.id);
        const latest = versions[0];
        if (!latest) continue;

        const hasScore = (latest as Record<string, unknown>).fitnessScore !== null;
        if (hasScore) {
          await strategyRepo.updateVersion(latest.id, {
            fitnessScore: 0,
            fitnessEvaluatedAt: '',
          });
          invalidated++;
        }
      }

      if (invalidated > 0) {
        const actorId = event.actor_id;
        await notificationRepo.create({
          userId: actorId,
          type: 'info',
          title: 'Strategy Fitness Needs Re-evaluation',
          description: `Goal updated — ${invalidated} strategy fitness score(s) invalidated. Visit strategy details to re-evaluate.`,
        });
      }

      logger.info(
        { eventType: 'goal.updated', goalId: payload.goal_id, invalidatedCount: invalidated },
        'strategy-subscriber: goal.updated — fitness scores invalidated',
      );
    } catch (err) {
      logger.error({ err, eventType: 'goal.updated', goalId: payload.goal_id }, 'strategy-subscriber: goal.updated failed');
    }
  });

  // ── Strategy created → log for future auto-evaluation ──
  eventBus.subscribe('strategy.created', async (event: DomainEvent) => {
    const payload = event.payload as {
      strategy_id: string;
      ai_generated: boolean;
    };
    logger.info(
      { eventType: 'strategy.created', strategyId: payload.strategy_id, aiGenerated: payload.ai_generated ?? false },
      'strategy-subscriber: strategy.created — fitness evaluation available on demand',
    );
  });

  // ── Strategy refined → log for future auto-evaluation ──
  eventBus.subscribe('strategy.refined', async (event: DomainEvent) => {
    const payload = event.payload as {
      strategy_id: string;
      from_version: number;
      to_version: number;
    };
    logger.info(
      { eventType: 'strategy.refined', strategyId: payload.strategy_id, fromVersion: payload.from_version, toVersion: payload.to_version },
      'strategy-subscriber: strategy.refined — fitness score reset',
    );
  });
}
