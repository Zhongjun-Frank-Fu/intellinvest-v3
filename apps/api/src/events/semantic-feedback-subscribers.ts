/**
 * Semantic Feedback Subscribers — Phase 5 Feedback Loop.
 *
 * Listens to user action events (task completed/skipped, strategy activated,
 * execution approved/rejected) and records feedback signals that link
 * the action outcome to the tickers/sectors involved.
 *
 * These signals are later used by `augmentWithHistory()` to adjust
 * confidence scores in EC augmentation — boosting patterns the user
 * engages with positively and suppressing rejected/skipped patterns.
 *
 * Events handled:
 *   task.completed         → positive signal for target_asset ticker
 *   task.skipped           → negative signal for target_asset ticker
 *   strategy.activated     → positive signal for strategy's tactic tickers
 *   execution.approved     → positive signal for execution symbol
 *   execution.rejected     → negative signal for execution symbol
 */

import type { DomainEvent, IEventBus } from '@intellinvest/domain/events';
import type { FastifyBaseLogger } from 'fastify';
import type { Container } from '../container.js';

export function registerSemanticFeedbackSubscribers(container: Container, logger: FastifyBaseLogger) {
  const { eventBus, dailyTaskRepo, tacticRepo, semanticContextRepo } = container;

  // ── Task completed → positive feedback for target asset ──
  eventBus.subscribe('task.completed', async (event: DomainEvent) => {
    const payload = event.payload as { daily_task_id: string; task_id: string };
    const userId = event.actor_id;
    try {
      const dt = await dailyTaskRepo.findByIdAndUser(payload.daily_task_id, userId);
      if (!dt?.task?.targetAsset) return;

      await semanticContextRepo.recordFeedback({
        userId,
        signalType: 'task_completed',
        outcome: 'positive',
        tickers: [String(dt.task.targetAsset)],
        sectors: [],
        sourceEntityId: payload.task_id,
        traceId: event.trace_id,
      });

      logger.debug(
        { ticker: dt.task.targetAsset, taskId: payload.task_id },
        'semantic-feedback: task.completed → positive signal',
      );
    } catch (err) {
      logger.warn({ err }, 'semantic-feedback: task.completed handler failed');
    }
  });

  // ── Task skipped → negative feedback for target asset ──
  eventBus.subscribe('task.skipped', async (event: DomainEvent) => {
    const payload = event.payload as { daily_task_id: string; task_id: string };
    const userId = event.actor_id;
    try {
      const dt = await dailyTaskRepo.findByIdAndUser(payload.daily_task_id, userId);
      if (!dt?.task?.targetAsset) return;

      await semanticContextRepo.recordFeedback({
        userId,
        signalType: 'task_skipped',
        outcome: 'negative',
        tickers: [String(dt.task.targetAsset)],
        sectors: [],
        sourceEntityId: payload.task_id,
        traceId: event.trace_id,
      });

      logger.debug(
        { ticker: dt.task.targetAsset, taskId: payload.task_id },
        'semantic-feedback: task.skipped → negative signal',
      );
    } catch (err) {
      logger.warn({ err }, 'semantic-feedback: task.skipped handler failed');
    }
  });

  // ── Strategy activated → positive feedback for strategy's tactic target assets ──
  eventBus.subscribe('strategy.activated', async (event: DomainEvent) => {
    const payload = event.payload as { user_id: string; strategy_id: string };
    try {
      const tactics = await tacticRepo.findByStrategyId(payload.strategy_id);
      const tickers: string[] = [];
      for (const t of tactics) {
        if (t.targetAsset) tickers.push(String(t.targetAsset));
      }

      if (tickers.length === 0) return;

      await semanticContextRepo.recordFeedback({
        userId: payload.user_id,
        signalType: 'strategy_activated',
        outcome: 'positive',
        tickers: [...new Set(tickers)], // deduplicate
        sectors: [],
        sourceEntityId: payload.strategy_id,
        traceId: event.trace_id,
      });

      logger.debug(
        { tickers, strategyId: payload.strategy_id },
        'semantic-feedback: strategy.activated → positive signal',
      );
    } catch (err) {
      logger.warn({ err }, 'semantic-feedback: strategy.activated handler failed');
    }
  });

  // ── Execution approved → positive feedback ──
  eventBus.subscribe('execution.approved', async (event: DomainEvent) => {
    const payload = event.payload as { intent_id: string; symbol?: string };
    const userId = event.actor_id;
    try {
      if (!payload.symbol) return;

      await semanticContextRepo.recordFeedback({
        userId,
        signalType: 'execution_approved',
        outcome: 'positive',
        tickers: [payload.symbol],
        sectors: [],
        sourceEntityId: payload.intent_id,
        traceId: event.trace_id,
      });

      logger.debug(
        { symbol: payload.symbol, intentId: payload.intent_id },
        'semantic-feedback: execution.approved → positive signal',
      );
    } catch (err) {
      logger.warn({ err }, 'semantic-feedback: execution.approved handler failed');
    }
  });

  // ── Execution rejected → negative feedback ──
  eventBus.subscribe('execution.rejected', async (event: DomainEvent) => {
    const payload = event.payload as { intent_id: string; symbol?: string };
    const userId = event.actor_id;
    try {
      if (!payload.symbol) return;

      await semanticContextRepo.recordFeedback({
        userId,
        signalType: 'execution_rejected',
        outcome: 'negative',
        tickers: [payload.symbol],
        sectors: [],
        sourceEntityId: payload.intent_id,
        traceId: event.trace_id,
      });

      logger.debug(
        { symbol: payload.symbol, intentId: payload.intent_id },
        'semantic-feedback: execution.rejected → negative signal',
      );
    } catch (err) {
      logger.warn({ err }, 'semantic-feedback: execution.rejected handler failed');
    }
  });

  logger.info('semantic-feedback: registered 5 feedback signal subscribers');
}
