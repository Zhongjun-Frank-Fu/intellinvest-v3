/**
 * Chat→Execution Bridge Handler
 *
 * Handles execution commands detected in chat messages.
 * Sub-intents: list_pending, create_intent, approve, reject.
 *
 * Safety: approve/reject are NOT performed from chat — we return a card
 * that directs the user to the execution page for explicit confirmation.
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';

/** Recognised execution sub-intents. */
type ExecutionSubIntent = 'list_pending' | 'create_intent' | 'approve' | 'reject';

/**
 * Extract sub-intent and parameters from chatOutput.
 */
function extractExecutionParams(chatOutput: Record<string, unknown>): {
  subIntent: ExecutionSubIntent;
  symbol: string | null;
  intentType: 'buy' | 'sell' | 'rebalance' | null;
  quantity: string | null;
  portfolioName: string | null;
  rationale: string | null;
  riskLevel: 'low' | 'medium' | 'high';
  intentId: string | null;
} {
  const intent = chatOutput.intent as Record<string, unknown> | undefined;
  const params =
    (chatOutput.setup_result as Record<string, unknown> | undefined) ??
    (chatOutput.parameters as Record<string, unknown> | undefined) ??
    {};

  const rawSub =
    (intent?.target_command as string | undefined) ??
    (params.intent_subtype as string | undefined) ??
    'list_pending';
  const subIntent = (
    ['list_pending', 'create_intent', 'approve', 'reject'] as const
  ).includes(rawSub as ExecutionSubIntent)
    ? (rawSub as ExecutionSubIntent)
    : 'list_pending';

  const symbol =
    ((params.symbol as string | undefined) ?? (intent?.symbol as string | undefined) ?? null)
      ?.toUpperCase() ?? null;

  const rawType = (params.intent_type as string | undefined) ?? null;
  const intentType =
    rawType && ['buy', 'sell', 'rebalance'].includes(rawType)
      ? (rawType as 'buy' | 'sell' | 'rebalance')
      : null;

  const quantity = (params.quantity as string | undefined) ?? null;
  const portfolioName = (params.portfolio_name as string | undefined) ?? null;
  const rationale = (params.rationale as string | undefined) ?? null;

  const rawRisk = (params.risk_level as string | undefined) ?? 'medium';
  const riskLevel = (['low', 'medium', 'high'] as const).includes(
    rawRisk as 'low' | 'medium' | 'high',
  )
    ? (rawRisk as 'low' | 'medium' | 'high')
    : 'medium';

  const intentId = (params.intent_id as string | undefined) ?? null;

  return { subIntent, symbol, intentType, quantity, portfolioName, rationale, riskLevel, intentId };
}

/**
 * Main handler: Chat→Execution bridge.
 *
 * Called from command-dispatcher when intent.target_module = "execution".
 */
export async function handleExecutionCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { executionRepo, portfolioRepo } = container;
  const userId = request.user.sub;
  const extracted = extractExecutionParams(chatOutput);

  // Pattern B: EC ticker → symbol fallback
  if (!extracted.symbol && enrichedContext && enrichedContext.tickers.length > 0) {
    const topTicker = enrichedContext.tickers[0]!;
    if (topTicker.confidence >= 0.85) {
      extracted.symbol = topTicker.ticker.toUpperCase();
    }
  }

  // Pattern B: EC risk_preference → riskLevel fallback
  if (extracted.riskLevel === 'medium' && enrichedContext?.risk_preference) {
    const riskMap: Record<string, 'low' | 'medium' | 'high'> = {
      conservative: 'low',
      moderate: 'medium',
      aggressive: 'high',
    };
    const mapped = riskMap[enrichedContext.risk_preference];
    if (mapped) extracted.riskLevel = mapped;
  }

  try {
    switch (extracted.subIntent) {
      // ── List pending intents ────────────────────────────────
      case 'list_pending': {
        const [intents, total] = await Promise.all([
          executionRepo.findPendingByUserId(userId, 10, 0),
          executionRepo.countPendingByUserId(userId),
        ]);

        if (intents.length === 0) {
          return ok(request, {
            response_text: 'You have no pending execution intents.',
            card_data: {
              card_type: 'execution_pending',
              intents: [],
              total: 0,
            },
          });
        }

        return ok(request, {
          response_text: `You have ${total} pending execution intent${total === 1 ? '' : 's'}.`,
          card_data: {
            card_type: 'execution_pending',
            total,
            intents: intents.map((i) => {
              const rec = i as Record<string, unknown>;
              return {
                id: rec.id,
                intent_type: rec.intentType,
                symbol: rec.symbol,
                quantity: rec.quantity,
                risk_level: rec.riskLevel,
                rationale: rec.rationale ?? null,
                proposed_by: rec.proposedBy,
                created_at: rec.createdAt,
              };
            }),
            href: '/execution',
          },
        });
      }

      // ── Create intent (propose a trade) ─────────────────────
      case 'create_intent': {
        // Validate required fields
        if (!extracted.symbol) {
          return ok(request, {
            response_text:
              'Please specify the stock symbol for the trade (e.g. "buy 10 shares of AAPL").',
            card_data: null,
          });
        }
        if (!extracted.intentType) {
          return ok(request, {
            response_text:
              'Please specify the action: buy, sell, or rebalance.',
            card_data: null,
          });
        }
        if (!extracted.quantity) {
          return ok(request, {
            response_text: `How many shares of ${extracted.symbol} would you like to ${extracted.intentType}?`,
            card_data: null,
          });
        }

        // Resolve portfolio
        const portfolios = await portfolioRepo.findActiveByUserId(userId);
        if (portfolios.length === 0) {
          return ok(request, {
            response_text:
              'You need to create a portfolio first before proposing trades. Try saying "create a portfolio".',
            card_data: null,
          });
        }

        let portfolio = portfolios[0]!;
        if (extracted.portfolioName) {
          const match = portfolios.find(
            (p) =>
              p.name.toLowerCase().includes(extracted.portfolioName!.toLowerCase()),
          );
          if (match) portfolio = match;
        }

        const intent = await executionRepo.createIntent({
          userId,
          portfolioId: portfolio.id,
          intentType: extracted.intentType,
          symbol: extracted.symbol,
          quantity: extracted.quantity,
          rationale: extracted.rationale ?? undefined,
          riskLevel: extracted.riskLevel,
          proposedBy: 'ai',
        });

        return ok(request, {
          response_text: `Trade proposal created: ${extracted.intentType.toUpperCase()} ${extracted.quantity} shares of ${extracted.symbol}. Please review and approve it on the execution page.`,
          card_data: {
            card_type: 'execution_created',
            intent_id: intent.id,
            intent_type: intent.intentType,
            symbol: intent.symbol,
            quantity: intent.quantity,
            risk_level: intent.riskLevel,
            portfolio_id: portfolio.id,
            portfolio_name: portfolio.name,
            status: 'proposed',
            href: '/execution',
          },
        });
      }

      // ── Approve / Reject — safety redirect ─────────────────
      case 'approve':
      case 'reject': {
        // For safety, we do NOT execute approve/reject from chat.
        // Instead, direct the user to the execution page.
        const action = extracted.subIntent === 'approve' ? 'approve' : 'reject';
        const pendingCount = await executionRepo.countPendingByUserId(userId);

        return ok(request, {
          response_text:
            `For security, trade ${action} actions must be confirmed on the Execution page. ` +
            `You currently have ${pendingCount} pending intent${pendingCount === 1 ? '' : 's'}.`,
          card_data: {
            card_type: 'execution_action_required',
            action,
            intent_id: extracted.intentId,
            pending_count: pendingCount,
            href: '/execution',
          },
        });
      }

      default: {
        return null;
      }
    }
  } catch (err) {
    request.log.error(
      { err, subIntent: extracted.subIntent },
      'execution-handler: unexpected error',
    );
    return { __command_failed: true };
  }
}
