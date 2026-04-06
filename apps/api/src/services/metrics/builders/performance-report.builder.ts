/**
 * Performance Report Card Data Builder
 *
 * Sources: ohlcvRepo → total_return, max_drawdown + SPY benchmark
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';

const PERF_METRICS = ['total_return', 'max_drawdown', 'sharpe', 'volatility'];

async function buildPerformanceReport(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const symbol = params.symbols[0];
  if (!symbol) {
    return { data: { summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  const result = await engine.computeMetrics(symbol, PERF_METRICS);
  const allProvenance: MetricProvenance[] = result.provenance;

  const totalReturn = result.metrics.get('total_return')?.value as number | null;
  const mdd = result.metrics.get('max_drawdown')?.value as number | null;
  const sharpe = result.metrics.get('sharpe')?.value as number | null;
  const volatility = result.metrics.get('volatility')?.value as number | null;

  // Compute benchmark (SPY) return for alpha
  let benchmarkReturn: number | null = null;
  let alpha: number | null = null;
  try {
    const spyResult = await engine.computeMetrics('SPY', ['total_return']);
    benchmarkReturn = spyResult.metrics.get('total_return')?.value as number | null;
    if (totalReturn != null && benchmarkReturn != null) {
      alpha = Number((totalReturn - benchmarkReturn).toFixed(2));
    }
  } catch { /* SPY data not available */ }

  // Approximate period PnL from portfolio context if available
  let periodPnl: number | null = null;
  try {
    if (!params.userId) throw new Error('no userId');
    const portfolios = await params.container.portfolioRepo.findByUserId(params.userId, 1, 0);
    if (portfolios.length > 0) {
      const positions = await params.container.portfolioRepo.findAllPositions(portfolios[0]!.id);
      // Find position matching the symbol
      const pos = positions.find(p => p.symbol === symbol);
      if (pos && totalReturn != null) {
        const costBasis = Number(pos.costBasis ?? 0) * Number(pos.quantity ?? 0);
        if (costBasis > 0) {
          periodPnl = Number(((costBasis * totalReturn) / 100).toFixed(2));
        }
      }
    }
  } catch { /* portfolio data not available */ }

  // Build attribution from sector/factor sources if we have portfolio context
  const attribution: Array<{ source: string; contribution_pct: number; direction: string }> = [];
  if (totalReturn != null && alpha != null && benchmarkReturn != null) {
    attribution.push(
      { source: 'Market (Beta)', contribution_pct: Number(benchmarkReturn.toFixed(2)), direction: benchmarkReturn >= 0 ? 'positive' : 'negative' },
      { source: 'Stock Selection (Alpha)', contribution_pct: Number(alpha.toFixed(2)), direction: alpha >= 0 ? 'positive' : 'negative' },
    );
  }

  return {
    data: {
      ticker: symbol,
      total_return: totalReturn != null ? Number(totalReturn.toFixed(2)) : null,
      benchmark_return: benchmarkReturn != null ? Number(benchmarkReturn.toFixed(2)) : null,
      alpha,
      max_drawdown: mdd != null ? Number(mdd.toFixed(1)) : null,
      sharpe_ratio: sharpe != null ? Number(sharpe.toFixed(2)) : null,
      volatility: volatility != null ? Number(volatility.toFixed(1)) : null,
      period_pnl: periodPnl,
      attribution,
      period: '1Y',
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: allProvenance,
  };
}

registerBuilder('performance_report', buildPerformanceReport);
