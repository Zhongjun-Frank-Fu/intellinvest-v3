/**
 * Output Planner — Selects the optimal response strategy based on conversation state.
 *
 * Sits between the TransitionEngine (which decides WHAT state to enter)
 * and the actual response generation (which produces the text/card).
 *
 * Response strategies:
 *   - ask       → Targeted question for a specific missing slot
 *   - clarify   → Disambiguate when input is ambiguous
 *   - confirm   → Show parameter summary, request yes/no
 *   - respond   → Full AI-generated or preset response
 *   - summarize → End-of-flow summary with actionable next steps
 *   - wait      → Tool/operation in progress indicator
 *   - escalate  → Hand off to human or suggest manual action
 *
 * Principle: "The output layer decides HOW to say it, not WHAT to do."
 */

import type { ResponseDirective } from './transition-engine.js';
import type { SessionState } from './types.js';
import { CoreState, type CoreStateType } from './core-states.js';

// ─── Response Plan ───────────────────────────────────────────────────────────

export interface ResponsePlan {
  /** Response strategy type */
  strategy: 'ask' | 'clarify' | 'confirm' | 'respond' | 'summarize' | 'wait' | 'escalate';
  /** Whether AI should be invoked for this response */
  use_ai: boolean;
  /** Contextual hint for response generation */
  prompt_hint: string;
  /** Suggested tone (derived from conversation state) */
  tone: 'neutral' | 'encouraging' | 'apologetic' | 'celebratory' | 'urgent';
  /** Maximum response length hint (tokens) */
  max_tokens_hint: number;
  /** Whether to include follow-up suggestions */
  include_follow_ups: boolean;
  /** Whether to include a card in the response */
  expect_card: boolean;
  /** Conversation history window size */
  history_window: number;
}

// ─── Slot Prompt Templates ───────────────────────────────────────────────────

/** @i18n Subject to Translation Dictionary */
const SLOT_PROMPTS: Record<string, { en: string; zh: string }> = {
  ticker: {
    en: 'Which stock or asset would you like to focus on? (e.g., AAPL, TSLA, SPY)',
    zh: '您想关注哪只股票或资产？（如 AAPL、TSLA、SPY）',
  },
  tickers: {
    en: 'Which stocks or assets are you interested in? You can mention multiple. (e.g., AAPL, NVDA, TSLA)',
    zh: '您对哪些股票或资产感兴趣？可以提到多个。（如 AAPL、NVDA、TSLA）',
  },
  sectors: {
    en: 'Which sectors interest you? (e.g., technology, healthcare, energy, crypto)',
    zh: '您对哪些板块感兴趣？（如科技、医疗、能源、加密货币）',
  },
  style_hints: {
    en: 'What is your preferred investment style? (e.g., growth, value, dividend, index/passive)',
    zh: '您偏好什么投资风格？（如成长型、价值型、红利型、指数被动型）',
  },
  risk_tolerance: {
    en: 'What is your risk tolerance? (Conservative / Moderate / Aggressive)',
    zh: '您的风险承受能力如何？（保守 / 稳健 / 激进）',
  },
  investment_horizon: {
    en: 'What is your investment timeline? (Short 1-3yr / Medium 3-7yr / Long 7yr+)',
    zh: '您的投资期限是？（短期 1-3年 / 中期 3-7年 / 长期 7年以上）',
  },
  goal_title: {
    en: 'What is your investment goal? (e.g., Retirement, House down payment, Emergency fund)',
    zh: '您的投资目标是什么？（如退休基金、买房首付、应急储蓄等）',
  },
  target_amount: {
    en: 'What is your target amount? (optional)',
    zh: '您的目标金额是多少？（可选）',
  },
  target_date: {
    en: 'When do you want to achieve this goal? (e.g., 2030, in 5 years)',
    zh: '您希望什么时候达成目标？（如 2030年，5年后）',
  },
  // Strategy collecting — specific guidance
  strategy_details: {
    en: 'To create your strategy, please share:\n• Investment amount\n• Risk tolerance (conservative/moderate/aggressive)\n• Time horizon (e.g., 5 years)\n• Any sector or stock preferences',
    zh: '为了制定策略，请提供以下信息：\n• 投资金额\n• 风险偏好（保守/稳健/激进）\n• 投资期限（如5年）\n• 偏好的行业或股票',
  },
  // Task collecting
  task_details: {
    en: 'What kind of tasks would you like to generate? Please share your investment goals or strategy context.',
    zh: '您希望生成什么类型的任务？请分享您的投资目标或策略背景。',
  },
  // Report collecting
  report_details: {
    en: 'What type of report would you like? (performance, risk analysis, portfolio summary, or custom)',
    zh: '您需要什么类型的报告？（绩效、风险分析、组合概要或自定义）',
  },
  // Generic fallback
  unknown: {
    en: 'Could you provide more details about what you\'d like me to help with?',
    zh: '能否提供更多细节，说明您希望我帮助您做什么？',
  },
  // Resume prompt
  resumed: {
    en: 'Welcome back! Let\'s continue where we left off.',
    zh: '欢迎回来！让我们继续之前的对话。',
  },
  // Retry prompt
  retry_or_modify: {
    en: 'Would you like to try again or modify your parameters?',
    zh: '您想重试还是修改参数？',
  },
};

// ─── Confirm Summary Formatter ───────────────────────────────────────────────

/** @i18n Subject to Translation Dictionary */
const PARAM_DISPLAY_NAMES: Record<string, { en: string; zh: string }> = {
  goal_title: { en: 'Goal', zh: '投资目标' },
  risk_tolerance: { en: 'Risk Tolerance', zh: '风险偏好' },
  investment_horizon: { en: 'Timeline', zh: '投资期限' },
  target_amount: { en: 'Target Amount', zh: '目标金额' },
  target_date: { en: 'Target Date', zh: '目标日期' },
  ticker: { en: 'Symbol', zh: '股票代码' },
  tickers: { en: 'Symbols', zh: '关注标的' },
  sectors: { en: 'Sectors', zh: '感兴趣板块' },
  style_hints: { en: 'Style', zh: '投资风格' },
  monthly_budget: { en: 'Monthly Budget', zh: '月度预算' },
};

// ─── Plan Generation ─────────────────────────────────────────────────────────

/**
 * Generate a ResponsePlan from a TransitionEngine directive + current state.
 *
 * This adds context-aware details that the transition engine doesn't know about
 * (prompt templates, tone, token hints, card expectations).
 */
export function planResponse(
  directive: ResponseDirective,
  state: SessionState,
): ResponsePlan {
  switch (directive.action) {
    case 'ask':
      return {
        strategy: 'ask',
        use_ai: false,
        prompt_hint: getSlotPrompt(directive.slot_name, directive.prompt_hint, state.active_flow ?? undefined),
        tone: state.error_stack.length > 0 ? 'apologetic' : 'encouraging',
        max_tokens_hint: 100,
        include_follow_ups: false,
        expect_card: false,
        history_window: 6,
      };

    case 'clarify':
      return {
        strategy: 'clarify',
        use_ai: false,
        prompt_hint: `您是想要 ${directive.ambiguity}？请选择或提供更多细节。\nDid you mean ${directive.ambiguity}? Please choose or provide more details.`,
        tone: 'neutral',
        max_tokens_hint: 150,
        include_follow_ups: false,
        expect_card: false,
        history_window: 6,
      };

    case 'confirm':
      return {
        strategy: 'confirm',
        use_ai: false,
        prompt_hint: formatConfirmSummary(directive.summary),
        tone: 'neutral',
        max_tokens_hint: 200,
        include_follow_ups: false,
        expect_card: true, // Show a summary card
        history_window: 0, // No history needed for confirmation
      };

    case 'respond':
      return {
        strategy: 'respond',
        use_ai: directive.use_ai,
        prompt_hint: '',
        tone: 'neutral',
        max_tokens_hint: directive.use_ai ? 800 : 200,
        include_follow_ups: true,
        expect_card: true,
        history_window: directive.use_ai ? 12 : 0,
      };

    case 'summarize':
      return {
        strategy: 'summarize',
        use_ai: false,
        prompt_hint: buildSummaryPrompt(state),
        tone: 'celebratory',
        max_tokens_hint: 300,
        include_follow_ups: true,
        expect_card: true,
        history_window: 0,
      };

    case 'wait':
      return {
        strategy: 'wait',
        use_ai: false,
        prompt_hint: getWaitMessage(directive.reason),
        tone: 'neutral',
        max_tokens_hint: 50,
        include_follow_ups: false,
        expect_card: false,
        history_window: 0,
      };

    case 'none':
    default:
      return {
        strategy: 'respond',
        use_ai: true,
        prompt_hint: '',
        tone: 'neutral',
        max_tokens_hint: 600,
        include_follow_ups: true,
        expect_card: false,
        history_window: 12,
      };
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

// Intent → specific collecting prompt mapping
const INTENT_COLLECTING_PROMPTS: Record<string, string> = {
  // Match both intent names and flow IDs
  'generate-strategy': 'strategy_details',
  'strategy-generation': 'strategy_details',
  'generate-tasks': 'task_details',
  'task-generation': 'task_details',
  'generate-report': 'report_details',
  'report-generation': 'report_details',
};

function getSlotPrompt(slotName: string, hint?: string, activeIntent?: string): string {
  if (hint) return hint;
  // Try slot-specific prompt first (but not the generic 'unknown')
  let prompts = slotName !== 'unknown' ? SLOT_PROMPTS[slotName] : undefined;
  // If no specific slot prompt, try intent-specific collecting prompt
  if (!prompts && activeIntent) {
    const intentSlot = INTENT_COLLECTING_PROMPTS[activeIntent];
    if (intentSlot) prompts = SLOT_PROMPTS[intentSlot];
  }
  prompts = prompts ?? SLOT_PROMPTS.unknown!;
  return `${prompts.zh}\n${prompts.en}`;
}

function formatConfirmSummary(summary: Record<string, unknown>): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(summary)) {
    if (key.startsWith('_')) continue; // Skip internal flags
    if (value === null || value === undefined) continue;
    const displayName = PARAM_DISPLAY_NAMES[key];
    const label = displayName ? `${displayName.zh} (${displayName.en})` : key;
    lines.push(`  ✓ ${label}: ${String(value)}`);
  }

  /** @i18n Subject to Translation Dictionary */
  return (
    '请确认以下信息 / Please confirm:\n\n' +
    lines.join('\n') +
    '\n\n是否正确？(Yes / No)'
  );
}

function buildSummaryPrompt(state: SessionState): string {
  const flowName = state.active_flow ?? 'operation';
  const paramCount = Object.keys(state.confirmed_params).length;

  /** @i18n Subject to Translation Dictionary */
  return `${flowName} 已完成。共处理了 ${paramCount} 个参数。`;
}

/** @i18n Subject to Translation Dictionary */
function getWaitMessage(reason: string): string {
  const WAIT_MESSAGES: Record<string, string> = {
    executing: '正在执行操作，请稍候... / Processing your request...',
    retrying: '正在重试，请稍候... / Retrying, please wait...',
    'retrying after timeout': '操作超时，正在重试... / Timed out, retrying...',
  };
  return WAIT_MESSAGES[reason] ?? `处理中... / Processing... (${reason})`;
}

// ─── Exports for testing ─────────────────────────────────────────────────────

export { SLOT_PROMPTS, PARAM_DISPLAY_NAMES };
