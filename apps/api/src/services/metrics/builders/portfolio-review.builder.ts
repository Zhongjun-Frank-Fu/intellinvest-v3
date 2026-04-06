/**
 * Portfolio Review Card Data Builder
 *
 * Sources: portfolioRepo + MarketDataResolver (live prices)
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';

async function buildPortfolioReview(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const now = new Date().toISOString();
  const provenance: MetricProvenance[] = [];

  if (!params.userId) {
    return { data: { rows: [], total_value: 0, summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  // Get user's active portfolio
  const portfolios = await params.container.portfolioRepo.findByUserId(params.userId, 1, 0);
  const portfolio = portfolios?.[0];
  if (!portfolio) {
    return { data: { rows: [], total_value: 0, summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  const holdings = await params.container.portfolioRepo.findAllPositions(portfolio.id);
  if (!holdings || holdings.length === 0) {
    return { data: { rows: [], total_value: 0, summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  // Get live prices for all holdings
  const symbols = holdings.map(h => h.symbol).filter(Boolean);
  const results = await engine.computeMetricsMulti(symbols, ['price', 'change_pct']);

  let totalValue = 0;
  const rows = holdings.map(h => {
    const sym = h.symbol;
    const result = results.get(sym);
    const livePrice = result?.metrics.get('price')?.value as number | null;
    const changePct = result?.metrics.get('change_pct')?.value as number | null;
    if (result) provenance.push(...result.provenance);

    const shares = Number(h.quantity ?? 0);
    const price = livePrice ?? Number(h.currentPrice ?? 0);
    const value = shares * price;
    const costBasis = Number(h.costBasis ?? 0) * shares;
    const pnlPct = costBasis > 0 ? ((value - costBasis) / costBasis) * 100 : 0;

    totalValue += value;

    return {
      ticker: sym,
      name: sym,
      shares,
      price: Number(price.toFixed(2)),
      value: Number(value.toFixed(2)),
      pnl_pct: Number(pnlPct.toFixed(1)),
      change_pct: changePct,
    };
  });

  // Calculate weights
  for (const row of rows) {
    (row as Record<string, unknown>).weight = totalValue > 0
      ? Number(((row.value / totalValue) * 100).toFixed(1))
      : 0;
  }

  // Daily change
  const dailyChange = rows.reduce((sum, r) => {
    const cp = r.change_pct ?? 0;
    return sum + r.value * (cp / (100 + cp));
  }, 0);

  return {
    data: {
      rows,
      total_value: Number(totalValue.toFixed(2)),
      daily_change: Number(dailyChange.toFixed(2)),
      daily_change_pct: totalValue > 0 ? Number((dailyChange / (totalValue - dailyChange) * 100).toFixed(2)) : 0,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'portfolio_holdings',
      metric_name: 'Portfolio Review',
      formula: 'Live prices × shares for each holding. PnL = (value - costBasis) / costBasis × 100',
      inputs_used: {
        holdings: { value: `${holdings.length} positions`, source: 'portfolio_repo', timestamp: now },
        prices: { value: `${symbols.length} live quotes`, source: 'market_data_resolver', timestamp: now },
      },
      computed_at: now,
      data_source: rows.length > 0 ? 'computed' : 'unavailable',
      data_age_ms: 0,
      confidence: rows.length > 0 ? 0.9 : 0,
    }, ...provenance],
  };
}

registerBuilder('portfolio_review', buildPortfolioReview);
