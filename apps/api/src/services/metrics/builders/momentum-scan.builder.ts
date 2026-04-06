/**
 * Momentum Scan Card Data Builder
 *
 * Computes momentum signals for multiple symbols.
 * Sources: MarketDataResolver, marketRepo (indicators)
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import type { MetricProvenance } from '../metric-registry.js';

const MOMENTUM_METRICS = ['price', 'change_pct', 'rsi_14'];

function deriveSignal(rsi: number | null, changePct: number | null): string {
  if (rsi == null) return 'neutral';
  if (rsi > 70 && (changePct ?? 0) > 2) return 'strong_buy';
  if (rsi > 60) return 'buy';
  if (rsi < 30 && (changePct ?? 0) < -2) return 'strong_sell';
  if (rsi < 40) return 'sell';
  return 'neutral';
}

async function buildMomentumScan(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const allProvenance: MetricProvenance[] = [];
  const results = await engine.computeMetricsMulti(params.symbols, MOMENTUM_METRICS);

  const signals = params.symbols.map(symbol => {
    const result = results.get(symbol);
    if (!result) return { ticker: symbol, signal: 'neutral' };
    allProvenance.push(...result.provenance);

    const price = result.metrics.get('price')?.value as number | null;
    const changePct = result.metrics.get('change_pct')?.value as number | null;
    const rsi = result.metrics.get('rsi_14')?.value as number | null;

    return {
      ticker: symbol,
      name: symbol,
      price,
      change_pct: changePct,
      rsi: rsi != null ? Number(Number(rsi).toFixed(1)) : null,
      signal: deriveSignal(rsi, changePct),
    };
  });

  // Compute market breadth from signals
  const advancingCount = signals.filter(s => s.signal === 'buy' || s.signal === 'strong_buy').length;
  const breadth = signals.length > 0 ? (advancingCount / signals.length) * 100 : 50;

  return {
    data: {
      signals,
      market_breadth: Number(breadth.toFixed(0)),
    },
    provenance: allProvenance,
  };
}

registerBuilder('momentum_scan', buildMomentumScan);
