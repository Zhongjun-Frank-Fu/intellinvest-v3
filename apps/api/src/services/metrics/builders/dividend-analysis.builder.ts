/**
 * Dividend Analysis Card Data Builder
 *
 * Sources: financialsRepo + MarketDataResolver
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';

const DIVIDEND_METRICS = ['price', 'dividend_yield', 'payout_ratio', 'pe_ratio'];

async function buildDividendAnalysis(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const allProvenance: MetricProvenance[] = [];
  const stocks = [];

  for (const symbol of params.symbols) {
    const result = await engine.computeMetrics(symbol, DIVIDEND_METRICS);
    allProvenance.push(...result.provenance);

    const price = result.metrics.get('price')?.value as number | null;
    const dy = result.metrics.get('dividend_yield')?.value as number | null;
    const pr = result.metrics.get('payout_ratio')?.value as number | null;

    // Get dividend history from financials
    let dividendHistory: { year: string; amount: number }[] = [];
    try {
      const statements = await params.container.financialsRepo.findBySymbol(symbol, 'income', 'annual', 5);
      if (statements?.length) {
        dividendHistory = statements
          .filter(s => {
            const d = s.data as Record<string, unknown> | undefined;
            return d?.dividendPerShare != null || d?.annualDividend != null;
          })
          .map(s => {
            const d = s.data as Record<string, unknown>;
            return {
              year: String(s.fiscalDate ?? '').slice(0, 4),
              amount: Number(d.dividendPerShare ?? d.annualDividend ?? 0),
            };
          });
      }
    } catch { /* history not available */ }

    stocks.push({
      ticker: symbol,
      price,
      dividend_yield: dy,
      payout_ratio: pr,
      history: dividendHistory,
    });
  }

  // Calculate 5-year dividend growth if history available
  const primary = stocks[0];
  let growthRate: number | null = null;
  if (primary?.history && primary.history.length >= 2) {
    const newest = primary.history[0]?.amount;
    const oldest = primary.history[primary.history.length - 1]?.amount;
    if (newest && oldest && oldest > 0) {
      const years = primary.history.length - 1;
      growthRate = Number(((newest / oldest) ** (1 / years) - 1) * 100);
    }
  }

  return {
    data: {
      stocks,
      dividend_growth_5y: growthRate != null ? Number(growthRate.toFixed(1)) : null,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: allProvenance,
  };
}

registerBuilder('dividend_analysis', buildDividendAnalysis);
