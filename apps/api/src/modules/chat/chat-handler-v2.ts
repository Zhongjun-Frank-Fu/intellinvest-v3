/**
 * Chat Handler v2 — HSM v2 pipeline integration.
 *
 * Replaces the v1 inline logic in routes.ts with a structured pipeline:
 *   1. Load/migrate session state
 *   2. Semantic evaluator → SemanticEvent[]
 *   3. Transition engine → new state + directive
 *   4. Execute directive (AI call, tool call, preset response)
 *   5. Persist updated state
 *   6. Return response
 *
 * Feature-flagged via HSM_V2_ENABLED env var.
 */

import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { checkAiRateLimit } from '../../utils/rate-limit-headers.js';
import { CHAT_MESSAGE_MAX_LENGTH, EMOTION_DETECT_TIMEOUT_MS, MEMORY_RECENT_LIMIT, MEMORY_MIN_CONFIDENCE } from '@intellinvest/config';
import { extractSymbols } from '@intellinvest/ai';
import { MarketDataResolver } from './market-data-resolver.js';

import type { SessionState } from './hsm/types.js';
import { createInitialState, migrateState } from './hsm/types.js';
import { CoreState } from './hsm/core-states.js';
import { TransitionEngine } from './hsm/transition-engine.js';
import { flowResolver } from './hsm/flow-resolver-adapter.js';
import { evaluate as semanticEvaluate } from './hsm/semantic-evaluator.js';
import { handleInFlowMessage, activateFlow } from './hsm/session-router.js';
import { dispatchCommand } from './command-dispatcher.js';
import { executeTool, getToolForFlow } from './hsm/tool-executor.js';
import { LocalToolBackend } from './hsm/tool-execution-backend.js';
import { planResponse, type ResponsePlan } from './hsm/output-planner.js';
import { findTriggeredEffects, executeEffects, type SideEffectContext } from './hsm/side-effects.js';
import { IntentLogger } from './hsm/intent-logger.js';
import { pushPhase } from './hsm/phase-tracker.js';

/** Lazy-init: resolver needs Container, which is only available at call time. */
let marketDataResolver: MarketDataResolver | null = null;
const transitionEngine = new TransitionEngine(flowResolver);
let intentLogger: IntentLogger | null = null;

/** Safe JSON parse for the `symbols` field on news rows (string | array | null). */
function parseSymbolsField(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string' || raw.length === 0) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Tone modifiers injected into system prompt based on detected emotion. */
const EMOTION_TONE: Record<string, string> = {
  anxious: 'The user seems anxious. Be extra reassuring, use calming language.',
  frustrated: 'The user seems frustrated. Be empathetic, keep responses concise.',
  confident: 'The user is confident. Be direct, provide advanced insights.',
  curious: 'The user is curious. Be educational, provide context and analogies.',
  neutral: '',
};

// ─── Main v2 Handler ─────────────────────────────────────────────────────────

export async function handleChatV2(
  request: FastifyRequest,
  reply: FastifyReply,
  container: Container,
  parsedBody: { message: string; conversation_id?: string; _setup_state?: Record<string, unknown> },
): Promise<unknown> {
  const { aiRateLimiter } = container;
  const { message } = parsedBody;

  // Lazy-init market data resolver (needs container for L2 cache + L3 API access)
  // Bug fix (M25): module-level lazy init had a TOCTOU race — two concurrent first-requests
  // would both pass the `!marketDataResolver` check and both `new` it. The container
  // reference is identical across requests in a single Node process, so we can safely
  // pin to the FIRST container we see; subsequent requests reuse it. JS event loop is
  // single-threaded between awaits, so the assignment itself is atomic — the only race
  // window is the `if` check before the `new`, which we close by performing the check
  // and assignment without an await in between.
  if (!marketDataResolver) {
    // Synchronous gate: no `await` between check and assignment.
    marketDataResolver = new MarketDataResolver(container);
  }

  if (!container.orchestrator) {
    reply.status(503);
    return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
  }

  if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

  let conversationId: string | null = parsedBody.conversation_id ?? null;

  try {
    // ─── Step 1: Resolve/create conversation ───────────────────────
    if (conversationId) {
      const conv = await container.conversationRepo.findById(conversationId);
      if (!conv || conv.userId !== request.user.sub) conversationId = null;
    }
    if (!conversationId) {
      const title = message.length > 30 ? message.slice(0, 30) + '...' : message;
      const conv = await container.conversationRepo.create({ userId: request.user.sub, title });
      conversationId = conv.id;
    }

    // Persist user message
    await container.conversationRepo.addMessage({
      conversationId,
      role: 'user',
      content: message,
      setupState: parsedBody._setup_state ? JSON.stringify(parsedBody._setup_state) : null,
    });

    // ─── Step 2: Load + migrate session state (server-side first) ──
    let sessionState: SessionState;
    const savedStateJson = conversationId
      ? await container.conversationRepo.getSessionState(conversationId)
      : null;
    if (savedStateJson) {
      try {
        sessionState = migrateState(JSON.parse(savedStateJson) as SessionState);
      } catch (err) {
        // Bug fix (HIGH-1): silently resetting session state was hiding real corruption.
        // The user previously lost their HSM context (active_flow/active_page/pending_form)
        // with zero visibility. Log so ops can detect the corruption pattern.
        request.log.warn(
          {
            err: err instanceof Error ? err.message : String(err),
            conversationId,
            traceId: request.traceId,
            stateLength: savedStateJson.length,
          },
          '[chat-v2] Failed to parse saved session state — resetting to initial state',
        );
        sessionState = createInitialState('user');
      }
    } else if (parsedBody._setup_state && typeof parsedBody._setup_state === 'object' && 'version' in parsedBody._setup_state) {
      sessionState = migrateState(parsedBody._setup_state as unknown as SessionState);
    } else {
      sessionState = createInitialState('user');
    }

    // Update turn tracking
    sessionState.turn_id = (sessionState.turn_id ?? 0) + 1;
    sessionState.last_user_utterance = message;

    // ─── Step 3: Semantic evaluation ───────────────────────────────
    const evalResult = semanticEvaluate(message, sessionState, sessionState.parameters);
    // ─── Step 3b: Intent miss logging ──────────────────────────────
    if (!intentLogger) intentLogger = new IntentLogger(container.db);
    intentLogger.log({
      message,
      detectedIntent: evalResult.detected_intent,
      confidence: evalResult.events.find(e => e.type === 'IntentDetected')?.confidence ?? 0,
      coreState: sessionState.core_state,
      aiFallbackUsed: !evalResult.detected_intent,
      language: isChinese(message) ? 'zh' : 'en',
      conversationId: conversationId ?? undefined,
      userId: request.user.sub,
    });

    // ─── Step 4: Transition engine ─────────────────────────────────
    const transition = transitionEngine.evaluate(sessionState, evalResult.events);
    let newState = transition.new_state;

    // ─── Step 4b: Output planning ──────────────────────────────────
    const responsePlan = planResponse(transition.response_directive, newState);

    // ─── Step 4c: Side effects (non-blocking for non-critical) ───
    const triggeredEffects = findTriggeredEffects(sessionState, newState);
    if (triggeredEffects.length > 0) {
      const sideEffectCtx: SideEffectContext = {
        state: newState,
        previousState: sessionState,
        userId: request.user.sub,
        traceId: request.traceId,
        data: { message, conversation_id: conversationId },
      };
      // Fire-and-forget for non-critical; critical effects would block here
      executeEffects(triggeredEffects, sideEffectCtx).catch((err) => { request.log.warn({ err }, 'non-critical: side-effect execution failed'); });
    }

    // ─── Step 5: Execute directive (guided by ResponsePlan) ──────
    let responseText = '';
    let cardData: Record<string, unknown> | null = null;
    let emotion = 'neutral';
    let aiRunId: string | undefined;
    let usage: { input_tokens: number; output_tokens: number } | undefined;
    let suggestedActions: Array<{ icon: string; label: string; href?: string; action_type?: string }> = [];

    switch (transition.response_directive.action) {
      case 'respond': {
        if (transition.response_directive.use_ai) {
          // Full AI call — with graceful fallback on failure
          try {
            const ctx = await buildContext(message, request.user.sub, request.traceId, container);
            emotion = ctx.emotion;

            const recentMessages = await container.conversationRepo.getMessages(conversationId, 12);
            const history = recentMessages.slice(0, -1).map((m: { role: string; content: string }) => ({
              role: m.role as 'user' | 'assistant',
              content: m.content,
            }));

            const result = await container.orchestrator.execute({
              use_case: 'chat.respond',
              input: {
                user_message: message,
                user_context: JSON.stringify({ display_name: 'User', emotion: ctx.emotion }) + ctx.memoryContext,
                conversation_history: history,
                ...(ctx.toneModifier ? { tone_instruction: ctx.toneModifier } : {}),
              },
              user_id: request.user.sub,
              trace_id: request.traceId,
            });

            const output = result.output as Record<string, unknown>;
            responseText = String(output.response_text ?? '');
            aiRunId = result.ai_run_id;
            usage = result.usage as typeof usage;

            // Command dispatch — override AI's category with our semantic evaluator's classification
            // Bug fix (M26): the previous cast assumed `output.intent` matched the shape exactly.
            // If the AI returned a string ("greet") or an array, downstream `aiIntent?.category`
            // would be undefined and the spread `{ ...aiIntent }` would either drop fields or
            // crash. Validate that intent is an object (not array, not primitive) before casting.
            const rawIntent = output.intent;
            const aiIntent: { category?: string; target_module?: string; target_command?: string; detected_intent?: string } | null =
              rawIntent && typeof rawIntent === 'object' && !Array.isArray(rawIntent)
                ? rawIntent as { category?: string; target_module?: string; target_command?: string; detected_intent?: string }
                : null;
            const detectedIntentKey = evalResult.detected_intent;
            const ourCategory = detectedIntentKey ? (INTENT_CATEGORY_MAP[detectedIntentKey] ?? aiIntent?.category) : aiIntent?.category;
            const intent = aiIntent ? { ...aiIntent, category: ourCategory } : null;
            if (parsedBody._setup_state) output._setup_state = parsedBody._setup_state;

            const commandResult = dispatchCommand(intent, request, reply, message, output, container);
            if (commandResult) {
              const resolved = await commandResult;
              // Check if command handler failed — fall through to AI text response
              const cmdFailed = resolved && typeof resolved === 'object' && '__command_failed' in (resolved as Record<string, unknown>);
              if (!cmdFailed) {
                // Extract card_data and response_text from handler result (not AI output)
                let handlerCardData: unknown = output.card_data;
                let handlerResponseText = responseText;
                if (resolved && typeof resolved === 'object' && 'data' in (resolved as Record<string, unknown>)) {
                  const envelope = resolved as { data: Record<string, unknown> };
                  if (envelope.data.card_data) handlerCardData = envelope.data.card_data;
                  if (envelope.data.response_text) handlerResponseText = String(envelope.data.response_text);
                  if (!envelope.data.conversation_id) envelope.data.conversation_id = conversationId;
                  if (!envelope.data._session_state) envelope.data._session_state = newState;
                }
                await container.conversationRepo.addMessage({
                  conversationId,
                  role: 'assistant',
                  content: handlerResponseText,
                  cardData: handlerCardData ? JSON.stringify(handlerCardData) : null,
                  emotion,
                  sessionState: JSON.stringify(newState),
                });
                return resolved;
              }
              // Command failed — continue to normal AI text response path
              console.warn('[chat-v2] Command handler failed, using AI text response as fallback');
            }

            // Enrich card data with market data
            cardData = (output.card_data as Record<string, unknown> | null) ?? null;
            if (cardData?.data && typeof cardData.data === 'object') {
              const symbols = extractSymbols(cardData.data as Record<string, unknown>);
              if (symbols.length > 0) {
                const resolved = await marketDataResolver!.resolve(symbols);
                cardData = {
                  ...cardData,
                  _market_data: resolved.data,
                  _market_data_source: resolved.data_source,
                  _market_degraded_symbols: resolved.degraded_symbols,
                };
              }
            }

            suggestedActions = (output.suggested_actions as typeof suggestedActions) ?? [];

            // ── Query-intent card data builders: ensure structured cards for known query intents ──
            if (!cardData && detectedIntentKey) {
              const queryCard = await buildQueryIntentCard(detectedIntentKey, request.user.sub, container);
              if (queryCard) {
                cardData = queryCard;
              }
            }
          } catch (aiErr) {
            // AI failed — fall back to v1 pipeline instead of returning error
            console.warn('[chat-v2] AI call failed, delegating to v1 pipeline:', aiErr instanceof Error ? aiErr.message : aiErr);

            // Remove the v2 feature flag check temporarily and delegate to v1 handler
            // This ensures the user gets a response even when AI budget is exceeded
            const v1Response = await handleV1Fallback(request, reply, container, parsedBody, conversationId);
            if (v1Response !== null) return v1Response;

            // If v1 also fails, use a helpful static response
            responseText = evalResult.detected_intent
              ? `I understand you're asking about "${evalResult.detected_intent}". I'm currently unable to process AI requests, but I can help once the service is restored. In the meantime, you can explore the dashboard or try a system-guided workflow.`
              : `I received your message but the AI service is temporarily unavailable. Please try again in a moment, or use the quick actions below.`;
            suggestedActions = [
              { icon: 'dashboard', label: 'Go to Dashboard', href: '/dashboard' },
              { icon: 'trending_up', label: 'View Strategies', href: '/strategies' },
              { icon: 'flag', label: 'Set a Goal', action_type: 'chat_reply' },
            ];
          }
        } else {
          // Preset/static response (zero AI tokens) — for meta intents + completion messages
          responseText = getPresetResponse(evalResult.detected_intent, message);
        }
        break;
      }

      case 'ask': {
        // Use output planner's formatted prompt (bilingual, context-aware)
        responseText = responsePlan.prompt_hint;
        break;
      }

      case 'clarify': {
        responseText = responsePlan.prompt_hint;
        break;
      }

      case 'confirm': {
        // Use output planner's formatted confirmation summary
        responseText = responsePlan.prompt_hint;
        break;
      }

      case 'wait': {
        // Execute tool call if in WAITING_TOOL state
        const toolName = getToolForFlow(newState.active_flow ?? '');
        if (toolName && newState.core_state === CoreState.WAITING_TOOL) {
          const toolExecResult = await executeTool({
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

          // Feed tool result back into transition engine
          const postToolTransition = transitionEngine.evaluate(newState, [toolExecResult.event]);
          newState = { ...newState, ...postToolTransition.new_state };

          if (toolExecResult.output?.success) {
            responseText = String(toolExecResult.output.data?.response_text ?? 'Operation completed successfully.');
            cardData = (toolExecResult.output.data?.card_data as Record<string, unknown>) ?? null;
          } else {
            responseText = `Operation failed: ${toolExecResult.toolState.error ?? 'Unknown error'}. Would you like to retry or modify your parameters?`;
          }
        } else {
          responseText = `Processing... (${transition.response_directive.reason})`;
        }
        break;
      }

      case 'summarize':
      case 'none':
      default:
        responseText = responseText || 'How can I help you?';
        break;
    }

    // ─── Step 6: Phase trail: push delivering phase, then complete ──
    if (newState.state_trail) {
      newState = { ...newState, state_trail: pushPhase(newState.state_trail, 'delivering', CoreState.RESPONDING, { response_length: responseText.length }) };
    }
    const finalState = transitionEngine.completeResponse(newState);

    // Check if there's a saved flow on the interrupt stack to offer resume
    if (finalState.interrupt_stack.length > 0 && finalState.core_state === CoreState.IDLE) {
      const savedFlow = finalState.interrupt_stack[finalState.interrupt_stack.length - 1];
      if (savedFlow) {
        const flowName = savedFlow.saved_flow ?? 'previous conversation';
        responseText += `\n\n---\n💡 You had a previous conversation about "${flowName}" in progress. Would you like to resume it?`;
        suggestedActions.push(
          { icon: 'undo', label: 'Resume previous', action_type: 'chat_reply', href: undefined },
          { icon: 'close', label: 'Dismiss', action_type: 'chat_reply', href: undefined },
        );
      }
    }

    // Persist assistant message with session state
    await container.conversationRepo.addMessage({
      conversationId,
      role: 'assistant',
      content: responseText,
      cardData: cardData ? JSON.stringify(cardData) : null,
      emotion,
      setupState: parsedBody._setup_state ? JSON.stringify(parsedBody._setup_state) : null,
      sessionState: JSON.stringify(finalState),
    });

    // Persist session state at conversation level (server-side persistence)
    await container.conversationRepo.updateSessionState(conversationId, JSON.stringify(finalState));

    // Background: extract memories
    extractMemoriesAsync(message, responseText, request.user.sub, request.traceId, container, request.log);

    // Build proper intent object from semantic evaluation
    const intentCategory = evalResult.detected_intent
      ? (INTENT_CATEGORY_MAP[evalResult.detected_intent] ?? 'query')
      : null;
    const intentModule = evalResult.detected_intent
      ? (INTENT_MODULE_MAP[evalResult.detected_intent] ?? null)
      : null;

    return ok(request, {
      response_text: responseText,
      conversation_id: conversationId,
      intent: evalResult.detected_intent
        ? { category: intentCategory, target_module: intentModule, detected_intent: evalResult.detected_intent }
        : null,
      suggested_actions: suggestedActions,
      requires_confirmation: finalState.core_state === CoreState.CONFIRMING,
      card_data: cardData,
      _setup_state: parsedBody._setup_state ?? null,
      _session_state: finalState,
      _state_trail: finalState.completed_trails?.at(-1) ?? finalState.state_trail ?? null,
      emotion,
      ai_run_id: aiRunId ?? `v2-${request.traceId}`,
      usage: usage ?? { input_tokens: 0, output_tokens: 0 },
    });

  } catch (err) {
    // Bug fix (HIGH-3): err.message can contain SQL fragments, API key fragments, or
    // internal paths from nested AI/repo calls. Persist a generic message to the user-visible
    // conversation history; keep the full detail in server logs only.
    const errDetail = err instanceof Error ? err.message : String(err);
    console.error('[chat-v2] Error:', { traceId: request.traceId, conversationId, err: errDetail });

    if (conversationId) {
      try {
        await container.conversationRepo.addMessage({
          conversationId,
          role: 'assistant',
          content: 'Sorry — something went wrong while processing your message. Please try again.',
        });
      } catch { /* best-effort */ }
    }

    reply.status(500);
    return fail(request, 'AI_ERROR', 'Chat processing failed. Please try again.', {
      conversation_id: conversationId,
    });
  }
}

// ─── Helpers (extracted from routes.ts for reuse) ────────────────────────────

async function buildContext(
  message: string,
  userId: string,
  traceId: string,
  container: Container,
): Promise<{ emotion: string; toneModifier: string; memoryContext: string }> {
  let emotion = 'neutral';
  let toneModifier = '';
  let memoryContext = '';

  // Emotion detection (non-blocking)
  try {
    const emotionResult = await Promise.race([
      container.orchestrator!.execute({
        use_case: 'chat.detect_emotion',
        input: { user_message: message },
        user_id: userId,
        trace_id: traceId,
      }),
      new Promise<null>((_, reject) => setTimeout(() => reject(new Error('timeout')), EMOTION_DETECT_TIMEOUT_MS)),
    ]);
    if (emotionResult) {
      const output = (emotionResult as { output: Record<string, unknown> }).output;
      emotion = String(output.emotion ?? 'neutral');
      toneModifier = EMOTION_TONE[emotion] ?? '';
    }
  } catch {
    // Non-fatal
  }

  // Memory retrieval (non-blocking)
  // Bug fix (HIGH-2): the previous code cast `memoryRepo` to a duck-type with a `search()`
  // method that never existed on the real `MemoryRepository`. Every call threw at runtime
  // and was swallowed by the bare `catch {}` — memoryContext was always empty in production.
  // Switched to the real `findRecent(userId, limit)` API. We can't filter by query relevance
  // without a real search backend, so we just inject the most recent memories and let the
  // model decide which are relevant.
  try {
    if (container.memoryRepo) {
      const memories = await container.memoryRepo.findRecent(userId, MEMORY_RECENT_LIMIT);
      if (memories.length > 0) {
        memoryContext = '\n\n[User context from previous conversations]:\n' +
          memories.map(m => `- [${m.category}] ${m.key}: ${m.value}`).join('\n');
      }
    }
  } catch (err) {
    // Non-fatal — but log so memory pipeline failures are visible
    console.warn('[chat-v2] Memory retrieval failed', { userId, traceId, err: err instanceof Error ? err.message : String(err) });
  }

  return { emotion, toneModifier, memoryContext };
}

/** @i18n Subject to Translation Dictionary — Preset responses for meta intents */
/** Intent → category mapping */
const INTENT_CATEGORY_MAP: Record<string, string> = {
  'greeting': 'meta', 'general-help': 'meta', 'thanks': 'meta',
  'education': 'query', 'analyze-stock': 'query', 'market-analysis': 'query',
  'analyze-news': 'query', 'market-news': 'query', 'news-analysis': 'query',
  'earnings-analysis': 'query', 'portfolio-review': 'query',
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

/** Intent → target_module mapping */
const INTENT_MODULE_MAP: Record<string, string> = {
  'analyze-stock': 'market', 'market-analysis': 'market', 'analyze-news': 'market',
  'market-news': 'market', 'news-analysis': 'market',
  'earnings-analysis': 'market', 'momentum-scan': 'market', 'sector-analysis': 'market',
  'comparison': 'market',
  'generate-strategy': 'strategy', 'strategy-refine': 'strategy',
  'goal-setting': 'goal', 'portfolio-review': 'portfolio', 'rebalance': 'portfolio',
  'risk-analysis': 'risk', 'generate-tasks': 'task', 'generate-report': 'report',
  'today-tasks': 'task', 'goal-progress': 'goal', 'goal-edit': 'goal',
  'report-list': 'report', 'dividend-analysis': 'market', 'etf-analysis': 'market',
  'allocation-review': 'portfolio',
  'backtest': 'strategy', 'watchlist': 'portfolio', 'macro-overview': 'market',
};

const PRESET_RESPONSES: Record<string, string> = {
  greeting: "Hello! I'm your IntelliInvest AI advisor. I can help you set investment goals, create strategies, analyze stocks, review your portfolio, and more. What would you like to do today?",
  'general-help': "I can help you with:\n\n• **Set Goals** — Define your investment targets\n• **Create Strategies** — AI-generated investment plans\n• **Analyze Stocks** — Technical and fundamental analysis\n• **Review Portfolio** — Check your holdings and performance\n• **Generate Tasks** — Daily investment action items\n• **Create Reports** — Performance and risk reports\n\nJust tell me what you'd like to do!",
  thanks: "You're welcome! Let me know if there's anything else I can help with. 😊",
};

/** @i18n Subject to Translation Dictionary — Chinese preset responses */
const PRESET_RESPONSES_ZH: Record<string, string> = {
  greeting: '你好！我是 IntelliInvest AI 投资顾问。我可以帮您设定投资目标、创建策略、分析股票、审查投资组合等。请问有什么可以帮您的？',
  'general-help': '我可以帮您：\n\n• **设定目标** — 定义您的投资目标\n• **创建策略** — AI 生成投资计划\n• **分析股票** — 技术和基本面分析\n• **审查组合** — 检查持仓和表现\n• **生成任务** — 每日投资行动项\n• **创建报告** — 绩效和风险报告\n\n请告诉我您想做什么！',
  thanks: '不客气！如果有其他需要帮助的，请随时告诉我。😊',
};

function isChinese(message: string): boolean {
  const cjkChars = message.match(/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/g);
  return (cjkChars?.length ?? 0) > message.length * 0.2;
}

function getPresetResponse(detectedIntent: string | null, message: string): string {
  const zh = isChinese(message);
  const responses = zh ? PRESET_RESPONSES_ZH : PRESET_RESPONSES;

  if (detectedIntent && responses[detectedIntent]) {
    return responses[detectedIntent]!;
  }
  // Fallback to English if no Chinese version
  if (detectedIntent && PRESET_RESPONSES[detectedIntent]) {
    return PRESET_RESPONSES[detectedIntent]!;
  }
  return 'Operation completed.';
}

/**
 * Build structured card_data for query-only intents that AI may not return cards for.
 * This ensures `today-tasks`, `goal-progress`, `report-list`, etc. always produce cards
 * by querying the database directly (zero additional AI tokens).
 */
async function buildQueryIntentCard(
  intent: string,
  userId: string,
  container: Container,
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
        const simulated = target > 0 ? Math.round(target * (0.15 + Math.random() * 0.35)) : 0;
        const progressPct = target > 0 ? Math.round((simulated / target) * 100) : 0;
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
            current_amount: simulated,
            progress_pct: progressPct,
            target_date: targetDate,
            days_remaining: daysRemaining,
            status: goal.status,
            is_simulated: true,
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

      // ── Market News: fetch real articles from API adapters ──
      case 'market-news': {
        let articles = await container.marketRepo.findNews(10, 0);
        // If DB is sparse, try fetching fresh news
        if (articles.length < 3) {
          try {
            const fresh = await container.marketAdapters.fetchNews({ limit: 10 });
            if (fresh.length > 0) {
              await container.marketRepo.insertNews(
                fresh.map((n) => ({
                  title: n.title,
                  summary: n.summary,
                  sourceName: n.sourceName,
                  sourceUrl: n.sourceUrl,
                  publishedAt: n.publishedAt,
                  relevanceScore: String(n.relevanceScore ?? '0.5'),
                  symbols: n.symbols,
                  sentiment: (n.sentiment ?? 'neutral') as 'positive' | 'neutral' | 'negative',
                })),
              );
              articles = await container.marketRepo.findNews(10, 0);
            }
          } catch { /* adapter unavailable */ }
        }
        if (articles.length === 0) return null;
        return {
          card_type: 'market_news',
          title: '最新市场新闻',
          data: {
            articles: articles.map((a: Record<string, unknown>) => ({
              title: a.title,
              summary: a.summary,
              source_name: a.sourceName,
              source_url: a.sourceUrl,
              published_at: a.publishedAt,
              sentiment: a.sentiment ?? 'neutral',
              // Bug fix (M28): JSON.parse inside .map() with no try/catch — a single
              // malformed `symbols` JSON string would crash the whole news list rendering.
              // Default to [] for any parse failure.
              symbols: parseSymbolsField(a.symbols),
            })),
          },
        };
      }

      // ── News Analysis: fetch news then run LLM analysis ──
      case 'news-analysis': {
        let articles = await container.marketRepo.findNews(10, 0);
        if (articles.length < 3) {
          try {
            const fresh = await container.marketAdapters.fetchNews({ limit: 10 });
            if (fresh.length > 0) {
              await container.marketRepo.insertNews(
                fresh.map((n) => ({
                  title: n.title,
                  summary: n.summary,
                  sourceName: n.sourceName,
                  sourceUrl: n.sourceUrl,
                  publishedAt: n.publishedAt,
                  relevanceScore: String(n.relevanceScore ?? '0.5'),
                  symbols: n.symbols,
                  sentiment: (n.sentiment ?? 'neutral') as 'positive' | 'neutral' | 'negative',
                })),
              );
              articles = await container.marketRepo.findNews(10, 0);
            }
          } catch { /* adapter unavailable */ }
        }
        if (articles.length === 0) return null;

        // Build headlines context for LLM analysis
        const headlinesCtx = articles.slice(0, 8).map((a: Record<string, unknown>, i: number) =>
          `${i + 1}. [${a.sentiment ?? 'neutral'}] ${a.title}${a.summary ? ` — ${String(a.summary).slice(0, 120)}` : ''}`
        ).join('\n');

        if (!container.orchestrator) {
          // No AI available — return a basic card with raw data
          const pos = articles.filter((a: Record<string, unknown>) => a.sentiment === 'positive').length;
          const neg = articles.filter((a: Record<string, unknown>) => a.sentiment === 'negative').length;
          const score = articles.length > 0 ? Math.round((pos / articles.length) * 100) : 50;
          return {
            card_type: 'news_analysis',
            title: '新闻分析',
            data: {
              source_count: articles.length,
              analysis_date: today,
              overall_sentiment: pos > neg ? 'bullish' : neg > pos ? 'bearish' : 'neutral',
              sentiment_score: score,
              insights: [{ theme: 'Market Headlines', summary: `${articles.length} articles analyzed: ${pos} positive, ${neg} negative.`, sentiment: pos > neg ? 'bullish' : neg > pos ? 'bearish' : 'neutral' as const }],
              key_risks: [],
              opportunities: [],
            },
          };
        }

        try {
          const result = await container.orchestrator.execute({
            use_case: 'news.analysis',
            input: {
              headlines: headlinesCtx,
              instruction: 'Analyze these market news headlines. Return JSON: { insights: [{ theme, summary, sentiment("bullish"|"bearish"|"neutral"), confidence(0-1), affected_tickers[], action_suggestion }], overall_sentiment, sentiment_score(0-100), key_risks[], opportunities[] }',
            },
            user_id: userId,
            trace_id: `news-analysis-${today}`,
            options: { max_tokens: 800 },
          });

          const output = typeof result.output === 'string' ? JSON.parse(result.output) : result.output as Record<string, unknown>;
          return {
            card_type: 'news_analysis',
            title: '新闻深度分析',
            data: {
              source_count: articles.length,
              analysis_date: today,
              overall_sentiment: output.overall_sentiment ?? 'neutral',
              sentiment_score: output.sentiment_score ?? 50,
              insights: (output.insights as unknown[]) ?? [],
              key_risks: (output.key_risks as string[]) ?? [],
              opportunities: (output.opportunities as string[]) ?? [],
            },
          };
        } catch {
          // LLM failed — return basic card
          return null;
        }
      }

      // ── Comparison: fetch real quotes for multiple symbols ──
      case 'comparison': {
        // This is only called when AI doesn't return card_data.
        // We can't know which symbols to compare without the user message context,
        // so this builder returns null and lets the AI handle it via card_data.
        return null;
      }

      default:
        return null;
    }
  } catch (err) {
    console.warn('[chat-v2] buildQueryIntentCard failed for', intent, ':', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Fallback to v1 pipeline when v2 AI call fails.
 * Bypasses the transition engine and calls the orchestrator directly (same as routes.ts v1).
 * Returns null if v1 also fails, so the caller can provide a static fallback.
 */
async function handleV1Fallback(
  request: FastifyRequest,
  reply: FastifyReply,
  container: Container,
  parsedBody: { message: string; conversation_id?: string; _setup_state?: Record<string, unknown> },
  conversationId: string | null,
): Promise<unknown | null> {
  if (!container.orchestrator) return null;

  try {
    const ctx = await buildContext(parsedBody.message, request.user.sub, request.traceId, container);
    const recentMessages = conversationId
      ? await container.conversationRepo.getMessages(conversationId, 12)
      : [];
    const history = recentMessages.slice(0, -1).map((m: { role: string; content: string }) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    const result = await container.orchestrator.execute({
      use_case: 'chat.respond',
      input: {
        user_message: parsedBody.message,
        user_context: JSON.stringify({ display_name: 'User', emotion: ctx.emotion }) + ctx.memoryContext,
        conversation_history: history,
        ...(ctx.toneModifier ? { tone_instruction: ctx.toneModifier } : {}),
      },
      user_id: request.user.sub,
      trace_id: request.traceId,
    });

    const output = result.output as Record<string, unknown>;
    const responseText = String(output.response_text ?? '');

    if (conversationId) {
      await container.conversationRepo.addMessage({
        conversationId,
        role: 'assistant',
        content: responseText,
        cardData: output.card_data ? JSON.stringify(output.card_data) : null,
        emotion: ctx.emotion,
      });
    }

    return ok(request, {
      response_text: responseText,
      conversation_id: conversationId,
      intent: output.intent ?? null,
      suggested_actions: output.suggested_actions ?? [],
      requires_confirmation: false,
      card_data: output.card_data ?? null,
      emotion: ctx.emotion,
      ai_run_id: result.ai_run_id,
      usage: result.usage,
      _fallback: 'v1',
    });
  } catch {
    return null; // Both v2 and v1 failed
  }
}

function extractMemoriesAsync(
  userMessage: string,
  responseText: string,
  userId: string,
  traceId: string,
  container: Container,
  log: FastifyRequest['log'],
): void {
  if (!container.orchestrator) return;
  container.orchestrator.execute({
    use_case: 'chat.extract_memories',
    input: { user_message: userMessage, assistant_response: responseText },
    user_id: userId,
    trace_id: traceId,
  }).then((result) => {
    const output = result.output as { memories?: Array<{ content: string; confidence: number }> };
    if (output.memories?.length && container.memoryRepo) {
      for (const mem of output.memories) {
        if (mem.confidence >= MEMORY_MIN_CONFIDENCE) {
          (container.memoryRepo as unknown as { create: (data: { userId: string; content: string; source: string; confidence: number }) => Promise<void> })
            .create({ userId, content: mem.content, source: 'chat', confidence: mem.confidence })
            .catch((err) => { log.warn({ err }, 'non-critical: memory persistence failed'); });
        }
      }
    }
  }).catch((err) => { log.warn({ err }, 'non-critical: memory extraction failed'); });
}
