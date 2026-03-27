/**
 * Portfolio Operation Flow — Multi-turn portfolio management.
 *
 * Pages: entry → collecting → confirming → executing → completed | error
 *
 * Sub-intents:
 *   - create: Collect portfolio_name + initial_cash → create portfolio + CASH position
 *   - add_position: Collect symbol + quantity → resolve portfolio → check cash → add/merge
 *   - remove_position: Identify position → refund to cash → delete
 *   - review: Load portfolio + positions → AI call portfolio.review
 *   - optimize: Similar context → AI call portfolio.optimize
 *   - link_strategy: Match strategy by name → link to portfolio
 *
 * Ported from: apps/api/src/modules/chat/portfolio-handler.ts
 */

import type { FlowDefinition, FlowContext, PageResult } from '../types.js';
import { PAGE } from '../types.js';
import { getFlowStatusText } from '../preset-texts.js';
import {
  MAX_PORTFOLIOS_PER_USER,
  PORTFOLIO_DEFAULT_CASH,
  PORTFOLIO_CASH_SYMBOL,
  PORTFOLIO_REVIEW_TIMEOUT_MS,
} from '@intellinvest/config';
import { safePublish } from '../../../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';

// ─── Sub-intent Detection ────────────────────────────────────────────────────

type PortfolioSubIntent = 'create' | 'add_position' | 'remove_position' | 'review' | 'optimize' | 'link_strategy';

function detectSubIntent(message: string): PortfolioSubIntent {
  const m = message.toLowerCase();
  if (/\b(create|创建|新建|开设|new portfolio)\b/.test(m)) return 'create';
  if (/\b(buy|add|买入|加仓|增持|add position)\b/.test(m)) return 'add_position';
  if (/\b(sell|remove|卖出|清仓|减持|remove position)\b/.test(m)) return 'remove_position';
  if (/\b(optimize|优化|rebalance|再平衡)\b/.test(m)) return 'optimize';
  if (/\b(link|关联|连接|绑定|link strategy)\b/.test(m)) return 'link_strategy';
  return 'review';
}

// ─── Parameter Extraction ────────────────────────────────────────────────────

function extractPortfolioParams(
  message: string,
  existing: Record<string, unknown>,
): Record<string, unknown> {
  const m = message.toLowerCase();
  const updates: Record<string, unknown> = {};

  // Portfolio name detection
  if (!existing.portfolio_name) {
    const namePatterns = [
      /(?:叫|名为|名字是|named?|called?)\s*[「「"']?\s*(.+?)\s*[」」"']?(?:[，。,.\n]|$)/i,
    ];
    for (const pattern of namePatterns) {
      const match = message.match(pattern);
      if (match?.[1]) {
        updates.portfolio_name = match[1].trim();
        break;
      }
    }
  }

  // Symbol detection (uppercase letters, 1-5 chars)
  if (!existing.symbol) {
    const symbolMatch = message.match(/\b([A-Z]{1,5})\b/);
    if (symbolMatch && symbolMatch[1] !== 'CASH') {
      updates.symbol = symbolMatch[1];
    }
  }

  // Quantity detection
  if (!existing.quantity) {
    const qtyMatch = message.match(/(\d+)\s*(?:股|shares?|units?|份)/i);
    if (qtyMatch) {
      updates.quantity = qtyMatch[1];
    } else {
      // Bare number after a symbol
      const bareQty = message.match(/(?:买入|buy|add|卖出|sell)\s*(\d+)/i);
      if (bareQty) updates.quantity = bareQty[1];
    }
  }

  // Initial cash detection
  if (!existing.initial_cash) {
    const cashMatch = message.match(/(?:初始资金|资金|cash|capital)\s*[：:=]?\s*[\$￥]?\s*(\d{1,3}(?:[,，]\d{3})*(?:\.\d+)?)\s*(万|k|K)?/i);
    if (cashMatch) {
      let amount = parseFloat(cashMatch[1]!.replace(/[,，]/g, ''));
      if (cashMatch[2] === '万') amount *= 10000;
      else if (cashMatch[2] === 'k' || cashMatch[2] === 'K') amount *= 1000;
      updates.initial_cash = String(amount);
    }
  }

  // Strategy name detection
  if (!existing.strategy_name) {
    const stratMatch = message.match(/(?:策略|strategy)\s*[「「"']?\s*(.+?)\s*[」」"']?(?:[，。,.\n]|$)/i);
    if (stratMatch?.[1]) {
      updates.strategy_name = stratMatch[1].trim();
    }
  }

  return updates;
}

// ─── Helper: Resolve Portfolio ───────────────────────────────────────────────

async function resolvePortfolio(
  portfolioRepo: FlowContext['container']['portfolioRepo'],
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

// ─── Helper: Build Positions Summary ─────────────────────────────────────────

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

// ─── Parameter Labels ────────────────────────────────────────────────────────

/** @i18n Subject to Translation Dictionary */
const PARAM_LABELS: Record<string, string> = {
  /** @i18n */ portfolio_name: '组合名称',
  /** @i18n */ initial_cash: '初始资金',
  /** @i18n */ symbol: '股票代码',
  /** @i18n */ quantity: '数量',
  /** @i18n */ strategy_name: '策略名称',
};

/** @i18n Subject to Translation Dictionary */
const PARAM_PROMPTS: Record<string, Record<string, string>> = {
  create: {
    /** @i18n */ portfolio_name: '请为您的组合起个名字（如"成长组合"、"稳健配置"等）',
    /** @i18n */ initial_cash: '请设置初始资金（默认 100,000 USD）',
  },
  add_position: {
    /** @i18n */ symbol: '请告诉我要买入的股票代码（如 AAPL、TSLA 等）',
    /** @i18n */ quantity: '请告诉我要买入的数量',
  },
  remove_position: {
    /** @i18n */ symbol: '请告诉我要卖出的股票代码',
  },
  link_strategy: {
    /** @i18n */ strategy_name: '请指定要关联的策略名称',
  },
};

// Required params vary by sub-intent
const REQUIRED_BY_SUBINTENT: Record<string, string[]> = {
  create: ['portfolio_name'],
  add_position: ['symbol', 'quantity'],
  remove_position: ['symbol'],
  link_strategy: ['strategy_name'],
  review: [],
  optimize: [],
};

// ─── Flow Definition ─────────────────────────────────────────────────────────

export const portfolioOperationFlow: FlowDefinition = {
  id: 'portfolio-operation',
  display_name: 'Portfolio Operation',
  intents: ['portfolio-create', 'portfolio-add-position', 'portfolio-review', 'portfolio-optimize', 'portfolio-link-strategy', 'portfolio-remove-position'],
  entry_page: PAGE.ENTRY,

  preset_mappings: (params) => {
    const mapped: Record<string, unknown> = {};
    if (params.portfolio_name) mapped.portfolio_name = params.portfolio_name;
    if (params.symbol) mapped.symbol = params.symbol;
    if (params.quantity) mapped.quantity = params.quantity;
    if (params.strategy_name) mapped.strategy_name = params.strategy_name;
    return mapped;
  },

  pages: {
    // ── ENTRY: Detect sub-intent and extract initial params ──
    [PAGE.ENTRY]: {
      id: PAGE.ENTRY,
      entry_action: async (ctx): Promise<PageResult> => {
        const subIntent = detectSubIntent(ctx.userMessage);
        const extracted = extractPortfolioParams(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted, _sub_intent: subIntent };

        // review and optimize skip to executing directly
        if (subIntent === 'review' || subIntent === 'optimize') {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...merged, _params_complete: true },
            },
          };
        }

        const required = REQUIRED_BY_SUBINTENT[subIntent] ?? [];
        const missing = required.filter(p => !merged[p]);

        return {
          response_text: '',
          awaits_input: false,
          state_updates: {
            parameters: {
              ...merged,
              _params_complete: missing.length === 0,
            },
          },
        };
      },
      transitions: [
        { condition: 'params_complete', target_page: PAGE.CONFIRMING },
        { condition: 'always', target_page: PAGE.COLLECTING },
      ],
    },

    // ── COLLECTING: Ask for missing parameters ──
    [PAGE.COLLECTING]: {
      id: PAGE.COLLECTING,
      entry_action: async (ctx): Promise<PageResult> => {
        const extracted = extractPortfolioParams(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted };
        const subIntent = String(merged._sub_intent ?? 'review');

        const required = REQUIRED_BY_SUBINTENT[subIntent] ?? [];
        const missing = required.filter(p => !merged[p]);

        if (missing.length === 0) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...merged, _params_complete: true },
            },
          };
        }

        // Ask for the next missing parameter
        const nextParam = missing[0]!;
        const subPrompts = PARAM_PROMPTS[subIntent] ?? {};
        const prompt = subPrompts[nextParam] ?? `Please provide: ${PARAM_LABELS[nextParam] ?? nextParam}`;

        // Build summary of what we already have
        const collected = required.filter(p => merged[p]);
        let summary = '';
        if (collected.length > 0) {
          /** @i18n */ summary = '已了解：\n' + collected.map(p =>
            `  ✓ ${PARAM_LABELS[p] ?? p}: ${String(merged[p])}`,
          ).join('\n') + '\n\n';
        }

        return {
          response_text: summary + prompt,
          awaits_input: true,
          state_updates: {
            parameters: merged,
            active_page: PAGE.COLLECTING,
          },
        };
      },
      transitions: [
        { condition: 'params_complete', target_page: PAGE.CONFIRMING },
      ],
    },

    // ── CONFIRMING: Show summary, wait for confirmation ──
    [PAGE.CONFIRMING]: {
      id: PAGE.CONFIRMING,
      entry_action: async (ctx): Promise<PageResult> => {
        const m = ctx.userMessage.toLowerCase();
        const isConfirm = /\b(yes|confirm|确认|好的|没问题|ok|sure|对|go)\b/.test(m);
        const isDecline = /\b(no|change|modify|修改|不对|改|wait|不)\b/.test(m);

        if (isConfirm) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...ctx.state.parameters, _user_confirmed: true },
              confirmed_params: { ...ctx.state.confirmed_params, ...ctx.state.parameters },
            },
          };
        }

        if (isDecline) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: {
                ...ctx.state.parameters,
                _user_declined: true,
                _params_complete: false,
              },
            },
          };
        }

        // First visit — show confirmation summary
        const params = ctx.state.parameters;
        const subIntent = String(params._sub_intent ?? 'review');
        const required = REQUIRED_BY_SUBINTENT[subIntent] ?? [];

        // For review/optimize, skip confirmation and go straight to executing
        if (required.length === 0) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              parameters: { ...params, _user_confirmed: true },
              confirmed_params: { ...ctx.state.confirmed_params, ...params },
            },
          };
        }

        const lines = required
          .filter(p => params[p])
          .map(p => `• ${PARAM_LABELS[p] ?? p}: ${String(params[p])}`);

        // Add optional params if present
        if (params.initial_cash && subIntent === 'create') {
          lines.push(`• ${PARAM_LABELS.initial_cash}: $${params.initial_cash}`);
        }

        const summary = lines.join('\n');
        const text = getFlowStatusText('confirming', { params_summary: summary });

        return {
          response_text: text,
          awaits_input: true,
          state_updates: {
            active_page: PAGE.CONFIRMING,
          },
        };
      },
      transitions: [
        { condition: 'user_confirmed', target_page: PAGE.EXECUTING },
        { condition: 'user_declined', target_page: PAGE.COLLECTING },
      ],
    },

    // ── EXECUTING: Route to sub-intent executor ──
    [PAGE.EXECUTING]: {
      id: PAGE.EXECUTING,
      entry_action: async (ctx): Promise<PageResult> => {
        const subIntent = ctx.state.parameters._sub_intent as PortfolioSubIntent ?? 'review';

        try {
          switch (subIntent) {
            case 'create':
              return await executeCreate(ctx);
            case 'add_position':
              return await executeAddPosition(ctx);
            case 'remove_position':
              return await executeRemovePosition(ctx);
            case 'review':
              return await executeReview(ctx);
            case 'optimize':
              return await executeOptimize(ctx);
            case 'link_strategy':
              return await executeLinkStrategy(ctx);
            default:
              return await executeReview(ctx);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unknown error';
          return {
            response_text: getFlowStatusText('error', { error_message: message }),
            awaits_input: true,
            state_updates: {
              active_page: PAGE.ERROR,
              error_stack: [
                ...ctx.state.error_stack,
                { page: PAGE.EXECUTING, error_type: 'ai_error', retry_count: 0 },
              ],
            },
          };
        }
      },
      transitions: [],
    },

    // ── COMPLETED: Portfolio operation finished ──
    [PAGE.COMPLETED]: {
      id: PAGE.COMPLETED,
      entry_action: async (): Promise<PageResult> => ({
        response_text: getFlowStatusText('completed', {}),
        awaits_input: false,
        state_updates: { active_flow: null, active_page: null },
      }),
      transitions: [],
    },

    // ── ERROR: Handle execution failures ──
    [PAGE.ERROR]: {
      id: PAGE.ERROR,
      entry_action: async (ctx): Promise<PageResult> => {
        const m = ctx.userMessage.toLowerCase();
        const isRetry = /\b(retry|重试|再试|try again)\b/.test(m);
        const isModify = /\b(change|modify|修改|改|adjust)\b/.test(m);

        if (isRetry) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              active_page: PAGE.EXECUTING,
              error_stack: ctx.state.error_stack.slice(0, -1),
            },
          };
        }

        if (isModify) {
          return {
            response_text: '',
            awaits_input: false,
            state_updates: {
              active_page: PAGE.COLLECTING,
              parameters: { ...ctx.state.parameters, _params_complete: false },
              error_stack: ctx.state.error_stack.slice(0, -1),
            },
          };
        }

        const lastError = ctx.state.error_stack[ctx.state.error_stack.length - 1];
        /** @i18n */ const errorText = `组合操作遇到问题${lastError ? `（${lastError.error_type}）` : ''}。\n\n您可以：\n• 说「重试」再次尝试\n• 说「修改」调整参数\n• 说「取消」放弃本次操作`;

        return {
          response_text: errorText,
          awaits_input: true,
          state_updates: {},
        };
      },
      transitions: [],
    },
  },
};

// ─── Sub-intent Executors ────────────────────────────────────────────────────

/**
 * Create a new portfolio with CASH position.
 */
async function executeCreate(ctx: FlowContext): Promise<PageResult> {
  const { portfolioRepo, eventBus } = ctx.container;
  const params = ctx.state.parameters;

  // Check limit
  const count = await portfolioRepo.countByUserId(ctx.userId);
  if (count >= MAX_PORTFOLIOS_PER_USER) {
    return {
      response_text: `您已有 ${count} 个组合，已达上限 (${MAX_PORTFOLIOS_PER_USER})。请先删除一个组合再创建新的。`,
      suggested_actions: [
        { icon: 'list', label: '管理组合', action_type: 'navigate', href: '/portfolio' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const initialCash = String(params.initial_cash ?? PORTFOLIO_DEFAULT_CASH);
  const name = String(params.portfolio_name ?? `Paper Portfolio ${count + 1}`);

  const portfolio = await portfolioRepo.create({
    userId: ctx.userId,
    name,
    portfolioType: 'paper',
    baseCurrency: 'USD',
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
    trace_id: ctx.traceId,
    actor_id: ctx.userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, name, source: 'chat' },
  }), ctx.request.log);

  const positions = await portfolioRepo.findAllPositions(portfolio.id);

  return {
    response_text: `已为您创建模拟组合「${name}」，初始资金 ${initialCash} USD。您现在可以开始添加持仓。`,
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
    suggested_actions: [
      { icon: 'visibility', label: '查看组合', action_type: 'navigate', href: '/portfolio', primary: true },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
    emotion: 'confident',
  };
}

/**
 * Add or merge a position into an existing portfolio.
 */
async function executeAddPosition(ctx: FlowContext): Promise<PageResult> {
  const { portfolioRepo, eventBus } = ctx.container;
  const params = ctx.state.parameters;

  const symbol = String(params.symbol ?? '').toUpperCase();
  const quantity = String(params.quantity ?? '0');

  if (!symbol || !quantity || quantity === '0') {
    return {
      response_text: '请告诉我要买入的股票代码和数量。例如："买入100股AAPL"',
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const portfolio = await resolvePortfolio(portfolioRepo, ctx.userId, params.portfolio_name as string | null);
  if (!portfolio) {
    return {
      response_text: '您还没有任何组合。请先说"创建组合"来建立一个模拟投资组合。',
      suggested_actions: [
        { icon: 'add', label: '创建组合', action_type: 'navigate', href: '/chat?msg=创建组合' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  if (symbol === PORTFOLIO_CASH_SYMBOL) {
    return {
      response_text: 'CASH 仓位由系统自动管理，无法手动添加。',
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const assetType = (params.asset_type as string) ?? 'stock';

  // Estimate cost (simplified: quantity x 100 placeholder)
  const estimatedCostPerUnit = '100';
  const totalCost = String(Number(quantity) * Number(estimatedCostPerUnit));

  // Check cash
  const cashPosition = await portfolioRepo.findPositionBySymbol(portfolio.id, PORTFOLIO_CASH_SYMBOL);
  const availableCash = Number(cashPosition?.quantity ?? '0');
  if (Number(totalCost) > availableCash) {
    return {
      response_text: `现金不足。可用现金: ${availableCash}，预估需要: ${totalCost}。请减少数量或先添加资金。`,
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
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
      assetType: assetType as 'stock' | 'etf' | 'bond' | 'crypto',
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
    trace_id: ctx.traceId,
    actor_id: ctx.userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, symbol, quantity, source: 'chat' },
  }), ctx.request.log);

  return {
    response_text: `已在「${portfolio.name}」中${existingPos ? '加仓' : '买入'} ${quantity} 股 ${symbol}。`,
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
    suggested_actions: [
      { icon: 'visibility', label: '查看组合', action_type: 'navigate', href: '/portfolio', primary: true },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
  };
}

/**
 * Remove a position and refund cash.
 */
async function executeRemovePosition(ctx: FlowContext): Promise<PageResult> {
  const { portfolioRepo, eventBus } = ctx.container;
  const params = ctx.state.parameters;

  const symbol = String(params.symbol ?? '').toUpperCase();
  if (!symbol) {
    return {
      response_text: '请告诉我要卖出的股票代码。例如："卖出AAPL"',
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const portfolio = await resolvePortfolio(portfolioRepo, ctx.userId, params.portfolio_name as string | null);
  if (!portfolio) {
    return {
      response_text: '您还没有任何组合。',
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const position = await portfolioRepo.findPositionBySymbol(portfolio.id, symbol);
  if (!position) {
    return {
      response_text: `在「${portfolio.name}」中未找到 ${symbol} 的持仓。`,
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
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
    trace_id: ctx.traceId,
    actor_id: ctx.userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, symbol, source: 'chat' },
  }), ctx.request.log);

  return {
    response_text: `已从「${portfolio.name}」中卖出全部 ${symbol}，${refundAmount} 已退回现金。`,
    card_data: {
      card_type: 'portfolio_position_removed',
      title: `Sold ${symbol}`,
      data: {
        portfolio_id: portfolio.id,
        portfolio_name: portfolio.name,
        symbol,
        refunded: String(refundAmount),
      },
    },
    suggested_actions: [
      { icon: 'visibility', label: '查看组合', action_type: 'navigate', href: '/portfolio' },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
  };
}

/**
 * AI-powered portfolio review.
 */
async function executeReview(ctx: FlowContext): Promise<PageResult> {
  const { orchestrator, portfolioRepo, strategyRepo } = ctx.container;
  const params = ctx.state.parameters;

  if (!orchestrator) {
    throw new Error('AI provider not configured');
  }

  const portfolio = await resolvePortfolio(portfolioRepo, ctx.userId, params.portfolio_name as string | null);
  if (!portfolio) {
    return {
      response_text: '您还没有任何组合。请先说"创建组合"来建立一个模拟投资组合。',
      suggested_actions: [
        { icon: 'add', label: '创建组合', action_type: 'navigate', href: '/chat?msg=创建组合' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const positions = await portfolioRepo.findAllPositions(portfolio.id);
  const cashPos = positions.find((p) => p.symbol === PORTFOLIO_CASH_SYMBOL);

  // Build linked strategy info
  let linkedStrategy = 'None';
  if (portfolio.linkedStrategyId) {
    const strat = await strategyRepo.findById(portfolio.linkedStrategyId);
    if (strat) linkedStrategy = `${strat.name} (${strat.status})`;
  }

  const reviewResult = await orchestrator.execute({
    use_case: 'portfolio.review',
    input: {
      portfolio_name: portfolio.name,
      base_currency: portfolio.baseCurrency,
      initial_cash: portfolio.initialCash ?? PORTFOLIO_DEFAULT_CASH,
      current_cash: cashPos?.quantity ?? '0',
      positions_summary: buildPositionsSummary(positions as unknown as Array<Record<string, unknown>>),
      linked_strategy: linkedStrategy,
    },
    user_id: ctx.userId,
    trace_id: ctx.traceId,
    options: { timeout_ms: PORTFOLIO_REVIEW_TIMEOUT_MS },
  });

  const review = reviewResult.output as Record<string, unknown>;

  return {
    response_text: String(review.summary ?? `这是「${portfolio.name}」的投资组合分析报告。`),
    card_data: {
      card_type: 'portfolio_review',
      title: `${portfolio.name} — Review`,
      data: {
        portfolio_id: portfolio.id,
        portfolio_name: portfolio.name,
        ...review,
      },
    },
    suggested_actions: [
      { icon: 'visibility', label: '查看详情', action_type: 'navigate', href: '/portfolio', primary: true },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
    emotion: 'confident',
  };
}

/**
 * AI-powered portfolio optimization.
 */
async function executeOptimize(ctx: FlowContext): Promise<PageResult> {
  const { orchestrator, portfolioRepo, strategyRepo } = ctx.container;
  const params = ctx.state.parameters;

  if (!orchestrator) {
    throw new Error('AI provider not configured');
  }

  const portfolio = await resolvePortfolio(portfolioRepo, ctx.userId, params.portfolio_name as string | null);
  if (!portfolio) {
    return {
      response_text: '您还没有任何组合。请先创建一个组合再进行优化。',
      suggested_actions: [
        { icon: 'add', label: '创建组合', action_type: 'navigate', href: '/chat?msg=创建组合' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const positions = await portfolioRepo.findAllPositions(portfolio.id);
  const cashPos = positions.find((p) => p.symbol === PORTFOLIO_CASH_SYMBOL);

  let linkedStrategy = 'None';
  if (portfolio.linkedStrategyId) {
    const strat = await strategyRepo.findById(portfolio.linkedStrategyId);
    if (strat) linkedStrategy = `${strat.name} (${strat.status})`;
  }

  const optimizeResult = await orchestrator.execute({
    use_case: 'portfolio.optimize',
    input: {
      portfolio_name: portfolio.name,
      base_currency: portfolio.baseCurrency,
      current_cash: cashPos?.quantity ?? '0',
      positions_summary: buildPositionsSummary(positions as unknown as Array<Record<string, unknown>>),
      linked_strategy: linkedStrategy,
      user_message: ctx.userMessage,
    },
    user_id: ctx.userId,
    trace_id: ctx.traceId,
    options: { timeout_ms: PORTFOLIO_REVIEW_TIMEOUT_MS },
  });

  const optimization = optimizeResult.output as Record<string, unknown>;

  return {
    response_text: String(optimization.analysis ?? `这是「${portfolio.name}」的优化建议。`),
    card_data: {
      card_type: 'portfolio_optimize',
      title: `${portfolio.name} — Optimization`,
      data: {
        portfolio_id: portfolio.id,
        portfolio_name: portfolio.name,
        ...optimization,
      },
    },
    suggested_actions: [
      { icon: 'visibility', label: '查看组合', action_type: 'navigate', href: '/portfolio', primary: true },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
    emotion: 'confident',
  };
}

/**
 * Link a strategy to a portfolio.
 */
async function executeLinkStrategy(ctx: FlowContext): Promise<PageResult> {
  const { portfolioRepo, strategyRepo, eventBus } = ctx.container;
  const params = ctx.state.parameters;

  const portfolio = await resolvePortfolio(portfolioRepo, ctx.userId, params.portfolio_name as string | null);
  if (!portfolio) {
    return {
      response_text: '您还没有任何组合。请先创建一个组合。',
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  const strategyName = String(params.strategy_name ?? '');
  if (!strategyName) {
    // List available strategies
    const strategies = await strategyRepo.findByUserId(ctx.userId, 10, 0);
    const stratList = strategies.map((s: Record<string, unknown>) => `${s.name}`).join(', ');
    return {
      response_text: `请指定要链接的策略名称。您的策略: ${stratList || '无可用策略'}`,
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  // Find matching strategy
  const strategies = await strategyRepo.findByUserId(ctx.userId, 10, 0);
  const matchedStrat = strategies.find((s: Record<string, unknown>) =>
    String(s.name).toLowerCase().includes(strategyName.toLowerCase()),
  );
  if (!matchedStrat) {
    return {
      response_text: `未找到名为「${strategyName}」的策略。`,
      suggested_actions: [
        { icon: 'list', label: '查看策略', action_type: 'navigate', href: '/strategies' },
      ],
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    };
  }

  // Link
  const goalId = (matchedStrat as Record<string, unknown>).goalId as string | null;
  await portfolioRepo.linkStrategy(portfolio.id, ctx.userId, String(matchedStrat.id), goalId);

  await safePublish(eventBus, createDomainEvent({
    event_type: 'portfolio.strategy_linked',
    trace_id: ctx.traceId,
    actor_id: ctx.userId,
    actor_type: 'user',
    source_module: 'chat',
    payload: { portfolio_id: portfolio.id, strategy_id: matchedStrat.id, source: 'chat' },
  }), ctx.request.log);

  return {
    response_text: `已将「${portfolio.name}」关联到策略「${matchedStrat.name}」。`,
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
    suggested_actions: [
      { icon: 'visibility', label: '查看组合', action_type: 'navigate', href: '/portfolio', primary: true },
    ],
    awaits_input: false,
    state_updates: {
      active_flow: null,
      active_page: null,
    },
  };
}
