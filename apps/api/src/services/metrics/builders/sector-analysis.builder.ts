/**
 * Sector Analysis Card Data Builder
 *
 * Sources: marketRepo.getLatestSectorPerformance()
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildSectorAnalysis(
  params: BuilderParams,
  _engine: MetricEngine,
): Promise<BuilderResult> {
  const sectors = await params.container.marketRepo.getLatestSectorPerformance();
  const now = new Date().toISOString();

  const data = {
    sectors: sectors.map(s => ({
      name: s.sector,
      change_pct: Number(s.changePct),
    })),
  };

  return {
    data,
    provenance: [{
      metric_id: 'sector_performance',
      metric_name: 'Sector Performance',
      formula: 'Daily sector ETF performance from market data provider',
      inputs_used: { sector_data: { value: `${sectors.length} sectors`, source: 'market_repo', timestamp: now } },
      computed_at: now,
      data_source: sectors.length > 0 ? 'cache' : 'unavailable',
      data_age_ms: 0,
      confidence: sectors.length > 0 ? 0.9 : 0,
    }],
  };
}

registerBuilder('sector_analysis', buildSectorAnalysis);
