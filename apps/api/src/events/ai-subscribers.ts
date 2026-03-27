import type { DomainEvent, IEventBus } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';
import type { Container } from '../container.js';

/**
 * Register AI-driven event subscribers.
 *
 * Separation of concerns:
 *   - ai-subscribers handles AI enrichment only (e.g. tactic generation via the orchestrator).
 *   - task-subscribers (in task-subscribers.ts) handles task generation via runTaskGeneration().
 *
 * This avoids duplicate task creation when both subscribers listen to the same event.
 */
export function registerAiSubscribers(container: Container, logger: FastifyBaseLogger) {
  const { eventBus, orchestrator, strategyRepo, tacticRepo } = container;

  // strategy.activated → generate tactics via AI (task generation is handled by task-subscribers.ts)
  eventBus.subscribe('strategy.activated', async (event: DomainEvent) => {
    const payload = event.payload as { user_id: string; strategy_id: string };
    const { user_id: userId, strategy_id: strategyId } = payload;

    if (!orchestrator) {
      logger.warn({ eventType: 'strategy.activated', strategyId }, 'ai-subscriber: AI orchestrator not available, skipping tactic generation');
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

      // Generate tactics via AI orchestrator
      const tacticResult = await orchestrator.execute({
        use_case: 'tactic.generate',
        input: {
          strategy: strategy.name,
          asset_allocation: JSON.stringify(latestVersion.assetAllocation),
          risk_parameters: JSON.stringify(latestVersion.riskParameters),
          constraints: JSON.stringify(latestVersion.constraints ?? {}),
        },
        user_id: userId,
        trace_id: event.trace_id,
      });

      const tacticItems = Array.isArray(tacticResult.output)
        ? (tacticResult.output as Array<Record<string, unknown>>)
        : ((tacticResult.output as Record<string, unknown>)?.tactics as Array<Record<string, unknown>> ?? []);

      const savedTactics = await tacticRepo.createMany(
        tacticItems.map((t) => ({
          strategyVersionId: latestVersion.id,
          title: String(t.title ?? 'Untitled'),
          description: String(t.description ?? ''),
          actionType: (t.action_type as 'buy' | 'sell' | 'hold' | 'rebalance' | 'monitor' | 'research') ?? 'monitor',
          targetAsset: t.target_asset ? String(t.target_asset) : undefined,
          frequency: (t.frequency as 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly') ?? 'weekly',
          priority: typeof t.priority === 'number' ? t.priority : 3,
          aiRunId: tacticResult.ai_run_id,
        })),
      );

      // NOTE: Task generation is NOT done here — it is the sole responsibility of
      // task-subscribers.ts via runTaskGeneration(). This prevents duplicate task creation.

      logger.info({ eventType: 'strategy.activated', strategyId, tacticsGenerated: savedTactics.length }, 'ai-subscriber: tactics generated for strategy');
    } catch (err) {
      logger.error({ err, eventType: 'strategy.activated', strategyId }, 'ai-subscriber: strategy.activated failed');
    }
  });
}
