/**
 * Risk Analysis Card Data Builder
 *
 * Sources: ohlcvRepo → risk-computations (VaR, CVaR, beta, volatility, sharpe)
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';

const RISK_METRICS = ['volatility', 'beta', 'sharpe', 'sortino', 'var_95', 'cvar_95', 'max_drawdown'];

async function buildRiskAnalysis(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const symbol = params.symbols[0];
  if (!symbol) {
    return { data: { summary: params.aiNarrative?.summary ?? null }, provenance: [] };
  }

  const result = await engine.computeMetrics(symbol, RISK_METRICS);
  const allProvenance: MetricProvenance[] = result.provenance;

  const vol = result.metrics.get('volatility')?.value as number | null;
  const beta = result.metrics.get('beta')?.value as number | null;
  const sharpe = result.metrics.get('sharpe')?.value as number | null;
  const sortino = result.metrics.get('sortino')?.value as number | null;
  const var95 = result.metrics.get('var_95')?.value as number | null;
  const cvar95 = result.metrics.get('cvar_95')?.value as number | null;
  const mdd = result.metrics.get('max_drawdown')?.value as number | null;

  // Compute risk score (0-100) from available metrics
  let riskScore = 50;
  if (vol != null) {
    riskScore = Math.min(100, Math.max(0, Math.round(vol * 2.5)));
  }

  // Stress scenarios from real VaR data
  const stressScenarios = [];
  if (var95 != null) {
    stressScenarios.push({
      scenario: 'Normal Market (95% VaR)',
      impact_pct: Number(var95.toFixed(2)),
      probability: 0.05,
    });
  }
  if (cvar95 != null) {
    stressScenarios.push({
      scenario: 'Tail Risk (Expected Shortfall)',
      impact_pct: Number(cvar95.toFixed(2)),
      probability: 0.025,
    });
  }
  if (mdd != null) {
    stressScenarios.push({
      scenario: 'Historical Worst Drawdown',
      impact_pct: Number((-mdd).toFixed(2)),
      probability: null,
    });
  }

  return {
    data: {
      ticker: symbol,
      var_95: var95 != null ? Number(var95.toFixed(2)) : null,
      cvar_95: cvar95 != null ? Number(cvar95.toFixed(2)) : null,
      beta: beta != null ? Number(beta.toFixed(2)) : null,
      volatility: vol != null ? Number(vol.toFixed(1)) : null,
      sharpe_ratio: sharpe != null ? Number(sharpe.toFixed(2)) : null,
      sortino_ratio: sortino != null ? Number(sortino.toFixed(2)) : null,
      max_drawdown: mdd != null ? Number(mdd.toFixed(1)) : null,
      risk_score: riskScore,
      stress_scenarios: stressScenarios,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: allProvenance,
  };
}

registerBuilder('risk_analysis', buildRiskAnalysis);
