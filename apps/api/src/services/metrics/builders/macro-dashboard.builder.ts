/**
 * Macro Dashboard Card Data Builder
 *
 * Sources: economicIndicatorRepo + marketRepo.getLatestSentiment()
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

const ECONOMIC_INDICATORS = [
  { name: 'GDP', key: 'gdp_growth', label: 'GDP Growth' },
  { name: 'CPI', key: 'cpi', label: 'CPI (YoY)' },
  { name: 'FED_FUNDS_RATE', key: 'fed_rate', label: 'Fed Funds Rate' },
  { name: 'UNEMPLOYMENT', key: 'unemployment', label: 'Unemployment Rate' },
];

async function buildMacroDashboard(
  params: BuilderParams,
  _engine: MetricEngine,
): Promise<BuilderResult> {
  const now = new Date().toISOString();
  const indicators: { name: string; value: number | null; unit: string; source: string; date: string | null }[] = [];

  for (const ind of ECONOMIC_INDICATORS) {
    try {
      const row = await params.container.economicIndicatorRepo.getLatest(ind.name);
      indicators.push({
        name: ind.label,
        value: row ? Number(row.value) : null,
        unit: '%',
        source: 'economic_indicator_repo',
        date: row?.releasedAt ?? null,
      });
    } catch {
      indicators.push({ name: ind.label, value: null, unit: '%', source: 'unavailable', date: null });
    }
  }

  // Get fear & greed
  let fearGreed: number | null = null;
  try {
    const sentiment = await params.container.marketRepo.getLatestSentiment();
    if (sentiment) {
      fearGreed = sentiment.fearGreedIndex ?? null;
    }
  } catch { /* not available */ }

  return {
    data: {
      indicators,
      fear_greed_index: fearGreed,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'macro_indicators',
      metric_name: 'Macro Economic Dashboard',
      formula: 'GDP, CPI, Fed Rate, Unemployment from economic data providers',
      inputs_used: Object.fromEntries(indicators.map(i => [
        i.name, { value: i.value, source: i.source, timestamp: i.date ?? now },
      ])),
      computed_at: now,
      data_source: indicators.some(i => i.value != null) ? 'cache' : 'unavailable',
      data_age_ms: 0,
      confidence: indicators.filter(i => i.value != null).length / indicators.length,
    }],
  };
}

registerBuilder('macro_dashboard', buildMacroDashboard);
