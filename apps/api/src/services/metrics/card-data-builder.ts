/**
 * Card Data Builder — Per-card-type builder registry.
 *
 * Each builder knows which metrics its card needs and how to assemble
 * them into the exact data shape expected by the frontend component.
 *
 * Builders are called by the chat emission pipeline (routes.ts) when
 * FF_REAL_METRICS is enabled, replacing AI-fabricated numeric values
 * with server-computed metrics from real data sources.
 *
 * The AI still provides narrative text (summary, analysis), but all
 * numeric metrics come from the MetricEngine with full provenance.
 */

import type { Container } from '../../container.js';
import type { MetricEngine } from './metric-engine.js';
import type { MetricProvenance } from './metric-registry.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface BuilderParams {
  symbols: string[];
  sectors?: string[];
  userId?: string;
  /** AI-generated narrative fields to preserve (summary, analysis text, etc.) */
  aiNarrative?: Record<string, unknown>;
  container: Container;
}

export interface BuilderResult {
  /** Card data in the shape expected by the frontend component. */
  data: Record<string, unknown>;
  /** Provenance trail for every computed metric. */
  provenance: MetricProvenance[];
}

export type CardDataBuilderFn = (
  params: BuilderParams,
  engine: MetricEngine,
) => Promise<BuilderResult>;

// ─── Card Types that use real metrics ───────────────────────────────────────

export const METRIC_CARD_TYPES = new Set([
  'stock_analysis',
  'comparison_table',
  'market_analysis',
  'risk_analysis',
  'performance_report',
  'momentum_scan',
  'portfolio_review',
  'backtest_result',
  'earnings_analysis',
  'dividend_analysis',
  'sector_analysis',
  'macro_dashboard',
  'market_news',
  'news_analysis',
  'news_impact',
  'rebalance_analysis',
  'strategy_report',
  // Chart cards — real OHLCV data from FMP API + ohlcvRepo cache
  'chart_candlestick',
  'chart_ohlc',
  'chart_heikin_ashi',
  'chart_renko',
  'chart_kagi',
  'chart_footprint',
]);

// ─── Builder Registry ───────────────────────────────────────────────────────

const CARD_BUILDERS = new Map<string, CardDataBuilderFn>();

export function registerBuilder(cardType: string, builder: CardDataBuilderFn): void {
  CARD_BUILDERS.set(cardType, builder);
}

export function getBuilder(cardType: string): CardDataBuilderFn | undefined {
  return CARD_BUILDERS.get(cardType);
}

export function hasBuilder(cardType: string): boolean {
  return CARD_BUILDERS.has(cardType);
}

/**
 * Execute the builder for a card type, returning enriched data with provenance.
 * Returns null if no builder is registered for this card type.
 */
export async function buildCardData(
  cardType: string,
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult | null> {
  const builder = CARD_BUILDERS.get(cardType);
  if (!builder) return null;

  try {
    return await builder(params, engine);
  } catch (err) {
    console.warn(`[card-data-builder] Builder failed for ${cardType}:`, err);
    return null;
  }
}

// ─── Builder Registration (import side-effects) ─────────────────────────────

// Each builder file calls registerBuilder() when imported.
// Import them here to trigger registration.
export async function initializeBuilders(): Promise<void> {
  await Promise.all([
    import('./builders/stock-analysis.builder.js'),
    import('./builders/comparison-table.builder.js'),
    import('./builders/momentum-scan.builder.js'),
    import('./builders/sector-analysis.builder.js'),
    import('./builders/market-news.builder.js'),
    import('./builders/news-analysis.builder.js'),
    import('./builders/news-impact.builder.js'),
    import('./builders/earnings-analysis.builder.js'),
    import('./builders/dividend-analysis.builder.js'),
    import('./builders/macro-dashboard.builder.js'),
    import('./builders/market-analysis.builder.js'),
    import('./builders/risk-analysis.builder.js'),
    import('./builders/portfolio-review.builder.js'),
    import('./builders/performance-report.builder.js'),
    import('./builders/rebalance-analysis.builder.js'),
    import('./builders/strategy-report.builder.js'),
    import('./builders/backtest-result.builder.js'),
    import('./builders/chart.builder.js'),
  ].map(p => p.catch(() => {
    // Builders are loaded incrementally — missing ones are fine
  })));
}
