/**
 * SessionService — Thin wrapper around processStreamMessage().
 *
 * P02-S6-T03: Decouples chat route handler from the streaming-hsm-bridge,
 * enabling SessionService to be injected via the DI container.
 *
 * Uses a shim request object (no Fastify dependency at the interface level).
 */

import type { Container } from '../../container.js';
import {
  processStreamMessage,
  type BridgeResult,
  type SSEWriter,
  persistStreamState,
} from '../../modules/chat/streaming-hsm-bridge.js';
/** Minimal StreamBus interface for fire-and-forget publishing */
interface StreamPublisher {
  publish(topic: string, key: string, value: unknown): Promise<void>;
}

// ─── Shim Request ─────────────────────────────────────────────────────────────

/** Minimal request interface — decouples from FastifyRequest */
interface ShimRequest {
  user: { sub: string };
  traceId: string;
  log: {
    info: (obj: Record<string, unknown>, msg?: string) => void;
    warn: (obj: Record<string, unknown>, msg?: string) => void;
    error: (obj: Record<string, unknown>, msg?: string) => void;
  };
}

// ─── Session Service ──────────────────────────────────────────────────────────

export interface SessionServiceConfig {
  container: Container;
  streamBus?: StreamPublisher;
}

export interface ProcessMessageInput {
  message: string;
  conversationId: string;
  userId: string;
  traceId: string;
  formData?: Record<string, unknown>;
}

export interface SessionResult {
  bridgeResult: BridgeResult;
  conversationId: string;
}

export class SessionService {
  private readonly container: Container;
  private readonly streamBus: StreamPublisher | null;

  constructor(config: SessionServiceConfig) {
    this.container = config.container;
    this.streamBus = config.streamBus ?? null;
  }

  /**
   * Process a user message through the HSM pipeline.
   *
   * Returns a BridgeResult that tells the caller whether AI streaming is needed
   * or if the HSM handled the response directly.
   */
  async processMessage(input: ProcessMessageInput): Promise<SessionResult> {
    const shimRequest = this.createShimRequest(input.userId, input.traceId);

    // Bug fix (HIGH-5): the previous `as any` cast hid the fact that ShimRequest is only
    // duck-type compatible with FastifyRequest. The bridge accepts a structurally-typed
    // request via the dedicated `BridgeRequestLike` shape — see processStreamMessage signature.
    // We use a single `unknown` hop instead of `any` to preserve TS catching unrelated misuse
    // elsewhere while admitting the intentional structural-typing here.
    const bridgeResult = await processStreamMessage(
      input.message,
      input.conversationId,
      this.container,
      shimRequest as unknown as Parameters<typeof processStreamMessage>[3],
      input.formData,
    );

    // Fire-and-forget: emit semantic event to streaming bus
    // Bug fix (M36): silently swallowed StreamBus failures meant Kafka/Redis outages were
    // invisible — downstream listeners (analytics, alerts) silently missed events.
    // Now we log so ops can detect prolonged streamBus failures.
    if (this.streamBus && bridgeResult.detected_intent) {
      this.emitSemanticEvent(input, bridgeResult).catch((err) => {
        console.warn('[session-service] streamBus.emitSemanticEvent failed', {
          userId: input.userId,
          traceId: input.traceId,
          err: err instanceof Error ? err.message : String(err),
        });
      });
    }

    // Fire-and-forget: emit state change to streaming bus
    if (this.streamBus) {
      this.emitStateChange(input, bridgeResult).catch((err) => {
        console.warn('[session-service] streamBus.emitStateChange failed', {
          userId: input.userId,
          traceId: input.traceId,
          err: err instanceof Error ? err.message : String(err),
        });
      });
    }

    return {
      bridgeResult,
      conversationId: input.conversationId,
    };
  }

  /**
   * Persist the session state after streaming completes.
   */
  async persistState(
    conversationId: string,
    bridgeResult: BridgeResult,
    userId: string,
    traceId: string,
  ): Promise<void> {
    const shimRequest = this.createShimRequest(userId, traceId);
    await persistStreamState(
      conversationId,
      bridgeResult.state,
      this.container,
      shimRequest as unknown as Parameters<typeof persistStreamState>[3],
    );
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────

  private createShimRequest(userId: string, traceId: string): ShimRequest {
    // Bug fix (HIGH-6): the previous no-op logger silently discarded EVERY warning and
    // error inside the bridge. Production debugging was effectively blind for any flow
    // routed through SessionService. Wire the bridge's logs into console with traceId
    // context so they show up in Fly.io logs.
    const tag = `[bridge:${traceId.slice(0, 8)}]`;
    return {
      user: { sub: userId },
      traceId,
      log: {
        info: (obj: Record<string, unknown>, msg?: string) => {
          console.info(tag, msg ?? '', { userId, traceId, ...obj });
        },
        warn: (obj: Record<string, unknown>, msg?: string) => {
          console.warn(tag, msg ?? '', { userId, traceId, ...obj });
        },
        error: (obj: Record<string, unknown>, msg?: string) => {
          console.error(tag, msg ?? '', { userId, traceId, ...obj });
        },
      },
    };
  }

  private async emitSemanticEvent(
    input: ProcessMessageInput,
    result: BridgeResult,
  ): Promise<void> {
    if (!this.streamBus) return;

    await this.streamBus.publish('chat.semantic', input.userId, {
      event_type: 'IntentDetected',
      payload: { intent: result.detected_intent },
      confidence: 1.0,
      source: 'rule',
      active_flow: result.state.active_flow,
      turn_id: result.state.turn_id,
      trace_id: input.traceId,
      user_id: input.userId,
      conversation_id: input.conversationId,
    });
  }

  private async emitStateChange(
    input: ProcessMessageInput,
    result: BridgeResult,
  ): Promise<void> {
    if (!this.streamBus) return;

    await this.streamBus.publish('chat.state-changes', input.userId, {
      to_state: result.state.core_state,
      active_flow: result.state.active_flow,
      active_page: result.state.active_page,
      turn_id: result.state.turn_id,
      handled: result.handled,
      needs_ai_stream: result.needs_ai_stream,
      trace_id: input.traceId,
      user_id: input.userId,
      conversation_id: input.conversationId,
    });
  }
}
