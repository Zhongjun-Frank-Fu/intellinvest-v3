/**
 * OrchestratorService — Wraps the AI streaming path from routes.ts.
 *
 * P02-S6-T04: Extracts the AI orchestration logic into a service layer.
 *
 * Two execution modes:
 *   - executeStream(): Synchronous streaming — SSE writer receives chunks in real-time
 *   - executeAsync(): (Future) Publishes to ai.tasks topic, returns taskId for polling
 */

import type { Container } from '../../container.js';
import type { BridgeResult, SSEWriter } from '../../modules/chat/streaming-hsm-bridge.js';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface StreamExecutionInput {
  /** User message */
  message: string;
  /** HSM bridge result from SessionService */
  bridgeResult: BridgeResult;
  /** Conversation ID */
  conversationId: string;
  /** User ID */
  userId: string;
  /** Trace ID */
  traceId: string;
  /** SSE writer function */
  sse: SSEWriter;
  /**
   * Optional client-disconnect probe. Called between AI chunks to short-circuit
   * the loop when the user closes the connection — without this, the AI provider
   * keeps generating tokens that nobody will ever read.
   * (Bug fix HIGH-4: previously `sse('chunk', ...)` failures were silently swallowed
   * and the for-await loop ran to completion.)
   */
  isClientConnected?: () => boolean;
}

export interface StreamExecutionOutput {
  /** Full accumulated text */
  fullText: string;
  /** Extracted card data (if any) */
  cards: Array<Record<string, unknown>>;
  /** Token usage */
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export interface AsyncExecutionInput {
  message: string;
  bridgeResult: BridgeResult;
  conversationId: string;
  userId: string;
  traceId: string;
}

export interface AsyncExecutionOutput {
  taskId: string;
}

// ─── Dialog Act Guidance (extracted from routes.ts) ───────────────────────────

const DIALOG_ACT_GUIDANCE: Record<string, string> = {
  question: '[DIALOG ACT] The user is asking a question. Provide a clear, informative answer.',
  command: '[DIALOG ACT] The user is giving a command. Execute the requested action and confirm.',
  comparison: '[DIALOG ACT] The user wants to compare items. Provide a structured comparison.',
  narrative: '[DIALOG ACT] The user is describing a situation. Acknowledge and provide relevant advice.',
  opinion: '[DIALOG ACT] The user is sharing an opinion. Validate their perspective and add context.',
};

// ─── Orchestrator Service ─────────────────────────────────────────────────────

export class OrchestratorService {
  constructor(private readonly container: Container) {}

  /**
   * Execute AI streaming — sends chunks to the SSE writer in real-time.
   *
   * This is the synchronous path: the caller provides an SSE writer,
   * and this method streams AI output directly to the client.
   */
  async executeStream(input: StreamExecutionInput): Promise<StreamExecutionOutput> {
    const { bridgeResult, sse, isClientConnected } = input;

    // Build semantic context string from bridge result
    const semanticContextStr = this.buildSemanticContext(bridgeResult);

    // Build AI input
    const aiInput: Record<string, string> = {
      user_message: input.message,
      user_context: JSON.stringify({ display_name: 'User' }) + semanticContextStr,
      conversation_history: '',
      current_date: new Date().toISOString().slice(0, 10),
    };

    if (bridgeResult.ai_context?.tone_modifier) {
      aiInput.tone_instruction = bridgeResult.ai_context.tone_modifier;
    }
    if (bridgeResult.enriched_context) {
      aiInput.enriched_context = JSON.stringify(bridgeResult.enriched_context);
    }
    if (bridgeResult.detected_language) {
      aiInput.detected_language = bridgeResult.detected_language;
    }
    if (bridgeResult.expected_card_type) {
      aiInput.expected_card_type = bridgeResult.expected_card_type;
    }

    // Bug fix (M33): the previous `.orchestrator!` non-null assertion would throw a
    // confusing TypeError ("Cannot read properties of undefined") if the container was
    // built without an orchestrator (no API keys). Surface a clear precondition error.
    if (!this.container.orchestrator) {
      throw new Error('OrchestratorService.executeStream called but container.orchestrator is not configured. Set ANTHROPIC_API_KEY or OPENAI_API_KEY.');
    }
    const chunks = this.container.orchestrator.stream({
      use_case: 'chat.respond',
      input: aiInput,
      user_id: input.userId,
      trace_id: input.traceId,
    });

    let fullText = '';
    let lastUsage: Record<string, number> | undefined;
    let insideThinkBlock = false;

    for await (const chunk of chunks) {
      // Bug fix (HIGH-4): short-circuit on client disconnect to stop draining the AI
      // provider (avoids wasted tokens / compute). Mirrors the same fix already applied
      // in routes.ts:927 for the legacy non-service path.
      if (isClientConnected && !isClientConnected()) {
        break;
      }
      if (chunk.type === 'text' && chunk.text) {
        fullText += chunk.text;

        // Filter <think> blocks
        let textToSend = chunk.text;
        if (insideThinkBlock) {
          const closeIdx = textToSend.indexOf('</think>');
          if (closeIdx !== -1) {
            textToSend = textToSend.slice(closeIdx + '</think>'.length);
            insideThinkBlock = false;
          } else {
            continue;
          }
        }

        const openIdx = textToSend.indexOf('<think>');
        if (openIdx !== -1) {
          const beforeThink = textToSend.slice(0, openIdx);
          const afterOpen = textToSend.slice(openIdx + '<think>'.length);
          const closeIdx = afterOpen.indexOf('</think>');
          if (closeIdx !== -1) {
            textToSend = beforeThink + afterOpen.slice(closeIdx + '</think>'.length);
          } else {
            textToSend = beforeThink;
            insideThinkBlock = true;
          }
        }

        if (textToSend) {
          sse('chunk', { text: textToSend });
        }
      }

      if (chunk.usage) {
        lastUsage = chunk.usage;
      }
    }

    const usage = {
      prompt_tokens: lastUsage?.prompt_tokens ?? 0,
      completion_tokens: lastUsage?.completion_tokens ?? 0,
      total_tokens: (lastUsage?.prompt_tokens ?? 0) + (lastUsage?.completion_tokens ?? 0),
    };

    return { fullText, cards: [], usage };
  }

  /**
   * Execute async — publishes to ai.tasks topic for background processing.
   * Returns a task ID for status polling.
   *
   * (Placeholder — full implementation in future sprint)
   */
  async executeAsync(_input: AsyncExecutionInput): Promise<AsyncExecutionOutput> {
    const taskId = crypto.randomUUID();
    // Future: publish to ai.tasks Kafka topic
    return { taskId };
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────

  private buildSemanticContext(result: BridgeResult): string {
    const parts: string[] = [];

    if (result.enriched_context) {
      const ec = result.enriched_context;
      const instructions: string[] = [];

      if (ec.tickers.length > 0) {
        instructions.push(`[DETECTED TICKERS] ${ec.tickers.join(', ')}`);
      }
      if (ec.sectors.length > 0) {
        instructions.push(`[DETECTED SECTORS] ${ec.sectors.join(', ')}`);
      }
      if (ec.risk_preference) {
        instructions.push(`[RISK PREFERENCE] ${ec.risk_preference}`);
      }
      if (ec.time_horizon) {
        instructions.push(`[TIME HORIZON] ${ec.time_horizon}`);
      }
      if (ec.dialog_act !== 'statement') {
        const guidance = DIALOG_ACT_GUIDANCE[ec.dialog_act];
        if (guidance) instructions.push(guidance);
      }

      if (instructions.length > 0) {
        parts.push('\n\n=== SEMANTIC ANALYSIS ===\n' + instructions.join('\n'));
      }
    }

    if (result.focus_context) parts.push(result.focus_context);
    if (result.summary_context) parts.push(result.summary_context);

    if (result.detected_language === 'zh') {
      parts.push('\n[LANGUAGE RULE] response_text 必须全部使用中文');
    }

    return parts.join('');
  }
}
