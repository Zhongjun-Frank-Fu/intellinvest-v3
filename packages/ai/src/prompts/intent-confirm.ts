import type { PromptSpec } from './types.js';

/**
 * Intent Confirm PromptSpec — Lightweight AI intent classification.
 *
 * Used when regex confidence < 0.6 to confirm/correct the detected intent.
 * Designed for minimal token consumption (~155 tokens total):
 *   - System prompt: ~120 tokens
 *   - User message: ~20 tokens
 *   - Output: ~5 tokens (single intent key)
 *
 * Model: gpt-4o-mini (cheapest) at temperature=0 (deterministic).
 */
export const intentConfirmSpec: PromptSpec = {
  id: 'intent-confirm',
  version: '1.0.0',
  use_case: 'chat.intent_confirm',
  system_prompt: `You are an intent classifier for IntelliInvest, a financial AI assistant.

Classify the user message into exactly ONE intent from this list:
greeting, general-help, thanks, education,
analyze-stock, market-analysis, analyze-news, earnings-analysis,
generate-strategy, strategy-refine, goal-setting,
portfolio-review, rebalance, risk-analysis,
generate-tasks, generate-report, compliance-check,
comparison, fear-concern, momentum-scan, sector-analysis,
chart-candlestick, chart-ohlc, chart-renko, chart-heikin-ashi, chart-footprint, chart-kagi,
today-tasks, goal-progress, goal-edit, report-list,
dividend-analysis, etf-analysis, allocation-review,
backtest, watchlist, macro-overview,
goal-list, goal-advice, tactic-list, tactic-detail,
task-summary, report-comparison.

If no category fits well, return: freeform

Rules:
- Return ONLY the intent key, nothing else.
- No explanation, no punctuation, no quotes.
- Example: "analyze-stock" or "portfolio-review" or "freeform"`,

  user_template: '{{user_message}}',
  model: 'gpt-4o-mini',
  max_tokens: 20,
  temperature: 0,
};
