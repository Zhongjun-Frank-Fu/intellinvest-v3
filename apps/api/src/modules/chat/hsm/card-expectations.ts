/**
 * Card Type Expectations — Intent → Expected Card Type(s) mapping.
 *
 * Provides a single source of truth for which card types should be produced
 * for each detected intent. Used by:
 *   1. AI prompt injection (expected_card_type hint)
 *   2. Post-validation of AI output (card_data.card_type must match)
 *   3. FallbackCardBuilder (skeleton card when AI output is invalid)
 *
 * Phase 1 of streaming × semantic × card integration hardening plan.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CardExpectation {
  /** Primary expected card type (most likely output) */
  primary: string;
  /** Alternative card types that are also acceptable */
  alternatives?: string[];
  /** Required fields in card_data.data for the primary type */
  required_fields: string[];
  /** Optional fields commonly present */
  optional_fields?: string[];
  /** Whether this intent can legitimately produce no card */
  allow_no_card: boolean;
  /**
   * Form field definitions for FormCage schema derivation (FEAT-15 audit fix H-3).
   * When present, LiveFormResolver uses these to build FormSchema instead of
   * hardcoded FormField arrays in handler files.
   */
  form_fields?: FormFieldDef[];
}

/** Form field definition — mirrors frontend FormField.tsx interface */
export interface FormFieldDef {
  key: string;
  label: string;
  label_zh?: string;
  type: 'text' | 'currency' | 'date' | 'select' | 'textarea' | 'number'
    | 'checkbox' | 'toggle' | 'slider' | 'multi_select' | 'tag_input';
  required?: boolean;
  options?: FormFieldOption[];
  min?: number;
  max?: number;
  hint?: string;
}

export interface FormFieldOption {
  label: string;
  value: string;
}

// ─── Intent → Card Expectation Map ──────────────────────────────────────────

export const INTENT_CARD_EXPECTATIONS: Record<string, CardExpectation> = {
  // ── Query intents (produce analysis cards) ──
  'analyze-stock': {
    primary: 'stock_analysis',
    required_fields: ['symbol'],
    optional_fields: ['price', 'change', 'change_pct', 'analysis_type', 'indicators', 'recommendation'],
    allow_no_card: false,
  },
  'market-analysis': {
    primary: 'market_analysis',
    required_fields: [],
    optional_fields: ['trend_bias', 'fear_greed', 'sector_performance', 'key_movers'],
    allow_no_card: false,
  },
  'analyze-news': {
    primary: 'news_impact',
    required_fields: [],
    optional_fields: ['headlines', 'sentiment', 'affected_sectors'],
    allow_no_card: false,
  },
  'market-news': {
    primary: 'market_news',
    alternatives: ['news_impact'],
    required_fields: [],
    optional_fields: ['symbol', 'articles'],
    allow_no_card: false,
  },
  'news-analysis': {
    primary: 'news_analysis',
    alternatives: ['news_impact'],
    required_fields: [],
    optional_fields: ['insights', 'overall_sentiment', 'sentiment_score', 'key_risks', 'opportunities'],
    allow_no_card: false,
  },
  'earnings-analysis': {
    primary: 'earnings_analysis',
    required_fields: ['symbol'],
    optional_fields: ['eps', 'revenue', 'guidance', 'surprise_pct'],
    allow_no_card: false,
  },
  'momentum-scan': {
    primary: 'momentum_scan',
    required_fields: [],
    optional_fields: ['top_gainers', 'top_losers', 'sector_momentum'],
    allow_no_card: false,
  },
  'sector-analysis': {
    primary: 'sector_analysis',
    required_fields: [],
    optional_fields: ['sector', 'performance', 'top_stocks', 'etf'],
    allow_no_card: false,
  },
  'risk-analysis': {
    primary: 'risk_analysis',
    required_fields: [],
    optional_fields: ['var_95', 'cvar_95', 'beta', 'sharpe', 'max_drawdown', 'volatility'],
    allow_no_card: false,
  },
  'portfolio-review': {
    primary: 'portfolio_review',
    alternatives: ['allocation_review'],
    required_fields: [],
    optional_fields: ['total_value', 'daily_change', 'holdings', 'allocation'],
    allow_no_card: false,
  },
  'comparison': {
    primary: 'comparison_table',
    alternatives: ['stock_analysis'],
    required_fields: [],
    optional_fields: ['symbols', 'metrics'],
    allow_no_card: false,
  },
  'dividend-analysis': {
    primary: 'dividend_analysis',
    required_fields: ['symbol'],
    optional_fields: ['dividend_yield', 'payout_ratio', 'growth_5y', 'ex_date', 'history'],
    allow_no_card: true,
  },
  'etf-analysis': {
    primary: 'etf_analysis',
    required_fields: ['symbol'],
    optional_fields: ['expense_ratio', 'holdings_count', 'aum', 'top_holdings', 'category', 'tracking_index'],
    allow_no_card: true,
  },
  'allocation-review': {
    primary: 'allocation_review',
    alternatives: ['portfolio_review'],
    required_fields: [],
    optional_fields: ['allocation', 'drift', 'current_weights', 'target_weights'],
    allow_no_card: false,
  },
  'backtest': {
    primary: 'backtest_result',
    alternatives: ['strategy_report'],
    required_fields: [],
    optional_fields: ['total_return', 'annual_return', 'max_drawdown', 'sharpe_ratio', 'win_rate', 'total_trades', 'initial_capital', 'final_capital', 'equity_curve', 'monthly_returns', 'drawdowns', 'trades', 'benchmark', 'benchmark_return', 'alpha', 'beta'],
    allow_no_card: false,
  },
  'macro-overview': {
    primary: 'macro_dashboard',
    required_fields: [],
    optional_fields: ['gdp', 'cpi', 'fed_rate', 'unemployment', 'yield_curve', 'sector_performance'],
    allow_no_card: true,
  },

  // ── Chart intents ──
  'chart-candlestick': {
    primary: 'chart_candlestick',
    required_fields: ['symbol'],
    optional_fields: ['period', 'interval', 'indicators'],
    allow_no_card: false,
  },
  'chart-ohlc': {
    primary: 'chart_ohlc',
    required_fields: ['symbol'],
    optional_fields: ['period', 'interval'],
    allow_no_card: false,
  },
  'chart-renko': {
    primary: 'chart_renko',
    required_fields: ['symbol'],
    optional_fields: ['brick_size'],
    allow_no_card: false,
  },
  'chart-heikin-ashi': {
    primary: 'chart_heikin_ashi',
    required_fields: ['symbol'],
    optional_fields: ['period'],
    allow_no_card: false,
  },
  'chart-footprint': {
    primary: 'chart_footprint',
    required_fields: ['symbol'],
    optional_fields: ['period'],
    allow_no_card: false,
  },
  'chart-kagi': {
    primary: 'chart_kagi',
    required_fields: ['symbol'],
    optional_fields: ['reversal_amount'],
    allow_no_card: false,
  },

  // ── Command intents (produce form/setup cards) ──
  'generate-strategy': {
    primary: 'strategy_setup_form',
    alternatives: ['strategy_report'],
    required_fields: ['goal_title', 'risk_tolerance', 'investment_horizon'],
    optional_fields: ['target_amount', 'initial_capital', 'sectors', 'notes'],
    allow_no_card: false,
    form_fields: [
      { key: 'goal_title', label: 'Investment Goal', label_zh: '投资目标', type: 'text', required: true, hint: 'What are you investing for?' },
      { key: 'risk_tolerance', label: 'Risk Tolerance', label_zh: '风险承受能力', type: 'select', required: true, options: [
        { label: 'Conservative', value: 'low' }, { label: 'Moderate', value: 'medium' }, { label: 'Aggressive', value: 'high' },
      ] },
      { key: 'investment_horizon', label: 'Time Horizon', label_zh: '投资期限', type: 'select', required: true, options: [
        { label: '< 1 year', value: 'short' }, { label: '1-5 years', value: 'medium' }, { label: '5+ years', value: 'long' },
      ] },
      { key: 'target_amount', label: 'Target Amount', label_zh: '目标金额', type: 'currency', required: false },
      { key: 'initial_capital', label: 'Initial Capital', label_zh: '初始资金', type: 'currency', required: false },
      { key: 'sectors', label: 'Preferred Sectors', label_zh: '偏好板块', type: 'tag_input', required: false },
      { key: 'notes', label: 'Additional Notes', label_zh: '备注', type: 'textarea', required: false },
    ],
  },
  'strategy-refine': {
    primary: 'strategy_refine',
    required_fields: [],
    optional_fields: ['strategy_id', 'adjustments'],
    allow_no_card: false,
    form_fields: [
      { key: 'strategy_id', label: 'Strategy ID', label_zh: '策略ID', type: 'hidden', required: false },
      { key: 'risk_tolerance', label: 'Risk Tolerance', label_zh: '风险承受能力', type: 'select', required: false, options: [
        { label: 'Conservative', value: 'low' }, { label: 'Moderate', value: 'medium' }, { label: 'Aggressive', value: 'high' },
      ] },
      { key: 'adjustments', label: 'Adjustments', label_zh: '调整说明', type: 'textarea', required: false },
    ],
  },
  'goal-setting': {
    primary: 'goal_setup_form',
    required_fields: ['goal_title', 'target_amount', 'target_date'],
    optional_fields: ['risk_tolerance', 'description'],
    allow_no_card: false,
    form_fields: [
      { key: 'goal_title', label: 'Goal Title', label_zh: '目标名称', type: 'text', required: true },
      { key: 'target_amount', label: 'Target Amount', label_zh: '目标金额', type: 'currency', required: true },
      { key: 'target_date', label: 'Target Date', label_zh: '目标日期', type: 'date', required: true },
      { key: 'risk_tolerance', label: 'Risk Tolerance', label_zh: '风险承受能力', type: 'select', required: false, options: [
        { label: 'Conservative', value: 'low' }, { label: 'Moderate', value: 'medium' }, { label: 'Aggressive', value: 'high' },
      ] },
      { key: 'description', label: 'Description', label_zh: '描述', type: 'textarea', required: false },
    ],
  },
  'goal-list': {
    primary: 'goal_list',
    required_fields: [],
    optional_fields: ['goals', 'count', 'active_count'],
    allow_no_card: true,
  },
  'goal-advice': {
    primary: 'goal_advice',
    required_fields: [],
    optional_fields: ['goal_id', 'feasibility', 'suggestions', 'on_track', 'risk_factors'],
    allow_no_card: false,
  },
  'goal-progress': {
    primary: 'goal_progress',
    required_fields: [],
    optional_fields: ['progress_pct', 'on_track', 'projected_date'],
    allow_no_card: false,
  },
  'goal-edit': {
    primary: 'goal_edit_form',
    alternatives: ['goal_setup_form'],
    required_fields: [],
    allow_no_card: false,
    form_fields: [
      { key: 'goal_title', label: 'Goal Title', label_zh: '目标名称', type: 'text', required: false },
      { key: 'target_amount', label: 'Target Amount', label_zh: '目标金额', type: 'currency', required: false },
      { key: 'target_date', label: 'Target Date', label_zh: '目标日期', type: 'date', required: false },
      { key: 'risk_tolerance', label: 'Risk Tolerance', label_zh: '风险承受能力', type: 'select', required: false, options: [
        { label: 'Conservative', value: 'low' }, { label: 'Moderate', value: 'medium' }, { label: 'Aggressive', value: 'high' },
      ] },
      { key: 'description', label: 'Description', label_zh: '描述', type: 'textarea', required: false },
      { key: 'status', label: 'Status', label_zh: '状态', type: 'select', required: false, options: [
        { label: 'Active', value: 'active' }, { label: 'Completed', value: 'completed' },
        { label: 'Paused', value: 'paused' }, { label: 'Cancelled', value: 'cancelled' },
      ] },
    ],
  },
  'generate-tasks': {
    primary: 'task_plan',
    required_fields: [],
    optional_fields: ['tasks', 'priority'],
    allow_no_card: false,
  },
  'today-tasks': {
    primary: 'task_today',
    alternatives: ['task_plan'],
    required_fields: [],
    optional_fields: ['tasks', 'completed', 'pending'],
    allow_no_card: true,
  },
  'task-summary': {
    primary: 'task_summary',
    required_fields: [],
    optional_fields: ['total', 'completed', 'pending', 'completion_rate', 'period'],
    allow_no_card: true,
  },
  'tactic-list': {
    primary: 'tactic_list',
    required_fields: [],
    optional_fields: ['strategy_id', 'tactics', 'count'],
    allow_no_card: true,
  },
  'tactic-detail': {
    primary: 'tactic_detail',
    required_fields: [],
    optional_fields: ['tactic_id', 'steps', 'status', 'dependencies'],
    allow_no_card: false,
  },
  'generate-report': {
    primary: 'performance_report',
    alternatives: ['report_list'],
    required_fields: [],
    optional_fields: ['report_type', 'period', 'metrics'],
    allow_no_card: false,
  },
  'report-list': {
    primary: 'report_list',
    alternatives: ['performance_report'],
    required_fields: [],
    allow_no_card: true,
  },
  'report-comparison': {
    primary: 'report_comparison',
    required_fields: [],
    optional_fields: ['period_a', 'period_b', 'metrics_diff', 'highlights'],
    allow_no_card: false,
  },
  'rebalance': {
    primary: 'rebalance_analysis',
    required_fields: [],
    optional_fields: ['current_allocation', 'target_allocation', 'trades'],
    allow_no_card: false,
  },
  'compliance-check': {
    primary: 'compliance_check',
    required_fields: [],
    optional_fields: ['violations', 'warnings', 'passed'],
    allow_no_card: false,
  },
  'watchlist': {
    primary: 'watchlist_view',
    required_fields: [],
    optional_fields: ['symbols', 'quotes', 'alerts'],
    allow_no_card: true,
  },

  // ── Emotion / Meta intents (typically no card) ──
  'fear-concern': {
    primary: 'risk_analysis',
    required_fields: [],
    allow_no_card: true,
  },
  'greeting': {
    primary: '',
    required_fields: [],
    allow_no_card: true,
  },
  'general-help': {
    primary: '',
    required_fields: [],
    allow_no_card: true,
  },
  'thanks': {
    primary: '',
    required_fields: [],
    allow_no_card: true,
  },
  'education': {
    primary: '',
    required_fields: [],
    allow_no_card: true,
  },
};

// ─── Lookup Helpers ─────────────────────────────────────────────────────────

/**
 * Get card expectations for a given intent.
 * Returns null for unknown intents.
 */
export function getCardExpectation(intent: string | null): CardExpectation | null {
  if (!intent) return null;
  return INTENT_CARD_EXPECTATIONS[intent] ?? null;
}

/**
 * Check if a card_type is valid for the given intent.
 * Returns true if the card_type matches primary or any alternative,
 * or if the intent allows no card and card_type is null/undefined.
 *
 * CTIE upgrade: Also accepts `inferredAlternatives` from the card inference
 * engine as valid types (covers cases where entity/dialog signals override
 * the intent-based prediction).
 */
export function isValidCardType(
  intent: string | null,
  cardType: string | null | undefined,
  inferredAlternatives?: string[],
): boolean {
  const expectation = getCardExpectation(intent);
  if (!expectation) return true; // Unknown intent — can't validate

  // No card produced
  if (!cardType) {
    return expectation.allow_no_card;
  }

  // Check primary
  if (expectation.primary === cardType) return true;

  // Check alternatives from expectation config
  if (expectation.alternatives?.includes(cardType)) return true;

  // CTIE: Check alternatives from card inference engine
  if (inferredAlternatives?.includes(cardType)) return true;

  return false;
}

/**
 * Get expected card type string for AI prompt injection.
 * Returns the primary expected card type, or null for intents that don't need cards.
 */
export function getExpectedCardTypeHint(intent: string | null): string | null {
  const expectation = getCardExpectation(intent);
  if (!expectation || !expectation.primary) return null;

  const alternatives = expectation.alternatives ?? [];
  if (alternatives.length > 0) {
    return `${expectation.primary} (alternatives: ${alternatives.join(', ')})`;
  }
  return expectation.primary;
}

/**
 * Validate card_data against the expected schema for an intent.
 * Returns { valid, missing_fields } — missing_fields lists required fields that are absent.
 */
export function validateCardData(
  intent: string | null,
  cardData: Record<string, unknown> | null | undefined,
): { valid: boolean; missing_fields: string[] } {
  const expectation = getCardExpectation(intent);
  if (!expectation) return { valid: true, missing_fields: [] };

  if (!cardData) {
    return {
      valid: expectation.allow_no_card,
      missing_fields: expectation.allow_no_card ? [] : ['card_type'],
    };
  }

  // Check required fields in card_data.data or card_data itself
  const data = (cardData.data as Record<string, unknown>) ?? cardData;
  const missing: string[] = [];
  for (const field of expectation.required_fields) {
    if ((data[field] === undefined || data[field] === null) && (cardData[field] === undefined || cardData[field] === null)) {
      missing.push(field);
    }
  }

  return {
    valid: missing.length === 0,
    missing_fields: missing,
  };
}
