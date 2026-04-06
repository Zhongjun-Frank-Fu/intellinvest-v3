/**
 * Rebalance Analysis Card Data Builder
 *
 * Sources: portfolioRepo + strategyRepo + MarketDataResolver
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildRebalanceAnalysis(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const now = new Date().toISOString();

  if (!params.userId) {
    return { data: { trades: [], summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  // Get portfolio and strategy
  const portfolios = await params.container.portfolioRepo.findByUserId(params.userId, 1, 0);
  const portfolio = portfolios?.[0];
  if (!portfolio) {
    return { data: { trades: [], summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  const holdings = await params.container.portfolioRepo.findAllPositions(portfolio.id);
  if (!holdings || holdings.length === 0) {
    return { data: { trades: [], summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  // Get live prices
  const symbols = holdings.map(h => h.symbol).filter(Boolean);
  const results = await engine.computeMetricsMulti(symbols, ['price']);

  // Calculate current weights
  let totalValue = 0;
  const currentAlloc: { ticker: string; shares: number; price: number; value: number; currentWeight: number }[] = [];

  for (const h of holdings) {
    const sym = h.symbol;
    const result = results.get(sym);
    const price = (result?.metrics.get('price')?.value as number) ?? Number(h.currentPrice ?? 0);
    const shares = Number(h.quantity ?? 0);
    const value = shares * price;
    totalValue += value;
    currentAlloc.push({ ticker: sym, shares, price, value, currentWeight: 0 });
  }

  for (const a of currentAlloc) {
    a.currentWeight = totalValue > 0 ? (a.value / totalValue) * 100 : 0;
  }

  // Simple equal-weight target for rebalancing suggestion
  const targetWeight = 100 / currentAlloc.length;
  const trades = currentAlloc
    .filter(a => Math.abs(a.currentWeight - targetWeight) > 2) // only if >2% off
    .map(a => {
      const targetValue = totalValue * (targetWeight / 100);
      const diff = targetValue - a.value;
      const sharesToTrade = a.price > 0 ? Math.round(diff / a.price) : 0;
      return {
        ticker: a.ticker,
        action: diff > 0 ? 'buy' : 'sell',
        shares: Math.abs(sharesToTrade),
        estimated_value: Number(Math.abs(diff).toFixed(2)),
        current_weight: Number(a.currentWeight.toFixed(1)),
        target_weight: Number(targetWeight.toFixed(1)),
      };
    })
    .filter(t => t.shares > 0);

  return {
    data: {
      trades,
      total_cost: Number(trades.reduce((s, t) => s + t.estimated_value, 0).toFixed(2)),
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'rebalance_trades',
      metric_name: 'Rebalance Analysis',
      formula: 'Target equal-weight allocation. Trade = (targetValue - currentValue) / price',
      inputs_used: {
        holdings: { value: `${holdings.length} positions`, source: 'portfolio_repo', timestamp: now },
        total_value: { value: totalValue, source: 'computed', timestamp: now },
      },
      computed_at: now,
      data_source: trades.length > 0 ? 'computed' : 'unavailable',
      data_age_ms: 0,
      confidence: trades.length > 0 ? 0.75 : 0,
    }],
  };
}

registerBuilder('rebalance_analysis', buildRebalanceAnalysis);
