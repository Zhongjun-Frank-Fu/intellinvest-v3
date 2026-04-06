/**
 * Portfolio Event Subscribers — Handles cascading updates from strategy changes to linked portfolios.
 *
 * Events handled:
 *   strategy.refined       → notify linked portfolios about allocation changes
 *   strategy.version.created → suggest rebalance if portfolio is linked
 *   task.completed.feedback → record pending position change for buy/sell tasks
 */

import type { DomainEvent } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';
import type { Container } from '../container.js';

export function registerPortfolioSubscribers(container: Container, logger: FastifyBaseLogger) {
  const { eventBus, portfolioRepo, notificationRepo, strategyRepo } = container;

  // ── Strategy refined → notify linked portfolio owners ──
  eventBus.subscribe('strategy.refined', async (event: DomainEvent) => {
    const payload = event.payload as {
      strategy_id: string;
      version_id: string;
      from_version?: number;
      to_version?: number;
    };
    const userId = event.actor_id;

    try {
      // Find portfolios linked to this strategy
      const linkedPortfolios = await portfolioRepo.findByLinkedStrategyId(payload.strategy_id);
      if (linkedPortfolios.length === 0) return;

      // Load strategy name for notification
      const strategy = await strategyRepo.findById(payload.strategy_id);
      const strategyName = strategy ? (strategy as Record<string, unknown>).name as string : 'Unknown';

      // Create rebalance review notification for each linked portfolio
      for (const portfolio of linkedPortfolios) {
        const portfolioName = (portfolio as Record<string, unknown>).name as string;

        await notificationRepo.create({
          userId,
          type: 'warning',
          title: 'Rebalance Review Needed',
          description: `Strategy "${strategyName}" was refined (v${payload.from_version ?? '?'} → v${payload.to_version ?? '?'}). Portfolio "${portfolioName}" may need rebalancing to match the updated allocation.`,
          href: `/portfolio?highlight=${(portfolio as Record<string, unknown>).id}`,
        });
      }

      logger.info(
        { eventType: 'strategy.refined', strategyId: payload.strategy_id, linkedPortfolios: linkedPortfolios.length },
        `portfolio-subscriber: notified ${linkedPortfolios.length} linked portfolio(s) about strategy refinement`,
      );
    } catch (err) {
      logger.error({ err, eventType: 'strategy.refined', strategyId: payload.strategy_id }, 'portfolio-subscriber: strategy.refined failed');
    }
  });

  // ── Task completed with buy/sell action → record pending position change ──
  eventBus.subscribe('task.completed.feedback', async (event: DomainEvent) => {
    const payload = event.payload as {
      daily_task_id: string;
      task_id: string;
      action_type: string;
      target_asset: string;
      target_quantity: string | null;
    };
    const userId = event.actor_id;

    try {
      // Create a notification for the portfolio owner about the trade completion
      await notificationRepo.create({
        userId,
        type: 'info',
        title: `${payload.action_type === 'buy' ? 'Buy' : 'Sell'} Task Completed`,
        description: `${payload.action_type === 'buy' ? 'Purchased' : 'Sold'} ${payload.target_asset}${payload.target_quantity ? ` (qty: ${payload.target_quantity})` : ''}. Review your portfolio to confirm the position.`,
        href: '/portfolio',
      });

      logger.info(
        { eventType: 'task.completed.feedback', action: payload.action_type, asset: payload.target_asset },
        'portfolio-subscriber: task.completed.feedback — notified user',
      );
    } catch (err) {
      logger.error({ err, eventType: 'task.completed.feedback' }, 'portfolio-subscriber: task.completed.feedback failed');
    }
  });
}
