/**
 * Strategy Report Card Data Builder
 *
 * Sources: strategyRepo (strategies + strategy_versions) + MarketDataResolver
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildStrategyReport(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const now = new Date().toISOString();

  if (!params.userId) {
    return { data: { allocations: [], summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  // Get user's active strategy
  const strategies = await params.container.strategyRepo.findByUserId(params.userId, 1, 0);
  const strategy = strategies?.[0];
  if (!strategy) {
    return { data: { allocations: [], summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  // Get latest version for allocations and risk parameters
  const versions = await params.container.strategyRepo.findVersionsByStrategyId(strategy.id);
  const latestVersion = versions?.sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0];

  const assetAllocation = latestVersion?.assetAllocation as Record<string, unknown> | undefined;
  const riskParams = latestVersion?.riskParameters as Record<string, unknown> | undefined;

  // Parse allocations from assetAllocation JSON
  let allocations: { category: string; weight: number; tickers?: string[] }[] = [];
  if (assetAllocation) {
    // Handle different allocation formats
    if (Array.isArray(assetAllocation)) {
      allocations = assetAllocation as typeof allocations;
    } else {
      // Object format: { "US Stocks": 60, "Bonds": 30, "Cash": 10 }
      allocations = Object.entries(assetAllocation).map(([category, val]) => ({
        category,
        weight: typeof val === 'number' ? val : Number(val) || 0,
      }));
    }
  }

  const expectedReturn = latestVersion?.expectedReturn ?? null;
  const maxDrawdown = latestVersion?.maxDrawdownEstimate ?? null;
  const sharpe = latestVersion?.sharpeEstimate ?? null;
  const riskScore = latestVersion?.riskScore ?? null;

  // Enrich allocations with live price changes for any tickers
  const allTickers = allocations.flatMap(a => a.tickers ?? []);
  if (allTickers.length > 0) {
    const results = await engine.computeMetricsMulti(allTickers, ['change_pct']);
    for (const alloc of allocations) {
      if (alloc.tickers) {
        let avgChange = 0;
        let count = 0;
        for (const t of alloc.tickers) {
          const r = results.get(t);
          const cp = r?.metrics.get('change_pct')?.value as number | null;
          if (cp != null) { avgChange += cp; count++; }
        }
        (alloc as Record<string, unknown>).change = count > 0 ? Number((avgChange / count).toFixed(2)) : 0;
      }
    }
  }

  return {
    data: {
      strategy_name: strategy.name,
      methodology: latestVersion?.methodology ?? null,
      allocations,
      risk_level: riskScore != null ? (riskScore > 7 ? 'aggressive' : riskScore > 4 ? 'moderate' : 'conservative') : 'moderate',
      expected_return: expectedReturn,
      max_drawdown: maxDrawdown,
      sharpe_ratio: sharpe,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'strategy_allocations',
      metric_name: 'Strategy Report',
      formula: 'Asset allocation from strategy version, enriched with live price changes',
      inputs_used: {
        strategy: { value: strategy.name, source: 'strategy_repo', timestamp: now },
        version: { value: `v${latestVersion?.version ?? 1}`, source: 'strategy_repo', timestamp: latestVersion?.createdAt ?? now },
      },
      computed_at: now,
      data_source: allocations.length > 0 ? 'cache' : 'unavailable',
      data_age_ms: 0,
      confidence: allocations.length > 0 ? 0.85 : 0,
    }],
  };
}

registerBuilder('strategy_report', buildStrategyReport);
