/**
 * Strategy Generation Flow — Multi-turn strategy creation.
 *
 * Pages: entry → collecting → confirming → executing → completed | error
 *
 * This flow collects strategy parameters (goal, risk tolerance, timeline, etc.),
 * confirms with the user, then generates a strategy via AI.
 */

import type { FlowDefinition, FlowContext, PageResult } from '../types.js';
import { PAGE } from '../types.js';
import { getFlowStatusText } from '../preset-texts.js';
import { safePublish } from '../../../../utils/events.js';
import { createDomainEvent } from '@intellinvest/domain/events';
import { MAX_STRATEGIES_PER_GOAL } from '@intellinvest/config';
import { triggerAutoBacktest } from '../../backtest-trigger.js';

// ─── Required Parameters ────────────────────────��───────────────────────────

const REQUIRED_PARAMS = ['goal_title', 'risk_tolerance', 'investment_horizon'] as const;

/** @i18n Subject to Translation Dictionary — Parameter prompts */
const PARAM_PROMPTS: Record<string, string> = {
  /** @i18n */ goal_title: '您的投资目标是什么？（如退休基金、买房首付、应急储蓄等）',
  /** @i18n */ risk_tolerance: '您的风险承受能力如何？（保守 / 稳健 / 激进）',
  /** @i18n */ investment_horizon: '您的投资期限是？（短期 1-3年 / 中期 3-7年 / 长期 7年以上）',
  /** @i18n */ target_amount: '您的目标金额是多少？（可选）',
  /** @i18n */ monthly_budget: '您每月可投入多少？（可选）',
};

/** @i18n Subject to Translation Dictionary — Parameter display labels */
const PARAM_LABELS: Record<string, string> = {
  /** @i18n */ goal_title: '投资目标',
  /** @i18n */ risk_tolerance: '风险偏好',
  /** @i18n */ investment_horizon: '投资期限',
  /** @i18n */ target_amount: '目标金额',
  /** @i18n */ monthly_budget: '月度预算',
  /** @i18n */ tickers: '关注标的',
  /** @i18n */ sectors: '感兴趣板块',
  /** @i18n */ style_hints: '投资风格',
};

// ─── Helper: Extract parameters from user message ───────────────────────────

function extractParamsFromMessage(
  message: string,
  existingParams: Record<string, unknown>,
): Record<string, unknown> {
  const m = message.toLowerCase();
  const updates: Record<string, unknown> = {};

  // Risk tolerance detection
  if (!existingParams.risk_tolerance) {
    if (/\b(conservative|保守|低风险|稳健型)\b/.test(m)) updates.risk_tolerance = 'conservative';
    else if (/\b(moderate|稳健|中等|平衡)\b/.test(m)) updates.risk_tolerance = 'moderate';
    else if (/\b(aggressive|激进|高风险|进取)\b/.test(m)) updates.risk_tolerance = 'aggressive';
  }

  // Investment horizon detection
  if (!existingParams.investment_horizon) {
    if (/\b(short|短期|1.?3|一到三)\b/.test(m)) updates.investment_horizon = 'short';
    else if (/\b(medium|中期|3.?7|三到七|中长期)\b/.test(m)) updates.investment_horizon = 'medium';
    else if (/\b(long|长期|7|七年|十年|退休)\b/.test(m)) updates.investment_horizon = 'long';
  }

  // Goal title detection (use the full message if it looks like a goal name)
  if (!existingParams.goal_title) {
    const goalPatterns = [
      /(?:目标是|goal is|目标叫|for)\s*[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
      /^(退休|买房|教育|应急|储蓄|投资|养老|创业|旅行)/,
      /^(retirement|house|education|emergency|savings)/i,
    ];
    for (const pattern of goalPatterns) {
      const match = message.match(pattern);
      if (match?.[1]) {
        updates.goal_title = match[1].trim();
        break;
      }
    }
    // If the message is short and doesn't match patterns, treat whole message as goal name
    if (!updates.goal_title && message.length < 30 && !REQUIRED_PARAMS.some(p => existingParams[p])) {
      // Don't set goal title from first message (let it be collected explicitly)
    }
  }

  // Amount detection
  if (!existingParams.target_amount) {
    const amountMatch = message.match(/[\$￥]?\s*(\d{1,3}(?:[,，]\d{3})*(?:\.\d+)?)\s*(万|k|K|千|百万|million)?/);
    if (amountMatch) {
      let amount = parseFloat(amountMatch[1]!.replace(/[,，]/g, ''));
      const unit = amountMatch[2];
      if (unit === '万') amount *= 10000;
      else if (unit === 'k' || unit === 'K' || unit === '千') amount *= 1000;
      else if (unit === '百万' || unit === 'million') amount *= 1000000;
      if (amount >= 100) updates.target_amount = amount.toString();
    }
  }

  return updates;
}

// ─── Flow Definition ────────────────────────────────────────────────────────

export const strategyGenerationFlow: FlowDefinition = {
  id: 'strategy-generation',
  display_name: 'Strategy Generation',
  intents: ['generate-strategy', 'strategy-refine'],
  entry_page: PAGE.ENTRY,

  preset_mappings: (params) => {
    const mapped: Record<string, unknown> = {};
    if (params.goal) mapped.goal_title = params.goal;
    if (params.strategy) mapped.existing_strategy = params.strategy;
    return mapped;
  },

  pages: {
    // ── ENTRY: Parse initial message for any parameters, always route to COLLECTING ──
    [PAGE.ENTRY]: {
      id: PAGE.ENTRY,
      entry_action: async (ctx): Promise<PageResult> => {
        // Extract any parameters from the initial message
        const extracted = extractParamsFromMessage(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted };

        // Always route to COLLECTING to show the form card (aligned with goal flow).
        // Pre-extracted params will be used for CFC form pre-fill.
        return {
          response_text: '',
          awaits_input: false,
          state_updates: {
            parameters: {
              ...merged,
              _params_complete: false,
            },
          },
        };
      },
      transitions: [
        { condition: 'always', target_page: PAGE.COLLECTING },
      ],
    },

    // ── COLLECTING: Show strategy form card, collect parameters ──
    // Aligned with goal-management: always show form card for user to review/modify.
    // Form submission goes through handleFormDataFastPath → EXECUTING directly.
    // Text-based confirmation also supported when all required params are filled.
    [PAGE.COLLECTING]: {
      id: PAGE.COLLECTING,
      required_params: [...REQUIRED_PARAMS],
      entry_action: async (ctx): Promise<PageResult> => {
        // Extract params from the user's latest message
        const extracted = extractParamsFromMessage(ctx.userMessage, ctx.state.parameters);
        const merged = { ...ctx.state.parameters, ...extracted };

        const missing = REQUIRED_PARAMS.filter(p => !merged[p]);

        // Text-based confirmation: if user confirms via text and all params are filled,
        // advance to EXECUTING (same as form submission fast-path)
        if (missing.length === 0 && ctx.state.active_page === PAGE.COLLECTING) {
          const m = ctx.userMessage.toLowerCase();
          const isConfirm = /\b(yes|confirm|确认|好的|没问题|ok|sure|对|go|是|提交)\b/.test(m);
          if (isConfirm) {
            return {
              response_text: '',
              awaits_input: false,
              state_updates: {
                parameters: { ...merged, _params_complete: true },
                confirmed_params: { ...ctx.state.confirmed_params, ...merged },
              },
            };
          }
        }

        // Build summary of collected params
        const allDisplayParams = [...REQUIRED_PARAMS, 'target_amount'] as const;
        const collected = allDisplayParams.filter(p => merged[p]);
        let summary = '';
        if (collected.length > 0) {
          /** @i18n */ summary = '已了解：\n' + collected.map(p =>
            `  ✓ ${PARAM_LABELS[p] ?? p}: ${String(merged[p])}`,
          ).join('\n') + '\n\n';
        }

        // Always show form card (awaits_input=true) to let user review/fill
        const prompt = missing.length > 0
          ? (PARAM_PROMPTS[missing[0]!] ?? `Please provide: ${missing[0]}`)
          : /** @i18n */ '请在表单中确认信息后提交，或直接告诉我需要修改的内容。';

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
        { condition: 'params_complete', target_page: PAGE.EXECUTING },
      ],
    },

    // ── CONFIRMING: Show summary, wait for confirmation ──
    [PAGE.CONFIRMING]: {
      id: PAGE.CONFIRMING,
      entry_action: async (ctx): Promise<PageResult> => {
        // Check if user is responding to a confirmation prompt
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

        // First visit — show the confirmation summary
        const params = ctx.state.parameters;
        const lines = REQUIRED_PARAMS
          .filter(p => params[p])
          .map(p => `• ${PARAM_LABELS[p] ?? p}: ${String(params[p])}`);

        // Add optional params if present
        if (params.target_amount) lines.push(`• ${PARAM_LABELS.target_amount}: $${params.target_amount}`);
        if (params.monthly_budget) lines.push(`• ${PARAM_LABELS.monthly_budget}: $${params.monthly_budget}`);

        // Phase 1: Show enriched context in confirmation
        if (params.tickers && Array.isArray(params.tickers) && params.tickers.length > 0) {
          lines.push(`• ${PARAM_LABELS.tickers}: ${(params.tickers as string[]).join(', ')}`);
        } else if (params.ticker) {
          lines.push(`• ${PARAM_LABELS.tickers}: ${String(params.ticker)}`);
        }
        if (params.sectors && Array.isArray(params.sectors) && params.sectors.length > 0) {
          lines.push(`• ${PARAM_LABELS.sectors}: ${(params.sectors as string[]).join(', ')}`);
        }
        if (params.style_hints && Array.isArray(params.style_hints) && params.style_hints.length > 0) {
          lines.push(`• ${PARAM_LABELS.style_hints}: ${(params.style_hints as string[]).join(', ')}`);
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

    // ── EXECUTING: Generate the strategy (AI call) + persist to DB ──
    [PAGE.EXECUTING]: {
      id: PAGE.EXECUTING,
      entry_action: async (ctx): Promise<PageResult> => {
        try {
          if (!ctx.container.orchestrator) {
            throw new Error('AI provider not configured');
          }

          const { goalRepo, strategyRepo, eventBus } = ctx.container;
          const params = ctx.state.parameters;
          const goalTitle = String(params.goal_title ?? 'General Investment');
          const riskTolerance = String(params.risk_tolerance ?? 'moderate');

          // ── 1. Map collected params to strategy.generate PromptSpec input ──
          // PromptSpec expects: { goal, profile, market, holdings }
          const profileParts = [
            `risk_tolerance: ${riskTolerance}`,
            params.investment_horizon ? `horizon: ${params.investment_horizon}` : null,
            params.monthly_budget ? `monthly_budget: ${params.monthly_budget}` : null,
          ];
          // Inject tickers, sectors, style from semantic extraction
          if (params.tickers && Array.isArray(params.tickers) && params.tickers.length > 0) {
            profileParts.push(`preferred_assets: ${(params.tickers as string[]).join(', ')}`);
          }
          if (params.sectors && Array.isArray(params.sectors) && params.sectors.length > 0) {
            profileParts.push(`interested_sectors: ${(params.sectors as string[]).join(', ')}`);
          }
          if (params.style_hints && Array.isArray(params.style_hints) && params.style_hints.length > 0) {
            profileParts.push(`investment_style: ${(params.style_hints as string[]).join(', ')}`);
          }
          const profileStr = profileParts.filter(Boolean).join(', ');

          const goalStr = [
            goalTitle,
            params.target_amount ? `target: ${params.target_amount}` : null,
          ].filter(Boolean).join(' — ');

          // ── 2. AI call with correct PromptSpec field names ──
          const result = await ctx.container.orchestrator.execute({
            use_case: 'strategy.generate',
            input: {
              goal: goalStr,
              profile: profileStr,
              market: 'current market conditions',
              holdings: 'no existing holdings',
            },
            user_id: ctx.userId,
            trace_id: ctx.traceId,
          });

          const genOutput = result.output as Record<string, unknown>;

          // ── 3. Resolve or create Goal ──
          const existingGoals = await goalRepo.findByUserId(ctx.userId, 10, 0);
          const goalMatch = existingGoals.find((g: Record<string, unknown>) =>
            String(g.title).toLowerCase().includes(goalTitle.toLowerCase()),
          );

          let goalId: string;
          let resolvedGoalTitle: string;
          if (goalMatch) {
            goalId = String(goalMatch.id);
            resolvedGoalTitle = String(goalMatch.title);
          } else {
            const newGoal = await goalRepo.create({
              userId: ctx.userId,
              title: goalTitle,
              targetAmount: params.target_amount ? String(params.target_amount) : undefined,
            });
            goalId = newGoal.id;
            resolvedGoalTitle = goalTitle;
            await safePublish(eventBus, createDomainEvent({
              event_type: 'goal.created',
              trace_id: ctx.traceId,
              actor_id: ctx.userId,
              actor_type: 'user',
              source_module: 'chat-flow',
              payload: { goal_id: goalId, title: resolvedGoalTitle, source: 'chat_flow' },
            }), console as any);
          }

          // ── 4. Check strategy limit ──
          const existingCount = await strategyRepo.countByGoalId(goalId);
          if (existingCount >= MAX_STRATEGIES_PER_GOAL) {
            return {
              response_text: `目标「${resolvedGoalTitle}」已有 ${existingCount} 个策略，已达上限。请先归档或暂停现有策略。`,
              suggested_actions: [{ icon: 'open_in_new', label: '管理策略', action_type: 'navigate', href: '/strategies' }],
              awaits_input: false,
              state_updates: { active_flow: null, active_page: null },
            };
          }

          // ── 5. Persist strategy to DB ──
          const aiName = typeof genOutput.name === 'string' && genOutput.name.length > 0
            ? genOutput.name : `AI Strategy for ${resolvedGoalTitle}`;
          const aiMethodology = typeof genOutput.methodology === 'string' && genOutput.methodology.length > 0
            ? genOutput.methodology : 'ai-generated';
          const aiAllocation = genOutput.asset_allocation != null && typeof genOutput.asset_allocation === 'object' && !Array.isArray(genOutput.asset_allocation)
            ? genOutput.asset_allocation as Record<string, unknown> : {};
          const aiRiskParams = genOutput.risk_parameters != null && typeof genOutput.risk_parameters === 'object' && !Array.isArray(genOutput.risk_parameters)
            ? genOutput.risk_parameters as Record<string, unknown> : {};
          const aiConstraints = genOutput.constraints != null && typeof genOutput.constraints === 'object' && !Array.isArray(genOutput.constraints)
            ? genOutput.constraints as Record<string, unknown> : null;
          const aiRationale = typeof genOutput.rationale === 'string' ? genOutput.rationale : '';
          const aiBacktestConfig = genOutput.backtest_config != null && typeof genOutput.backtest_config === 'object' && !Array.isArray(genOutput.backtest_config)
            ? genOutput.backtest_config as Record<string, unknown> : null;

          const nextVersion = await strategyRepo.getNextVersionNumber(goalId);
          const strategy = await strategyRepo.create({ userId: ctx.userId, goalId, name: aiName });
          const version = await strategyRepo.createVersion({
            strategyId: strategy.id,
            version: nextVersion,
            methodology: aiMethodology,
            assetAllocation: aiAllocation,
            riskParameters: aiRiskParams,
            constraints: aiConstraints,
            rationale: aiRationale,
            aiRunId: result.ai_run_id,
            backtestConfig: aiBacktestConfig,
          });

          await safePublish(eventBus, createDomainEvent({
            event_type: 'strategy.created',
            trace_id: ctx.traceId,
            actor_id: ctx.userId,
            actor_type: 'user',
            source_module: 'chat-flow',
            payload: { strategy_id: strategy.id, version_id: version.id, ai_generated: true, source: 'chat_flow' },
          }), console as any);

          // Fire-and-forget backtest after strategy creation
          triggerAutoBacktest(strategy.id, version.id, ctx.container, ctx.request.log);

          // ── 6. Build response card ──
          const allocations = (aiAllocation as { allocations?: unknown[] }).allocations ?? [];
          const responseText = `已为您的目标「${resolvedGoalTitle}」生成投资策略「${aiName}」（风险偏好: ${riskTolerance}）。您可以激活策略或生成每日执行任务。`;

          return {
            response_text: responseText,
            card_data: {
              card_type: 'strategy_setup_result',
              title: aiName,
              data: {
                strategy_id: strategy.id,
                goal_id: goalId,
                goal_title: resolvedGoalTitle,
                methodology: aiMethodology,
                asset_allocation: aiAllocation,
                risk_parameters: aiRiskParams,
                constraints: aiConstraints,
                backtest_config: aiBacktestConfig,
                rationale: aiRationale,
                user_archetype: typeof genOutput.user_archetype === 'string' ? genOutput.user_archetype : undefined,
                profile: { risk_tolerance: riskTolerance, investment_horizon: params.investment_horizon ?? 'medium' },
                allocations,
              },
            },
            suggested_actions: [
              { icon: 'check_circle', label: '激活策略', action_type: 'activate_strategy', primary: true },
              { icon: 'checklist', label: '生成任务', action_type: 'generate_tasks' },
              { icon: 'open_in_new', label: '查看详情', action_type: 'navigate', href: '/strategies' },
            ],
            awaits_input: false,
            state_updates: {
              active_flow: null,
              active_page: null,
            },
            emotion: 'confident',
          };
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Unknown error';
          return {
            response_text: getFlowStatusText('error', { error_message: errMsg }),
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

    // ── COMPLETED: Strategy created successfully ──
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
          // Clear error and retry execution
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

        // Still on error page — show options
        const lastError = ctx.state.error_stack[ctx.state.error_stack.length - 1];
        /** @i18n */ const errorText = `策略生成遇到问题${lastError ? `（${lastError.error_type}）` : ''}。\n\n您可以：\n• 说「重试」再次尝试\n• 说「修改」调整参数\n• 说「取消」放弃本次操作`;

        return {
          response_text: errorText,
          awaits_input: true,
          state_updates: {},
        };
      },
      transitions: [
        // Retry and modify are handled inside entry_action via state_updates
      ],
    },
  },
};
