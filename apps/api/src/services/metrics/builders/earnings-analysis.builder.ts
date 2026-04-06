/**
 * Earnings Analysis Card Data Builder
 *
 * Sources: earningsCalendarRepo
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildEarningsAnalysis(
  params: BuilderParams,
  _engine: MetricEngine,
): Promise<BuilderResult> {
  const now = new Date().toISOString();
  const events = [];

  for (const symbol of params.symbols) {
    try {
      const entry = await params.container.earningsCalendarRepo.getLatest(symbol);
      if (entry) {
        const epsEst = entry.epsEstimate != null ? Number(entry.epsEstimate) : null;
        const epsAct = entry.epsActual != null ? Number(entry.epsActual) : null;
        const surprise = epsEst && epsAct && epsEst !== 0
          ? Number(((epsAct - epsEst) / Math.abs(epsEst) * 100).toFixed(1))
          : null;
        events.push({
          ticker: symbol,
          name: symbol,
          date: entry.earningsDate ?? null,
          est_eps: epsEst != null ? String(epsEst) : null,
          actual_eps: epsAct != null ? String(epsAct) : null,
          surprise_pct: surprise != null ? String(surprise) : null,
          est_revenue: entry.revenueEstimate != null ? `$${(Number(entry.revenueEstimate) / 1e9).toFixed(2)}B` : null,
          revenue_actual: entry.revenueActual != null ? `$${(Number(entry.revenueActual) / 1e9).toFixed(2)}B` : null,
          sentiment: surprise != null ? (surprise > 0 ? 'positive' : surprise < 0 ? 'negative' : 'neutral') : 'neutral',
        });
      }
    } catch { /* symbol not found */ }
  }

  return {
    data: {
      events,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'earnings_events',
      metric_name: 'Earnings Analysis',
      formula: 'EPS surprise = (actual - estimate) / |estimate| × 100',
      inputs_used: { symbols: { value: params.symbols.join(', '), source: 'earnings_calendar_repo', timestamp: now } },
      computed_at: now,
      data_source: events.length > 0 ? 'cache' : 'unavailable',
      data_age_ms: 0,
      confidence: events.length > 0 ? 0.9 : 0,
    }],
  };
}

registerBuilder('earnings_analysis', buildEarningsAnalysis);
