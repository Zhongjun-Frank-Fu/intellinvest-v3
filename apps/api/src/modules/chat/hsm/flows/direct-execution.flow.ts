/**
 * Direct Execution Flows — For intents that go straight to execution.
 *
 * These flows skip parameter collection and confirmation:
 *   entry → executing → completed | error
 *
 * Used for: market analysis, stock analysis, risk analysis, portfolio review,
 * task generation, report generation, earnings, momentum scan, etc.
 *
 * P2: buildInput now injects enriched_context, detected_language, and
 *     expected_card_type from FlowContext into the AI prompt.
 */

import type { FlowDefinition, FlowContext, PageResult } from '../types.js';
import { PAGE } from '../types.js';
import { getFlowStatusText } from '../preset-texts.js';
import { getExpectedCardTypeHint } from '../card-expectations.js';
import { inferCardType, formatCardHint } from '../card-type-inferrer.js';
import { collectCardFields, formatFieldHints } from '../card-field-collector.js';

// ─── Helper: Build enriched user_context string for AI ──────────────────────

/**
 * Construct user_context string with semantic analysis injection.
 *
 * P2-1: Injects enriched_context (tickers, sectors, style, risk, time_horizon)
 * P2-2: Injects expected_card_type hint
 * P2-3: Injects detected_language
 * S2-1: Injects entity roles, dialog sub-type, complexity guidance, implicit entities
 * S2-2: Strengthened language rules
 */
function buildEnrichedUserContext(ctx: FlowContext): string {
  const base: Record<string, unknown> = { display_name: 'User' };

  // P2-3: Detected language
  if (ctx.detectedLanguage) {
    base.detected_language = ctx.detectedLanguage;
  }

  let contextStr = JSON.stringify(base);

  // P2-1: Inject enriched semantic context
  if (ctx.enrichedContext) {
    const ec = ctx.enrichedContext;
    const instructions: string[] = [];

    if (ec.tickers.length > 0) {
      instructions.push(`[DETECTED TICKERS] The user mentioned these specific stocks/assets: ${ec.tickers.join(', ')}. Your response MUST address each of these tickers with specific data or analysis.`);
    }
    if (ec.sectors.length > 0) {
      instructions.push(`[DETECTED SECTORS] The user is interested in these sectors: ${ec.sectors.join(', ')}. Include sector-level analysis or relevant sector ETFs in your response.`);
    }
    if (ec.style_hints.length > 0) {
      instructions.push(`[INVESTMENT STYLE] The user's investment style preference: ${ec.style_hints.join(', ')}. Tailor your analysis and recommendations to match this style.`);
    }
    if (ec.risk_preference) {
      instructions.push(`[RISK PREFERENCE] The user's risk tolerance is: ${ec.risk_preference}. Adjust your recommendations to match this risk level.`);
    }
    if (ec.time_horizon) {
      instructions.push(`[TIME HORIZON] The user's investment time horizon is: ${ec.time_horizon}. Frame your analysis accordingly.`);
    }

    // S2-1: Entity roles (only if annotations exist)
    const annotations = (ec as any).entity_annotations as Array<{ entity_type: string; value: string; role: string; relation?: { type: string; target: string }; source: string }> | undefined;
    if (annotations && annotations.length > 0) {
      const subjects = annotations.filter((a) => a.role === 'subject').map((a) => a.value);
      const references = annotations.filter((a) => a.role === 'reference').map((a) => a.value);
      const benchmarks = annotations.filter((a) => a.role === 'benchmark').map((a) => a.value);
      const contextEntities = annotations.filter((a) => a.role === 'context').map((a) => a.value);
      const implicit = annotations.filter((a) => a.source.startsWith('implicit:'));

      if (subjects.length > 0 || references.length > 0) {
        let roleStr = `[ENTITY ROLES] Primary analysis targets: ${subjects.join(', ') || 'none'}.`;
        if (references.length > 0) roleStr += ` Comparison references: ${references.join(', ')}.`;
        if (benchmarks.length > 0) roleStr += ` Benchmarks: ${benchmarks.join(', ')}.`;
        if (contextEntities.length > 0) roleStr += ` Context holdings: ${contextEntities.join(', ')}.`;
        roleStr += ' Address the primary targets first and most thoroughly.';
        instructions.push(roleStr);
      }

      // S2-1: Implicit entity resolution notice
      if (implicit.length > 0) {
        const implicitDesc = implicit.map((a) => `"${a.source.replace('implicit:', '')}" → ${a.value}`).join(', ');
        instructions.push(`[IMPLICIT ENTITIES] The user used colloquial terms that map to specific assets: ${implicitDesc}. Include data for these resolved entities.`);
      }

      // S2-1: Entity relations
      const relations = annotations.filter((a) => a.relation);
      if (relations.length > 0) {
        const relDesc = relations.map((a) => `${a.value} ${a.relation!.type.replace(/_/g, ' ')} ${a.relation!.target}`).join('; ');
        instructions.push(`[ENTITY RELATIONS] ${relDesc}. Structure your response to reflect these relationships.`);
      }
    }

    // S2-1: Dialog sub-type guidance
    const dialogSubType = (ec as any).dialog_sub_type as string | null | undefined;
    if (dialogSubType) {
      const subTypeGuidance: Record<string, string> = {
        analyze_request: '[DIALOG INTENT] The user wants analysis. Provide data-driven insights with supporting metrics, not just descriptions.',
        execute_action: '[DIALOG INTENT] The user wants to execute an action. Confirm the action parameters and provide a clear execution path.',
        generate_request: '[DIALOG INTENT] The user wants to create/generate something. Acknowledge and prepare to generate the requested artifact.',
        sequential_request: '[DIALOG INTENT] The user has a multi-step request. Address each step in order, with clear section breaks.',
        fact_lookup: '[DIALOG INTENT] The user wants specific data. Provide precise numbers, metrics, and facts. Be concise — data over narrative.',
        opinion_seeking: '[DIALOG INTENT] The user wants your analytical opinion. Provide a clear assessment with supporting evidence, not just raw data.',
        how_to: '[DIALOG INTENT] The user needs guidance. Provide step-by-step instructions with clear, actionable steps.',
        interest_signal: '[DIALOG INTENT] The user is exploring. Provide a helpful overview with key highlights and suggest next steps for deeper analysis.',
        what_if: '[DIALOG INTENT] The user is exploring a hypothetical scenario. Model the scenario with estimated impacts and relevant considerations.',
        rank_request: '[DIALOG INTENT] The user wants a ranking. Provide a clear ordered list with the ranking criteria and key differentiating metrics.',
        tradeoff_analysis: '[DIALOG INTENT] The user wants pros/cons analysis. Use a balanced structure comparing advantages and disadvantages.',
        observation: '[DIALOG INTENT] The user is sharing an observation. Acknowledge it and provide additional context, related data, or implications.',
        sentiment_expression: '[DIALOG INTENT] The user is expressing sentiment. Acknowledge their feeling, then provide factual context to address the underlying concern.',
        context_update: '[DIALOG INTENT] The user is updating their context (holdings/actions). Acknowledge the update and provide relevant analysis based on the new information.',
      };
      const guidance = subTypeGuidance[dialogSubType];
      if (guidance) instructions.push(guidance);
    }

    // S2-1: Complexity guidance
    const complexity = (ec as any).complexity as { complexity_level: string; complexity_score: number; factors: string[] } | undefined;
    if (complexity && complexity.complexity_level !== 'simple') {
      instructions.push(`[COMPLEXITY GUIDANCE] This is a ${complexity.complexity_level.toUpperCase()} query (score: ${complexity.complexity_score}, factors: ${complexity.factors.join(', ')}). ${
        complexity.complexity_level === 'multi_step'
          ? 'Structure your response with numbered sections. Address each entity/topic in a dedicated subsection. Use headers for clarity.'
          : complexity.complexity_level === 'complex'
          ? 'Use structured sections to cover all entities and topics. Ensure no entity is omitted.'
          : 'Organize your response clearly to address all aspects mentioned.'
      }`);
    } else if (ec.is_complex) {
      // Backward compat fallback
      instructions.push('[COMPLEX QUERY] This is a multi-entity or multi-topic query. You MUST address ALL mentioned tickers, sectors, and topics.');
    }

    // CTIE: Multi-signal card type inference (upgraded from P2-2 intent-only lookup)
    const detectedIntent = ctx.state.parameters?._detected_intent as string ?? null;
    let cardHint: string | null = null;
    if (ctx.enrichedContext) {
      const inference = inferCardType(detectedIntent, 0.75, ctx.enrichedContext as any);
      cardHint = formatCardHint(inference);
      if (cardHint) {
        const confidenceTag = inference.confidence >= 0.85
          ? 'MUST'
          : inference.confidence >= 0.6
          ? 'SHOULD'
          : 'may';
        instructions.push(`[EXPECTED CARD TYPE] Based on semantic analysis, your card_data.card_type ${confidenceTag} be: ${cardHint}.${inference.override_intent_hint ? ' (This overrides the intent-based prediction based on entity/dialog analysis.)' : ''}`);
        if (inference.allow_no_card) {
          instructions.push('[CARD OPTIONAL] If the response is purely conversational, card_data may be null.');
        }
      }
    } else {
      // Fallback to legacy intent-only lookup when no enriched context
      cardHint = ctx.expectedCardType ?? getExpectedCardTypeHint(detectedIntent);
      if (cardHint) {
        instructions.push(`[EXPECTED CARD TYPE] Based on the detected intent, your card_data.card_type MUST be: ${cardHint}. If you include card_data, use this card_type.`);
      }
    }

    // CFC: Inject pre-collected card field values as structured AI hints
    if (ctx.enrichedContext && cardHint) {
      const inference = inferCardType(detectedIntent, 0.75, ctx.enrichedContext as any);
      if (inference.card_type) {
        const collected = collectCardFields(inference.card_type, ctx.enrichedContext as any, ctx.userMessage);
        const fieldHintStr = formatFieldHints(collected);
        if (fieldHintStr) {
          instructions.push(fieldHintStr);
        }
      }
    }

    // S2-2: Strengthened language rules (replaces simple P2-3 single-line)
    if (ctx.detectedLanguage === 'zh') {
      instructions.push(
        '[LANGUAGE RULE — MANDATORY]\n' +
        '1. response_text 必须全部使用中文\n' +
        '2. 金融专业术语可保留英文缩写（PE、ROE、ETF 等）\n' +
        '3. 股票代码保持英文大写（AAPL、MSFT）\n' +
        '4. JSON 字段名始终英文\n' +
        '5. card_data.title 和 card_data.data 中的文字描述必须中文',
      );
    } else if (ctx.detectedLanguage === 'mixed') {
      instructions.push(
        '[LANGUAGE RULE — MANDATORY]\n' +
        '1. 以用户消息的主导语言回复\n' +
        '2. 如果用户中文多于英文，则 response_text 使用中文\n' +
        '3. 金融术语和代码保持英文\n' +
        '4. 不要在一句话中频繁切换语言',
      );
    }

    if (instructions.length > 0) {
      contextStr += '\n\n=== SEMANTIC ANALYSIS (use this to tailor your response) ===\n' + instructions.join('\n');
    }
  }

  return contextStr;
}

// ─── Helper: Create a direct execution flow ─────────────────────────────────

interface DirectFlowConfig {
  id: string;
  display_name: string;
  intents: string[];
  /** AI use_case to invoke for execution */
  use_case: string;
  /** Build the AI input from context */
  buildInput: (ctx: FlowContext) => Record<string, unknown>;
  /** Map URL preset params to flow parameters */
  presetMappings?: (params: Record<string, string>) => Record<string, unknown>;
}

function createDirectFlow(config: DirectFlowConfig): FlowDefinition {
  return {
    id: config.id,
    display_name: config.display_name,
    intents: config.intents,
    entry_page: PAGE.EXECUTING,
    preset_mappings: config.presetMappings,

    pages: {
      [PAGE.EXECUTING]: {
        id: PAGE.EXECUTING,
        entry_action: async (ctx): Promise<PageResult> => {
          try {
            if (!ctx.container.orchestrator) {
              throw new Error('AI provider not configured');
            }

            const input = config.buildInput(ctx);
            const result = await ctx.container.orchestrator.execute({
              use_case: config.use_case,
              input,
              user_id: ctx.userId,
              trace_id: ctx.traceId,
            });

            const output = result.output as Record<string, unknown>;

            return {
              response_text: String(output.response_text ?? ''),
              card_data: (output.card_data as Record<string, unknown>) ?? null,
              suggested_actions: (output.suggested_actions as any[]) ?? [],
              awaits_input: false,
              state_updates: {
                active_flow: null,
                active_page: null,
              },
            };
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

      [PAGE.ERROR]: {
        id: PAGE.ERROR,
        entry_action: async (ctx): Promise<PageResult> => {
          const m = ctx.userMessage.toLowerCase();
          if (/\b(retry|重试|再试)\b/.test(m)) {
            return {
              response_text: '',
              awaits_input: false,
              state_updates: {
                active_page: PAGE.EXECUTING,
                error_stack: ctx.state.error_stack.slice(0, -1),
              },
            };
          }

          /** @i18n */
          return {
            response_text: getFlowStatusText('error', {
              error_message: '处理请求时出现问题。您可以说「重试」或提出其他问题。',
            }),
            awaits_input: true,
            state_updates: {},
          };
        },
        transitions: [],
      },
    },
  };
}

// ─── Flow Instances ─────────────────────────────────────────────────────────

export const stockAnalysisFlow = createDirectFlow({
  id: 'stock-analysis',
  display_name: 'Stock Analysis',
  intents: ['analyze-stock', 'comparison'],
  use_case: 'chat.respond',
  buildInput: (ctx) => ({
    user_message: ctx.userMessage,
    user_context: buildEnrichedUserContext(ctx),
    conversation_history: [],
    current_date: new Date().toISOString().slice(0, 10),
  }),
  presetMappings: (params) => ({
    ...(params.ticker ? { ticker: params.ticker } : {}),
  }),
});

export const marketAnalysisFlow = createDirectFlow({
  id: 'market-analysis',
  display_name: 'Market Analysis',
  intents: ['market-analysis', 'analyze-news', 'market-news', 'news-analysis', 'momentum-scan', 'sector-analysis', 'earnings-analysis'],
  use_case: 'chat.respond',
  buildInput: (ctx) => ({
    user_message: ctx.userMessage,
    user_context: buildEnrichedUserContext(ctx),
    conversation_history: [],
    current_date: new Date().toISOString().slice(0, 10),
  }),
});

export const riskAnalysisFlow = createDirectFlow({
  id: 'risk-analysis',
  display_name: 'Risk Analysis',
  intents: ['risk-analysis'],
  use_case: 'chat.respond',
  buildInput: (ctx) => ({
    user_message: ctx.userMessage,
    user_context: buildEnrichedUserContext(ctx),
    conversation_history: [],
    current_date: new Date().toISOString().slice(0, 10),
  }),
});

export const educationFlow = createDirectFlow({
  id: 'education',
  display_name: 'Education',
  intents: ['education', 'fear-concern'],
  use_case: 'chat.respond',
  buildInput: (ctx) => ({
    user_message: ctx.userMessage,
    user_context: buildEnrichedUserContext(ctx),
    conversation_history: [],
    current_date: new Date().toISOString().slice(0, 10),
  }),
});

export const chartFlow = createDirectFlow({
  id: 'chart-rendering',
  display_name: 'Chart Rendering',
  intents: ['chart-candlestick', 'chart-ohlc', 'chart-renko', 'chart-heikin-ashi', 'chart-footprint', 'chart-kagi'],
  use_case: 'chat.respond',
  buildInput: (ctx) => ({
    user_message: ctx.userMessage,
    user_context: buildEnrichedUserContext(ctx),
    conversation_history: [],
    current_date: new Date().toISOString().slice(0, 10),
  }),
});
