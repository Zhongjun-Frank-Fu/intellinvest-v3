import type { PromptSpec } from './types.js';

/**
 * Chat Compress PromptSpec — Summarizes older conversation history.
 *
 * Used by sliding-window.ts when conversation exceeds context budget.
 * Optimized for minimal token usage (gpt-4o-mini, max 300 tokens).
 */
export const chatCompressSpec: PromptSpec = {
  id: 'chat-compress',
  version: '1.0.0',
  use_case: 'chat.compress_history',
  system_prompt: `You are a conversation summarizer for an AI investment assistant.

Summarize the following conversation while preserving:
1. Key investment decisions and preferences (risk tolerance, goals, strategies)
2. Active goals and their progress
3. Pending actions or confirmations
4. Important financial data mentioned (tickers, amounts, dates)
5. User's emotional state or concerns

Be concise but comprehensive. Use bullet points. Do NOT include greetings or meta-discussion.`,

  user_template: '{{conversation}}',
  model: 'gpt-4o-mini',
  max_tokens: 300,
  temperature: 0,
};
