/**
 * Streaming HSM Bridge — Unified streaming pipeline through HSM v2.
 *
 * Replaces the old /stream route's direct-to-AI-orchestrator path.
 * Now: message → semantic evaluate → transition engine → directive-driven streaming.
 *
 * Key capabilities:
 *   - HSM-aware streaming (intent classification, flow activation, slot collection)
 *   - Structured card SSE events (replaces regex JSON block extraction)
 *   - form_data fast-path (bypass AI, direct to flow page)
 *   - Session state persistence with pending_form tracking
 *
 * Phase S1 of Chat Workflow Upgrade (ADR-009 extension).
 */

import type { FastifyRequest } from 'fastify';
import type { Container } from '../../container.js';
import type { SpanStatusCode } from '../../utils/telemetry.js';
import type { SessionState, PageResult, CardDirective } from './hsm/types.js';
import { createInitialState, migrateState } from './hsm/types.js';
import { CoreState } from './hsm/core-states.js';
import { TransitionEngine } from './hsm/transition-engine.js';
import { flowResolver, FlowResolverAdapter } from './hsm/flow-resolver-adapter.js';
import { evaluate as semanticEvaluate } from './hsm/semantic-evaluator.js';
import { executeTool, getToolForFlow } from './hsm/tool-executor.js';
import { LocalToolBackend } from './hsm/tool-execution-backend.js';
import { planResponse } from './hsm/output-planner.js';
import { findTriggeredEffects, executeEffects, type SideEffectContext } from './hsm/side-effects.js';
import { getFlow } from './hsm/flow-registry.js';
import { executePage } from './hsm/page-engine.js';
import { pushPhase } from './hsm/phase-tracker.js';
import { dispatchCommand } from './command-dispatcher.js';
import type { ResponseDirective } from './hsm/transition-engine.js';
import { confirmIntentWithAI, AI_CONFIRM_THRESHOLD } from './hsm/ai-intent-fallback.js';
import { updateFocusStack, buildFocusContextString } from './hsm/anaphora-resolver.js';
import { updateSummary, renderSummaryForAI } from '../../services/conversation-summarizer.js';
import { getExpectedCardTypeHint } from './hsm/card-expectations.js';
import { inferCardType, formatCardHint, type CardInference } from './hsm/card-type-inferrer.js';
import { collectCardFields, toFormPrefill, type CollectedCardFields } from './hsm/card-field-collector.js';
import { extractConfirmation } from './hsm/slot-extractor.js';
import { createCardShell, type CardShell } from './card-entity.js';
import { IntentLogger } from './hsm/intent-logger.js';

// ─── Types ───────────────────────────────────────────────────────────────────

/** SSE writer function — abstracts reply.raw.write */
export type SSEWriter = (event: string, data: Record<string, unknown>) => void;

/** Result of the bridge's processing — what the streaming route should do */
export interface BridgeResult {
  /** Whether the bridge handled the response (no AI streaming needed) */
  handled: boolean;
  /** Updated session state */
  state: SessionState;
  /** Response text (for non-streaming responses) */
  response_text?: string;
  /** Card directives to emit as structured SSE events */
  cards?: CardDirective[];
  /** Legacy single card_data (backward compat) */
  card_data?: Record<string, unknown> | null;
  /** Suggested actions */
  suggested_actions?: Array<{ icon: string; label: string; href?: string; action_type?: string }>;
  /** Emotion */
  emotion?: string;
  /** Whether AI streaming should proceed (directive says use_ai=true) */
  needs_ai_stream: boolean;
  /** AI streaming context (only if needs_ai_stream) */
  ai_context?: {
    use_case: string;
    tone_modifier: string;
    memory_context: string;
  };
  /** Phase 1: Enriched semantic context from message decomposition */
  enriched_context?: {
    tickers: string[];
    sectors: string[];
    style_hints: string[];
    risk_preference: string | null;
    time_horizon: string | null;
    dialog_act: string;
    is_complex: boolean;
  };
  /** A+C: Dialog focus context string for AI prompt injection */
  focus_context?: string;
  /** D: Structured conversation summary context for AI prompt injection */
  summary_context?: string;
  /** P1: Detected intent from semantic evaluator (for card validation) */
  detected_intent?: string | null;
  /** P1: Expected card type hint for AI prompt injection + post-validation */
  expected_card_type?: string | null;
  /** CTIE: Full card inference result (for downstream consumption) */
  card_inference?: CardInference;
  /** CFC: Collected card field values from user text (for AI hint + form prefill + fallback) */
  collected_card_fields?: CollectedCardFields;
  /** P2-3: Detected language of the user message ('zh' | 'en' | 'mixed') */
  detected_language?: 'zh' | 'en' | 'mixed';
  /** Two-phase card: shell to emit before AI stream (FF_TWO_PHASE_CARDS) */
  card_shell?: CardShell;
  /** Card Pipeline V2: CardEvent[] from CardOrchestrator (FEAT-15, FF_CARD_PIPELINE_V2) */
  card_events?: import('./pipeline/card-event.js').CardEvent[];
  /** Continuous form collection: updated form data to re-emit (when user provides more info) */
  form_collection_update?: {
    card_type: string;
    collected: Record<string, unknown>;
    confidence: number;
    flow_id: string;
  };
}

// ─── Form Type → Flow Mapping ────────────────────────────────────────────────

const FORM_TYPE_TO_FLOW: Record<string, { flow_id: string; page: string; intent: string }> = {
  goal_setup_form: { flow_id: 'goal-management', page: 'executing', intent: 'goal-setting' },
  goal_edit_form: { flow_id: 'goal-management', page: 'executing', intent: 'goal-edit' },
  strategy_setup_form: { flow_id: 'strategy-generation', page: 'executing', intent: 'generate-strategy' },
  strategy_edit_form: { flow_id: 'strategy-generation', page: 'executing', intent: 'generate-strategy' },
  strategy_refine: { flow_id: 'strategy-generation', page: 'executing', intent: 'strategy-refine' },
  task_create_form: { flow_id: 'task-management', page: 'executing', intent: 'generate-tasks' },
  task_edit_form: { flow_id: 'task-management', page: 'executing', intent: 'generate-tasks' },
  portfolio_setup_form: { flow_id: 'portfolio-operation', page: 'executing', intent: 'portfolio-review' },
  report_setup_form: { flow_id: 'report-generation', page: 'executing', intent: 'generate-report' },
};

// ─── Intent → Category / Module Maps (reused from chat-handler-v2) ──────────

const INTENT_CATEGORY_MAP: Record<string, string> = {
  'greeting': 'meta', 'general-help': 'meta', 'thanks': 'meta',
  'education': 'query', 'analyze-stock': 'query', 'market-analysis': 'query',
  'analyze-news': 'query', 'earnings-analysis': 'query', 'portfolio-review': 'query',
  'risk-analysis': 'query', 'momentum-scan': 'query', 'sector-analysis': 'query',
  'comparison': 'query', 'fear-concern': 'emotion',
  'today-tasks': 'query', 'goal-progress': 'query', 'goal-edit': 'command',
  'report-list': 'query', 'dividend-analysis': 'query', 'etf-analysis': 'query',
  'allocation-review': 'query',
  'backtest': 'query', 'watchlist': 'query', 'macro-overview': 'query',
  'generate-strategy': 'command', 'strategy-refine': 'command',
  'goal-setting': 'command', 'generate-tasks': 'command',
  'generate-report': 'command', 'rebalance': 'command', 'compliance-check': 'command',
  'chart-candlestick': 'chart', 'chart-ohlc': 'chart', 'chart-renko': 'chart',
  'chart-heikin-ashi': 'chart', 'chart-footprint': 'chart', 'chart-kagi': 'chart',
};

// ─── Preset Responses ────────────────────────────────────────────────────────

const PRESET_RESPONSES: Record<string, string> = {
  greeting: "Hello! I'm your IntelliInvest AI advisor. I can help you set investment goals, create strategies, analyze stocks, review your portfolio, and more. What would you like to do today?",
  'general-help': "I can help you with:\n\n• **Set Goals** — Define your investment targets\n• **Create Strategies** — AI-generated investment plans\n• **Analyze Stocks** — Technical and fundamental analysis\n• **Review Portfolio** — Check your holdings and performance\n• **Generate Tasks** — Daily investment action items\n• **Create Reports** — Performance and risk reports\n\nJust tell me what you'd like to do!",
  thanks: "You're welcome! Let me know if there's anything else I can help with. 😊",
};

const PRESET_RESPONSES_ZH: Record<string, string> = {
  greeting: '你好！我是 IntelliInvest AI 投资顾问。我可以帮您设定投资目标、创建策略、分析股票、审查投资组合等。请问有什么可以帮您的？',
  'general-help': '我可以帮您：\n\n• **设定目标** — 定义您的投资目标\n• **创建策略** — AI 生成投资计划\n• **分析股票** — 技术和基本面分析\n• **审查组合** — 检查持仓和表现\n• **生成任务** — 每日投资行动项\n• **创建报告** — 绩效和风险报告\n\n请告诉我您想做什么！',
  thanks: '不客气！如果有其他需要帮助的，请随时告诉我。😊',
};

function isChinese(msg: string): boolean {
  const cjk = msg.match(/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/g);
  return (cjk?.length ?? 0) > msg.length * 0.2;
}

/**
 * S2-2: Enhanced language detection result.
 */
export interface LanguageDetection {
  lang: 'zh' | 'en' | 'mixed';
  confidence: number;
  cjk_ratio: number;
  /** Whether the message contains financial terms that explain English in Chinese text */
  has_financial_terms: boolean;
}

/** Financial/technical terms that are normal in Chinese messages — not language mixing */
const FINANCIAL_TERM_RE = /\b(PE|PB|PS|ROE|ROA|EPS|RSI|MACD|GDP|CPI|PPI|PMI|ETF|IPO|DCA|EBITDA|NAV|AUM|YTD|QoQ|MoM|YoY|ATH|ATL|OTC|SEC|FOMC|GAAP|DCF|ratio|yield|cap|vol|volume|market|price|stock|shares?|fund|index|growth|value|dividend|return|beta|alpha)\b/gi;
const TICKER_LIKE_RE = /\b[A-Z]{1,5}\b/g;
const DOLLAR_AMOUNT_RE = /\$[\d,.]+/g;
const NUMBER_RE = /[\d%+\-.]+/g;

/**
 * S2-2: Detect the dominant language of a message with financial term awareness.
 *
 * Strips tickers, financial abbreviations, and numeric data before computing
 * the CJK ratio, so "帮我分析AAPL的PE ratio" correctly detects as 'zh' (not 'mixed').
 *
 * Returns full LanguageDetection for downstream language rule injection.
 * Also returns the simple 'zh'|'en'|'mixed' via .lang for backward compatibility.
 */
export function detectLanguageDetailed(msg: string): LanguageDetection {
  const hasFinancialTerms = FINANCIAL_TERM_RE.test(msg);

  // Strip noise: tickers, financial terms, dollar amounts, numbers
  const stripped = msg
    .replace(FINANCIAL_TERM_RE, '')
    .replace(TICKER_LIKE_RE, '')
    .replace(DOLLAR_AMOUNT_RE, '')
    .replace(NUMBER_RE, '')
    .trim();

  const cjkChars = stripped.match(/[\u3000-\u9fff\uac00-\ud7af]/g);
  const latinChars = stripped.match(/[a-zA-Z]/g);
  const cjkCount = cjkChars?.length ?? 0;
  const latinCount = latinChars?.length ?? 0;
  const total = cjkCount + latinCount;

  // Edge case: pure numbers/symbols/tickers — fall back to raw CJK check
  if (total === 0) {
    const rawCjk = msg.match(/[\u3000-\u9fff\uac00-\ud7af]/g);
    const rawRatio = (rawCjk?.length ?? 0) / Math.max(msg.length, 1);
    return {
      lang: rawRatio > 0.3 ? 'zh' : 'en',
      confidence: 0.5,
      cjk_ratio: rawRatio,
      has_financial_terms: hasFinancialTerms,
    };
  }

  const cjkRatio = cjkCount / total;

  let lang: 'zh' | 'en' | 'mixed';
  let confidence: number;

  if (cjkRatio > 0.6) {
    lang = 'zh';
    confidence = cjkRatio > 0.8 ? 0.95 : 0.85;
  } else if (cjkRatio < 0.1) {
    lang = 'en';
    confidence = cjkRatio < 0.05 ? 0.95 : 0.85;
  } else {
    lang = 'mixed';
    confidence = 0.7;
  }

  return { lang, confidence, cjk_ratio: Math.round(cjkRatio * 100) / 100, has_financial_terms: hasFinancialTerms };
}

/** Backward-compatible wrapper */
export function detectLanguage(msg: string): 'zh' | 'en' | 'mixed' {
  return detectLanguageDetailed(msg).lang;
}

function getPresetResponse(intent: string | null, message: string): string {
  if (!intent) return 'How can I help you?';
  const zh = isChinese(message);
  return (zh ? PRESET_RESPONSES_ZH : PRESET_RESPONSES)[intent]
    ?? PRESET_RESPONSES[intent]
    ?? 'Operation completed.';
}

// ─── Singleton Transition Engine ─────────────────────────────────────────────

const transitionEngine = new TransitionEngine(flowResolver);
let intentLogger: IntentLogger | null = null;

// ─── Bridge Core ─────────────────────────────────────────────────────────────

/**
 * Process a message through the HSM pipeline and determine the streaming strategy.
 *
 * Returns a BridgeResult that tells the streaming route:
 * - If `handled=true`: emit the provided text/cards as SSE events (no AI needed)
 * - If `needs_ai_stream=true`: proceed with AI orchestrator streaming
 *
 * @param message - User message
 * @param conversationId - Conversation ID
 * @param container - DI container
 * @param request - Fastify request
 * @param formData - Optional form_data from card submission
 */
export async function processStreamMessage(
  message: string,
  conversationId: string,
  container: Container,
  request: FastifyRequest,
  formData?: Record<string, unknown>,
): Promise<BridgeResult> {
  const { tracer } = container.telemetry;
  const rootSpan = tracer.startSpan('chat.stream', {
    'user.id': request.user.sub,
    'conv.id': conversationId,
  });

  try {
    return await _processStreamMessageInner(message, conversationId, container, request, formData, rootSpan);
  } catch (err) {
    rootSpan.setStatus({ code: 2 as SpanStatusCode, message: err instanceof Error ? err.message : String(err) });
    throw err;
  } finally {
    rootSpan.end();
  }
}

async function _processStreamMessageInner(
  message: string,
  conversationId: string,
  container: Container,
  request: FastifyRequest,
  formData: Record<string, unknown> | undefined,
  rootSpan: import('../../utils/telemetry.js').Span,
): Promise<BridgeResult> {
  const { tracer } = container.telemetry;

  // ── Step 1: Load session state ─────────────────────────────────────
  let sessionState = await tracer.withSpan('chat.session.load', async (span) => {
    const state = await loadSessionState(conversationId, container);
    span.setAttribute('source', state.turn_id === 0 ? 'new' : 'cache');
    return state;
  });
  sessionState.turn_id = (sessionState.turn_id ?? 0) + 1;
  sessionState.last_user_utterance = message;

  // ── Step 2: form_data fast-path ────────────────────────────────────
  if (formData && formData._form_type) {
    const formType = String(formData._form_type);
    const mapping = FORM_TYPE_TO_FLOW[formType];

    if (mapping) {
      const result = await handleFormDataFastPath(
        formType, formData, mapping, sessionState, conversationId, container, request,
      );
      return result;
    }
    // No mapping → fall through to normal pipeline
  }

  // ── Step 3: Check pending_form match ───────────────────────────────
  // If we're expecting a form submission and the message looks like form data
  if (sessionState.pending_form && formData) {
    sessionState = { ...sessionState, pending_form: null };
  }

  // ── Step 3b: Continuous form collection ────────────────────────────
  // When a form is pending and the user sends a text message (not form data),
  // re-collect CFC from the new message and update the form with merged data.
  // This enables the "Collecting Information" state: the form stays alive
  // while the user provides additional context across multiple messages.
  let formCollectionUpdate: {
    card_type: string;
    collected: Record<string, unknown>;
    confidence: number;
    flow_id: string;
  } | undefined;

  if (sessionState.pending_form && !formData) {
    const pendingFormType = sessionState.pending_form.form_type;
    const pendingFlowId = sessionState.pending_form.target_flow;

    // Run semantic evaluation early to get enriched context for CFC
    const preEvalResult = semanticEvaluate(message, sessionState, sessionState.parameters);
    const preEnriched = preEvalResult.enriched_context;

    if (preEnriched) {
      // CFC Phase 1: re-collect from the follow-up message
      const followUpFields = collectCardFields(pendingFormType, preEnriched, message);

      if (Object.keys(followUpFields.fields).length > 0) {
        // Convert to prefill values
        const newPrefill = toFormPrefill(followUpFields, 0.65);
        // Merge with existing params (new values override old)
        const mergedParams = { ...sessionState.parameters, ...newPrefill };
        sessionState = { ...sessionState, parameters: mergedParams };

        // Map CFC field names to form field keys
        const mappedFields = mapCfcFieldsToFormKeys(pendingFormType, mergedParams);
        const confidence = computePrefillConfidence(pendingFormType, mappedFields);

        formCollectionUpdate = {
          card_type: pendingFormType,
          collected: mappedFields,
          confidence,
          flow_id: pendingFlowId,
        };

        // Keep pending_form alive — don't clear it
        // The form remains in "Collecting Information" state
      }
    }

    // Check if user wants to abandon the form (explicit negation or topic change)
    const confirmation = extractConfirmation(message);
    if (confirmation && !confirmation.affirmed) {
      // User cancelled — clear pending form
      sessionState = { ...sessionState, pending_form: null, active_flow: null, active_page: null };
      formCollectionUpdate = undefined;
    }
  }

  // ── Step 4: Semantic evaluation ────────────────────────────────────
  const evalResult = semanticEvaluate(message, sessionState, sessionState.parameters);

  // ── Step 4a: Intent miss logging (fire-and-forget) ─────────────────
  if (!intentLogger) intentLogger = new IntentLogger(container.db);
  const _ilTopEvent = evalResult.events.find(e => e.type === 'IntentDetected');
  intentLogger.log({
    message,
    detectedIntent: evalResult.detected_intent,
    confidence: _ilTopEvent?.confidence ?? 0,
    coreState: sessionState.core_state,
    aiFallbackUsed: !evalResult.detected_intent,
    language: detectLanguage(message) === 'zh' ? 'zh' : 'en',
    conversationId: conversationId ?? undefined,
    userId: request.user.sub,
  });

  // ── Step 4b: Extract enriched context for downstream use ──────────
  const enrichedContext = evalResult.enriched_context;
  const enrichedContextSummary = enrichedContext ? {
    tickers: enrichedContext.tickers.map((t) => t.ticker),
    sectors: enrichedContext.sectors.map((s) => s.code),
    style_hints: enrichedContext.style_hints.map((s) => s.code),
    risk_preference: enrichedContext.risk_preference,
    time_horizon: enrichedContext.time_horizon,
    dialog_act: enrichedContext.dialog_act,
    is_complex: enrichedContext.is_complex,
  } : undefined;

  // ── Step 4c: Phase 3 — AI intent fallback for low-confidence ──────
  // If rule-based intent is null or low confidence, try AI confirmation
  const intentEvents = evalResult.events.filter(e => e.type === 'IntentDetected');
  const topIntentEvent = intentEvents.length > 0 ? intentEvents[0] : null;
  const ruleIntent = evalResult.detected_intent;
  const ruleConfidence = topIntentEvent?.confidence ?? 0;

  if (ruleConfidence < AI_CONFIRM_THRESHOLD || ruleIntent === null) {
    const fallback = await tracer.withSpan('chat.ai.call', async (aiSpan) => {
      aiSpan.setAttribute('ai.rule_intent', ruleIntent ?? 'none');
      aiSpan.setAttribute('ai.rule_confidence', ruleConfidence);
      const fb = await confirmIntentWithAI(
        message, ruleIntent, ruleConfidence, enrichedContext,
        container.orchestrator ?? null,
        request.user.sub, request.traceId,
        container.aiRateLimiter,
      );
      aiSpan.setAttribute('ai.called', fb.ai_called ? 1 : 0);
      if (fb.intent) aiSpan.setAttribute('ai.resolved_intent', fb.intent);
      return fb;
    });

    if (fallback.ai_called && fallback.event) {
      // AI confirmed a structured intent — inject into events
      evalResult.events.push(fallback.event);
      evalResult.detected_intent = fallback.intent;

      // Log AI confirm usage
      request.log.info({
        ai_confirm: true,
        rule_intent: ruleIntent,
        rule_confidence: ruleConfidence,
        ai_intent: fallback.intent,
        ai_confidence: fallback.confidence,
      }, '[stream-bridge] AI intent fallback confirmed');
    }
  }

  // ── Step 5: Transition engine (Phase 2: dialog act-aware routing) ──
  const routingContext = enrichedContext ? {
    dialog_act: enrichedContext.dialog_act,
    is_complex: enrichedContext.is_complex,
    tickers: enrichedContext.tickers.map((t) => t.ticker),
    sectors: enrichedContext.sectors.map((s) => s.code),
    style_hints: enrichedContext.style_hints.map((s) => s.code),
  } : undefined;
  const transition = transitionEngine.evaluate(sessionState, evalResult.events, routingContext);
  let newState = transition.new_state;

  // OTel: record HSM transition
  const hsmSpan = tracer.startSpan('chat.hsm.transition', {
    'hsm.from_state': String(sessionState.core_state),
    'hsm.to_state': String(newState.core_state),
    'hsm.intent': evalResult.detected_intent ?? 'none',
    'hsm.action': transition.response_directive.action,
  });
  hsmSpan.end();

  // ── Step 5b: Update focus stack (A+C: Dialog Focus Tracker) ────────
  if (enrichedContext) {
    const turnTickers = enrichedContext.tickers.map((t) => t.ticker);
    const turnSectors = enrichedContext.sectors.map((s) => s.code);
    const focusSpan = tracer.startSpan('chat.focus_stack.update', {
      'focus.tickers': turnTickers.join(','),
      'focus.sectors': turnSectors.join(','),
    });
    const newFocusStack = updateFocusStack(newState, turnTickers, turnSectors, evalResult.detected_intent);
    focusSpan.setAttribute('focus.stack_depth', newFocusStack.length);
    focusSpan.end();
    newState = { ...newState, focus_stack: newFocusStack };
  }
  // Also inject anaphora-resolved tickers if any
  if (evalResult.anaphora?.detected) {
    // Log for debugging
    request.log.info({
      anaphora: true,
      resolved_tickers: evalResult.anaphora.resolved_tickers,
      resolved_sectors: evalResult.anaphora.resolved_sectors,
      source_turn: evalResult.anaphora.source_turn_id,
    }, '[stream-bridge] Anaphora resolution activated');
  }

  // ── Step 6: Output planning ────────────────────────────────────────
  const responsePlan = planResponse(transition.response_directive, newState);

  // ── Step 7: Side effects (fire-and-forget) ─────────────────────────
  const triggered = findTriggeredEffects(sessionState, newState);
  if (triggered.length > 0) {
    const ctx: SideEffectContext = {
      state: newState,
      previousState: sessionState,
      userId: request.user.sub,
      traceId: request.traceId,
      data: { message, conversation_id: conversationId },
    };
    executeEffects(triggered, ctx).catch((err) => {
      request.log.warn({ err }, '[stream-bridge] side-effect execution failed');
    });
  }

  // ── Step 5c: Update conversation summary (Proposal D) ──────────
  if (enrichedContext) {
    const updatedSummary = updateSummary(
      newState.conversation_summary ?? null,
      {
        turn_id: newState.turn_id,
        tickers: enrichedContext.tickers.map((t) => t.ticker),
        sectors: enrichedContext.sectors.map((s) => s.code),
        intent: evalResult.detected_intent,
        risk_preference: enrichedContext.risk_preference,
        time_horizon: enrichedContext.time_horizon,
        user_message: message,
        state: newState,
      },
    );
    newState = { ...newState, conversation_summary: updatedSummary };
  }

  // ── Step 7b: Build dialog focus context for AI prompt injection ──
  const focusContext = buildFocusContextString(newState);
  const summaryContext = renderSummaryForAI(newState.conversation_summary ?? null);

  // ── Step 8: Directive-based routing ────────────────────────────────
  rootSpan.setAttribute('chat.intent', evalResult.detected_intent ?? 'none');
  rootSpan.setAttribute('chat.action', transition.response_directive.action);
  const msgLanguage = detectLanguage(message);

  // CTIE: Extract intent confidence from semantic events for card inference
  const intentEvent = evalResult.events.find(e => e.type === 'IntentDetected');
  const intentConfidence = intentEvent?.confidence ?? 0.5;

  switch (transition.response_directive.action) {
    case 'respond': {
      // CTIE: Multi-signal card type inference (replaces naive intent→card lookup)
      const cardInference = evalResult.enriched_context
        ? inferCardType(evalResult.detected_intent, intentConfidence, evalResult.enriched_context)
        : null;
      const expectedCardHint = cardInference
        ? formatCardHint(cardInference)
        : getExpectedCardTypeHint(evalResult.detected_intent);

      // CFC: Collect structured card field values from user text
      const collectedFields = cardInference?.card_type && evalResult.enriched_context
        ? collectCardFields(cardInference.card_type, evalResult.enriched_context, message)
        : undefined;

      // Two-phase card: build shell for immediate emission before AI stream
      const cardShell = container.env.FF_TWO_PHASE_CARDS && cardInference?.card_type
        ? createCardShell(cardInference.card_type, collectedFields, enrichedContextSummary)
        : undefined;


      if (transition.response_directive.use_ai) {
        // AI streaming needed — return control to the streaming route
        return {
          handled: false,
          state: newState,
          needs_ai_stream: true,
          ai_context: {
            use_case: 'chat.respond',
            tone_modifier: '',
            memory_context: '',
          },
          enriched_context: enrichedContextSummary,
          focus_context: focusContext || undefined,
          summary_context: summaryContext || undefined,
          detected_intent: evalResult.detected_intent,
          expected_card_type: expectedCardHint,
          card_inference: cardInference ?? undefined,
          collected_card_fields: collectedFields,
          detected_language: msgLanguage,
          card_shell: cardShell,
          form_collection_update: formCollectionUpdate,
        };
      }

      // Preset/static response — no AI needed
      const text = getPresetResponse(evalResult.detected_intent, message);
      const finalState = transitionEngine.completeResponse(newState);

      return {
        handled: true,
        state: finalState,
        response_text: text,
        needs_ai_stream: false,
        enriched_context: enrichedContextSummary,
        detected_intent: evalResult.detected_intent,
        expected_card_type: expectedCardHint,
        card_inference: cardInference ?? undefined,
        collected_card_fields: collectedFields,
        detected_language: msgLanguage,
        card_shell: cardShell,
      };
    }

    case 'ask': {
      // Slot collection — return prompt text, set pending_form if card form is expected
      const flow = newState.active_flow ? getFlow(newState.active_flow) : null;
      const cards: CardDirective[] = [];

      // If this is the entry of a multi-step flow, emit a form card
      if (flow && newState.active_page) {
        // CFC: Collect card fields from user text to pre-fill the form
        const formCardType = getFormCardTypeForFlow(flow.id);
        const askCollectedFields = formCardType && evalResult.enriched_context
          ? collectCardFields(formCardType, evalResult.enriched_context, message)
          : undefined;

        // Merge CFC pre-fill into existing params (lower threshold for form pre-fill)
        const prefillFromText = askCollectedFields
          ? toFormPrefill(askCollectedFields, 0.65)
          : {};
        const mergedParams = { ...newState.parameters, ...prefillFromText };

        const formCard = buildFormCardForFlow(flow.id, newState.active_page, mergedParams);
        if (formCard) {
          cards.push(formCard);
          newState = {
            ...newState,
            parameters: mergedParams,
            pending_form: {
              form_type: formCard.card_type,
              target_flow: flow.id,
              target_page: newState.active_page,
              offered_at: Date.now(),
            },
          };
        }
      }

      return {
        handled: true,
        state: newState,
        response_text: responsePlan.prompt_hint,
        cards: cards.length > 0 ? cards : undefined,
        needs_ai_stream: false,
        form_collection_update: formCollectionUpdate,
      };
    }

    case 'clarify': {
      return {
        handled: true,
        state: newState,
        response_text: responsePlan.prompt_hint,
        needs_ai_stream: false,
      };
    }

    case 'confirm': {
      const summary = (transition.response_directive as { summary: Record<string, unknown> }).summary;
      const cards: CardDirective[] = [{
        card_type: 'confirmation_summary',
        title: 'Please Confirm',
        data: summary,
        suggested_actions: [
          { icon: 'check', label: 'Confirm', action_type: 'chat_reply', primary: true },
          { icon: 'close', label: 'Cancel', action_type: 'chat_reply' },
        ],
      }];

      return {
        handled: true,
        state: newState,
        response_text: responsePlan.prompt_hint,
        cards,
        suggested_actions: [
          { icon: 'check', label: 'Confirm', action_type: 'chat_reply' },
          { icon: 'edit', label: 'Modify', action_type: 'chat_reply' },
        ],
        needs_ai_stream: false,
      };
    }

    case 'wait': {
      // Tool execution — synchronous within the stream
      const toolName = getToolForFlow(newState.active_flow ?? '');
      if (toolName && newState.core_state === CoreState.WAITING_TOOL) {
        const toolResult = await executeTool({
          toolName,
          input: newState.confirmed_params,
          context: {
            userId: request.user.sub,
            traceId: request.traceId,
            toolBackend: new LocalToolBackend(container.orchestrator!),
            request,
          },
          maxRetries: 2,
          timeoutMs: 30_000,
        });

        const postToolTransition = transitionEngine.evaluate(newState, [toolResult.event]);
        newState = postToolTransition.new_state;

        if (toolResult.output?.success) {
          const resultData = toolResult.output.data as Record<string, unknown> | undefined;
          const finalState = transitionEngine.completeResponse(newState);
          return {
            handled: true,
            state: finalState,
            response_text: String(resultData?.response_text ?? 'Operation completed successfully.'),
            card_data: (resultData?.card_data as Record<string, unknown>) ?? null,
            needs_ai_stream: false,
          };
        }

        return {
          handled: true,
          state: newState,
          response_text: `Operation failed: ${toolResult.toolState.error ?? 'Unknown error'}. Would you like to retry?`,
          suggested_actions: [
            { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
            { icon: 'edit', label: 'Modify', action_type: 'chat_reply' },
          ],
          needs_ai_stream: false,
        };
      }

      return {
        handled: true,
        state: newState,
        response_text: 'Processing...',
        needs_ai_stream: false,
      };
    }

    default: {
      // No directive / summarize — fall through to AI
      const fallbackInference = evalResult.enriched_context
        ? inferCardType(evalResult.detected_intent, intentConfidence, evalResult.enriched_context)
        : null;
      return {
        handled: false,
        state: newState,
        needs_ai_stream: true,
        ai_context: {
          use_case: 'chat.respond',
          tone_modifier: '',
          memory_context: '',
        },
        enriched_context: enrichedContextSummary,
        focus_context: focusContext || undefined,
        detected_intent: evalResult.detected_intent,
        expected_card_type: fallbackInference ? formatCardHint(fallbackInference) : getExpectedCardTypeHint(evalResult.detected_intent),
        card_inference: fallbackInference ?? undefined,
        detected_language: msgLanguage,
      };
    }
  }
}

/**
 * Emit card shell SSE event for two-phase card delivery.
 * Called before AI streaming begins (FF_TWO_PHASE_CARDS).
 */
export function emitCardShell(sse: SSEWriter, shell: CardShell): void {
  sse('card_shell', {
    card_id: shell.card_id,
    card_type: shell.card_type,
    title: shell.title,
    subtitle: shell.subtitle ?? null,
    status: shell.status,
    shell_data: shell.shell_data,
    expected_fields: shell.expected_fields,
  });
}

/**
 * Emit structured card SSE events from a BridgeResult.
 * Called by the streaming route after processStreamMessage().
 */
export function emitCardEvents(sse: SSEWriter, result: BridgeResult, multiCardSSE = false): void {
  // Emit structured cards (new protocol)
  if (result.cards && result.cards.length > 0) {
    for (let i = 0; i < result.cards.length; i++) {
      const card = result.cards[i]!;

      // P02-S7-T06: Multi-card SSE protocol — emit card_directive + legacy card events
      if (multiCardSSE) {
        sse('card_directive', {
          directive: 'append',
          slot: i,
          card_type: card.card_type,
          data: {
            title: card.title ?? null,
            subtitle: card.subtitle ?? null,
            data: card.data,
            suggested_actions: card.suggested_actions ?? [],
          },
        });
      }

      // Always emit legacy 'card' event for backward compat
      sse('card', {
        card_type: card.card_type,
        title: card.title ?? null,
        subtitle: card.subtitle ?? null,
        data: card.data,
        suggested_actions: card.suggested_actions ?? [],
      });
    }

    // P02-S7-T06: Emit cards_complete after all cards
    if (multiCardSSE) {
      sse('cards_complete', { total: result.cards.length });
    }
  }

  // Emit legacy card_data for backward compat
  if (result.card_data) {
    sse('card_done', { card_data: result.card_data });
  }
}

/**
 * Emit non-streaming text as SSE chunk events (simulates streaming for non-AI responses).
 */
export function emitTextAsChunks(sse: SSEWriter, text: string): void {
  // For short responses, emit as a single chunk
  if (text.length <= 200) {
    sse('chunk', { text });
    return;
  }

  // For longer responses, simulate streaming by splitting at sentence boundaries
  const sentences = text.match(/[^.!?。！？\n]+[.!?。！？\n]?\s*/g) ?? [text];
  for (const sentence of sentences) {
    if (sentence.trim()) {
      sse('chunk', { text: sentence });
    }
  }
}

// ─── form_data Fast-Path Handler ─────────────────────────────────────────────

async function handleFormDataFastPath(
  formType: string,
  formData: Record<string, unknown>,
  mapping: { flow_id: string; page: string; intent: string },
  sessionState: SessionState,
  conversationId: string,
  container: Container,
  request: FastifyRequest,
): Promise<BridgeResult> {
  const flow = getFlow(mapping.flow_id);
  if (!flow) {
    return {
      handled: true,
      state: sessionState,
      response_text: `Form type "${formType}" is not supported yet.`,
      needs_ai_stream: false,
    };
  }

  // Merge form data into session parameters
  const formPayload = { ...formData };
  delete formPayload._form_type;

  const updatedState: SessionState = {
    ...sessionState,
    active_flow: mapping.flow_id,
    active_page: mapping.page,
    parameters: { ...sessionState.parameters, ...formPayload, _form_data: formPayload },
    confirmed_params: { ...sessionState.confirmed_params, ...formPayload },
    core_state: CoreState.RESPONDING,
    pending_form: null, // Clear the pending form
  };

  // P2: Detect language from original form context if available
  const formMessage = String(formData._original_message ?? `[Form: ${formType}]`);
  const formLanguage = detectLanguage(formMessage);

  // Execute the flow page
  try {
    const pageResult = await executePage(flow, mapping.page, {
      state: updatedState,
      userMessage: `[Form: ${formType}]`,
      request,
      reply: null as any, // Not used by page actions
      container,
      userId: request.user.sub,
      traceId: request.traceId,
      detectedLanguage: formLanguage,
    });

    const finalState = transitionEngine.completeResponse(pageResult.finalState);

    // Convert PageResult cards to CardDirective[]
    const cards = pageResult.result.cards ?? [];
    const legacyCard = pageResult.result.card_data ?? null;

    return {
      handled: true,
      state: finalState,
      response_text: pageResult.result.response_text,
      cards: cards.length > 0 ? cards : undefined,
      card_data: legacyCard,
      suggested_actions: pageResult.result.suggested_actions?.map(a => ({
        icon: a.icon,
        label: a.label,
        href: a.href,
        action_type: a.action_type,
      })),
      emotion: pageResult.result.emotion,
      needs_ai_stream: false,
    };
  } catch (err) {
    request.log.error({ err }, `[stream-bridge] Form fast-path failed for ${formType}`);
    // Fall through to AI
    return {
      handled: false,
      state: updatedState,
      needs_ai_stream: true,
      ai_context: {
        use_case: 'chat.respond',
        tone_modifier: '',
        memory_context: '',
      },
    };
  }
}

// ─── Session State Loader ────────────────────────────────────────────────────

async function loadSessionState(conversationId: string, container: Container): Promise<SessionState> {
  try {
    // Try SessionStore first (Redis/InMemory L0 cache)
    const cached = await container.sessionStore.get(conversationId);
    if (cached) {
      return migrateState(cached as SessionState);
    }
    // Cache miss — load from DB and warm up the store
    const json = await container.conversationRepo.getSessionState(conversationId);
    if (json) {
      const state = migrateState(JSON.parse(json) as SessionState);
      // Bug fix: log cache warmup failure instead of swallowing silently.
      // Previously `.catch(() => {})` hid Redis/InMemory store failures, breaking
      // observability for session-state cache health.
      try {
        await container.sessionStore.set(conversationId, state);
      } catch (err) {
        console.warn('[loadSessionState] sessionStore warmup failed', {
          conversationId,
          err: err instanceof Error ? err.message : String(err),
        });
      }
      return state;
    }
  } catch (err) {
    // Fallback to fresh state — but log so silent corruption doesn't go unnoticed
    console.warn('[loadSessionState] failed to load state, falling back to fresh', {
      conversationId,
      err: err instanceof Error ? err.message : String(err),
    });
  }
  return createInitialState('user');
}

// ─── CFC → Form Field Key Mapping ───────────────────────────────────────────

/**
 * Map CFC extracted field names to frontend form field keys.
 * CFC uses descriptive names (e.g. `goal_title`), but form components
 * define their own field keys (e.g. `title`). This layer bridges the gap.
 */
const CFC_TO_FORM_KEY_MAP: Record<string, Record<string, string>> = {
  goal_setup_form: {
    goal_title: 'title',
    // target_amount, target_date, risk_tolerance → same keys, no mapping needed
  },
  strategy_setup_form: {
    // goal_title stays as goal_title (StrategySetupFormCard uses goal_title)
    // risk_tolerance, target_amount, target_date, investment_horizon → same keys
  },
  task_create_form: {
    task_title: 'title',
    deadline: 'due_date',
    priority: 'category',     // CFC 'priority' maps to form 'category' (must/should/optional)
  },
};

/** Priority keyword → form category value mapping (task_create_form) */
const PRIORITY_TO_CATEGORY: Record<string, string> = {
  high: 'must', urgent: 'must', critical: 'must', '高': 'must', '紧急': 'must',
  medium: 'should', '中': 'should',
  low: 'optional', '低': 'optional',
};

/** Priority keyword → numeric P1-P5 value mapping (goal_setup_form) */
const PRIORITY_TO_NUMERIC: Record<string, string> = {
  '最高': '1', highest: '1', critical: '1', urgent: '1', '紧急': '1', p1: '1',
  '高': '2', high: '2', p2: '2',
  '中': '3', '中等': '3', medium: '3', normal: '3', p3: '3',
  '低': '4', low: '4', p4: '4',
  '最低': '5', lowest: '5', p5: '5',
};

/** Risk tolerance keyword → form select value normalization (strategy_setup_form) */
const RISK_TO_FORM: Record<string, string> = {
  '保守': 'conservative', conservative: 'conservative', '稳健': 'conservative',
  '中等': 'moderate', moderate: 'moderate', balanced: 'moderate', '平衡': 'moderate',
  '激进': 'aggressive', aggressive: 'aggressive', '进取': 'aggressive', '积极': 'aggressive',
};

/** Investment horizon keyword → form select value normalization (strategy_setup_form) */
const HORIZON_TO_FORM: Record<string, string> = {
  '短': 'short', '短期': 'short', short: 'short', 'short-term': 'short',
  '中': 'medium', '中期': 'medium', medium: 'medium', 'medium-term': 'medium',
  '长': 'long', '长期': 'long', long: 'long', 'long-term': 'long',
};

/** Experience level keyword → form select value normalization (strategy_setup_form) */
const EXPERIENCE_TO_FORM: Record<string, string> = {
  '新手': 'beginner', '初学': 'beginner', beginner: 'beginner', novice: 'beginner', '入门': 'beginner',
  '有经验': 'intermediate', '中级': 'intermediate', intermediate: 'intermediate',
  '资深': 'advanced', '高级': 'advanced', '专业': 'advanced', advanced: 'advanced', expert: 'advanced', professional: 'advanced',
};

/** Action type keyword → form select value normalization (task_create_form) */
const ACTION_TO_FORM: Record<string, string> = {
  '买入': 'buy', '购买': 'buy', '买': 'buy', buy: 'buy', purchase: 'buy',
  '卖出': 'sell', '卖': 'sell', sell: 'sell',
  '持有': 'hold', '观望': 'hold', hold: 'hold',
  '监控': 'monitor', monitor: 'monitor',
  '再平衡': 'rebalance', rebalance: 'rebalance',
  '研究': 'research', '分析': 'research', research: 'research', analyze: 'research',
  '提醒': 'alert', '设置提醒': 'alert', alert: 'alert',
};

/**
 * Normalization rules: cardType → fieldKey → value lookup map.
 * Applied after key mapping to ensure AI-returned values match form select options.
 */
const VALUE_NORMALIZERS: Record<string, Record<string, Record<string, string>>> = {
  goal_setup_form: {
    priority: PRIORITY_TO_NUMERIC,
  },
  task_create_form: {
    category: PRIORITY_TO_CATEGORY,  // after key remap: priority → category
    action_type: ACTION_TO_FORM,
  },
  strategy_setup_form: {
    risk_tolerance: RISK_TO_FORM,
    investment_horizon: HORIZON_TO_FORM,
    experience_level: EXPERIENCE_TO_FORM,
  },
};

export function mapCfcFieldsToFormKeys(
  cardType: string,
  params: Record<string, unknown>,
): Record<string, unknown> {
  const keyMap = CFC_TO_FORM_KEY_MAP[cardType];
  if (Object.keys(params).length === 0) return { ...params };

  const normalizers = VALUE_NORMALIZERS[cardType] ?? {};
  const mapped: Record<string, unknown> = {};

  for (const [cfcKey, value] of Object.entries(params)) {
    const formKey = keyMap?.[cfcKey] ?? cfcKey;

    // Apply value normalization if a normalizer exists for this form field
    const normalizer = normalizers[formKey];
    if (normalizer && typeof value === 'string') {
      const normalized = normalizer[value.toLowerCase()];
      if (normalized) {
        mapped[formKey] = normalized;
      } else {
        // For priority→numeric, fallback to '3' if unrecognized; otherwise keep original
        mapped[formKey] = (cardType === 'goal_setup_form' && formKey === 'priority' && !/^[1-5]$/.test(value))
          ? '3' : value;
      }
    } else {
      mapped[formKey] = value;
    }
  }
  return mapped;
}

/**
 * Compute a 0-1 confidence score for pre-fill progress bar.
 * Based on how many form fields were filled by CFC.
 */
const FORM_REQUIRED_FIELDS: Record<string, string[]> = {
  goal_setup_form: ['title'],
  strategy_setup_form: ['goal_title', 'risk_tolerance'],
  task_create_form: ['title', 'action_type'],
};
const FORM_ALL_FIELDS: Record<string, string[]> = {
  goal_setup_form: ['title', 'target_amount', 'target_date', 'priority', 'description'],
  strategy_setup_form: ['goal_title', 'risk_tolerance', 'target_amount', 'target_date', 'investment_horizon', 'experience_level', 'preferred_assets'],
  task_create_form: ['title', 'action_type', 'target_asset', 'target_quantity', 'due_date', 'category', 'description'],
};

function computePrefillConfidence(
  cardType: string,
  mappedFields: Record<string, unknown>,
): number {
  const allFields = FORM_ALL_FIELDS[cardType];
  if (!allFields || allFields.length === 0) return 0;
  const filledCount = allFields.filter(f => mappedFields[f] != null && mappedFields[f] !== '').length;
  return Math.round((filledCount / allFields.length) * 100) / 100;
}

// ─── Form Card Builder ───────────────────────────────────────────────────────

const FLOW_TO_FORM_CARD: Record<string, string> = {
  'strategy-generation': 'strategy_setup_form',
  'goal-management': 'goal_setup_form',
  'portfolio-operation': 'portfolio_setup_form',
  'report-generation': 'report_setup_form',
  'task-management': 'task_create_form',
};

/** Look up the form card_type for a given flow ID. */
function getFormCardTypeForFlow(flowId: string): string | null {
  return FLOW_TO_FORM_CARD[flowId] ?? null;
}

/**
 * Build a form card directive for a given flow entry point.
 * Returns null if the flow doesn't have a corresponding form card.
 */
function buildFormCardForFlow(
  flowId: string,
  _pageId: string,
  existingParams: Record<string, unknown>,
): CardDirective | null {
  const formCards: Record<string, { card_type: string; title: string; fields: string[] }> = {
    'strategy-generation': {
      card_type: 'strategy_setup_form',
      title: 'Strategy Setup',
      fields: ['goal_title', 'risk_tolerance', 'investment_horizon', 'target_amount', 'target_date', 'experience_level', 'preferred_assets', 'tickers', 'sectors'],
    },
    'goal-management': {
      card_type: 'goal_setup_form',
      title: 'Goal Setup',
      fields: ['goal_title', 'target_amount', 'target_date', 'priority', 'description', 'risk_tolerance'],
    },
    'portfolio-operation': {
      card_type: 'portfolio_setup_form',
      title: 'Portfolio Setup',
      fields: ['portfolio_name', 'initial_cash'],
    },
    'report-generation': {
      card_type: 'report_setup_form',
      title: 'Report Setup',
      fields: ['report_type', 'period'],
    },
    'task-management': {
      card_type: 'task_create_form',
      title: 'Task Setup',
      fields: ['task_title', 'action_type', 'target_asset', 'target_quantity', 'deadline', 'priority', 'description'],
    },
  };

  const config = formCards[flowId];
  if (!config) return null;

  // Map CFC field names → form field keys (CFC extracts with different names than form expects)
  const mapped = mapCfcFieldsToFormKeys(config.card_type, existingParams);

  return {
    card_type: config.card_type,
    title: config.title,
    data: {
      fields: config.fields,
      collected: mapped,
      confidence: computePrefillConfidence(config.card_type, mapped),
    },
  };
}

/**
 * Fetch news with multi-layer fallback:
 *   1. DB cache filtered by symbol
 *   2. Live API fetch for the specific symbol → insert into DB
 *   3. DB cache unfiltered (generic latest news)
 *   4. Live API fetch generic → insert into DB
 * Returns normalized article objects (camelCase from repo).
 */
async function fetchNewsWithFallback(
  container: Container,
  symbol: string | undefined,
  limit: number,
): Promise<Array<{ title: string; summary: string | null; sourceName: string | null; sourceUrl: string | null; publishedAt: string | null; symbols: string[] | null; sentiment: string | null }>> {
  type ArticleRow = { title: string; summary: string | null; sourceName: string | null; sourceUrl: string | null; publishedAt: string | null; symbols: string[] | null; sentiment: string | null };

  // Helper: convert raw API items to DB-friendly format and insert
  const ingestAndReturn = async (rawItems: Array<{ title: string; summary: string; sourceName: string; sourceUrl: string; publishedAt: string; symbols: string[]; sentiment?: string; relevanceScore?: number }>): Promise<ArticleRow[]> => {
    if (rawItems.length === 0) return [];
    try {
      await container.marketRepo.insertNews(
        rawItems.map(n => ({
          title: n.title,
          summary: n.summary,
          sourceName: n.sourceName,
          sourceUrl: n.sourceUrl,
          publishedAt: n.publishedAt,
          relevanceScore: String(n.relevanceScore ?? 0.5),
          symbols: n.symbols,
          sentiment: (n.sentiment ?? 'neutral') as 'positive' | 'neutral' | 'negative',
        })),
      );
    } catch (err) {
      // Bug fix (M13): comment claimed "ignore duplicate" but the bare catch was actually
      // swallowing ALL errors (network timeouts, FK violations, etc.). Inspect the error
      // message: only proceed silently for SQLite/PG unique-constraint violations,
      // log everything else so genuine failures aren't masked.
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      const isDuplicate = msg.includes('unique') || msg.includes('duplicate') || msg.includes('constraint');
      if (!isDuplicate) {
        console.warn('[hsm-bridge] insertNews failed (non-duplicate error)', { err: err instanceof Error ? err.message : String(err) });
      }
    }
    return rawItems.map(n => ({
      title: n.title,
      summary: n.summary ?? null,
      sourceName: n.sourceName ?? null,
      sourceUrl: n.sourceUrl ?? null,
      publishedAt: n.publishedAt ?? null,
      symbols: n.symbols?.length ? n.symbols : null,
      sentiment: n.sentiment ?? 'neutral',
    }));
  };

  // Step 1: Try DB cache with symbol filter
  if (symbol) {
    const cached = await container.marketRepo.findNews(limit, 0, symbol);
    if (cached.length >= 2) return cached as ArticleRow[];

    // Step 2: On-demand live fetch for the specific symbol
    try {
      console.log(`[news] DB miss for ${symbol}, fetching live from API...`);
      const liveItems = await container.marketAdapters.fetchNews({ symbols: [symbol], limit: limit + 5 });
      if (liveItems.length > 0) {
        const articles = await ingestAndReturn(liveItems);
        if (articles.length > 0) return articles.slice(0, limit);
      }
    } catch (err) {
      console.warn(`[news] Live API fetch failed for ${symbol}:`, err instanceof Error ? err.message : err);
    }
  }

  // Step 3: DB cache without symbol filter (latest generic news)
  const generic = await container.marketRepo.findNews(limit, 0);
  if (generic.length >= 2) return generic as ArticleRow[];

  // Step 4: Last resort — live fetch generic news
  try {
    console.log('[news] DB empty, fetching generic news from API...');
    const liveItems = await container.marketAdapters.fetchNews({ limit: limit + 5 });
    if (liveItems.length > 0) {
      const articles = await ingestAndReturn(liveItems);
      if (articles.length > 0) return articles.slice(0, limit);
    }
  } catch (err) {
    console.warn('[news] Live generic API fetch failed:', err instanceof Error ? err.message : err);
  }

  return [];
}

/**
 * Build structured card_data for query-only intents that AI may not return cards for.
 * This ensures `today-tasks`, `goal-progress`, `report-list`, etc. always produce cards
 * by querying the database directly (zero additional AI tokens).
 *
 * Ported from chat-handler-v2.ts to achieve full pipeline parity.
 */
export async function buildQueryIntentCard(
  intent: string,
  userId: string,
  container: Container,
  tickers?: string[],
): Promise<Record<string, unknown> | null> {
  const today = new Date().toISOString().slice(0, 10);

  try {
    switch (intent) {
      case 'today-tasks': {
        const rows = await container.dailyTaskRepo.findByDateAndUser(userId, today, 20, 0);
        const taskItems = rows.map((r) => ({
          daily_task_id: String(r.dailyTask.id),
          title: String(r.task.title),
          action_type: String(r.task.actionType),
          target_asset: (r.task.targetAsset as string | null) ?? null,
          target_quantity: (r.task.targetQuantity as string | null) ?? null,
          category: String(r.dailyTask.category),
          status: String(r.dailyTask.status),
          strategy_name: null,
          rationale: (r.task.description as string | null) ?? null,
        }));
        let completed = 0, skipped = 0, pending = 0;
        for (const r of rows) {
          const s = String(r.dailyTask.status);
          if (s === 'completed') completed++;
          else if (s === 'skipped') skipped++;
          else pending++;
        }
        const total = rows.length;
        return {
          card_type: 'task_today',
          title: '今日任务',
          data: {
            date: today,
            tasks: taskItems,
            stats: { total, completed, pending, skipped, completion_pct: total > 0 ? Math.round((completed / total) * 100) : 0 },
          },
        };
      }

      case 'goal-progress': {
        const goals = await container.goalRepo.findByUserId(userId, 10, 0);
        if (goals.length === 0) return null;
        const goal = goals[0] as Record<string, unknown>;
        const target = Number(goal.targetAmount ?? 0);
        // Use actual currentAmount from DB if available, otherwise null (no fabrication)
        const currentAmount = goal.currentAmount != null ? Number(goal.currentAmount) : null;
        const progressPct = (target > 0 && currentAmount != null)
          ? Math.round((currentAmount / target) * 100)
          : null;
        const targetDate = goal.targetDate ? String(goal.targetDate) : null;
        const daysRemaining = targetDate
          ? Math.max(0, Math.ceil((new Date(targetDate).getTime() - Date.now()) / 86400000))
          : null;
        return {
          card_type: 'goal_progress',
          title: `${goal.title} — 目标进度`,
          data: {
            goal_id: goal.id,
            title: goal.title,
            target_amount: target,
            current_amount: currentAmount,
            progress_pct: progressPct,
            target_date: targetDate,
            days_remaining: daysRemaining,
            status: goal.status,
            needs_progress_update: currentAmount == null,
          },
        };
      }

      case 'report-list': {
        const reports = await container.reportRepo.findByUserId(userId, 10, 0);
        if (reports.length === 0) return null;
        const typeLabels: Record<string, string> = { daily: '日报', weekly: '周报', monthly: '月报', strategy_review: '策略回顾' };
        const reportItems = reports.map((r: Record<string, unknown>) => {
          let overallScore: number | null = null;
          if (r.content) {
            try { overallScore = Number(JSON.parse(String(r.content)).metrics?.overall_score ?? null); } catch { /* ignore */ }
          }
          return {
            id: String(r.id),
            report_type: String(r.reportType),
            type_label: typeLabels[String(r.reportType)] ?? String(r.reportType),
            period: `${r.periodStart} ~ ${r.periodEnd}`,
            overall_score: overallScore,
            status: String(r.status),
            created_at: String(r.createdAt),
          };
        });
        return {
          card_type: 'report_list',
          title: '最近报告',
          data: { reports: reportItems, total: reports.length },
        };
      }

      // ── News intents — zero-AI-token, real API data ──
      // Shared helper: fetch news with on-demand API fallback
      case 'market-news':
      case 'news-analysis':
      case 'analyze-news': {
        const symbol = tickers?.[0] ?? undefined;
        const articles = await fetchNewsWithFallback(container, symbol, intent === 'news-analysis' ? 15 : 10);
        if (articles.length === 0) return null;

        if (intent === 'market-news') {
          return {
            card_type: 'market_news',
            title: symbol ? `${symbol} News` : 'Market News',
            subtitle: `${articles.length} recent articles`,
            data: {
              symbol: symbol ?? null,
              articles: articles.map(a => ({
                title: a.title,
                summary: a.summary ?? null,
                source_name: a.sourceName ?? null,
                source_url: a.sourceUrl ?? null,
                published_at: a.publishedAt ?? null,
                sentiment: a.sentiment ?? 'neutral',
                symbols: a.symbols ?? null,
              })),
            },
          };
        }

        // Shared sentiment computation for news-analysis and analyze-news
        let bullish = 0, bearish = 0, neutral = 0;
        for (const a of articles) {
          const s = (a.sentiment ?? 'neutral').toLowerCase();
          if (s === 'positive' || s === 'bullish') bullish++;
          else if (s === 'negative' || s === 'bearish') bearish++;
          else neutral++;
        }
        const total = bullish + bearish + neutral || 1;
        const sentimentScore = Math.round((bullish * 100 + neutral * 50) / total);

        if (intent === 'news-analysis') {
          const overall = sentimentScore > 65 ? 'bullish' : sentimentScore < 35 ? 'bearish' : 'mixed';
          const insights = articles.slice(0, 5).map(a => ({
            theme: a.title ?? '',
            summary: a.summary ?? '',
            sentiment: (a.sentiment ?? 'neutral').toLowerCase().replace('positive', 'bullish').replace('negative', 'bearish'),
            affected_tickers: a.symbols ?? undefined,
            source_url: a.sourceUrl ?? null,
            source_name: a.sourceName ?? null,
          }));
          return {
            card_type: 'news_analysis',
            title: symbol ? `${symbol} News Analysis` : 'News Sentiment Analysis',
            subtitle: `${bullish} bullish · ${neutral} neutral · ${bearish} bearish`,
            data: { insights, overall_sentiment: overall, sentiment_score: sentimentScore },
          };
        }

        // analyze-news → news_impact card
        const news = articles.map(a => ({
          headline: a.title ?? '',
          source: a.sourceName ?? null,
          source_url: a.sourceUrl ?? null,
          sentiment: (a.sentiment ?? 'neutral').toLowerCase().replace('positive', 'bullish').replace('negative', 'bearish'),
          tickers: a.symbols ?? undefined,
        }));
        return {
          card_type: 'news_impact',
          title: symbol ? `${symbol} News Impact` : 'News Impact Analysis',
          subtitle: `Sentiment score: ${sentimentScore}/100`,
          data: {
            news,
            overall_sentiment: sentimentScore > 65 ? 'bullish' : sentimentScore < 35 ? 'bearish' : 'neutral',
            sentiment_score: sentimentScore,
          },
        };
      }

      default:
        return null;
    }
  } catch (err) {
    console.warn('[stream-bridge] buildQueryIntentCard failed for', intent, ':', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Persist the final session state after streaming completes.
 */
export async function persistStreamState(
  conversationId: string,
  state: SessionState,
  container: Container,
  request: FastifyRequest,
): Promise<void> {
  const span = container.telemetry.tracer.startSpan('chat.session.persist', {
    'conv.id': conversationId,
    'session.turn_id': String(state.turn_id),
  });
  try {
    // Write to SessionStore (Redis L0 + async DB write-through via WriteThroughSessionStore)
    await container.sessionStore.set(conversationId, state);
    span.setStatus({ code: 1 as SpanStatusCode });
  } catch (err) {
    span.setStatus({ code: 2 as SpanStatusCode, message: err instanceof Error ? err.message : String(err) });
    request.log.warn({ err }, '[stream-bridge] Failed to persist session state');
  } finally {
    span.end();
  }
}
