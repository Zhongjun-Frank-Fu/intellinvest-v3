/**
 * Stream Normalizer — Layer 2 (Stream Injection Layer).
 *
 * Normalizes raw SSE events from the API into typed NormalizedEvents.
 * This layer sits between the network transport (SSE) and the client
 * state machine, providing:
 *   - Event type discrimination
 *   - Text accumulation tracking
 *   - State update injection (server → client state sync)
 *   - Future extension point for voice (VAD, partial transcript)
 *
 * Principle: "Partial input and final input are separated."
 */

import { reportAuthFailure, reportRateLimit } from './auth-recovery.js';

// ─── Normalized Event Types ──────────────────────────────────────────────────

export type NormalizedEvent =
  | StreamStartEvent
  | StreamSessionEvent
  | StreamTextEvent
  | StreamEmotionEvent
  | StreamDoneEvent
  | StreamErrorEvent
  | StateUpdateEvent
  | ToolStatusEvent
  | StreamCardEvent
  | StreamCardDirectiveEvent
  | StreamCardsCompleteEvent
  | StreamCardPatchEvent
  | StreamCardShellEvent
  | StreamCardDataEvent
  | StreamCardUpdateEvent
  | StreamCompositeShellEvent
  | StreamSlotLoadingEvent
  | StreamSlotPartialEvent
  | StreamSlotReadyEvent
  | StreamCardErrorEvent;

export interface StreamStartEvent {
  type: 'stream.start';
  timestamp: number;
}

/** Session info event — sent early so client knows conversation_id before stream completes */
export interface StreamSessionEvent {
  type: 'stream.session';
  conversation_id: string;
  timestamp: number;
}

export interface StreamTextEvent {
  type: 'stream.text';
  /** Incremental text chunk */
  text: string;
  /** Accumulated full text so far */
  accumulated: string;
  timestamp: number;
}

export interface StreamEmotionEvent {
  type: 'stream.emotion';
  emotion: string;
  timestamp: number;
}

export interface StreamDoneEvent {
  type: 'stream.done';
  /** Complete response text */
  fullText: string;
  /** Token usage stats */
  usage?: { input_tokens: number; output_tokens: number; total_tokens: number };
  /** Card data from server (if any) */
  card_data?: Record<string, unknown> | null;
  /** Conversation ID */
  conversation_id?: string;
  /** Server session state snapshot */
  session_state?: Record<string, unknown> | null;
  /** Suggested actions from HSM pipeline */
  suggested_actions?: Array<{ icon: string; label: string; href?: string; action_type?: string }>;
  timestamp: number;
}

export interface StreamErrorEvent {
  type: 'stream.error';
  code: string;
  message: string;
  timestamp: number;
}

export interface StateUpdateEvent {
  type: 'state.update';
  /** Partial server state for client sync */
  core_state?: string;
  active_flow?: string | null;
  active_page?: string | null;
  turn_id?: number;
  timestamp: number;
}

export interface ToolStatusEvent {
  type: 'tool.status';
  tool_name: string;
  request_id: string;
  status: 'start' | 'done' | 'error';
  timestamp: number;
}

/** S1-2: Structured card event from HSM pipeline */
export interface StreamCardEvent {
  type: 'stream.card';
  /** Card type key (maps to CARD_MAP) */
  card_type: string;
  /** Card title */
  title?: string | null;
  /** Card subtitle */
  subtitle?: string | null;
  /** Structured card data payload */
  data: Record<string, unknown>;
  /** Suggested actions specific to this card */
  suggested_actions?: Array<{ icon: string; label: string; href?: string; action_type?: string; primary?: boolean }>;
  timestamp: number;
}

/** P02-S8-T09: Multi-card directive — append/replace a card in the stream card stack */
export interface StreamCardDirectiveEvent {
  type: 'stream.card_directive';
  directive: 'append' | 'replace';
  slot: number;
  card_type: string;
  data: Record<string, unknown>;
  timestamp: number;
}

/** P02-S8-T09: All cards for this turn have been emitted */
export interface StreamCardsCompleteEvent {
  type: 'stream.cards_complete';
  total: number;
  timestamp: number;
}

/** P02-S8-T09: Patch an existing card in-place (dot-path set) */
export interface StreamCardPatchEvent {
  type: 'stream.card_patch';
  slot: number;
  patch: Record<string, unknown>;
  timestamp: number;
}

/** Two-phase card shell — emitted before AI stream with skeleton data */
export interface StreamCardShellEvent {
  type: 'stream.card_shell';
  card_id: string;
  card_type: string;
  title: string;
  subtitle?: string | null;
  status: 'shell';
  shell_data: Record<string, unknown>;
  expected_fields: string[];
  timestamp: number;
}

/** Continuous form collection — update an existing form card with new CFC data */
export interface StreamCardUpdateEvent {
  type: 'stream.card_update';
  card_type: string;
  data: Record<string, unknown>;
  timestamp: number;
}

/** Two-phase card data — emitted after AI stream with full extracted data */
export interface StreamCardDataEvent {
  type: 'stream.card_data';
  card_id: string;
  data: Record<string, unknown>;
  data_source: string;
  status: 'ready';
  /** AI-generated title (overrides shell title if present) */
  title?: string;
  /** AI-generated subtitle */
  subtitle?: string;
  timestamp: number;
}

// ── Card Pipeline V2: Composite card SSE events (FEAT-15 · CP-15) ──

/** Composite shell — multi-slot card skeleton with layout info */
export interface StreamCompositeShellEvent {
  type: 'stream.composite_shell';
  card_id: string;
  card_type: string;
  title?: string;
  layout: string;
  slots: Array<{ slot_id: string; card_type?: string; position?: Record<string, unknown> }>;
  timestamp: number;
}

/** Slot loading — a specific slot is being resolved */
export interface StreamSlotLoadingEvent {
  type: 'stream.slot_loading';
  card_id: string;
  slot_id: string;
  timestamp: number;
}

/** Slot partial — intermediate data for a slot */
export interface StreamSlotPartialEvent {
  type: 'stream.slot_partial';
  card_id: string;
  slot_id: string;
  data: Record<string, unknown>;
  progress?: number;
  timestamp: number;
}

/** Slot ready — a slot has completed resolution */
export interface StreamSlotReadyEvent {
  type: 'stream.slot_ready';
  card_id: string;
  slot_id: string;
  data: Record<string, unknown>;
  timestamp: number;
}

/** Card error — a card or slot failed with recoverable/fatal error */
export interface StreamCardErrorEvent {
  type: 'stream.card_error';
  card_id: string;
  error: string;
  recoverable: boolean;
  timestamp: number;
}

// ─── Stream Normalizer Class ─────────────────────────────────────────────────

export type EventCallback = (event: NormalizedEvent) => void;

/**
 * StreamNormalizer wraps the raw SSE ReadableStream and produces NormalizedEvents.
 *
 * Usage:
 * ```ts
 * const normalizer = new StreamNormalizer(onEvent);
 * const controller = normalizer.connect(message, conversationId);
 * // Later: controller.abort() to cancel
 * ```
 */
export class StreamNormalizer {
  private accumulated = '';
  private abortController: AbortController | null = null;
  private doneEmitted = false;

  constructor(
    private readonly onEvent: EventCallback,
    private readonly apiBaseUrl: string = '',
  ) {}

  /** Get the accumulated text so far (useful for external access) */
  getAccumulated(): string {
    return this.accumulated;
  }

  /** Reset internal state for a new stream */
  reset(): void {
    this.accumulated = '';
    this.abortController = null;
    this.doneEmitted = false;
  }

  /**
   * Connect to the SSE stream and start normalizing events.
   * Returns an AbortController for cancellation (barge-in).
   */
  connect(
    message: string,
    conversationId?: string,
    setupState?: Record<string, unknown>,
    formData?: Record<string, unknown>,
  ): AbortController {
    this.reset();
    const controller = new AbortController();
    this.abortController = controller;

    this.onEvent({ type: 'stream.start', timestamp: Date.now() });

    (async () => {
      try {
        const baseUrl = this.apiBaseUrl || (typeof window !== 'undefined'
          ? (document.querySelector('meta[name="api-base-url"]')?.getAttribute('content') ?? 'http://localhost:3001')
          : 'http://localhost:3001');

        const res = await fetch(`${baseUrl}/v3/chat/stream`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message,
            conversation_id: conversationId,
            ...(setupState ? { _setup_state: setupState } : {}),
            ...(formData ? { form_data: formData } : {}),
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          // Bug fix (P0-4): detect auth failures mid-stream and trigger recovery so the user
          // doesn't silently get bounced into demo-mode after a fallback retry. Previously
          // 401 was lumped into a generic STREAM_CONNECT_ERROR, the caller's .catch() then
          // showed demo data, and the user never saw a "please log in" prompt.
          if (res.status === 401) {
            reportAuthFailure();
            this.onEvent({
              type: 'stream.error',
              code: 'STREAM_AUTH_EXPIRED',
              message: 'Session expired. Please log in again.',
              timestamp: Date.now(),
            });
            return;
          }
          if (res.status === 429) {
            const retryAfterHeader = res.headers.get('retry-after');
            const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : 60_000;
            reportRateLimit(Number.isFinite(retryAfterMs) && retryAfterMs > 0 ? retryAfterMs : 60_000);
            this.onEvent({
              type: 'stream.error',
              code: 'STREAM_RATE_LIMITED',
              message: 'Too many requests. Please wait and try again.',
              timestamp: Date.now(),
            });
            return;
          }
          this.onEvent({
            type: 'stream.error',
            code: 'STREAM_CONNECT_ERROR',
            message: `Stream failed with status ${res.status}`,
            timestamp: Date.now(),
          });
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        // Bug fix (M14): SSE spec allows multiple `data:` lines per event — they should
        // be concatenated with `\n` to form the final payload. Previous parser treated
        // each line independently, breaking events whose JSON contained literal newlines
        // that the server split into multiple data: lines.
        // Bug fix (M15): we now process ONE event-block at a time (split on the SSE
        // record separator `\n\n`), which makes incomplete final blocks naturally stay
        // in the buffer instead of being silently truncated.
        // Bug fix (M16): all parse warnings carry the partial event text + last 80 chars
        // for grep-ability in browser dev tools.
        const processBlock = (block: string) => {
          let currentEvent = 'message';
          const dataLines: string[] = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event: ')) {
              currentEvent = line.slice(7).trim();
            } else if (line.startsWith('data: ')) {
              dataLines.push(line.slice(6));
            } else if (line.startsWith('event:')) {
              // tolerate variant spacing
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5));
            }
          }
          if (dataLines.length === 0) return;
          const raw = dataLines.join('\n');
          try {
            const data = JSON.parse(raw);
            this.handleSSEEvent(currentEvent, data);
          } catch (e) {
            console.warn('[StreamNormalizer] sse_parse_failed', {
              event: currentEvent,
              preview: raw.slice(0, 80),
              tail: raw.slice(-80),
              len: raw.length,
              err: e instanceof Error ? e.message : String(e),
            });
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          // Split on SSE record separator. Keep last (possibly incomplete) block in buffer.
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? '';
          for (const block of blocks) {
            if (block.trim()) processBlock(block);
          }
        }

        // Flush remaining buffer content — only if it looks like a complete event
        // (has at least one data: line). Otherwise drop and warn so silent truncation
        // doesn't corrupt downstream state.
        if (buffer.trim()) {
          if (/(^|\n)data:/.test(buffer)) {
            processBlock(buffer);
          } else {
            console.warn('[StreamNormalizer] discarding non-event buffer at stream end', {
              len: buffer.length,
              preview: buffer.slice(0, 80),
            });
          }
        }

        // Fallback: if stream ended without a 'done' SSE event, synthesize one
        // so the UI doesn't stay stuck in streaming state forever
        if (!this.doneEmitted && this.accumulated) {
          console.warn('[StreamNormalizer] Stream ended without done event, synthesizing stream.done from accumulated text');
          this.onEvent({
            type: 'stream.done',
            fullText: this.accumulated,
            timestamp: Date.now(),
          });
          this.doneEmitted = true;
        }
      } catch (err: unknown) {
        const errName = (err as Error)?.name ?? '';
        const errMsg = (err as Error)?.message ?? 'Stream failed';
        if (errName === 'AbortError') {
          // User-initiated barge-in — save partial text as a completed message
          if (!this.doneEmitted && this.accumulated) {
            this.doneEmitted = true;
            this.onEvent({
              type: 'stream.done',
              fullText: this.accumulated,
              timestamp: Date.now(),
            });
          }
        } else {
          // Bug fix (M17): distinguish network vs unexpected error. Previously every
          // error said "Stream failed", making debugging hard and leaving the UI unable
          // to show appropriate messaging.
          const isNetworkError =
            errName === 'TypeError' /* fetch network failure */ ||
            /failed to fetch|networkerror|load failed/i.test(errMsg);
          this.onEvent({
            type: 'stream.error',
            code: isNetworkError ? 'STREAM_NETWORK_ERROR' : 'STREAM_ERROR',
            message: isNetworkError
              ? 'Network error — check your connection and try again.'
              : errMsg,
            timestamp: Date.now(),
          });
        }
      }
    })();

    return controller;
  }

  /** Abort the current stream (barge-in) */
  abort(): void {
    this.abortController?.abort();
    this.abortController = null;
  }

  // ─── SSE Event Handlers ──────────────────────────────────────────────

  private handleSSEEvent(eventType: string, data: Record<string, unknown>): void {
    const now = Date.now();

    switch (eventType) {
      case 'session':
        if (typeof data.conversation_id === 'string') {
          this.onEvent({ type: 'stream.session', conversation_id: data.conversation_id, timestamp: now });
        }
        break;

      case 'emotion':
        if (typeof data.emotion === 'string') {
          this.onEvent({ type: 'stream.emotion', emotion: data.emotion, timestamp: now });
        }
        break;

      case 'chunk':
        if (typeof data.text === 'string') {
          this.accumulated += data.text;
          this.onEvent({
            type: 'stream.text',
            text: data.text,
            accumulated: this.accumulated,
            timestamp: now,
          });
        }
        break;

      case 'done': {
        // Guard: only process the first 'done' event — backend may emit duplicates
        // when AI provider sends done chunk without usage stats (lastUsage stays falsy,
        // triggering fallback done after the stream loop)
        if (this.doneEmitted) {
          console.warn('[StreamNormalizer] Ignoring duplicate done event');
          break;
        }
        this.doneEmitted = true;
        // Server may provide display_text (extracted response_text from JSON output)
        // Use it to replace raw JSON with clean human-readable text
        // Safety: strip any <think> blocks that leaked through the stream
        let finalText = this.accumulated
          .replace(/<think>[\s\S]*?<\/think>/g, '')
          .replace(/<think>[\s\S]*$/g, '') // Unclosed think block
          .trim() || this.accumulated;
        let cardData = data.card_data as Record<string, unknown> | null | undefined;
        let suggestedActions = data.suggested_actions as StreamDoneEvent['suggested_actions'];

        if (typeof data.display_text === 'string' && data.display_text) {
          finalText = data.display_text;
        } else {
          // Client-side fallback: try to parse accumulated text as JSON
          const trimmed = this.accumulated.trim();
          if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
            try {
              const parsed = JSON.parse(trimmed);
              if (typeof parsed.response_text === 'string') {
                finalText = parsed.response_text;
              }
              if (!cardData && parsed.card_data && typeof parsed.card_data === 'object' && parsed.card_data.card_type) {
                cardData = parsed.card_data;
              }
              if (!suggestedActions && Array.isArray(parsed.suggested_actions) && parsed.suggested_actions.length > 0) {
                suggestedActions = parsed.suggested_actions;
              }
            } catch {
              // Not JSON — use accumulated text as-is
            }
          }
        }

        this.onEvent({
          type: 'stream.done',
          fullText: finalText,
          usage: data.usage as StreamDoneEvent['usage'],
          card_data: cardData,
          conversation_id: data.conversation_id as string | undefined,
          session_state: data.session_state as Record<string, unknown> | null | undefined,
          suggested_actions: suggestedActions,
          timestamp: now,
        });
        break;
      }

      case 'error':
        this.onEvent({
          type: 'stream.error',
          code: (data.error_code as string) ?? 'STREAM_ERROR',
          message: (data.message as string) ?? 'Unknown stream error',
          timestamp: now,
        });
        break;

      // ── HSM v2 new event types ──

      case 'state':
        this.onEvent({
          type: 'state.update',
          core_state: data.core_state as string | undefined,
          active_flow: data.active_flow as string | null | undefined,
          active_page: data.active_page as string | null | undefined,
          turn_id: data.turn_id as number | undefined,
          timestamp: now,
        });
        break;

      case 'tool_start':
        this.onEvent({
          type: 'tool.status',
          tool_name: (data.tool_name as string) ?? 'unknown',
          request_id: (data.request_id as string) ?? '',
          status: 'start',
          timestamp: now,
        });
        break;

      case 'tool_done':
        this.onEvent({
          type: 'tool.status',
          tool_name: (data.tool_name as string) ?? 'unknown',
          request_id: (data.request_id as string) ?? '',
          status: data.success ? 'done' : 'error',
          timestamp: now,
        });
        break;

      // S1-2: Structured card event from HSM pipeline
      case 'card':
        this.onEvent({
          type: 'stream.card',
          card_type: (data.card_type as string) ?? 'unknown',
          title: data.title as string | null | undefined,
          subtitle: data.subtitle as string | null | undefined,
          data: (data.data as Record<string, unknown>) ?? {},
          suggested_actions: data.suggested_actions as StreamCardEvent['suggested_actions'],
          timestamp: now,
        });
        break;

      // v0.13 P5: Legacy incremental card rendering events (backward compat)
      case 'card_partial':
        // Forward as stream.card with partial flag
        this.onEvent({
          type: 'stream.card',
          card_type: ((data.card_data as Record<string, unknown>)?.card_type as string) ?? 'unknown',
          data: (data.card_data as Record<string, unknown>) ?? {},
          timestamp: now,
        });
        break;

      case 'card_done': {
        const cd = (data.card_data as Record<string, unknown>) ?? {};
        this.onEvent({
          type: 'stream.card',
          card_type: (cd.card_type as string) ?? 'unknown',
          title: (cd.title as string | null) ?? null,
          subtitle: (cd.subtitle as string | null) ?? null,
          data: (cd.data as Record<string, unknown>) ?? cd,
          suggested_actions: cd.suggested_actions as StreamCardEvent['suggested_actions'],
          timestamp: now,
        });
        break;
      }

      // P02-S8-T09: Multi-card SSE protocol events
      case 'card_directive':
        this.onEvent({
          type: 'stream.card_directive',
          directive: (data.directive as 'append' | 'replace') ?? 'append',
          slot: (data.slot as number) ?? 0,
          card_type: (data.card_type as string) ?? 'unknown',
          data: (data.data as Record<string, unknown>) ?? {},
          timestamp: now,
        });
        break;

      case 'cards_complete':
        this.onEvent({
          type: 'stream.cards_complete',
          total: (data.total as number) ?? 0,
          timestamp: now,
        });
        break;

      case 'card_patch':
        this.onEvent({
          type: 'stream.card_patch',
          slot: (data.slot as number) ?? 0,
          patch: (data.patch as Record<string, unknown>) ?? {},
          timestamp: now,
        });
        break;

      // ── Two-phase card events (FF_TWO_PHASE_CARDS) ──

      case 'card_shell':
        if (typeof data.card_id === 'string' && typeof data.card_type === 'string') {
          this.onEvent({
            type: 'stream.card_shell',
            card_id: data.card_id,
            card_type: data.card_type,
            title: (data.title as string) ?? '',
            subtitle: (data.subtitle as string | null) ?? null,
            status: 'shell',
            shell_data: (data.shell_data as Record<string, unknown>) ?? {},
            expected_fields: (data.expected_fields as string[]) ?? [],
            timestamp: now,
          });
        }
        break;

      case 'card_data':
        if (typeof data.card_id === 'string') {
          this.onEvent({
            type: 'stream.card_data',
            card_id: data.card_id,
            data: (data.data as Record<string, unknown>) ?? {},
            data_source: (data.data_source as string) ?? 'unknown',
            status: 'ready',
            title: (data.title as string | undefined),
            subtitle: (data.subtitle as string | undefined),
            timestamp: now,
          });
        }
        break;

      case 'card_update':
        if (typeof data.card_type === 'string') {
          this.onEvent({
            type: 'stream.card_update',
            card_type: data.card_type,
            data: (data.data as Record<string, unknown>) ?? {},
            timestamp: now,
          });
        }
        break;

      // ── Card Pipeline V2: Composite card events (FEAT-15) ──

      case 'composite_shell':
        if (typeof data.card_id === 'string') {
          this.onEvent({
            type: 'stream.composite_shell',
            card_id: data.card_id,
            card_type: (data.card_type as string) ?? 'composite',
            title: data.title as string | undefined,
            layout: (data.layout as string) ?? 'dashboard',
            slots: (data.slots as StreamCompositeShellEvent['slots']) ?? [],
            timestamp: now,
          });
        }
        break;

      case 'slot_loading':
        if (typeof data.card_id === 'string' && typeof data.slot_id === 'string') {
          this.onEvent({
            type: 'stream.slot_loading',
            card_id: data.card_id,
            slot_id: data.slot_id,
            timestamp: now,
          });
        }
        break;

      case 'slot_partial':
        if (typeof data.card_id === 'string' && typeof data.slot_id === 'string') {
          this.onEvent({
            type: 'stream.slot_partial',
            card_id: data.card_id,
            slot_id: data.slot_id,
            data: (data.data as Record<string, unknown>) ?? {},
            progress: data.progress as number | undefined,
            timestamp: now,
          });
        }
        break;

      case 'slot_ready':
        if (typeof data.card_id === 'string' && typeof data.slot_id === 'string') {
          this.onEvent({
            type: 'stream.slot_ready',
            card_id: data.card_id,
            slot_id: data.slot_id,
            data: (data.data as Record<string, unknown>) ?? {},
            timestamp: now,
          });
        }
        break;

      case 'card_error':
        if (typeof data.card_id === 'string') {
          this.onEvent({
            type: 'stream.card_error',
            card_id: data.card_id,
            error: (data.error as string) ?? 'Unknown error',
            recoverable: (data.recoverable as boolean) ?? false,
            timestamp: now,
          });
        }
        break;

      default:
        // Unknown event type — gracefully ignored (forward compatibility)
        break;
    }
  }
}
