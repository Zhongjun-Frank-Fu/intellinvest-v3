import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { z } from 'zod';
import { ok, fail } from '../../utils/envelope.js';
import { checkAiRateLimit } from '../../utils/rate-limit-headers.js';
import { parseBodyWithSchema } from '../../utils/validate.js';
import { CHAT_MESSAGE_MAX_LENGTH, EMOTION_DETECT_TIMEOUT_MS, MEMORY_RECENT_LIMIT, MEMORY_MIN_CONFIDENCE } from '@intellinvest/config';
import { extractSymbols } from '@intellinvest/ai';
import { MarketDataResolver } from './market-data-resolver.js';
import { dispatchCommand } from './command-dispatcher.js';
import { decomposeMessage } from './hsm/message-decomposer.js';
import { handleSystemEntry, getPresetText } from './hsm/index.js';
import { registerAllFlows } from './hsm/flows/index.js';
import { handleChatV2 } from './chat-handler-v2.js';
import { registerFeedbackRoutes } from './hsm/feedback-handler.js';
import { persistECSnapshotAsync, augmentWithHistory } from '../../services/semantic-context-service.js';
import { chatDiag } from './diagnostics.js';
import {
  processStreamMessage,
  emitCardEvents,
  emitCardShell,
  emitTextAsChunks,
  persistStreamState,
  buildQueryIntentCard,
  mapCfcFieldsToFormKeys,
} from './streaming-hsm-bridge.js';
import { isValidCardType, validateCardData } from './hsm/card-expectations.js';
import { collectFieldsFromResponse } from './hsm/card-field-collector.js';
import { mergeCardData } from './card-entity.js';
import { buildFallbackCard } from './hsm/fallback-card-builder.js';
import { buildCardData, METRIC_CARD_TYPES, initializeBuilders } from '../../services/metrics/card-data-builder.js';
import { sseCorsHeaders } from '../../utils/sse-cors.js';

const chatMessageSchema = z.object({
  message: z.string().trim().min(1, 'message is required').max(CHAT_MESSAGE_MAX_LENGTH, `message must not exceed ${CHAT_MESSAGE_MAX_LENGTH} characters`),
  conversation_id: z.string().optional(),
  _setup_state: z.record(z.unknown()).optional(),
  /** Structured form data submitted from interactive cards (bypasses AI parameter extraction). */
  form_data: z.record(z.unknown()).optional(),
});

/** Tone modifiers injected into system prompt based on detected emotion. */
const EMOTION_TONE: Record<string, string> = {
  anxious: 'The user seems anxious. Be extra reassuring, use calming language, acknowledge their concerns before providing analysis. Avoid alarming statistics.',
  frustrated: 'The user seems frustrated. Be empathetic, acknowledge the difficulty, keep responses concise and solution-oriented. Avoid lengthy explanations.',
  confident: 'The user is confident. Match their energy, be direct, provide advanced insights without over-explaining basics.',
  curious: 'The user is curious and learning. Be educational, provide context, use analogies. Encourage further exploration.',
  neutral: '',
};

/** Phase 2: Dialog act-aware response guidance injected into AI system prompt. */
const DIALOG_ACT_GUIDANCE: Record<string, string> = {
  inquiry: 'Response style: The user is asking a question. Provide a clear, focused answer. If multiple topics are mentioned, address each one. Use structured formatting (bullets, sections) for complex answers.',
  comparison: 'Response style: The user wants to compare. Provide a structured side-by-side comparison with key metrics. Use a table or parallel structure. Highlight key differences and similarities.',
  exploration: 'Response style: The user is exploring options. Keep the response concise and suggestive. Provide 2-3 actionable next steps. Don\'t overwhelm with detail — offer to go deeper on specific topics.',
  command: 'Response style: The user is giving a direct command. Execute efficiently. Confirm what you\'re doing, then deliver results. Minimize preamble.',
  statement: '', // No special guidance for statements
};

const systemEntrySchema = z.object({
  intent: z.string().trim().min(1),
  params: z.record(z.string()).optional(),
  conversation_id: z.string().optional(),
});

export async function chatRoutes(app: FastifyInstance, container: Container) {
  const { aiRateLimiter } = container;
  const marketDataResolver = new MarketDataResolver(container);

  // Register all HSM flows once at startup
  try { registerAllFlows(); } catch { /* Already registered (HMR) */ }

  // Initialize card data builders for real metrics pipeline
  if (container.env.FF_REAL_METRICS) {
    // Bug fix (M1): silent .catch() hid builder load failures. If builders fail to register,
    // FF_REAL_METRICS pipelines silently degrade to AI-fabricated data. Log so ops can detect.
    initializeBuilders().catch((err) => {
      console.warn('[chat/routes] initializeBuilders failed — real metrics pipeline degraded',
        { err: err instanceof Error ? err.message : String(err) });
    });
  }

  /**
   * Detect user emotion (AI-1) and build enriched context (AI-2 + AI-7).
   * Returns { emotion, tone_modifier, user_context_enriched }.
   */
  async function buildChatContext(message: string, userId: string, traceId: string) {
    let emotion = 'neutral';
    let toneModifier = '';

    // AI-1: Emotion detection (non-blocking — fallback to neutral on failure)
    if (container.orchestrator) {
      try {
        const emotionResult = await container.orchestrator.execute({
          use_case: 'chat.emotion',
          input: { user_message: message, user_context: '' },
          user_id: userId,
          trace_id: traceId,
          options: { timeout_ms: EMOTION_DETECT_TIMEOUT_MS },
        });
        const emo = emotionResult.output as Record<string, unknown>;
        emotion = String(emo.emotion ?? 'neutral');
        toneModifier = EMOTION_TONE[emotion] ?? '';
      } catch {
        // Emotion detection failed — continue with neutral
      }
    }

    // AI-7: Load user memories for context injection
    let memoryContext = '';
    if (container.memoryRepo) {
      try {
        const memories = await container.memoryRepo.findRecent(userId, MEMORY_RECENT_LIMIT);
        if (memories.length > 0) {
          memoryContext = '\n\nUser memories:\n' + memories.map(m =>
            `- [${m.category}] ${m.key}: ${m.value}`
          ).join('\n');
        }
      } catch {
        // Memory fetch failed — continue without
      }
    }

    return { emotion, toneModifier, memoryContext };
  }

  /**
   * AI-8: Extract and save user memories after a chat exchange (non-blocking).
   */
  function extractMemoriesAsync(message: string, responseText: string, userId: string, traceId: string) {
    if (!container.orchestrator || !container.memoryRepo) return;

    // Fire and forget — don't block the response
    (async () => {
      try {
        const existing = await container.memoryRepo!.findRecent(userId, 20);
        const existingStr = existing.map(m => `${m.key}: ${m.value}`).join(', ') || 'none';

        const result = await container.orchestrator!.execute({
          use_case: 'memory.extract',
          input: {
            user_message: message,
            ai_response: responseText,
            existing_memories: existingStr,
          },
          user_id: userId,
          trace_id: traceId,
        });

        const output = result.output as { memories?: Array<{ category: string; key: string; value: string; confidence: number }> };
        const memories = output.memories ?? [];

        for (const mem of memories) {
          if (mem.confidence >= MEMORY_MIN_CONFIDENCE) {
            await container.memoryRepo!.upsert(userId, mem.category, mem.key, mem.value);
          }
        }
      } catch {
        // Memory extraction is best-effort
      }
    })();
  }

  // POST /v3/chat/system-entry — system-initiated chat (zero AI tokens)
  app.post('/system-entry', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, systemEntrySchema, request, reply);
    if (!parsed.ok) return parsed.response;

    const { intent, params = {} } = parsed.data;

    // Create or verify conversation
    let conversationId = parsed.data.conversation_id ?? null;
    if (conversationId) {
      const conv = await container.conversationRepo.findById(conversationId);
      if (!conv || conv.userId !== request.user.sub) conversationId = null;
    }
    if (!conversationId) {
      const preset = getPresetText(intent);
      const conv = await container.conversationRepo.create({
        userId: request.user.sub,
        title: preset.user_message.length > 30 ? preset.user_message.slice(0, 30) + '...' : preset.user_message,
        context: intent,
      });
      conversationId = conv.id;
    }

    // Handle via HSM — zero AI tokens
    const result = handleSystemEntry(intent, params);

    // Persist template messages
    await container.conversationRepo.addMessage({
      conversationId,
      role: 'user',
      content: getPresetText(intent).user_message,
      sessionState: JSON.stringify(result.session_state),
    });
    await container.conversationRepo.addMessage({
      conversationId,
      role: 'assistant',
      content: result.response_text,
      cardData: result.card_data ? JSON.stringify(result.card_data) : null,
      sessionState: JSON.stringify(result.session_state),
    });

    return ok(request, {
      conversation_id: conversationId,
      user_message: getPresetText(intent).user_message,
      response_text: result.response_text,
      card_data: result.card_data ?? null,
      suggested_actions: result.suggested_actions ?? [],
      session_state: result.session_state,
      ai_invoked: false,
    });
  });

  // POST /v3/chat — send message (with emotion detection + memory + conversation persistence)
  app.post('/', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, chatMessageSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    // ── HSM v2 feature flag: route to new pipeline ──
    if (process.env.HSM_V2_ENABLED === 'true') {
      return handleChatV2(request, reply, container, parsed.data);
    }

    // ── v1 pipeline (default) ──
    if (!container.orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }

    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    let conversationId: string | null = parsed.data.conversation_id ?? null;

    try {
      // ─── Conversation persistence: resolve or create conversation ───
      if (conversationId) {
        // Verify the conversation belongs to this user
        const conv = await container.conversationRepo.findById(conversationId);
        if (!conv || conv.userId !== request.user.sub) {
          conversationId = null; // Invalid — will auto-create below
        }
      }
      if (!conversationId) {
        // Auto-create a new conversation
        const title = parsed.data.message.length > 30
          ? parsed.data.message.slice(0, 30) + '...'
          : parsed.data.message;
        const conv = await container.conversationRepo.create({
          userId: request.user.sub,
          title,
        });
        conversationId = conv.id;
      }

      // Persist user message (skip if this is a retry from failed stream — user msg already persisted)
      const isStreamRetry = !!(parsed.data.form_data as Record<string, unknown> | undefined)?._stream_retry;
      if (!isStreamRetry) {
        await container.conversationRepo.addMessage({
          conversationId,
          role: 'user',
          content: parsed.data.message,
          setupState: parsed.data._setup_state ? JSON.stringify(parsed.data._setup_state) : null,
        });
      }

      // ─── form_data fast-path: bypass AI intent detection ───
      if (parsed.data.form_data && parsed.data.form_data._form_type) {
        const formType = String(parsed.data.form_data._form_type);
        const formPayload = { ...parsed.data.form_data };
        delete formPayload._form_type;

        // Map form_type → module/command for dispatchCommand
        const formTypeMap: Record<string, { module: string; command: string }> = {
          goal_setup_form: { module: 'goal', command: 'create' },
          goal_edit_form: { module: 'goal', command: 'update' },
          strategy_setup_form: { module: 'strategy', command: 'generate' },
          strategy_edit_form: { module: 'strategy', command: 'modify' },
          task_create_form: { module: 'task', command: 'create' },
          task_edit_form: { module: 'task', command: 'edit' },
        };

        const mapping = formTypeMap[formType];
        if (mapping) {
          // Inject form_data into output so handlers can access it
          const syntheticOutput: Record<string, unknown> = {
            response_text: parsed.data.message,
            intent: {
              category: 'command',
              target_module: mapping.module,
              target_command: mapping.command,
              confidence: 1.0,
            },
            _setup_state: parsed.data._setup_state ?? null,
            _form_data: formPayload,
          };

          const formEnrichedCtxRaw = decomposeMessage(parsed.data.message);
          const formEnrichedCtx = await augmentWithHistory(formEnrichedCtxRaw, request.user.sub, container);
          persistECSnapshotAsync(formEnrichedCtx, request.user.sub, conversationId, container);
          const commandResult = dispatchCommand(
            syntheticOutput.intent as { category: string; target_module: string; target_command: string },
            request, reply, parsed.data.message, syntheticOutput, container, formEnrichedCtx,
          );

          if (commandResult) {
            const resolved = await commandResult;
            // Persist assistant response
            const resolvedData = (resolved as { data?: Record<string, unknown> })?.data;
            await container.conversationRepo.addMessage({
              conversationId,
              role: 'assistant',
              content: String(resolvedData?.response_text ?? 'Done'),
              cardData: resolvedData?.card_data ? JSON.stringify(resolvedData.card_data) : null,
            });
            // Inject conversation_id
            if (resolvedData && !resolvedData.conversation_id) {
              resolvedData.conversation_id = conversationId;
            }
            return resolved;
          }
        }
        // If no mapping found, fall through to normal AI pipeline
      }

      // ─── Load conversation history for context ───
      const recentMessages = await container.conversationRepo.getMessages(conversationId, 20);
      const conversationHistory = recentMessages.slice(0, -1).map((m: typeof recentMessages[number]) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

      // Build enriched context (emotion + memories)
      const ctx = await buildChatContext(parsed.data.message, request.user.sub, request.traceId);

      const result = await container.orchestrator.execute({
        use_case: 'chat.respond',
        input: {
          user_message: parsed.data.message,
          user_context: JSON.stringify({ display_name: 'User', emotion: ctx.emotion }) + ctx.memoryContext,
          conversation_history: conversationHistory,
          current_date: new Date().toISOString().slice(0, 10),
          ...(ctx.toneModifier ? { tone_instruction: ctx.toneModifier } : {}),
        },
        user_id: request.user.sub,
        trace_id: request.traceId,
      });

      const output = result.output as Record<string, unknown>;
      const responseText = String(output.response_text ?? '');

      // ─── Unified command dispatch (replaces per-module if-chains) ───
      const intent = output.intent as {
        category?: string;
        target_module?: string;
        target_command?: string;
      } | null;

      if (parsed.data._setup_state) {
        output._setup_state = parsed.data._setup_state;
      }

      // Run semantic decomposition for command handlers (zero AI tokens)
      const enrichedCtxRaw = decomposeMessage(parsed.data.message);
      const enrichedCtx = await augmentWithHistory(enrichedCtxRaw, request.user.sub, container);
      persistECSnapshotAsync(enrichedCtx, request.user.sub, conversationId, container);
      const commandResult = dispatchCommand(intent, request, reply, parsed.data.message, output, container, enrichedCtx);
      if (commandResult) {
        // Persist assistant message before returning command result
        await container.conversationRepo.addMessage({
          conversationId,
          role: 'assistant',
          content: responseText,
          cardData: output.card_data ? JSON.stringify(output.card_data) : null,
          emotion: ctx.emotion,
          setupState: output._setup_state ? JSON.stringify(output._setup_state) : null,
        });
        extractMemoriesAsync(parsed.data.message, responseText, request.user.sub, request.traceId);

        // Inject conversation_id into command handler response so frontend can track the conv
        const resolved = await commandResult;
        if (resolved && typeof resolved === 'object' && 'data' in (resolved as Record<string, unknown>)) {
          const envelope = resolved as { data: Record<string, unknown> };
          if (!envelope.data.conversation_id) {
            envelope.data.conversation_id = conversationId;
          }
        }
        return resolved;
      }

      // Enrich card_data with real market data if present (v2: L2 cache → L3 API → mock fallback)
      let cardData = (output.card_data as Record<string, unknown> | null) ?? null;
      if (cardData?.data && typeof cardData.data === 'object') {
        const symbols = extractSymbols(cardData.data as Record<string, unknown>);
        if (symbols.length > 0) {
          const resolved = await marketDataResolver.resolve(symbols);
          cardData = {
            ...cardData,
            _market_data: resolved.data,
            _market_data_source: resolved.data_source,
            _market_degraded_symbols: resolved.degraded_symbols,
          };
        }
      }

      // Persist assistant message
      await container.conversationRepo.addMessage({
        conversationId,
        role: 'assistant',
        content: responseText,
        cardData: cardData ? JSON.stringify(cardData) : null,
        emotion: ctx.emotion,
        setupState: output._setup_state ? JSON.stringify(output._setup_state) : null,
      });

      // AI-8: Extract memories in background
      extractMemoriesAsync(parsed.data.message, responseText, request.user.sub, request.traceId);

      return ok(request, {
        response_text: responseText,
        conversation_id: conversationId,
        intent: output.intent ?? null,
        suggested_actions: output.suggested_actions ?? [],
        requires_confirmation: output.requires_confirmation ?? false,
        card_data: cardData,
        emotion: ctx.emotion,
        ai_run_id: result.ai_run_id,
        usage: result.usage,
      });
    } catch (err) {
      console.error('[chat] ACTUAL ERROR:', err);
      chatDiag.log('API_ERROR', { traceId: request.traceId, userId: request.user?.sub, detail: err instanceof Error ? err.message : String(err) });

      // Persist error as assistant message so conversation history is complete
      if (conversationId) {
        const errMsg = err instanceof Error ? err.message : 'Unknown error';
        try {
          await container.conversationRepo.addMessage({
            conversationId,
            role: 'assistant',
            content: `[AI Error] ${errMsg}. Please try again.`,
          });
        } catch { /* best-effort persistence */ }
      }

      reply.status(500);
      return fail(request, 'AI_ERROR', 'Chat processing failed. Please try again.', {
        conversation_id: conversationId,
      });
    }
  });

  // ADR-007: Per-user streaming lock — prevents concurrent streams for same user
  const activeStreams = new Set<string>();

  // POST /v3/chat/stream — SSE streaming endpoint (HSM-unified pipeline)
  // S1: StreamingHSMBridge routes through HSM v2 → structured card events + form_data fast-path
  app.post('/stream', { onRequest: [app.authenticate] }, async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, chatMessageSchema, request, reply);
    if (!parsed.ok) return parsed.response;

    if (!container.orchestrator) {
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'AI provider not configured');
    }

    if (!(await checkAiRateLimit(aiRateLimiter, request, reply))) return;

    // ADR-007 §3: Streaming lock — one active stream per user
    const userId = request.user.sub;
    if (activeStreams.has(userId)) {
      reply.status(429);
      return fail(request, 'STREAM_LOCKED', 'A stream is already active for this user. Wait for it to complete.');
    }
    activeStreams.add(userId);

    // Bug fix: register the lock-release on socket close IMMEDIATELY after lock acquisition,
    // BEFORE any code that could throw (HSM bridge calls, DB persistence, etc.).
    // Previously the close listener was registered ~90 lines later, leaving a window where
    // a thrown exception would close the response without releasing the lock —
    // permanently locking the user out of streaming until process restart.
    request.raw.once('close', () => {
      activeStreams.delete(userId);
    });

    const v013 = container.env.FF_V013_STREAMING;
    const streamStartMs = Date.now();

    // ─── Conversation persistence: resolve or create conversation ───
    let conversationId: string | null = parsed.data.conversation_id ?? null;
    if (conversationId) {
      const conv = await container.conversationRepo.findById(conversationId);
      if (!conv || conv.userId !== userId) conversationId = null;
    }
    if (!conversationId) {
      const title = parsed.data.message.length > 30
        ? parsed.data.message.slice(0, 30) + '...'
        : parsed.data.message;
      const conv = await container.conversationRepo.create({ userId, title });
      conversationId = conv.id;
    }

    // Persist user message
    await container.conversationRepo.addMessage({
      conversationId,
      role: 'user',
      content: parsed.data.message,
      setupState: parsed.data._setup_state ? JSON.stringify(parsed.data._setup_state) : null,
    });

    // Build context before starting stream
    const ctx = await buildChatContext(parsed.data.message, request.user.sub, request.traceId);

    // v0.13 P4: Publish user input to StreamBus (fire-and-forget)
    if (v013 && container.env.FF_V013_STREAMBUS) {
      try {
        await container.streamBus.publish('chat.input', request.user.sub, {
          userId: request.user.sub,
          message: parsed.data.message,
          conversationId: (parsed.data as Record<string, unknown>).conversation_id ?? null,
          traceId: request.traceId,
          timestamp: Date.now(),
          language: /[\u4e00-\u9fff]/.test(parsed.data.message) ? 'zh' : 'en',
        });
      } catch (e) {
        request.log.warn({ err: e }, '[v0.13] StreamBus publish failed (non-blocking)');
      }
    }

    // ─── HSM Bridge: Process message through state machine ───
    // P02-S7-T05: When SessionService is enabled, route through it instead
    let bridgeResult: Awaited<ReturnType<typeof processStreamMessage>>;
    if (container.env.FF_SESSION_SERVICE_ENABLED && container.sessionService) {
      const sessionResult = await container.sessionService.processMessage({
        message: parsed.data.message,
        conversationId: conversationId!,
        userId: request.user.sub,
        traceId: request.traceId,
        formData: parsed.data.form_data,
      });
      bridgeResult = sessionResult.bridgeResult;
    } else {
      bridgeResult = await processStreamMessage(
        parsed.data.message,
        conversationId,
        container,
        request,
        parsed.data.form_data,
      );
    }

    // ─── SSE Headers (CORS via sseCorsHeaders — reply.raw bypasses @fastify/cors) ───
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Trace-Id': request.traceId,
      ...sseCorsHeaders(request.headers.origin as string | undefined),
    });

    // ADR-007 §4: SSE event counter for Last-Event-ID reconnection support
    // Resume from client's Last-Event-ID on reconnect (S7-T06)
    const lastEventIdHeader = request.headers['last-event-id'] as string | undefined;
    let eventId = lastEventIdHeader ? parseInt(lastEventIdHeader, 10) || 0 : 0;
    const sse = (event: string, data: Record<string, unknown>) => {
      if (clientDisconnected) return; // Skip writes after client disconnected
      eventId++;
      const ok = reply.raw.write(`id: ${eventId}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      if (!ok) {
        request.log.warn({ eventId, event }, 'SSE backpressure: write buffer full');
      }
    };

    // SSE connection cleanup — cancel pending work on client disconnect
    let clientDisconnected = false;
    request.raw.on('close', () => {
      clientDisconnected = true;
      activeStreams.delete(userId);
      request.log.info({ userId, conversationId }, '[stream] Client disconnected, cleaning up');
    });

    // Send session info as first event (so client knows conversation_id before stream completes)
    sse('session', { conversation_id: conversationId });

    // Send emotion as second event
    sse('emotion', { emotion: bridgeResult.emotion ?? ctx.emotion });

    // v2: Send initial state event with HSM state + enriched context + expected card type
    sse('state', {
      core_state: bridgeResult.state.core_state,
      active_flow: bridgeResult.state.active_flow,
      active_page: bridgeResult.state.active_page,
      turn_id: bridgeResult.state.turn_id,
      ...(bridgeResult.enriched_context ? { enriched_context: bridgeResult.enriched_context } : {}),
      ...(bridgeResult.expected_card_type ? { expected_card_type: bridgeResult.expected_card_type } : {}),
      ...(bridgeResult.detected_intent ? { detected_intent: bridgeResult.detected_intent } : {}),
      ...(bridgeResult.detected_language ? { detected_language: bridgeResult.detected_language } : {}),
    });

    // Two-phase card: emit card shell before any content (FF_TWO_PHASE_CARDS)
    // Pre-resolve market data for shell enrichment (show real price in skeleton)
    // Bug fix (P0-3): hoist the FF read to a single const so all 4 downstream branches
    // (shell emit / handled-card data / orphan card_error / AI-stream card data) read
    // the SAME value within one request. Previously each branch re-read container.env
    // separately, creating a window where FF could be inconsistent across the request.
    const twoPhaseCardsEnabled = !!container.env.FF_TWO_PHASE_CARDS;
    let pendingCardId: string | null = null;
    let shellMarketData: Record<string, unknown> | null = null;
    if (twoPhaseCardsEnabled && bridgeResult.card_shell) {
      // Quick market data fetch to enrich shell_data with live prices
      if (bridgeResult.enriched_context?.tickers && bridgeResult.enriched_context.tickers.length > 0) {
        try {
          // Bug fix (M3): map() with `?? t` could leak non-string objects through if the
          // ticker entry is malformed (no `.ticker` field). marketDataResolver.resolve()
          // would then fail in confusing ways. Now we filter strictly to non-empty strings.
          const tickerSymbols: string[] = bridgeResult.enriched_context.tickers
            .map((t: unknown) => {
              if (typeof t === 'string') return t;
              if (t && typeof t === 'object' && 'ticker' in t && typeof (t as { ticker: unknown }).ticker === 'string') {
                return (t as { ticker: string }).ticker;
              }
              return null;
            })
            .filter((s): s is string => s !== null && s.length > 0 && s.length <= 12);
          if (tickerSymbols.length === 0) throw new Error('No valid ticker symbols after filtering');
          const resolved = await marketDataResolver.resolve(tickerSymbols);
          if (Object.keys(resolved.data).length > 0) {
            shellMarketData = resolved.data;
            // Inject live price into shell_data for immediate display
            const primarySymbol = tickerSymbols[0];
            const primaryData = resolved.data[primarySymbol] as { price: number; change_1d_pct: number } | undefined;
            if (primaryData) {
              bridgeResult.card_shell.shell_data.price = primaryData.price;
              bridgeResult.card_shell.shell_data.change_pct = primaryData.change_1d_pct;
            }
          }
        } catch {
          // Non-blocking — shell will show without live data
        }
      }
      emitCardShell(sse, bridgeResult.card_shell);
      pendingCardId = bridgeResult.card_shell.card_id;
    }

    // When two-phase cards are active, suppress legacy 'card' SSE events
    // to prevent duplicate card rendering on the frontend.
    // The card_data event carries the authoritative payload.
    const sseLegacyCard = pendingCardId
      ? (_event: string, _data: Record<string, unknown>) => { /* suppressed */ }
      : (event: string, data: Record<string, unknown>) => sse(event, data);

    // Card Pipeline V2: emit CardEvents from orchestrator (FEAT-15, FF_CARD_PIPELINE_V2)
    if (bridgeResult.card_events && bridgeResult.card_events.length > 0) {
      const { emitAllCardEvents } = await import('./pipeline/card-emitter.js');
      emitAllCardEvents(sse, bridgeResult.card_events);
    }

    // Continuous form collection: when user provides additional info for a pending form,
    // emit a card_update SSE event so the frontend can update the form with new CFC data
    if (bridgeResult.form_collection_update) {
      const fcu = bridgeResult.form_collection_update;
      sse('card_update', {
        card_type: fcu.card_type,
        data: {
          collected: fcu.collected,
          confidence: fcu.confidence,
        },
      });
    }

    try {
      if (bridgeResult.handled && !bridgeResult.needs_ai_stream) {
        // ─── HSM handled the response (no AI streaming needed) ───
        const responseText = bridgeResult.response_text ?? '';

        // Emit text as simulated stream chunks
        emitTextAsChunks(sse, responseText);

        // Emit structured card events (multi-card protocol behind FF)
        emitCardEvents(sseLegacyCard, bridgeResult, container.env.FF_MULTI_CARD_SSE);

        // Two-phase card: emit card_data for handled/preset responses (no AI stream)
        // Without this, the card_shell would leave a perpetual skeleton on the frontend.
        if (twoPhaseCardsEnabled && pendingCardId) {
          const handledCardData = bridgeResult.card_data ?? {};
          const aiTitle = (handledCardData as Record<string, unknown>).title as string | undefined;
          const aiSubtitle = (handledCardData as Record<string, unknown>).subtitle as string | undefined;
          sse('card_data', {
            card_id: pendingCardId,
            data: (handledCardData as Record<string, unknown>).data ?? handledCardData,
            data_source: 'preset',
            status: 'ready',
            ...(aiTitle ? { title: aiTitle } : {}),
            ...(aiSubtitle ? { subtitle: aiSubtitle } : {}),
          });
        }

        // Persist assistant message
        let persistedOk = true;
        try {
          await container.conversationRepo.addMessage({
            conversationId: conversationId!,
            role: 'assistant',
            content: responseText,
            cardData: bridgeResult.card_data ? JSON.stringify(bridgeResult.card_data) : null,
            emotion: bridgeResult.emotion ?? ctx.emotion,
            sessionState: JSON.stringify(bridgeResult.state),
          });
        } catch (e) {
          // Bug fix (P0-1): persistence failure was silently swallowed → user saw a normal
          // completion but the message was never stored. Now we surface `persisted: false`
          // in the done event so the frontend can show a "message may not be saved" hint.
          persistedOk = false;
          request.log.error({ err: e, conversationId, traceId: request.traceId }, '[stream] Failed to persist assistant message');
        }

        // Emit done event
        sse('done', {
          usage: { input_tokens: 0, output_tokens: 0 },
          conversation_id: conversationId,
          suggested_actions: bridgeResult.suggested_actions ?? [],
          session_state: bridgeResult.state,
          card_data: bridgeResult.card_data ?? null,
          persisted: persistedOk,
        });

        // Final state event
        sse('state', {
          core_state: bridgeResult.state.core_state,
          active_flow: bridgeResult.state.active_flow,
          active_page: bridgeResult.state.active_page,
          turn_id: bridgeResult.state.turn_id,
        });

      } else {
        // ─── AI streaming path (HSM directive: use_ai=true) ───
        // Load conversation history for context
        let conversationHistory: Array<{ role: string; content: string }> = [];
        if (v013 && container.env.FF_V013_SLIDING_WINDOW) {
          try {
            const msgs = await container.conversationRepo.getMessages(conversationId!, 30);
            conversationHistory = msgs.map((m: { role: string; content: string }) => ({
              role: m.role,
              content: m.content,
            }));
            const { compressHistory } = await import('@intellinvest/ai');
            conversationHistory = await compressHistory(
              conversationHistory as Parameters<typeof compressHistory>[0],
              container.orchestrator!,
            );
          } catch (e) {
            request.log.warn({ err: e }, '[v0.13] SlidingWindow failed, using empty history');
            conversationHistory = [];
          }
        }

        // Phase 1+2: Build semantic context injection — structured as explicit AI instructions
        let semanticContextStr = '';
        if (bridgeResult.enriched_context) {
          const ec = bridgeResult.enriched_context;
          const instructions: string[] = [];

          // Core entity extraction — tell AI exactly what was detected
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
            instructions.push(`[RISK PREFERENCE] The user's risk tolerance is: ${ec.risk_preference}. Adjust your recommendations to match this risk level — conservative means safer/stable picks, aggressive means higher-risk/higher-reward options.`);
          }
          if (ec.time_horizon) {
            instructions.push(`[TIME HORIZON] The user's investment time horizon is: ${ec.time_horizon}. Frame your analysis accordingly — short-term focuses on momentum/technicals, long-term focuses on fundamentals/compounding.`);
          }

          // Dialog act guidance
          if (ec.dialog_act !== 'statement') {
            const dialogActGuidance = DIALOG_ACT_GUIDANCE[ec.dialog_act];
            if (dialogActGuidance) instructions.push(dialogActGuidance);
          }

          // Complexity flag
          if (ec.is_complex) {
            instructions.push('[COMPLEX QUERY] This is a multi-entity or multi-topic query. You MUST address ALL mentioned tickers, sectors, and topics. Do NOT focus on just one — cover each entity the user mentioned. Use sections or bullet points to organize your response.');
          }

          // P1-2: Expected card type hint — guide AI to produce the correct card_type
          if (bridgeResult.expected_card_type) {
            instructions.push(`[EXPECTED CARD TYPE] Based on the detected intent, your card_data.card_type MUST be: ${bridgeResult.expected_card_type}. If you include card_data, use this card_type.`);
          }

          if (instructions.length > 0) {
            semanticContextStr = '\n\n=== SEMANTIC ANALYSIS (use this to tailor your response) ===\n' + instructions.join('\n');
          }
        }

        // A+C: Append dialog focus context (anaphora resolution support)
        if (bridgeResult.focus_context) {
          semanticContextStr += bridgeResult.focus_context;
        }

        // D: Append structured conversation summary
        if (bridgeResult.summary_context) {
          semanticContextStr += bridgeResult.summary_context;
        }

        // S2-2: Strengthened language-specific instruction (replaces P2-3 single-line)
        if (bridgeResult.detected_language === 'zh') {
          semanticContextStr += '\n[LANGUAGE RULE — MANDATORY]\n1. response_text 必须全部使用中文\n2. 金融专业术语可保留英文缩写（PE、ROE、ETF 等）\n3. 股票代码保持英文大写（AAPL、MSFT）\n4. JSON 字段名始终英文\n5. card_data.title 和 card_data.data 中的文字描述必须中文';
        } else if (bridgeResult.detected_language === 'mixed') {
          semanticContextStr += '\n[LANGUAGE RULE — MANDATORY]\n1. 以用户消息的主导语言回复\n2. 如果用户中文多于英文，则 response_text 使用中文\n3. 金融术语和代码保持英文\n4. 不要在一句话中频繁切换语言';
        }

        // S2-3: Build semantic_brief — compact structured JSON for AI
        let semanticBrief: Record<string, unknown> | null = null;
        if (bridgeResult.enriched_context) {
          const ec = bridgeResult.enriched_context;
          const annotations = (ec as any).entity_annotations as Array<Record<string, unknown>> | undefined;
          const complexity = (ec as any).complexity as Record<string, unknown> | undefined;
          const dialogSubType = (ec as any).dialog_sub_type as string | null | undefined;

          semanticBrief = {
            ...(annotations && annotations.length > 0 ? {
              entities: annotations.map((a) => ({
                value: a.value, role: a.role, type: a.entity_type,
                ...(a.relation ? { relation: a.relation } : {}),
                ...(typeof a.source === 'string' && (a.source as string).startsWith('implicit:') ? { implicit: true } : {}),
              })),
            } : {}),
            dialog: {
              primary: ec.dialog_act,
              ...(dialogSubType ? { sub_type: dialogSubType } : {}),
            },
            ...(complexity ? {
              complexity: {
                level: complexity.complexity_level,
                score: complexity.complexity_score,
                factors: complexity.factors,
              },
            } : {}),
            // CTIE: Include card inference in semantic brief
            ...(bridgeResult.card_inference ? {
              inferred_card: {
                type: bridgeResult.card_inference.card_type,
                confidence: bridgeResult.card_inference.confidence,
                ...(bridgeResult.card_inference.alternatives.length > 0
                  ? { alternatives: bridgeResult.card_inference.alternatives }
                  : {}),
                ...(bridgeResult.card_inference.override_intent_hint
                  ? { overridden: true }
                  : {}),
              },
            } : {}),
            language: {
              detected: bridgeResult.detected_language ?? 'en',
            },
            // CFC: Include pre-collected card fields in semantic brief
            ...(bridgeResult.collected_card_fields &&
                Object.keys(bridgeResult.collected_card_fields.fields).length > 0
              ? {
                collected_fields: Object.fromEntries(
                  Object.entries(bridgeResult.collected_card_fields.fields)
                    .filter(([_, f]) => f.confidence >= 0.65)
                    .map(([k, f]) => [k, f.value]),
                ),
                fill_ratio: bridgeResult.collected_card_fields.fill_ratio,
              }
              : {}),
          };
        }

        // ── Resolve real market data for detected tickers ──
        // Inject live prices/indicators into AI context so it uses real data instead of hallucinating
        let marketDataContext = '';
        let resolvedMarketData: Record<string, unknown> | null = null;
        if (bridgeResult.enriched_context?.tickers && bridgeResult.enriched_context.tickers.length > 0) {
          try {
            const tickerSymbols = bridgeResult.enriched_context.tickers.map((t: any) =>
              typeof t === 'string' ? t : t.ticker ?? t,
            );
            const resolved = await marketDataResolver.resolve(tickerSymbols);
            if (Object.keys(resolved.data).length > 0) {
              resolvedMarketData = resolved.data;
              // Build human-readable market data context for AI
              const dataLines: string[] = [];
              for (const [sym, point] of Object.entries(resolved.data)) {
                const p = point as { price: number; change_1d: number; change_1d_pct: number; market_cap?: string; pe_ratio?: number; volume_avg?: string; name?: string };
                dataLines.push(
                  `  ${sym}: price=$${p.price.toFixed(2)}, change=${p.change_1d >= 0 ? '+' : ''}${p.change_1d.toFixed(2)} (${p.change_1d_pct >= 0 ? '+' : ''}${p.change_1d_pct.toFixed(2)}%)` +
                  (p.market_cap ? `, mktCap=${p.market_cap}` : '') +
                  (p.pe_ratio ? `, PE=${p.pe_ratio.toFixed(1)}` : '') +
                  (p.volume_avg ? `, vol=${p.volume_avg}` : ''),
                );
              }
              marketDataContext = `\n[LIVE MARKET DATA — source: ${resolved.data_source}]\nUse these REAL prices in your response and card_data. Do NOT invent or hallucinate prices.\n${dataLines.join('\n')}`;
              if (resolved.degraded_symbols.length > 0) {
                marketDataContext += `\nNote: ${resolved.degraded_symbols.join(', ')} used cached/demo data (may not be current).`;
              }
              request.log.info({
                symbols: tickerSymbols,
                data_source: resolved.data_source,
                resolved_count: Object.keys(resolved.data).length,
                degraded: resolved.degraded_symbols,
              }, '[stream] Market data resolved for AI context');
            }
          } catch (e) {
            request.log.warn({ err: e }, '[stream] Market data resolution failed (non-blocking)');
          }
        }

        // v0.13 P3: Use Vercel AI SDK adapter when enabled, else native provider
        let chunks: AsyncIterable<{ type: string; text?: string; usage?: Record<string, number> }>;
        const orch = container.orchestrator as typeof container.orchestrator & { streamVercel?: typeof container.orchestrator.stream };
        const aiInput = {
          user_message: parsed.data.message,
          user_context: JSON.stringify({ display_name: 'User', emotion: ctx.emotion }) + ctx.memoryContext + semanticContextStr + marketDataContext,
          conversation_history: conversationHistory.length > 0 ? JSON.stringify(conversationHistory) : '',
          current_date: new Date().toISOString().slice(0, 10),
          ...(ctx.toneModifier ? { tone_instruction: ctx.toneModifier } : {}),
          // P2-2: Pass enriched_context as standalone template variable for chat-respond.ts {{enriched_context}}
          ...(bridgeResult.enriched_context ? { enriched_context: JSON.stringify(bridgeResult.enriched_context) } : {}),
          // P2-3: Pass detected_language as standalone template variable
          ...(bridgeResult.detected_language ? { detected_language: bridgeResult.detected_language } : {}),
          // P1-2: Pass expected_card_type as standalone template variable
          ...(bridgeResult.expected_card_type ? { expected_card_type: bridgeResult.expected_card_type } : {}),
          // S2-3: Pass semantic_brief as structured JSON template variable
          ...(semanticBrief ? { semantic_brief: JSON.stringify(semanticBrief) } : {}),
          // Live market data as structured JSON for card_data generation
          ...(resolvedMarketData ? { market_data: JSON.stringify(resolvedMarketData) } : {}),
        };
        if (v013 && container.env.FF_V013_VERCEL_ADAPTER && orch.streamVercel) {
          chunks = orch.streamVercel({
            use_case: 'chat.respond',
            input: aiInput,
            user_id: request.user.sub,
            trace_id: request.traceId,
          });
        } else {
          chunks = container.orchestrator.stream({
            use_case: 'chat.respond',
            input: aiInput,
            user_id: request.user.sub,
            trace_id: request.traceId,
          });
        }

        let fullText = '';
        let lastUsage: Record<string, number> | undefined;
        let doneEmitted = false; // Guard against duplicate done SSE events
        // P3-3: Track emitted card_types to prevent duplicate card SSE events
        const emittedCardTypes = new Set<string>();

        // Track <think> tag state for filtering extended thinking blocks
        let insideThinkBlock = false;
        let thinkBuffer = '';

        for await (const chunk of chunks) {
          // Bug fix: short-circuit when client disconnected to stop draining the AI provider
          // (avoids wasted tokens / compute). Without this the loop ran to completion even
          // though no SSE writes would reach the closed connection.
          if (clientDisconnected) {
            request.log.info({ userId, conversationId }, '[stream] Stopping AI consumption — client disconnected');
            break;
          }
          if (chunk.type === 'text') {
            fullText += chunk.text;

            // Filter out <think>...</think> blocks from streamed output
            // These are Claude's internal reasoning and should not be shown to users
            let textToSend = chunk.text;

            // Handle <think> tag that may span multiple chunks
            if (insideThinkBlock) {
              const closeIdx = textToSend.indexOf('</think>');
              if (closeIdx !== -1) {
                // End of think block found — skip everything up to and including </think>
                textToSend = textToSend.slice(closeIdx + '</think>'.length);
                insideThinkBlock = false;
                thinkBuffer = '';
              } else {
                // Still inside think block — skip entire chunk
                continue;
              }
            }

            // Check for <think> opening in this chunk
            const openIdx = textToSend.indexOf('<think>');
            if (openIdx !== -1) {
              const beforeThink = textToSend.slice(0, openIdx);
              const afterOpen = textToSend.slice(openIdx + '<think>'.length);
              const closeIdx = afterOpen.indexOf('</think>');

              if (closeIdx !== -1) {
                // Complete think block in same chunk — strip it
                textToSend = beforeThink + afterOpen.slice(closeIdx + '</think>'.length);
              } else {
                // Think block spans chunks — send text before it, enter think mode
                textToSend = beforeThink;
                insideThinkBlock = true;
                thinkBuffer = afterOpen;
              }
            }

            // Also handle partial tag at chunk boundary: <thin or </thin
            // Strip any trailing partial <think or </think tag
            textToSend = textToSend.replace(/<\/?thi(?:n(?:k)?)?$/g, '');

            if (textToSend) {
              sse('chunk', { text: textToSend });
            }
          } else if (chunk.type === 'done') {
            lastUsage = chunk.usage;

            // ── Smart JSON extraction: parse raw JSON response from AI ──
            // The chat.respond prompt returns raw JSON: {"response_text":"...", "card_data":{...}, ...}
            // We need to extract response_text as display text and card_data as structured card.
            let extractedCard: Record<string, unknown> | null = null;
            // Strip any remaining <think>...</think> blocks from fullText before processing
            const cleanFullText = fullText.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
            let displayText = cleanFullText || fullText; // fallback: raw text
            let extractedActions: Array<Record<string, unknown>> | null = null;

            try {
              // Strategy 1: Try parsing entire response as JSON (raw JSON format)
              const trimmed = cleanFullText.trim();
              if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                const parsed_json = JSON.parse(trimmed);
                // Extract response_text as the human-readable display text
                if (typeof parsed_json.response_text === 'string') {
                  displayText = parsed_json.response_text;
                }
                // Extract card_data
                if (parsed_json.card_data && typeof parsed_json.card_data === 'object' && parsed_json.card_data.card_type) {
                  extractedCard = parsed_json.card_data;
                  // P3-3: Deduplicate — only emit if this card_type hasn't been emitted yet
                  const ct = String(parsed_json.card_data.card_type);
                  if (!emittedCardTypes.has(ct)) {
                    emittedCardTypes.add(ct);
                    sseLegacyCard('card', {
                      card_type: ct,
                      title: parsed_json.card_data.title ?? null,
                      subtitle: parsed_json.card_data.subtitle ?? null,
                      data: parsed_json.card_data.data ?? parsed_json.card_data,
                      suggested_actions: parsed_json.card_data.suggested_actions ?? [],
                    });
                  }
                }
                // Extract suggested_actions
                if (Array.isArray(parsed_json.suggested_actions) && parsed_json.suggested_actions.length > 0) {
                  extractedActions = parsed_json.suggested_actions;
                }
              }
            } catch {
              // Not valid JSON — try Strategy 2
            }

            // Strategy 2: Try ```json code block extraction (legacy path)
            if (!extractedCard) {
              try {
                const jsonMatch = fullText.match(/```json\s*([\s\S]*?)```/);
                if (jsonMatch?.[1]) {
                  const cardData = JSON.parse(jsonMatch[1]);
                  if (cardData.card_type) {
                    extractedCard = cardData;
                    // P3-3: Deduplicate — only emit if this card_type hasn't been emitted yet
                    const ct2 = String(cardData.card_type);
                    if (!emittedCardTypes.has(ct2)) {
                      emittedCardTypes.add(ct2);
                      sseLegacyCard('card', {
                        card_type: ct2,
                        title: cardData.title ?? null,
                        subtitle: cardData.subtitle ?? null,
                        data: cardData.data ?? cardData,
                        suggested_actions: cardData.suggested_actions ?? [],
                      });
                    }
                  }
                }
              } catch {
                // Not valid JSON card — ignore
              }
            }

            // ── P1-3: Post-validation + P1-4: Fallback card building ──
            const detectedIntent = bridgeResult.detected_intent ?? null;

            // ── News intent enrichment: when AI DID produce a card, replace fabricated data with real API data ──
            const NEWS_INTENTS = new Set(['market-news', 'news-analysis', 'analyze-news']);
            if (extractedCard && detectedIntent && NEWS_INTENTS.has(detectedIntent)) {
              try {
                const newsTickers = bridgeResult.enriched_context?.tickers?.length
                  ? bridgeResult.enriched_context.tickers.map((t: any) => typeof t === 'string' ? t : t.ticker ?? t) as string[]
                  : [];
                const realCard = await buildQueryIntentCard(detectedIntent, request.user.sub, container, newsTickers.length > 0 ? newsTickers : undefined);
                if (realCard) {
                  // Merge: keep AI's title/subtitle if better, but replace data with real API data
                  const existingData = (extractedCard.data ?? {}) as Record<string, unknown>;
                  const realData = (realCard.data ?? {}) as Record<string, unknown>;
                  extractedCard = {
                    ...extractedCard,
                    data: {
                      ...existingData,
                      ...realData,  // Real data takes priority
                    },
                  };
                  // Re-emit the card with real data (replaces AI-fabricated version)
                  const ct = String(extractedCard.card_type);
                  if (emittedCardTypes.has(ct)) {
                    // Already emitted — send an updated version
                    sseLegacyCard('card', {
                      card_type: ct,
                      title: extractedCard.title ?? realCard.title ?? null,
                      subtitle: extractedCard.subtitle ?? realCard.subtitle ?? null,
                      data: extractedCard.data,
                      suggested_actions: extractedCard.suggested_actions ?? [],
                      _enriched: true,
                    });
                  }
                  request.log.info({ intent: detectedIntent }, '[stream] Enriched AI news card with real API data');
                }
              } catch (e) {
                request.log.warn({ err: e, intent: detectedIntent }, '[stream] News enrichment failed — keeping AI data');
              }
            }

            if (extractedCard) {
              // Validate extracted card against expected type
              const cardType = extractedCard.card_type as string | undefined;
              if (!isValidCardType(detectedIntent, cardType ?? null)) {
                request.log.warn({
                  intent: detectedIntent,
                  actual_card_type: cardType,
                  expected: bridgeResult.expected_card_type,
                }, '[stream] Card type mismatch — AI returned unexpected card_type');
              }
              // Validate required fields
              const validation = validateCardData(detectedIntent, extractedCard);
              if (!validation.valid) {
                request.log.warn({
                  intent: detectedIntent,
                  missing_fields: validation.missing_fields,
                }, '[stream] Card data missing required fields');
              }
            } else if (detectedIntent) {
              // No card extracted — try real-data DB-direct card FIRST for data-heavy intents
              // (news, tasks, goals, reports), then fall back to skeleton if DB query fails
              const DB_FIRST_INTENTS = new Set(['market-news', 'news-analysis', 'analyze-news', 'today-tasks', 'goal-progress', 'report-list']);
              let emittedDbCard = false;

              if (DB_FIRST_INTENTS.has(detectedIntent)) {
                try {
                  const queryTickers = bridgeResult.enriched_context?.tickers?.length
                    ? bridgeResult.enriched_context.tickers.map((t: any) => typeof t === 'string' ? t : t.ticker ?? t) as string[]
                    : [];
                  const queryCard = await buildQueryIntentCard(detectedIntent, request.user.sub, container, queryTickers.length > 0 ? queryTickers : undefined);
                  if (queryCard) {
                    extractedCard = queryCard;
                    const qcType = String(queryCard.card_type);
                    if (!emittedCardTypes.has(qcType)) {
                      emittedCardTypes.add(qcType);
                      sseLegacyCard('card', {
                        card_type: qcType,
                        title: queryCard.title ?? null,
                        subtitle: queryCard.subtitle ?? null,
                        data: queryCard.data ?? queryCard,
                        suggested_actions: queryCard.suggested_actions ?? [],
                        _query_intent: true,
                      });
                    }
                    emittedDbCard = true;
                    request.log.info({
                      intent: detectedIntent,
                      query_card_type: qcType,
                    }, '[stream] Emitted DB-direct card — real API data, zero AI tokens');
                  }
                } catch (e) {
                  request.log.warn({ err: e, intent: detectedIntent }, '[stream] buildQueryIntentCard failed, falling back to skeleton');
                }
              }

              if (!emittedDbCard) {
                // Fallback: build skeleton card
                const fallbackCard = buildFallbackCard(
                  detectedIntent,
                  bridgeResult.enriched_context ?? undefined,
                  null,
                  bridgeResult.collected_card_fields,
                );
                if (fallbackCard) {
                  extractedCard = fallbackCard as unknown as Record<string, unknown>;
                  const fbCt = String(fallbackCard.card_type);
                  if (!emittedCardTypes.has(fbCt)) {
                    emittedCardTypes.add(fbCt);
                    sseLegacyCard('card', {
                      card_type: fbCt,
                      title: fallbackCard.title,
                      subtitle: fallbackCard.subtitle ?? null,
                      data: fallbackCard.data,
                      suggested_actions: fallbackCard.suggested_actions,
                      _fallback: true,
                    });
                  }
                  request.log.info({
                    intent: detectedIntent,
                    fallback_card_type: fallbackCard.card_type,
                  }, '[stream] Emitted fallback card — AI did not produce card_data');
                } else {
                  // Last resort for non-DB-first intents: try DB-direct query
                  try {
                    const queryTickers = bridgeResult.enriched_context?.tickers?.length
                      ? bridgeResult.enriched_context.tickers.map((t: any) => typeof t === 'string' ? t : t.ticker ?? t) as string[]
                      : [];
                    const queryCard = await buildQueryIntentCard(detectedIntent, request.user.sub, container, queryTickers.length > 0 ? queryTickers : undefined);
                    if (queryCard) {
                      extractedCard = queryCard;
                      const qcType = String(queryCard.card_type);
                      if (!emittedCardTypes.has(qcType)) {
                        emittedCardTypes.add(qcType);
                        sseLegacyCard('card', {
                          card_type: qcType,
                          title: queryCard.title ?? null,
                          subtitle: queryCard.subtitle ?? null,
                          data: queryCard.data ?? queryCard,
                          suggested_actions: queryCard.suggested_actions ?? [],
                          _query_intent: true,
                        });
                      }
                      request.log.info({
                        intent: detectedIntent,
                        query_card_type: qcType,
                      }, '[stream] Emitted query intent card — zero AI tokens');
                    }
                  } catch (e) {
                    request.log.warn({ err: e, intent: detectedIntent }, '[stream] buildQueryIntentCard failed');
                  }
                }
              }
            }

            // Bug fix: when card_shell was emitted but card_inference fails to produce a card_type,
            // we MUST emit a card_error so the frontend can stop the skeleton. Otherwise the
            // shell renders forever waiting for data that never arrives.
            if (twoPhaseCardsEnabled && pendingCardId && !bridgeResult.card_inference?.card_type) {
              sse('card_error', {
                card_id: pendingCardId,
                error_code: 'CARD_INFERENCE_FAILED',
                message: 'Could not infer card type for the shell that was emitted.',
              });
            }

            // Two-phase card: emit card_data with CFC Phase 2 merged fields
            if (twoPhaseCardsEnabled && pendingCardId && bridgeResult.card_inference?.card_type) {
              // Safe fallback: if CFC Phase 1 wasn't collected (e.g. default directive path),
              // create an empty CollectedCardFields so Phase 2 still works
              const phase1Fields = bridgeResult.collected_card_fields ?? {
                card_type: bridgeResult.card_inference.card_type,
                fields: {},
                missing_required: [],
                filled_optional: [],
                fill_ratio: 0,
              };
              const phase2 = collectFieldsFromResponse(
                bridgeResult.card_inference.card_type,
                extractedCard,
                displayText,
                phase1Fields,
              );
              let mergedData = mergeCardData(extractedCard, phase2);

              // Enrich card data with resolved live market data (overrides AI-hallucinated values)
              if (resolvedMarketData || shellMarketData) {
                const mktData = (resolvedMarketData ?? shellMarketData) as Record<string, Record<string, unknown>>;
                const primarySymbol = Object.keys(mktData)[0];
                if (primarySymbol && mktData[primarySymbol]) {
                  const live = mktData[primarySymbol] as { price: number; change_1d: number; change_1d_pct: number; market_cap?: string; pe_ratio?: number; volume_avg?: string };
                  mergedData = {
                    ...mergedData,
                    price: live.price,
                    change: live.change_1d,
                    change_pct: live.change_1d_pct,
                    ...(live.market_cap ? { market_cap: live.market_cap } : {}),
                    ...(live.pe_ratio ? { pe_ratio: live.pe_ratio } : {}),
                    ...(live.volume_avg ? { volume: live.volume_avg } : {}),
                    _market_data: mktData,
                    _market_data_source: 'live',
                  };
                }
              }

              // Real Metrics: replace AI-fabricated numerics with server-computed values
              const cardType = bridgeResult.card_inference.card_type!;
              if (container.env.FF_REAL_METRICS && container.metricEngine && METRIC_CARD_TYPES.has(cardType)) {
                try {
                  const builderSymbols = bridgeResult.enriched_context?.tickers?.length
                    ? bridgeResult.enriched_context.tickers.map((t: any) => typeof t === 'string' ? t : t.ticker ?? t) as string[]
                    : Object.keys((resolvedMarketData ?? shellMarketData ?? {}) as Record<string, unknown>);

                  // Fallback: extract ticker from AI card data when NER + market data both miss
                  // This prevents chart builders from being skipped when the AI already identified the symbol
                  if (builderSymbols.length === 0) {
                    const aiTicker = (mergedData.ticker ?? mergedData.symbol ?? mergedData.stock) as string | undefined;
                    if (aiTicker && typeof aiTicker === 'string' && aiTicker.length <= 10) {
                      builderSymbols.push(aiTicker.toUpperCase());
                      request.log.info({ aiTicker, cardType }, '[stream] Extracted ticker from AI card data as builder fallback');
                    }
                  }

                  if (builderSymbols.length > 0 || !['stock_analysis', 'comparison_table', 'momentum_scan', 'risk_analysis', 'performance_report', 'chart_candlestick', 'chart_ohlc', 'chart_heikin_ashi', 'chart_renko', 'chart_kagi', 'chart_footprint'].includes(cardType)) {
                    const aiNarrative: Record<string, unknown> = {};
                    for (const key of ['summary', 'analysis', 'key_drivers', 'key_risks', 'opportunities', 'action_suggestion']) {
                      if (mergedData[key] != null) aiNarrative[key] = mergedData[key];
                    }
                    const builderResult = await buildCardData(cardType, {
                      symbols: builderSymbols,
                      userId: request.user.sub,
                      aiNarrative,
                      container,
                    }, container.metricEngine);
                    if (builderResult) {
                      mergedData = {
                        ...mergedData,
                        ...builderResult.data,
                        _provenance: builderResult.provenance,
                        _data_source: 'computed',
                      };
                    }
                  }
                } catch (err) {
                  request.log.warn({ err, cardType }, '[stream] CardDataBuilder failed — falling back to AI data');
                }
              }

              // For form cards, map CFC field names → form field keys and wrap
              // into { collected, confidence } structure for frontend form components
              let finalCardData: Record<string, unknown> = mergedData;
              if (cardType.endsWith('_form')) {
                const mappedFields = mapCfcFieldsToFormKeys(cardType, mergedData);
                finalCardData = {
                  collected: mappedFields,
                  confidence: phase2.fill_ratio,
                };
              }

              // Prefer AI-generated title/subtitle over CFC shell title
              const aiTitle = extractedCard?.title as string | undefined;
              const aiSubtitle = extractedCard?.subtitle as string | undefined;
              sse('card_data', {
                card_id: pendingCardId,
                data: finalCardData,
                data_source: resolvedMarketData ? 'live' : extractedCard ? 'ai' : phase2.fill_ratio > 0.5 ? 'cfc' : 'fallback',
                status: 'ready',
                ...(aiTitle ? { title: aiTitle } : {}),
                ...(aiSubtitle ? { subtitle: aiSubtitle } : {}),
              });
            }

            // Complete HSM state
            const finalState = bridgeResult.state.core_state === 'responding'
              ? { ...bridgeResult.state, core_state: 'idle' as const, active_flow: null, active_page: null }
              : bridgeResult.state;

            // Persist assistant message with extracted display text (not raw JSON)
            // Bug fix (P0-1): persistence failure was silently swallowed → user saw a normal
            // completion but the message was never stored. Track success and surface it.
            let persistedOk = true;
            try {
              await container.conversationRepo.addMessage({
                conversationId: conversationId!,
                role: 'assistant',
                content: displayText,
                cardData: extractedCard ? JSON.stringify(extractedCard) : null,
                emotion: ctx.emotion,
                sessionState: JSON.stringify(finalState),
              });
            } catch (e) {
              persistedOk = false;
              request.log.error({ err: e, conversationId, traceId: request.traceId }, '[stream] Failed to persist assistant message');
            }

            sse('done', {
              usage: chunk.usage,
              conversation_id: conversationId,
              session_state: finalState,
              // Pass extracted display text so frontend can replace raw JSON with clean text
              display_text: displayText !== fullText ? displayText : undefined,
              card_data: extractedCard ?? null,
              suggested_actions: extractedActions ?? bridgeResult.suggested_actions ?? [],
              persisted: persistedOk,
            });
            doneEmitted = true;

            // Final state event
            sse('state', {
              core_state: finalState.core_state,
              active_flow: finalState.active_flow,
              active_page: finalState.active_page,
              turn_id: finalState.turn_id ?? 0,
            });

            // AI-8: Extract memories from completed stream (use displayText, not raw JSON)
            extractMemoriesAsync(parsed.data.message, displayText, request.user.sub, request.traceId);

            // Persist HSM state
            await persistStreamState(conversationId!, finalState as any, container, request);
          }
        }

        // Fallback: provider stream ended without 'done' chunk
        // Guard with doneEmitted to prevent double-emission when chunk.usage is undefined
        if (!doneEmitted && fullText) {
          request.log.warn('[stream] Provider stream ended without done chunk, sending fallback done');
          try {
            await container.conversationRepo.addMessage({
              conversationId: conversationId!,
              role: 'assistant',
              content: fullText,
              emotion: ctx.emotion,
            });
          } catch { /* best-effort */ }
          // Bug fix: emit final state BEFORE done so frontend's state machine stays in sync
          // with the server's. Symmetric with the normal-completion path above.
          sse('state', {
            core_state: bridgeResult.state.core_state,
            active_flow: bridgeResult.state.active_flow,
            active_page: bridgeResult.state.active_page,
            turn_id: bridgeResult.state.turn_id ?? 0,
          });
          sse('done', { conversation_id: conversationId });
        }

        // v0.13 P4: Publish metrics to StreamBus
        if (v013 && container.env.FF_V013_STREAMBUS && lastUsage) {
          try {
            await container.streamBus.publish('chat.metrics', request.user.sub, {
              traceId: request.traceId,
              userId: request.user.sub,
              tokens: lastUsage,
              latency_ms: Date.now() - streamStartMs,
              timestamp: Date.now(),
            });
          } catch (e) {
            request.log.warn({ err: e }, '[v0.13] StreamBus metrics publish failed (non-blocking)');
          }
        }
      }

      // Persist final HSM state for non-AI path
      if (bridgeResult.handled) {
        await persistStreamState(conversationId!, bridgeResult.state, container, request);
      }

    } catch (streamErr) {
      const errMsg = streamErr instanceof Error ? streamErr.message : String(streamErr);
      request.log.error({ err: streamErr }, `[stream] Stream failed: ${errMsg}`);
      chatDiag.log(errMsg.includes('budget') || errMsg.includes('Budget') ? 'BUDGET_EXCEEDED' : 'STREAM_FAIL', {
        traceId: request.traceId, userId: request.user?.sub, detail: errMsg,
      });
      sse('error', {
        error_code: 'STREAM_ERROR',
        message: 'Streaming failed. Please try again.',
        detail: errMsg,
        trace_id: request.traceId,
      });
      // Bug fix: must always emit `done` so frontend stops the loading skeleton.
      // Without this, `error` is delivered but the SSE consumer keeps waiting for `done`,
      // freezing the UI until the connection times out.
      sse('done', { conversation_id: conversationId, error: true });
    }

    // ADR-007: Release streaming lock
    activeStreams.delete(userId);
    reply.raw.end();
  });

  // GET /v3/chat/history — deprecated; use GET /v3/conversations/:id/messages instead
  app.get('/history', { onRequest: [app.authenticate] }, async (request) => {
    return ok(request, { messages: [], _deprecated: 'Use GET /v3/conversations/:id/messages instead' }, { total: 0, page: 1, page_size: 20 });
  });

  // ── Feedback routes (P4: user feedback collection) ──
  registerFeedbackRoutes(app, container);

  // ── Diagnostic endpoint (Chat Guardian integration) ──
  app.get('/diagnostics', async (request, reply) => {
    const symptom = (request.query as Record<string, string>).symptom;
    if (symptom) {
      const result = chatDiag.diagnose(symptom as any);
      if (!result) return fail(request, 'NOT_FOUND', `Unknown symptom: ${symptom}`);
      return ok(request, result);
    }
    // Auto-diagnose based on recent events
    return ok(request, {
      auto_diagnosis: chatDiag.autoDiagnose(),
      recent_events: chatDiag.getLog({ limit: 20 }),
      event_summary: chatDiag.summary(),
      available_symptoms: chatDiag.symptoms,
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // FormCage REST Endpoints — FEAT-15 · CP-07
  // ══════════════════════════════════════════════════════════════════════════

  // GET /v3/chat/forms — List FormCages in session
  app.get('/v3/chat/forms', async (request, reply) => {
    if (!container.formStore) return fail(request, 'SERVICE_UNAVAILABLE', 'FormStore not available');
    const { session_id, status, form_type } = request.query as Record<string, string>;
    if (!session_id) return fail(request, 'VALIDATION_ERROR', 'session_id is required');
    const cages = await container.formStore.listCages(session_id, {
      status: status as any,
      form_type,
    });
    return ok(request, { cages });
  });

  // GET /v3/chat/forms/:cage_id — Get single FormCage
  app.get('/v3/chat/forms/:cage_id', async (request, reply) => {
    if (!container.formStore) return fail(request, 'SERVICE_UNAVAILABLE', 'FormStore not available');
    const { cage_id } = request.params as { cage_id: string };
    const cage = await container.formStore.getCage(cage_id);
    if (!cage) return fail(request, 'NOT_FOUND', 'FormCage not found');
    if (cage.user_id !== request.user.sub) return fail(request, 'FORBIDDEN', 'Not your form');
    return ok(request, { cage });
  });

  // PUT /v3/chat/forms/:cage_id/draft — Save draft
  app.put('/v3/chat/forms/:cage_id/draft', async (request, reply) => {
    if (!container.formStore) return fail(request, 'SERVICE_UNAVAILABLE', 'FormStore not available');
    const { cage_id } = request.params as { cage_id: string };
    const cage = await container.formStore.getCage(cage_id);
    if (!cage) return fail(request, 'NOT_FOUND', 'FormCage not found');
    if (cage.user_id !== request.user.sub) return fail(request, 'FORBIDDEN', 'Not your form');
    const data = request.body as Record<string, unknown>;
    await container.formStore.saveDraft(cage_id, data);
    return ok(request, { saved: true });
  });

  // POST /v3/chat/forms/:cage_id/publish — Publish form
  app.post('/v3/chat/forms/:cage_id/publish', async (request, reply) => {
    if (!container.formStore) return fail(request, 'SERVICE_UNAVAILABLE', 'FormStore not available');
    const { cage_id } = request.params as { cage_id: string };
    const cage = await container.formStore.getCage(cage_id);
    if (!cage) return fail(request, 'NOT_FOUND', 'FormCage not found');
    if (cage.user_id !== request.user.sub) return fail(request, 'FORBIDDEN', 'Not your form');
    const data = request.body as Record<string, unknown>;
    const { FormPublisher } = await import('./form-publisher.js');
    const publisher = new FormPublisher(container.formStore, container.eventBus);
    const result = await publisher.publish(cage_id, data, container);
    if (!result.success) {
      return fail(request, 'VALIDATION_ERROR', result.errors?.join('; ') ?? 'Validation failed');
    }
    reply.code(201);
    return ok(request, result);
  });

  // GET /v3/chat/forms/history — Published form history
  app.get('/v3/chat/forms/history', async (request, reply) => {
    if (!container.formStore) return fail(request, 'SERVICE_UNAVAILABLE', 'FormStore not available');
    const { form_type, limit } = request.query as Record<string, string>;
    const cages = await container.formStore.searchPublished(
      request.user.sub,
      form_type,
      limit ? parseInt(limit, 10) : undefined,
    );
    return ok(request, { cages });
  });

  // POST /v3/chat/forms/:cage_id/clone — Clone as new draft
  app.post('/v3/chat/forms/:cage_id/clone', async (request, reply) => {
    if (!container.formStore) return fail(request, 'SERVICE_UNAVAILABLE', 'FormStore not available');
    const { cage_id } = request.params as { cage_id: string };
    const cage = await container.formStore.getCage(cage_id);
    if (!cage) return fail(request, 'NOT_FOUND', 'FormCage not found');
    if (cage.user_id !== request.user.sub) return fail(request, 'FORBIDDEN', 'Not your form');
    const { session_id } = request.body as { session_id: string };
    if (!session_id) return fail(request, 'VALIDATION_ERROR', 'session_id is required');
    const clone = await container.formStore.cloneFrom(cage_id, session_id);
    reply.code(201);
    return ok(request, { cage: clone });
  });
}
