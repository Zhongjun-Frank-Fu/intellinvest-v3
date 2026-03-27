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
    alternatives: ['portfolio_summary'],
    required_fields: [],
    optional_fields: ['total_value', 'daily_change', 'holdings', 'allocation'],
    allow_no_card: false,
  },
  'comparison': {
    primary: 'stock_analysis',
    alternatives: ['comparison_table'],
    required_fields: [],
    optional_fields: ['symbols', 'metrics'],
    allow_no_card: false,
  },
  'dividend-analysis': {
    primary: 'stock_analysis',
    required_fields: ['symbol'],
    optional_fields: ['dividend_yield', 'payout_ratio', 'ex_date'],
    allow_no_card: true,
  },
  'etf-analysis': {
    primary: 'stock_analysis',
    required_fields: ['symbol'],
    optional_fields: ['expense_ratio', 'holdings_count', 'aum'],
    allow_no_card: true,
  },
  'allocation-review': {
    primary: 'portfolio_review',
    required_fields: [],
    optional_fields: ['allocation', 'drift'],
    allow_no_card: false,
  },
  'backtest': {
    primary: 'stock_analysis',
    required_fields: [],
    optional_fields: ['return_pct', 'max_drawdown', 'sharpe'],
    allow_no_card: true,
  },
  'macro-overview': {
    primary: 'market_analysis',
    required_fields: [],
    optional_fields: ['gdp', 'cpi', 'fed_rate', 'unemployment'],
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
    required_fields: [],
    optional_fields: ['risk_tolerance', 'investment_horizon', 'target_amount', 'sectors'],
    allow_no_card: false,
  },
  'strategy-refine': {
    primary: 'strategy_refine',
    required_fields: [],
    optional_fields: ['strategy_id', 'adjustments'],
    allow_no_card: false,
  },
  'goal-setting': {
    primary: 'goal_setup_form',
    required_fields: [],
    optional_fields: ['goal_title', 'target_amount', 'target_date', 'risk_tolerance'],
    allow_no_card: false,
  },
  'goal-progress': {
    primary: 'goal_progress',
    required_fields: [],
    optional_fields: ['progress_pct', 'on_track', 'projected_date'],
    allow_no_card: false,
  },
  'goal-edit': {
    primary: 'goal_setup_form',
    required_fields: [],
    allow_no_card: false,
  },
  'generate-tasks': {
    primary: 'task_plan',
    required_fields: [],
    optional_fields: ['tasks', 'priority'],
    allow_no_card: false,
  },
  'today-tasks': {
    primary: 'task_plan',
    alternatives: ['task_today'],
    required_fields: [],
    optional_fields: ['tasks', 'completed', 'pending'],
    allow_no_card: true,
  },
  'generate-report': {
    primary: 'performance_report',
    alternatives: ['report_setup_form'],
    required_fields: [],
    optional_fields: ['report_type', 'period', 'metrics'],
    allow_no_card: false,
  },
  'report-list': {
    primary: 'performance_report',
    required_fields: [],
    allow_no_card: true,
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
    primary: 'stock_analysis',
    required_fields: [],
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
