/**
 * Chat→Portfolio Bridge Handler (FEAT-14 / PT-12)
 *
 * Handles portfolio commands detected in chat messages.
 * Sub-intents: create, add_position, remove_position, review, optimize, link_strategy, delete
 */
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { safePublish } from '../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import {
  MAX_PORTFOLIOS_PER_USER,
  PORTFOLIO_DEFAULT_CASH,
  PORTFOLIO_CASH_SYMBOL,
  PORTFOLIO_SETUP_TIMEOUT_MS,
  PORTFOLIO_REVIEW_TIMEOUT_MS,
} from '@intellinvest/config';

/** AI setup output shape */
interface SetupOutput {
  intent_subtype: string;
  portfolio_name: string | null;
  initial_cash: string | null;
  base_currency: string | null;
  symbol: string | null;
  quantity: string | null;
  asset_type: string | null;
  strategy_name: string | null;
  confidence: number;
}

/**
 * Resolve a portfolio by name or return the first active one.
 */
async function resolvePortfolio(
  portfolioRepo: Container['portfolioRepo'],
  userId: string,
  portfolioName: string | null,
) {
  const portfolios = await portfolioRepo.findActiveByUserId(userId);
  if (portfolios.length === 0) return null;

  if (portfolioName) {
    const match = portfolios.find(
      (p) => p.name.toLowerCase().includes(portfolioName.toLowerCase()),
    );
    return match ?? portfolios[0];
  }
  return portfolios[0];
}

/**
 * Build positions summary text for AI prompts.
 */
function buildPositionsSummary(positions: Array<Record<string, unknown>>): string {
  if (positions.length === 0) return 'No positions';
  return positions
    .map((p) => {
      const sym = p.symbol as string;
      if (sym === PORTFOLIO_CASH_SYMBOL) return `- CASH: ${p.quantity}`;
      return `- ${sym} (${p.assetType}): qty=${p.quantity}, cost_basis=${p.costBasis}, current_price=${p.currentPrice ?? 'N/A'}, market_value=${p.marketValue ?? 'N/A'}`;
    })
    .join('\n');
}

/**
 * Main handler: Chat→Portfolio bridge.
 */
export async function handlePortfolioCommand(
  request: FastifyRequest,
  reply: FastifyReply,
  userMessage: string,
  chatOutput: Record<string, unknown>,
  container: Container,
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
): Promise<unknown> {
  const { orchestrator, portfolioRepo, strategyRepo, eventBus } = container;
  const userId = request.user.sub;

  if (!orchestrator) {
    reply.status(503);
    return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
  }

  try {
    // ─── 1. Load context ─────────────────────────────────────
    const existingPortfolios = await portfolioRepo.findActiveByUserId(userId);
    const portfoliosStr = existingPortfolios.length > 0
      ? existingPortfolios.map((p) => `- ${p.name} (${p.portfolioType}, ${p.baseCurrency})`).join('\n')
      : 'No portfolios';

    const strategies = await strategyRepo.findByUserId(userId, 10, 0);
    const strategiesStr = strategies.length > 0
      ? strategies.map((s: Record<string, unknown>) => `- ${s.name} (id: ${s.id}, status: ${s.status})`).join('\n')
      : 'No strategies';

    // ─── 2. AI parameter extraction ──────────────────────────
    // Pattern A: Build semantic hints from EnrichedContext for AI prompt
    const semanticHints: string[] = [];
    if (enrichedContext) {
      if (enrichedContext.tickers.length > 0) {
        semanticHints.push(`[Pre-detected tickers: ${enrichedContext.tickers.map(t => t.ticker).join(', ')}]`);
      }
      if (enrichedContext.sectors.length > 0) {
        semanticHints.push(`[Pre-detected sectors: ${enrichedContext.sectors.map(s => s.name_en).join(', ')}]`);
      }
      if (enrichedContext.risk_preference) {
        semanticHints.push(`[Pre-detected risk preference: ${enrichedContext.risk_preference}]`);
      }
    }
    const contextWithHints = semanticHints.length > 0
      ? `${portfoliosStr}\n--- Semantic analysis ---\n${semanticHints.join('\n')}`
      : portfoliosStr;

    const setupResult = await orchestrator.execute({
      use_case: 'portfolio.setup',
      input: {
        user_message: userMessage,
        existing_portfolios: contextWithHints,
        active_strategies: strategiesStr,
      },
      user_id: userId,
      trace_id: request.traceId,
      options: { timeout_ms: PORTFOLIO_SETUP_TIMEOUT_MS },
    });

    const setup = setupResult.output as SetupOutput;

    // Pattern B: EC fallback — fill symbol if AI missed it but EC detected tickers
    if (!setup.symbol && enrichedContext && enrichedContext.tickers.length > 0) {
      const topTicker = enrichedContext.tickers[0]!;
      if (topTicker.confidence >= 0.85) {
        setup.symbol = topTicker.ticker;
      }
    }

    // ─── 3. Route to sub-handler ─────────────────────────────
    switch (setup.intent_subtype) {
      case 'create':
        return await handleCreate(request, userId, setup, portfolioRepo, eventBus, setupResult);
      case 'add_position':
        return await handleAddPosition(request, userId, setup, portfolioRepo, eventBus, setupResult);
      case 'remove_position':
        return await handleRemovePosition(request, userId, setup, portfolioRepo, eventBus, setupResult);
      case 'review':
        return await handleReview(request, userId, setup, container, setupResult);
      case 'optimize':
        return await handleOptimize(request, userMessage, userId, setup, container, setupResult, enrichedContext);
      case 'link_strategy':
        return await handleLinkStrategy(request, userId, setup, container, setupResult);
      case 'delete':
        return await handleDelete(request, userId, setup, portfolioRepo, eventBus, setupResult);
      default:
        return ok(request, {
          response_text: '我不太确定您想对组合做什么操作。您可以说"创建组合"、"查看组合"、"优化组合"等。',
          intent: { category: 'command', target_module: 'portfolio', confidence: 0.5 },
          suggested_actions: [
            { action_type: 'navigate', label: '管理组合', href: '/portfolio' },
          ],
          card_data: null,
          emotion: 'neutral',
          ai_run_id: setupResult.ai_run_id,
          usage: setupResult.usage,
        });
    }
  } catch (err) {
    console.error('[chat/portfolio-handler] Portfolio command failed:', err);
    reply.status(500);
    return fail(request, 'AI_ERROR', 'Portfolio operation failed. Please try again or visit the Portfolio page.');
  }
}

// ─── Sub-handlers ────────────────────────────────────────────

async function handleCreate(
  request: FastifyRequest,
  userId: string,
  setup: SetupOutput,
  portfolioRepo: Container['portfolioRepo'],
  eventBus: Container['eventBus'],
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
) {
  // Check limit
  const count = await portfolioRepo.countByUserId(userId);
  if (count >= MAX_PORTFOLIOS_PER_USER) {
    return ok(request, {
      response_text: `您已有 ${count} 个组合，已达上限 (${MAX_PORTFOLIOS_PER_USER})。请先删除一个组合再创建新的。`,
      intent: { category: 'command', target_module: 'portfolio', target_command: 'create', confidence: 0.9 },
      suggested_actions: [{ action_type: 'navigate', label: '管理组合', href: '/portfolio' }],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const initialCash = setup.initial_cash ?? PORTFOLIO_DEFAULT_CASH;
  const name = setup.portfolio_name ?? `Paper Portfolio ${count + 1}`;

  const portfolio = await portfolioRepo.create({
    userId,
    name,
    portfolioType: 'paper',
    baseCurrency: setup.base_currency ?? 'USD',
    initialCash,
  });

  // Create CASH position
  await portfolioRepo.createPosition({
    portfolioId: portfolio.id,
    symbol: PORTFOLIO_CASH_SYMBOL,
    assetType: 'cash',
    quantity: initialCash,
    costBasis: initialCash,
  });

  await safePublish(eventBus, createDomainEvent({
    event_type: 'portfolio.created',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, name, source: 'chat' },
  }), request.log);

  const positions = await portfolioRepo.findAllPositions(portfolio.id);

  return ok(request, {
    response_text: `已为您创建模拟组合「${name}」，初始资金 ${initialCash} ${setup.base_currency ?? 'USD'}。您现在可以开始添加持仓。`,
    intent: { category: 'command', target_module: 'portfolio', target_command: 'create', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看组合', href: '/portfolio' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'portfolio_created',
      title: name,
      data: {
        portfolio_id: portfolio.id,
        name,
        portfolio_type: portfolio.portfolioType,
        base_currency: portfolio.baseCurrency,
        initial_cash: initialCash,
        positions,
      },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

async function handleAddPosition(
  request: FastifyRequest,
  userId: string,
  setup: SetupOutput,
  portfolioRepo: Container['portfolioRepo'],
  eventBus: Container['eventBus'],
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
) {
  if (!setup.symbol || !setup.quantity) {
    return ok(request, {
      response_text: '请告诉我要买入的股票代码和数量。例如："买入100股AAPL"',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'add_position', confidence: 0.7 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const portfolio = await resolvePortfolio(portfolioRepo, userId, setup.portfolio_name);
  if (!portfolio) {
    return ok(request, {
      response_text: '您还没有任何组合。请先说"创建组合"来建立一个模拟投资组合。',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'add_position', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const symbol = setup.symbol.toUpperCase();
  if (symbol === PORTFOLIO_CASH_SYMBOL) {
    return ok(request, {
      response_text: 'CASH 仓位由系统自动管理，无法手动添加。',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'add_position', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const quantity = setup.quantity;
  const assetType = (setup.asset_type as 'stock' | 'etf' | 'bond' | 'crypto') ?? 'stock';

  // Estimate cost (simplified: quantity × 1 for now, real prices from market data later)
  const estimatedCostPerUnit = '100'; // Placeholder — will be replaced by market data
  const totalCost = String(Number(quantity) * Number(estimatedCostPerUnit));

  // Check cash
  const cashPosition = await portfolioRepo.findPositionBySymbol(portfolio.id, PORTFOLIO_CASH_SYMBOL);
  const availableCash = Number(cashPosition?.quantity ?? '0');
  if (Number(totalCost) > availableCash) {
    return ok(request, {
      response_text: `现金不足。可用现金: ${availableCash}，预估需要: ${totalCost}。请减少数量或先添加资金。`,
      intent: { category: 'command', target_module: 'portfolio', target_command: 'add_position', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Check for existing position (merge)
  const existingPos = await portfolioRepo.findPositionBySymbol(portfolio.id, symbol);
  let position;
  if (existingPos) {
    const oldQty = Number(existingPos.quantity);
    const oldCost = Number(existingPos.costBasis);
    const newQty = oldQty + Number(quantity);
    const newCost = oldCost + Number(totalCost);
    position = await portfolioRepo.updatePosition(existingPos.id, {
      quantity: String(newQty),
      costBasis: String(newCost),
    });
  } else {
    position = await portfolioRepo.createPosition({
      portfolioId: portfolio.id,
      symbol,
      assetType,
      quantity,
      costBasis: totalCost,
    });
  }

  // Deduct cash
  if (cashPosition) {
    await portfolioRepo.updatePosition(cashPosition.id, {
      quantity: String(availableCash - Number(totalCost)),
    });
  }

  await safePublish(eventBus, createDomainEvent({
    event_type: 'portfolio.position_added',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, symbol, quantity, source: 'chat' },
  }), request.log);

  return ok(request, {
    response_text: `已在「${portfolio.name}」中${existingPos ? '加仓' : '买入'} ${quantity} 股 ${symbol}。`,
    intent: { category: 'command', target_module: 'portfolio', target_command: 'add_position', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看组合', href: '/portfolio' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'portfolio_position_added',
      title: `${existingPos ? 'Added to' : 'Bought'} ${symbol}`,
      data: {
        portfolio_id: portfolio.id,
        portfolio_name: portfolio.name,
        symbol,
        quantity,
        asset_type: assetType,
        cost: totalCost,
        position,
      },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

async function handleRemovePosition(
  request: FastifyRequest,
  userId: string,
  setup: SetupOutput,
  portfolioRepo: Container['portfolioRepo'],
  eventBus: Container['eventBus'],
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
) {
  if (!setup.symbol) {
    return ok(request, {
      response_text: '请告诉我要卖出的股票代码。例如："卖出AAPL"',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'remove_position', confidence: 0.7 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const portfolio = await resolvePortfolio(portfolioRepo, userId, setup.portfolio_name);
  if (!portfolio) {
    return ok(request, {
      response_text: '您还没有任何组合。',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'remove_position', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const symbol = setup.symbol.toUpperCase();
  const position = await portfolioRepo.findPositionBySymbol(portfolio.id, symbol);
  if (!position) {
    return ok(request, {
      response_text: `在「${portfolio.name}」中未找到 ${symbol} 的持仓。`,
      intent: { category: 'command', target_module: 'portfolio', target_command: 'remove_position', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Refund cash at cost basis
  const refundAmount = Number(position.costBasis);
  const cashPosition = await portfolioRepo.findPositionBySymbol(portfolio.id, PORTFOLIO_CASH_SYMBOL);
  if (cashPosition) {
    await portfolioRepo.updatePosition(cashPosition.id, {
      quantity: String(Number(cashPosition.quantity) + refundAmount),
    });
  }

  await portfolioRepo.deletePosition(position.id);

  await safePublish(eventBus, createDomainEvent({
    event_type: 'portfolio.position_removed',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, symbol, source: 'chat' },
  }), request.log);

  return ok(request, {
    response_text: `已从「${portfolio.name}」中卖出全部 ${symbol}，${refundAmount} 已退回现金。`,
    intent: { category: 'command', target_module: 'portfolio', target_command: 'remove_position', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看组合', href: '/portfolio' },
    ],
    card_data: {
      card_type: 'portfolio_position_removed',
      title: `Sold ${symbol}`,
      data: { portfolio_id: portfolio.id, portfolio_name: portfolio.name, symbol, refunded: String(refundAmount) },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

async function handleReview(
  request: FastifyRequest,
  userId: string,
  setup: SetupOutput,
  container: Container,
  setupAiResult: { ai_run_id: string; usage: Record<string, unknown> },
) {
  const { orchestrator, portfolioRepo, strategyRepo } = container;
  const portfolio = await resolvePortfolio(portfolioRepo, userId, setup.portfolio_name);
  if (!portfolio) {
    return ok(request, {
      response_text: '您还没有任何组合。请先说"创建组合"来建立一个模拟投资组合。',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'review', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: setupAiResult.ai_run_id,
      usage: setupAiResult.usage,
    });
  }

  const positions = await portfolioRepo.findAllPositions(portfolio.id);
  const cashPos = positions.find((p) => p.symbol === PORTFOLIO_CASH_SYMBOL);

  // Build linked strategy info
  let linkedStrategy = 'None';
  if (portfolio.linkedStrategyId) {
    const strat = await strategyRepo.findById(portfolio.linkedStrategyId);
    if (strat) linkedStrategy = `${strat.name} (${strat.status})`;
  }

  // AI review call
  const reviewResult = await orchestrator!.execute({
    use_case: 'portfolio.review',
    input: {
      portfolio_name: portfolio.name,
      base_currency: portfolio.baseCurrency,
      initial_cash: portfolio.initialCash ?? PORTFOLIO_DEFAULT_CASH,
      current_cash: cashPos?.quantity ?? '0',
      positions_summary: buildPositionsSummary(positions as unknown as Array<Record<string, unknown>>),
      linked_strategy: linkedStrategy,
    },
    user_id: userId,
    trace_id: request.traceId,
    options: { timeout_ms: PORTFOLIO_REVIEW_TIMEOUT_MS },
  });

  const review = reviewResult.output as Record<string, unknown>;

  return ok(request, {
    response_text: String(review.summary ?? `这是「${portfolio.name}」的投资组合分析报告。`),
    intent: { category: 'command', target_module: 'portfolio', target_command: 'review', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看详情', href: '/portfolio' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'portfolio_review',
      title: `${portfolio.name} — Review`,
      data: {
        portfolio_id: portfolio.id,
        portfolio_name: portfolio.name,
        ...review,
      },
    },
    emotion: 'neutral',
    ai_run_id: reviewResult.ai_run_id,
    usage: {
      input_tokens: (Number(setupAiResult.usage.input_tokens) || 0) + (Number(reviewResult.usage.input_tokens) || 0),
      output_tokens: (Number(setupAiResult.usage.output_tokens) || 0) + (Number(reviewResult.usage.output_tokens) || 0),
      total_tokens: (Number(setupAiResult.usage.total_tokens) || 0) + (Number(reviewResult.usage.total_tokens) || 0),
    },
  });
}

async function handleOptimize(
  request: FastifyRequest,
  userMessage: string,
  userId: string,
  setup: SetupOutput,
  container: Container,
  setupAiResult: { ai_run_id: string; usage: Record<string, unknown> },
  enrichedContext?: import('./hsm/message-decomposer.js').EnrichedContext | null,
) {
  const { orchestrator, portfolioRepo, strategyRepo } = container;
  const portfolio = await resolvePortfolio(portfolioRepo, userId, setup.portfolio_name);
  if (!portfolio) {
    return ok(request, {
      response_text: '您还没有任何组合。请先创建一个组合再进行优化。',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'optimize', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: setupAiResult.ai_run_id,
      usage: setupAiResult.usage,
    });
  }

  const positions = await portfolioRepo.findAllPositions(portfolio.id);
  const cashPos = positions.find((p) => p.symbol === PORTFOLIO_CASH_SYMBOL);

  let linkedStrategy = 'None';
  if (portfolio.linkedStrategyId) {
    const strat = await strategyRepo.findById(portfolio.linkedStrategyId);
    if (strat) linkedStrategy = `${strat.name} (${strat.status})`;
  }

  // Enrich optimize input with semantic context (Pattern A)
  const optimizeHints: string[] = [];
  if (enrichedContext) {
    if (enrichedContext.sectors.length > 0) {
      optimizeHints.push(`Sector interest: ${enrichedContext.sectors.map(s => `${s.name_en}(${s.name_zh})`).join(', ')}`);
    }
    if (enrichedContext.style_hints.length > 0) {
      optimizeHints.push(`Style: ${enrichedContext.style_hints.map(s => s.name_en).join(', ')}`);
    }
    if (enrichedContext.risk_preference) {
      optimizeHints.push(`Risk: ${enrichedContext.risk_preference}`);
    }
  }
  const enrichedUserMessage = optimizeHints.length > 0
    ? `${userMessage}\n[Semantic context: ${optimizeHints.join('; ')}]`
    : userMessage;

  const optimizeResult = await orchestrator!.execute({
    use_case: 'portfolio.optimize',
    input: {
      portfolio_name: portfolio.name,
      base_currency: portfolio.baseCurrency,
      current_cash: cashPos?.quantity ?? '0',
      positions_summary: buildPositionsSummary(positions as unknown as Array<Record<string, unknown>>),
      linked_strategy: linkedStrategy,
      user_message: enrichedUserMessage,
    },
    user_id: userId,
    trace_id: request.traceId,
    options: { timeout_ms: PORTFOLIO_REVIEW_TIMEOUT_MS },
  });

  const optimization = optimizeResult.output as Record<string, unknown>;

  return ok(request, {
    response_text: String(optimization.analysis ?? `这是「${portfolio.name}」的优化建议。`),
    intent: { category: 'command', target_module: 'portfolio', target_command: 'optimize', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看组合', href: '/portfolio' },
    ],
    requires_confirmation: false,
    card_data: {
      card_type: 'portfolio_optimize',
      title: `${portfolio.name} — Optimization`,
      data: {
        portfolio_id: portfolio.id,
        portfolio_name: portfolio.name,
        ...optimization,
      },
    },
    emotion: 'neutral',
    ai_run_id: optimizeResult.ai_run_id,
    usage: {
      input_tokens: (Number(setupAiResult.usage.input_tokens) || 0) + (Number(optimizeResult.usage.input_tokens) || 0),
      output_tokens: (Number(setupAiResult.usage.output_tokens) || 0) + (Number(optimizeResult.usage.output_tokens) || 0),
      total_tokens: (Number(setupAiResult.usage.total_tokens) || 0) + (Number(optimizeResult.usage.total_tokens) || 0),
    },
  });
}

async function handleLinkStrategy(
  request: FastifyRequest,
  userId: string,
  setup: SetupOutput,
  container: Container,
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
) {
  const { portfolioRepo, strategyRepo, eventBus } = container;
  const portfolio = await resolvePortfolio(portfolioRepo, userId, setup.portfolio_name);
  if (!portfolio) {
    return ok(request, {
      response_text: '您还没有任何组合。请先创建一个组合。',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'link_strategy', confidence: 0.9 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  if (!setup.strategy_name) {
    // List available strategies
    const strategies = await strategyRepo.findByUserId(userId, 10, 0);
    const stratList = strategies.map((s: Record<string, unknown>) => `${s.name}`).join(', ');
    return ok(request, {
      response_text: `请指定要链接的策略名称。您的策略: ${stratList || '无可用策略'}`,
      intent: { category: 'command', target_module: 'portfolio', target_command: 'link_strategy', confidence: 0.7 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Find matching strategy
  const strategies = await strategyRepo.findByUserId(userId, 10, 0);
  const matchedStrat = strategies.find((s: Record<string, unknown>) =>
    String(s.name).toLowerCase().includes(setup.strategy_name!.toLowerCase()),
  );
  if (!matchedStrat) {
    return ok(request, {
      response_text: `未找到名为「${setup.strategy_name}」的策略。`,
      intent: { category: 'command', target_module: 'portfolio', target_command: 'link_strategy', confidence: 0.8 },
      suggested_actions: [{ action_type: 'navigate', label: '查看策略', href: '/strategies' }],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Link
  const goalId = (matchedStrat as Record<string, unknown>).goalId as string | null;
  await portfolioRepo.linkStrategy(portfolio.id, userId, String(matchedStrat.id), goalId);

  await safePublish(eventBus, createDomainEvent({
    event_type: 'portfolio.strategy_linked',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, strategy_id: matchedStrat.id, source: 'chat' },
  }), request.log);

  return ok(request, {
    response_text: `已将「${portfolio.name}」关联到策略「${matchedStrat.name}」。`,
    intent: { category: 'command', target_module: 'portfolio', target_command: 'link_strategy', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看组合', href: '/portfolio' },
    ],
    card_data: {
      card_type: 'portfolio_strategy_linked',
      title: 'Strategy Linked',
      data: {
        portfolio_id: portfolio.id,
        portfolio_name: portfolio.name,
        strategy_id: matchedStrat.id,
        strategy_name: matchedStrat.name,
      },
    },
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}

async function handleDelete(
  request: FastifyRequest,
  userId: string,
  setup: SetupOutput,
  portfolioRepo: Container['portfolioRepo'],
  eventBus: Container['eventBus'],
  aiResult: { ai_run_id: string; usage: Record<string, unknown> },
) {
  if (!setup.portfolio_name) {
    return ok(request, {
      response_text: '请指定要删除的组合名称。',
      intent: { category: 'command', target_module: 'portfolio', target_command: 'delete', confidence: 0.7 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  const portfolio = await resolvePortfolio(portfolioRepo, userId, setup.portfolio_name);
  if (!portfolio) {
    return ok(request, {
      response_text: `未找到名为「${setup.portfolio_name}」的组合。`,
      intent: { category: 'command', target_module: 'portfolio', target_command: 'delete', confidence: 0.8 },
      suggested_actions: [],
      card_data: null,
      emotion: 'neutral',
      ai_run_id: aiResult.ai_run_id,
      usage: aiResult.usage,
    });
  }

  // Cascade: delete positions first
  await portfolioRepo.deletePositionsByPortfolioId(portfolio.id);
  await portfolioRepo.delete(portfolio.id, userId);

  await safePublish(eventBus, createDomainEvent({
    event_type: 'portfolio.deleted',
    trace_id: request.traceId,
    actor_id: userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, name: portfolio.name, source: 'chat' },
  }), request.log);

  return ok(request, {
    response_text: `已删除组合「${portfolio.name}」及其所有持仓。`,
    intent: { category: 'command', target_module: 'portfolio', target_command: 'delete', confidence: 1.0 },
    suggested_actions: [
      { action_type: 'navigate', label: '查看组合', href: '/portfolio' },
    ],
    card_data: null,
    emotion: 'neutral',
    ai_run_id: aiResult.ai_run_id,
    usage: aiResult.usage,
  });
}
