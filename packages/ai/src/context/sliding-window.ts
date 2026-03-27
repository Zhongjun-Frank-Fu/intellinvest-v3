/**
 * Sliding Window + Summary Compression — StreamingLLM for infinite conversations.
 *
 * When conversation history exceeds 70% of context window:
 *   1. Keep the most recent N messages (anchor)
 *   2. Compress older messages into a single summary
 *   3. Prepend summary as system context
 *
 * Uses gpt-4o-mini for compression (~200 tokens, negligible cost).
 */
import { estimateTokens } from '../budget/estimator.js';
import type { AIOrchestrator } from '../orchestrator.js';

export interface ConversationMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface CompressionConfig {
  /** Maximum tokens for conversation history (default: 70% of model context) */
  maxHistoryTokens: number;
  /** Number of recent messages to always keep (anchor window) */
  anchorCount: number;
  /** Threshold ratio to trigger compression (default: 0.7) */
  compressionThreshold: number;
}

const DEFAULT_CONFIG: CompressionConfig = {
  maxHistoryTokens: 90_000,  // 70% of 128K context window
  anchorCount: 6,
  compressionThreshold: 0.7,
};

/**
 * Compress conversation history if it exceeds the token budget.
 *
 * Returns the compressed history that fits within maxHistoryTokens.
 * If no compression needed, returns the original messages unchanged.
 */
export async function compressHistory(
  messages: ConversationMessage[],
  orchestrator: AIOrchestrator,
  config: Partial<CompressionConfig> = {},
): Promise<ConversationMessage[]> {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  // Estimate current token usage
  const totalTokens = estimateTokens(messages.map(m => m.content).join('\n'));

  // No compression needed
  if (totalTokens <= cfg.maxHistoryTokens * cfg.compressionThreshold) {
    return messages;
  }

  // Not enough messages to compress
  if (messages.length <= cfg.anchorCount + 1) {
    return messages;
  }

  // Split: older messages (to compress) + recent anchor
  const anchor = messages.slice(-cfg.anchorCount);
  const toCompress = messages.slice(0, -cfg.anchorCount);

  // Format messages for compression
  const conversationText = toCompress
    .map(m => `[${m.role}]: ${m.content}`)
    .join('\n\n');

  try {
    const result = await orchestrator.execute({
      use_case: 'chat.compress_history',
      input: { conversation: conversationText },
      user_id: 'system',
      trace_id: `compress-${Date.now()}`,
    });

    const summary = String((result.output as { summary?: string }).summary ?? '');

    if (!summary.trim()) {
      // Compression failed — truncate instead
      return truncateHistory(messages, cfg);
    }

    return [
      {
        role: 'system',
        content: `[Previous conversation summary — ${toCompress.length} messages compressed]\n${summary}`,
      },
      ...anchor,
    ];
  } catch {
    // AI compression failed — fall back to simple truncation
    return truncateHistory(messages, cfg);
  }
}

/**
 * Simple truncation fallback: keep only the most recent messages that fit.
 */
function truncateHistory(
  messages: ConversationMessage[],
  config: CompressionConfig,
): ConversationMessage[] {
  let totalTokens = 0;
  const result: ConversationMessage[] = [];

  // Walk backwards, keeping messages until budget is hit
  for (let i = messages.length - 1; i >= 0; i--) {
    const msgTokens = estimateTokens(messages[i]!.content);
    if (totalTokens + msgTokens > config.maxHistoryTokens * config.compressionThreshold) {
      break;
    }
    totalTokens += msgTokens;
    result.unshift(messages[i]!);
  }

  return result;
}

/**
 * Check if compression is needed without actually compressing.
 */
export function needsCompression(
  messages: ConversationMessage[],
  config: Partial<CompressionConfig> = {},
): boolean {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const totalTokens = estimateTokens(messages.map(m => m.content).join('\n'));
  return totalTokens > cfg.maxHistoryTokens * cfg.compressionThreshold;
}
