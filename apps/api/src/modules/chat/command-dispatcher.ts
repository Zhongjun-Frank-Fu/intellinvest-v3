/**
 * Command Dispatcher — Unified routing for Chat→Module bridges.
 *
 * Replaces the per-module if-chain in routes.ts with a lookup table.
 * To add a new module: import its handler and add to HANDLER_MAP.
 *
 * Phase 2: Semantic Context Propagation — all handlers now receive
 * EnrichedContext from the semantic pipeline so that pre-extracted
 * tickers, sectors, risk_preference, time_horizon, and style_hints
 * flow into strategy/task/portfolio/report generation.
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import type { EnrichedContext } from './hsm/message-decomposer.js';
import { handleStrategyGeneration } from './strategy-handler.js';
import { handleGoalCommand } from './goal-handler.js';
import { handleTaskCommand } from './task-handler.js';
import { handleReportCommand } from './report-handler.js';
import { handlePortfolioCommand } from './portfolio-handler.js';
import { handleMarketCommand } from './market-handler.js';
import { handleExecutionCommand } from './execution-handler.js';

type HandlerFn = (
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: EnrichedContext | null,
) => Promise<unknown>;

/**
 * Module → handler function mapping.
 * Add new modules here — no need to touch routes.ts.
 */
const HANDLER_MAP: Record<string, HandlerFn> = {
  strategy: handleStrategyGeneration,
  goal: handleGoalCommand,
  task: handleTaskCommand,
  report: handleReportCommand,
  portfolio: handlePortfolioCommand,
  market: handleMarketCommand,
  execution: handleExecutionCommand,
};

interface Intent {
  category?: string;
  target_module?: string;
  target_command?: string;
}

/**
 * Dispatch a command intent to the appropriate module handler.
 * Returns the handler result if dispatched, or null if no handler matched.
 */
// Intents that should NEVER be dispatched as commands even if AI returns category:'command'
const QUERY_ONLY_INTENTS = new Set([
  'comparison', 'today-tasks', 'goal-progress', 'report-list',
  'dividend-analysis', 'etf-analysis', 'allocation-review',
  'education', 'fear-concern',
]);

export function dispatchCommand(
  intent: Intent | null | undefined,
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: EnrichedContext | null,
): Promise<unknown> | null {
  if (!intent || intent.category !== 'command' || !intent.target_module) {
    return null;
  }
  // Sprint 1: Block query-only intents from being dispatched as commands
  const detectedIntent = (chatOutput as Record<string, unknown>).detected_intent as string | undefined
    ?? intent.target_command;
  if (detectedIntent && QUERY_ONLY_INTENTS.has(detectedIntent)) {
    return null;
  }

  const handler = HANDLER_MAP[intent.target_module];
  if (!handler) return null;

  // Wrap handler with error resilience — returns null on failure so caller falls through to AI text
  return handler(request, reply, userMessage, chatOutput, container, enrichedContext)
    .then((result) => {
      // Check if handler returned an error response
      if (result && typeof result === 'object' && 'success' in (result as Record<string, unknown>) && (result as Record<string, unknown>).success === false) {
        request.log.warn({ targetModule: intent.target_module }, 'command-dispatcher: handler returned error, signaling fallthrough');
        return { __command_failed: true, original: result };
      }
      return result;
    })
    .catch((err) => {
      request.log.warn({ err, targetModule: intent.target_module }, 'command-dispatcher: handler threw, signaling fallthrough');
      return { __command_failed: true };
    });
}
