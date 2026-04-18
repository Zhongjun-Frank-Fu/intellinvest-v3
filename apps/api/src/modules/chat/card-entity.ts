/**
 * Card Entity — Server-side card identity and two-phase shell construction.
 *
 * Cards are independent entities with server-generated IDs. The two-phase
 * protocol emits a `card_shell` (type + skeleton) before AI streaming,
 * then fills it with `card_data` after AI completes + CFC Phase 2.
 *
 * Gated behind FF_TWO_PHASE_CARDS feature flag.
 */

import { createId } from '@intellinvest/domain';
import { findExpectationByCardType, type CollectedCardFields } from './hsm/card-field-collector.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export type CardStatus = 'shell' | 'loading' | 'ready' | 'error';

export interface CardShell {
  card_id: string;
  card_type: string;
  title: string;
  subtitle?: string;
  status: CardStatus;
  /** CFC phase 1 fields (confidence ≥ 0.65) + null placeholders for unfilled required_fields */
  shell_data: Record<string, unknown>;
  /** Expected fields from CardExpectation (required + optional) */
  expected_fields: string[];
}

// Re-export composite types from pipeline (single source of truth)
export type { CompositeCardShell, SlotPlaceholder } from './pipeline/card-event.js';

// ─── Default Titles by Card Type ─────────────────────────────────────────────

const DEFAULT_CARD_TITLES: Record<string, string> = {
  stock_analysis: 'Stock Analysis',
  market_analysis: 'Market Overview',
  risk_analysis: 'Risk Analysis',
  portfolio_review: 'Portfolio Review',
  comparison_table: 'Stock Comparison',
  earnings_analysis: 'Earnings Analysis',
  momentum_scan: 'Momentum Scan',
  sector_analysis: 'Sector Analysis',
  news_impact: 'News Impact',
  rebalance_analysis: 'Rebalance Analysis',
  compliance_check: 'Compliance Check',
  strategy_setup_form: 'Strategy Setup',
  goal_setup_form: 'Goal Setup',
  task_create_form: 'Create Task',
  task_plan: 'Task Plan',
  task_today: "Today's Tasks",
  goal_progress: 'Goal Progress',
  report_list: 'Reports',
  performance_report: 'Performance Report',
  strategy_report: 'Strategy Report',
  market_news: 'Market News',
  news_analysis: 'News Analysis',
  backtest_result: 'Backtest Results',
  macro_dashboard: 'Macro Dashboard',
  portfolio_optimize: 'Portfolio Optimization',
  goal_advice: 'Goal Advice',
};

// ─── Shell Construction ──────────────────────────────────────────────────────

/**
 * Build a card shell with server-generated ID for two-phase delivery.
 *
 * Shell includes:
 * - Server-generated card_id (cuid2)
 * - CFC Phase 1 extracted fields (from user text) with confidence ≥ 0.65
 * - `null` placeholders for unfilled required fields
 * - Expected field list from CardExpectation
 *
 * @param cardType  - Inferred card type (from CTIE)
 * @param cfcPhase1 - CFC Phase 1 results (from user text), may be undefined
 * @param enrichedContext - Enriched semantic context for title enrichment
 */
export function createCardShell(
  cardType: string,
  cfcPhase1: CollectedCardFields | undefined,
  enrichedContext?: {
    tickers: string[];
    sectors: string[];
  },
): CardShell {
  const cardId = createId();

  // Look up CardExpectation for field structure
  const expectation = findExpectationByCardType(cardType);
  const requiredFields = expectation?.required_fields ?? [];
  const optionalFields = expectation?.optional_fields ?? [];
  const expectedFields = [...requiredFields, ...optionalFields];

  // Build shell_data: CFC Phase 1 values + null placeholders
  const shellData: Record<string, unknown> = {};

  // Fill from CFC Phase 1 (confidence ≥ 0.65 only)
  if (cfcPhase1) {
    for (const [fieldName, field] of Object.entries(cfcPhase1.fields)) {
      if (field.confidence >= 0.65) {
        shellData[fieldName] = field.value;
      }
    }
  }

  // Set null for any expected fields not yet filled
  for (const field of expectedFields) {
    if (!(field in shellData)) {
      shellData[field] = null;
    }
  }

  // Build title: use CFC symbol/ticker if available, else default
  const title = buildShellTitle(cardType, cfcPhase1, enrichedContext);

  return {
    card_id: cardId,
    card_type: cardType,
    title,
    status: 'shell',
    shell_data: shellData,
    expected_fields: expectedFields,
  };
}

/**
 * Merge AI card_data with CFC Phase 2 results into final card data.
 *
 * Priority: AI JSON fields > CFC Phase 2 (high confidence) > CFC Phase 1 > Phase 2 (low confidence)
 */
export function mergeCardData(
  aiCardData: Record<string, unknown> | null,
  phase2Fields: CollectedCardFields,
): Record<string, unknown> {
  const merged: Record<string, unknown> = {};

  // Layer 1: CFC Phase 2 low-confidence fields (will be overwritten by higher priority)
  for (const [name, field] of Object.entries(phase2Fields.fields)) {
    if (field.confidence < 0.8) {
      merged[name] = field.value;
    }
  }

  // Layer 2: CFC Phase 1 fields are already included in phase2Fields (merged upstream)

  // Layer 3: CFC Phase 2 high-confidence fields
  for (const [name, field] of Object.entries(phase2Fields.fields)) {
    if (field.confidence >= 0.8) {
      merged[name] = field.value;
    }
  }

  // Layer 4 (highest priority): AI JSON card_data fields
  if (aiCardData) {
    const aiData = (aiCardData.data as Record<string, unknown>) ?? aiCardData;
    for (const [key, value] of Object.entries(aiData)) {
      if (value !== null && value !== undefined && key !== 'card_type' && key !== 'title' && key !== 'subtitle') {
        merged[key] = value;
      }
    }
  }

  return merged;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function buildShellTitle(
  cardType: string,
  cfcPhase1: CollectedCardFields | undefined,
  enrichedContext?: { tickers: string[]; sectors: string[] },
): string {
  const defaultTitle = DEFAULT_CARD_TITLES[cardType] ?? 'Card';

  // Try to enrich title with primary symbol
  const symbol = cfcPhase1?.fields['symbol']?.value as string | undefined
    ?? enrichedContext?.tickers[0];

  if (symbol) {
    switch (cardType) {
      case 'stock_analysis': return `${symbol} Analysis`;
      case 'earnings_analysis': return `${symbol} Earnings`;
      case 'market_news': return `${symbol} News`;
      case 'news_analysis': return `${symbol} News Analysis`;
      case 'backtest_result': return `${symbol} Backtest`;
      case 'chart_candlestick':
      case 'chart_ohlc':
      case 'chart_renko':
      case 'chart_heikin_ashi':
      case 'chart_footprint':
      case 'chart_kagi':
        return `${symbol} Chart`;
      default: break;
    }
  }

  // Try to enrich with sector
  const sector = cfcPhase1?.fields['sector']?.value as string | undefined
    ?? enrichedContext?.sectors[0];
  if (sector && cardType === 'sector_analysis') {
    return `Sector: ${sector}`;
  }

  // Comparison: join tickers
  const symbols = cfcPhase1?.fields['symbols']?.value as string[] | undefined;
  if (symbols && symbols.length > 1 && cardType === 'comparison_table') {
    return symbols.join(' vs ');
  }

  return defaultTitle;
}

// ─── Composite Shell Construction ───────────────────────────────────────────

/**
 * Build a composite card shell for multi-slot card rendering.
 * CompositeCardShell extends CardShell with layout + slots metadata.
 *
 * FEAT-15 · CP-01 (audit fix M-2: extends, not replaces)
 */
export function createCompositeCardShell(
  layout: import('@intellinvest/config').CompositeLayout,
  slots: import('./pipeline/card-event.js').SlotPlaceholder[],
  title: string,
  /** Optional: provide a pre-generated card_id (for orchestrator path that generates earlier). */
  cardId?: string,
): import('./pipeline/card-event.js').CompositeCardShell {
  return {
    card_id: cardId ?? createId(),
    card_type: 'composite',
    title,
    status: 'shell',
    shell_data: {},
    expected_fields: [],
    layout,
    slots,
  };
}

// findExpectationByCardType is imported from card-field-collector.ts (single source of truth)
