/**
 * Fallback Card Builder — Generates minimal viable cards when AI output is missing or invalid.
 *
 * When the AI fails to produce a valid card_data (or produces one with missing required fields),
 * this builder creates a skeleton card based on the detected intent + enriched semantic context.
 *
 * The skeleton card provides:
 *   - Correct card_type (from CardExpectation)
 *   - Required fields populated from enriched context (tickers, sectors, etc.)
 *   - A "data_source: fallback" marker so the frontend can style it differently if needed
 *
 * Phase 1 of streaming × semantic × card integration hardening plan (P1-4).
 */

import { getCardExpectation, type CardExpectation } from './card-expectations.js';
import type { CollectedCardFields } from './card-field-collector.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface EnrichedContextSummary {
  tickers: string[];
  sectors: string[];
  style_hints: string[];
  risk_preference: string | null;
  time_horizon: string | null;
  dialog_act: string;
  is_complex: boolean;
}

export interface FallbackCardResult {
  card_type: string;
  title: string;
  subtitle?: string;
  data: Record<string, unknown>;
  suggested_actions: Array<{ icon: string; label: string; action_type?: string }>;
  /** Marks this card as a fallback — not AI-generated */
  _fallback: true;
  _data_source: 'fallback';
}

// ─── Intent-Specific Fallback Builders ──────────────────────────────────────

type FallbackBuilder = (
  intent: string,
  enriched: EnrichedContextSummary | undefined,
  partialCard: Record<string, unknown> | null,
) => FallbackCardResult | null;

const FALLBACK_BUILDERS: Record<string, FallbackBuilder> = {
  'analyze-stock': (intent, enriched, partial) => {
    const symbol = enriched?.tickers[0] ?? (partial?.symbol as string) ?? 'UNKNOWN';
    return {
      card_type: 'stock_analysis',
      title: `${symbol} Analysis`,
      subtitle: 'AI analysis unavailable — showing skeleton',
      data: {
        symbol,
        analysis_type: 'fundamental',
        price: partial?.price ?? null,
        change: partial?.change ?? null,
        change_pct: partial?.change_pct ?? null,
        indicators: partial?.indicators ?? {},
        ...(partial?.data as Record<string, unknown> ?? {}),
      },
      suggested_actions: [
        { icon: 'refresh', label: 'Retry Analysis', action_type: 'chat_reply' },
        { icon: 'show_chart', label: 'View Chart', action_type: 'chat_reply' },
      ],
      _fallback: true,
      _data_source: 'fallback',
    };
  },

  'market-analysis': (_intent, enriched, partial) => ({
    card_type: 'market_analysis',
    title: 'Market Overview',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      trend_bias: partial?.trend_bias ?? null,
      fear_greed: partial?.fear_greed ?? null,
      sector_performance: partial?.sector_performance ?? [],
      key_movers: partial?.key_movers ?? [],
      sectors_of_interest: enriched?.sectors ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'risk-analysis': (_intent, enriched, partial) => ({
    card_type: 'risk_analysis',
    title: 'Risk Analysis',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      symbols: enriched?.tickers ?? [],
      var_95: partial?.var_95 ?? null,
      cvar_95: partial?.cvar_95 ?? null,
      beta: partial?.beta ?? null,
      sharpe: partial?.sharpe ?? null,
      max_drawdown: partial?.max_drawdown ?? null,
      volatility: partial?.volatility ?? null,
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'portfolio-review': (_intent, _enriched, partial) => ({
    card_type: 'portfolio_review',
    title: 'Portfolio Review',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      total_value: partial?.total_value ?? null,
      daily_change: partial?.daily_change ?? null,
      holdings: partial?.holdings ?? [],
      allocation: partial?.allocation ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'comparison': (_intent, enriched, partial) => ({
    card_type: 'comparison_table',
    title: `Comparison: ${enriched?.tickers.join(' vs ') ?? 'Stocks'}`,
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      stocks: (enriched?.tickers ?? []).map(t => ({ ticker: t })),
      summary: null,
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
      { icon: 'add', label: 'Add Stock', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'earnings-analysis': (_intent, enriched, partial) => {
    const symbol = enriched?.tickers[0] ?? (partial?.symbol as string) ?? 'UNKNOWN';
    return {
      card_type: 'earnings_analysis',
      title: `${symbol} Earnings`,
      subtitle: 'AI analysis unavailable — showing skeleton',
      data: {
        symbol,
        eps: partial?.eps ?? null,
        revenue: partial?.revenue ?? null,
        guidance: partial?.guidance ?? null,
        ...(partial?.data as Record<string, unknown> ?? {}),
      },
      suggested_actions: [
        { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
      ],
      _fallback: true,
      _data_source: 'fallback',
    };
  },

  'momentum-scan': (_intent, enriched, partial) => ({
    card_type: 'momentum_scan',
    title: 'Momentum Scan',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      sectors_of_interest: enriched?.sectors ?? [],
      top_gainers: partial?.top_gainers ?? [],
      top_losers: partial?.top_losers ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'sector-analysis': (_intent, enriched, partial) => ({
    card_type: 'sector_analysis',
    title: `Sector: ${enriched?.sectors[0] ?? 'Market'}`,
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      sector: enriched?.sectors[0] ?? null,
      performance: partial?.performance ?? null,
      top_stocks: partial?.top_stocks ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'analyze-news': (_intent, enriched, partial) => ({
    card_type: 'news_impact',
    title: 'News Impact Analysis',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      tickers: enriched?.tickers ?? [],
      headlines: partial?.headlines ?? [],
      sentiment: partial?.sentiment ?? null,
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'market-news': (_intent, enriched, partial) => ({
    card_type: 'market_news',
    title: enriched?.tickers[0] ? `${enriched.tickers[0]} News` : 'Market News',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      symbol: enriched?.tickers[0] ?? null,
      articles: partial?.articles ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
      { icon: 'psychology', label: 'Analyze Impact', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'news-analysis': (_intent, enriched, partial) => ({
    card_type: 'news_analysis',
    title: 'News Analysis',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      insights: partial?.insights ?? [],
      overall_sentiment: partial?.overall_sentiment ?? null,
      sentiment_score: partial?.sentiment_score ?? null,
      key_risks: partial?.key_risks ?? [],
      opportunities: partial?.opportunities ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
      { icon: 'account_balance', label: 'Portfolio Impact', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'backtest': (_intent, enriched, partial) => ({
    card_type: 'backtest_result',
    title: enriched?.tickers[0] ? `${enriched.tickers[0]} Backtest` : 'Backtest Results',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      strategy_name: partial?.strategy_name ?? null,
      period: partial?.period ?? null,
      total_return: partial?.total_return ?? null,
      annual_return: partial?.annual_return ?? null,
      max_drawdown: partial?.max_drawdown ?? null,
      sharpe_ratio: partial?.sharpe_ratio ?? null,
      win_rate: partial?.win_rate ?? null,
      total_trades: partial?.total_trades ?? null,
      initial_capital: partial?.initial_capital ?? null,
      final_capital: partial?.final_capital ?? null,
      equity_curve: partial?.equity_curve ?? [],
      monthly_returns: partial?.monthly_returns ?? [],
      drawdowns: partial?.drawdowns ?? [],
      trades: partial?.trades ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
      { icon: 'tune', label: 'Adjust Parameters', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'rebalance': (_intent, _enriched, partial) => ({
    card_type: 'rebalance_analysis',
    title: 'Rebalance Analysis',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      current_allocation: partial?.current_allocation ?? [],
      target_allocation: partial?.target_allocation ?? [],
      trades: partial?.trades ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'strategy-refine': (_intent, enriched, partial) => ({
    card_type: 'strategy_refine',
    title: 'Strategy Refinement',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      overall_score: partial?.overall_score ?? null,
      improvement_potential: partial?.improvement_potential ?? null,
      summary: partial?.summary ?? null,
      suggestions: partial?.suggestions ?? [],
      adjustment_type: partial?.adjustment_type ?? null,
      risk_change: partial?.risk_change ?? null,
      sector_focus: enriched?.sectors ?? [],
      tickers: enriched?.tickers ?? [],
      current_risk_level: enriched?.risk_preference ?? null,
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
      { icon: 'history', label: 'Backtest', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),

  'compliance-check': (_intent, _enriched, partial) => ({
    card_type: 'compliance_check',
    title: 'Compliance Check',
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      violations: partial?.violations ?? [],
      warnings: partial?.warnings ?? [],
      passed: partial?.passed ?? [],
      ...(partial?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  }),
};

// Chart intents share a common builder pattern
for (const chartIntent of ['chart-candlestick', 'chart-ohlc', 'chart-renko', 'chart-heikin-ashi', 'chart-footprint', 'chart-kagi']) {
  const expectation = getCardExpectation(chartIntent);
  if (!expectation) continue;

  FALLBACK_BUILDERS[chartIntent] = (_intent, enriched, partial) => {
    const symbol = enriched?.tickers[0] ?? (partial?.symbol as string) ?? 'UNKNOWN';
    return {
      card_type: expectation.primary,
      title: `${symbol} Chart`,
      subtitle: 'Chart data unavailable — showing skeleton',
      data: {
        symbol,
        period: partial?.period ?? '3M',
        interval: partial?.interval ?? 'daily',
        ...(partial?.data as Record<string, unknown> ?? {}),
      },
      suggested_actions: [
        { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
      ],
      _fallback: true,
      _data_source: 'fallback',
    };
  };
}

// ─── Main Entry Point ───────────────────────────────────────────────────────

/**
 * Build a fallback card when AI output is missing or invalid.
 *
 * @param intent - Detected intent from semantic evaluator
 * @param enrichedContext - Enriched context from message decomposer (tickers, sectors, etc.)
 * @param partialCard - Partial/invalid card_data from AI (may have some usable fields)
 * @param collectedFields - CFC: Pre-collected card field values from user text (optional)
 * @returns FallbackCardResult or null if the intent doesn't require a card
 */
export function buildFallbackCard(
  intent: string | null,
  enrichedContext: EnrichedContextSummary | undefined,
  partialCard: Record<string, unknown> | null = null,
  collectedFields?: CollectedCardFields,
): FallbackCardResult | null {
  if (!intent) return null;

  const expectation = getCardExpectation(intent);
  if (!expectation || !expectation.primary || expectation.allow_no_card) {
    return null;
  }

  // CFC: Convert collected fields to a flat data overlay
  const cfcOverlay: Record<string, unknown> = {};
  if (collectedFields) {
    for (const [name, field] of Object.entries(collectedFields.fields)) {
      if (field.confidence >= 0.65) {
        cfcOverlay[name] = field.value;
      }
    }
  }

  // Try intent-specific builder
  const builder = FALLBACK_BUILDERS[intent];
  if (builder) {
    const result = builder(intent, enrichedContext, partialCard);
    if (result && Object.keys(cfcOverlay).length > 0) {
      // Merge CFC fields into the fallback data (lower priority than partial AI data)
      result.data = { ...cfcOverlay, ...result.data };
    }
    return result;
  }

  // Generic fallback for intents not in the builder map
  return {
    card_type: expectation.primary,
    title: intent.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    subtitle: 'AI analysis unavailable — showing skeleton',
    data: {
      tickers: enrichedContext?.tickers ?? [],
      sectors: enrichedContext?.sectors ?? [],
      ...cfcOverlay,
      ...(partialCard?.data as Record<string, unknown> ?? {}),
    },
    suggested_actions: [
      { icon: 'refresh', label: 'Retry', action_type: 'chat_reply' },
    ],
    _fallback: true,
    _data_source: 'fallback',
  };
}
