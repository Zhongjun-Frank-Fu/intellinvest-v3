/**
 * Comparison Table Card Data Builder
 *
 * Computes metrics for N symbols in parallel.
 * Sources: MarketDataResolver, marketRepo, financialsRepo
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';

const COMPARISON_METRICS = [
  'price', 'change_pct', 'pe_ratio', 'ps_ratio', 'market_cap',
  'dividend_yield', 'revenue_growth', 'rsi_14',
];

async function buildComparisonTable(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const allProvenance: MetricProvenance[] = [];
  const results = await engine.computeMetricsMulti(params.symbols, COMPARISON_METRICS);

  const stocks = params.symbols.map(symbol => {
    const result = results.get(symbol);
    if (!result) return { ticker: symbol, symbol };

    allProvenance.push(...result.provenance);
    return {
      ticker: symbol,
      symbol,
      price: result.metrics.get('price')?.value ?? null,
      change_pct: result.metrics.get('change_pct')?.value ?? null,
      pe_ratio: result.metrics.get('pe_ratio')?.value ?? null,
      ps_ratio: result.metrics.get('ps_ratio')?.value ?? null,
      market_cap: result.metrics.get('market_cap')?.value ?? null,
      dividend_yield: result.metrics.get('dividend_yield')?.value ?? null,
      revenue_growth: result.metrics.get('revenue_growth')?.value ?? null,
      rsi: result.metrics.get('rsi_14')?.value ?? null,
    };
  });

  return {
    data: {
      stocks,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: allProvenance,
  };
}

registerBuilder('comparison_table', buildComparisonTable);
