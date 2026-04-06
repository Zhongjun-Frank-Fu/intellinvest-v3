/**
 * CompositeInferrer — Detects multi-card (composite) patterns from enriched context.
 *
 * Acts as a pre-interceptor for CTIE: before inferCardType() produces a single
 * card_type, CompositeInferrer checks whether the query matches known composite
 * patterns (e.g., "compare AAPL vs MSFT with backtest" → comparison + backtest slots).
 *
 * If a composite pattern matches, returns a CompositeCardPlan.
 * If no pattern matches, returns null → fallback to CTIE single-card inference.
 *
 * All operations are rule-based (zero AI tokens).
 *
 * FEAT-15 · CP-14
 */

import type { CompositeLayout, MergeStrategy, ResolverType } from '@intellinvest/config';
import type { CompositeCardPlan, CardSlot, SlotPosition } from './card-plan.js';

// ─── Composite Rule Types ──────────────────────────────────────────────────

export interface CompositeInferRule {
  /** Unique rule identifier for logging */
  id: string;
  /** Test whether the context matches this composite pattern */
  match(ctx: CompositeInferContext): boolean;
  /** Build the composite plan */
  build(ctx: CompositeInferContext): CompositeCardPlan;
}

export interface CompositeInferContext {
  intent: string;
  intent_confidence: number;
  tickers: string[];
  sectors: string[];
  timeframe?: string;
  indicators: string[];
  has_backtest: boolean;
  has_risk_analysis: boolean;
  has_comparison: boolean;
  complexity_level: 'simple' | 'moderate' | 'complex' | 'multi_step';
  entity_count: number;
}

// ─── Built-in Rules ────────────────────────────────────────────────────────

/**
 * R-C1: Comparison + Chart
 * "Compare AAPL vs MSFT chart" → comparison_table (MK) + chart (CH)
 */
const RULE_COMPARISON_CHART: CompositeInferRule = {
  id: 'R-C1',
  match(ctx) {
    return ctx.has_comparison && ctx.tickers.length >= 2 && ctx.indicators.length > 0;
  },
  build(ctx) {
    return {
      kind: 'composite',
      layout: 'comparison',
      merge_strategy: 'parallel',
      slots: [
        slot('comparison', 'MK', 'comparison_table', { symbols: ctx.tickers }, { col: 0, row: 0, span: 2 }),
        slot('chart', 'CH', 'chart_candlestick', { symbols: ctx.tickers, indicators: ctx.indicators }, { col: 0, row: 1, span: 2 }),
      ],
    };
  },
};

/**
 * R-C2: Analysis + Backtest
 * "Backtest my SMA strategy on AAPL" → stock_analysis (MK) + backtest (AN, depends on MK)
 */
const RULE_ANALYSIS_BACKTEST: CompositeInferRule = {
  id: 'R-C2',
  match(ctx) {
    return ctx.has_backtest && ctx.tickers.length >= 1;
  },
  build(ctx) {
    return {
      kind: 'composite',
      layout: 'drill_down',
      merge_strategy: 'waterfall',
      slots: [
        slot('analysis', 'MK', 'stock_analysis', { symbols: ctx.tickers }, { col: 0, row: 0 }),
        slot('backtest', 'AN', 'backtest_result', { symbols: ctx.tickers }, { col: 0, row: 1 }, ['analysis']),
      ],
    };
  },
};

/**
 * R-C3: Chart + Risk Analysis
 * "Show AAPL chart with risk analysis" → chart (CH) + risk (AN)
 */
const RULE_CHART_RISK: CompositeInferRule = {
  id: 'R-C3',
  match(ctx) {
    return ctx.has_risk_analysis && ctx.intent.startsWith('chart-');
  },
  build(ctx) {
    return {
      kind: 'composite',
      layout: 'dashboard',
      merge_strategy: 'parallel',
      slots: [
        slot('chart', 'CH', 'chart_candlestick', { symbols: ctx.tickers, indicators: ctx.indicators }, { col: 0, row: 0 }),
        slot('risk', 'AN', 'risk_analysis', { symbols: ctx.tickers }, { col: 1, row: 0 }),
      ],
    };
  },
};

/**
 * R-C4: Multi-step dashboard
 * High complexity + multiple domains → dashboard layout
 */
const RULE_DASHBOARD: CompositeInferRule = {
  id: 'R-C4',
  match(ctx) {
    return ctx.complexity_level === 'multi_step' && ctx.entity_count >= 3;
  },
  build(ctx) {
    const slots: CardSlot[] = [];
    let row = 0;

    // Always include market data
    if (ctx.tickers.length > 0) {
      slots.push(slot('market', 'MK', ctx.tickers.length >= 2 ? 'comparison_table' : 'stock_analysis', { symbols: ctx.tickers }, { col: 0, row, span: 2 }));
      row++;
    }

    // Add chart if indicators present
    if (ctx.indicators.length > 0) {
      slots.push(slot('chart', 'CH', 'chart_candlestick', { symbols: ctx.tickers, indicators: ctx.indicators }, { col: 0, row }));
      row++;
    }

    // Add analytics if requested
    if (ctx.has_backtest || ctx.has_risk_analysis) {
      const cardType = ctx.has_backtest ? 'backtest_result' : 'risk_analysis';
      slots.push(slot('analytics', 'AN', cardType, { symbols: ctx.tickers }, { col: 0, row }));
    }

    // Ensure at least 2 slots for composite
    if (slots.length < 2) {
      return {
        kind: 'composite',
        layout: 'dashboard',
        merge_strategy: 'parallel',
        slots: [
          slot('market', 'MK', 'stock_analysis', { symbols: ctx.tickers.length > 0 ? ctx.tickers : ['SPY'] }, { col: 0, row: 0 }),
          slot('chart', 'CH', 'chart_candlestick', { symbols: ctx.tickers.length > 0 ? ctx.tickers : ['SPY'] }, { col: 0, row: 1 }),
        ],
      };
    }

    return {
      kind: 'composite',
      layout: 'dashboard',
      merge_strategy: 'parallel',
      slots,
    };
  },
};

/**
 * R-C5: Sequential pipeline (timeline)
 * "Step-by-step: analyze AAPL → assess risk → rebalance" or
 * strategy-build intents that chain user-data → analysis → risk
 */
const RULE_SEQUENTIAL_PIPELINE: CompositeInferRule = {
  id: 'R-C5',
  match(ctx) {
    return (
      ctx.complexity_level === 'multi_step' &&
      ctx.has_risk_analysis &&
      ctx.tickers.length >= 1 &&
      ctx.entity_count >= 2 &&
      ctx.entity_count < 5    // avoid huge dashboards — those hit R-C4
    );
  },
  build(ctx) {
    const slots: CardSlot[] = [];

    // Step 1 — market data
    slots.push(
      slot('market', 'MK', 'stock_analysis', { symbols: ctx.tickers }, { col: 0, row: 0 }),
    );

    // Step 2 — risk analysis (depends on market)
    slots.push(
      slot('risk', 'AN', 'risk_analysis', { symbols: ctx.tickers }, { col: 0, row: 1 }, ['market']),
    );

    // Step 3 — rebalance if backtest also requested
    if (ctx.has_backtest) {
      slots.push(
        slot('rebalance', 'AN', 'rebalance_analysis', { symbols: ctx.tickers }, { col: 0, row: 2 }, ['risk']),
      );
    }

    return {
      kind: 'composite',
      layout: 'timeline',
      merge_strategy: 'waterfall',
      slots,
    };
  },
};

// ─── Default rule set ──────────────────────────────────────────────────────

const DEFAULT_RULES: CompositeInferRule[] = [
  RULE_COMPARISON_CHART,
  RULE_ANALYSIS_BACKTEST,
  RULE_SEQUENTIAL_PIPELINE,   // R-C5 before R-C4 — more specific multi_step pattern
  RULE_CHART_RISK,
  RULE_DASHBOARD,
];

// ─── CompositeInferrer ─────────────────────────────────────────────────────

export class CompositeInferrer {
  private readonly rules: CompositeInferRule[];

  constructor(rules?: CompositeInferRule[]) {
    this.rules = rules ?? DEFAULT_RULES;
  }

  /**
   * Check if the context matches a composite pattern.
   * Returns CompositeCardPlan if matched, null otherwise.
   */
  infer(ctx: CompositeInferContext): CompositeCardPlan | null {
    for (const rule of this.rules) {
      if (rule.match(ctx)) {
        return rule.build(ctx);
      }
    }
    return null;
  }
}

// ─── Slot helper ───────────────────────────────────────────────────────────

function slot(
  id: string,
  resolver: ResolverType,
  card_type: string,
  params: Record<string, unknown>,
  position: SlotPosition,
  depends_on?: string[],
): CardSlot {
  return { slot_id: id, resolver, card_type, params, position, depends_on };
}
