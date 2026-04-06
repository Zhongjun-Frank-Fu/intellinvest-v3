/**
 * Market Analysis Card Data Builder
 *
 * Sources: marketRepo.getLatestSentiment() + getLatestSnapshot()
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildMarketAnalysis(
  params: BuilderParams,
  _engine: MetricEngine,
): Promise<BuilderResult> {
  const now = new Date().toISOString();

  // Get sentiment data
  let fearGreed: number | null = null;
  let sentimentRegime = 'neutral';
  try {
    const sentiment = await params.container.marketRepo.getLatestSentiment();
    if (sentiment) {
      fearGreed = sentiment.fearGreedIndex ?? null;
      if (fearGreed != null) {
        sentimentRegime = fearGreed > 75 ? 'extreme_greed' : fearGreed > 55 ? 'greed' :
          fearGreed < 25 ? 'extreme_fear' : fearGreed < 45 ? 'fear' : 'neutral';
      }
    }
  } catch { /* not available */ }

  // Get latest market snapshot for trend/volatility
  let trendBias = 'neutral';
  let volatilityRegime = 'normal';
  try {
    const snapshot = await params.container.marketRepo.getLatestSnapshot();
    if (snapshot) {
      trendBias = snapshot.trendBias ?? 'neutral';
      volatilityRegime = snapshot.volatilityRegime ?? 'normal';
    }
  } catch { /* not available */ }

  return {
    data: {
      trend_bias: trendBias,
      volatility_regime: volatilityRegime,
      sentiment_regime: sentimentRegime,
      fear_greed_index: fearGreed,
      key_drivers: params.aiNarrative?.key_drivers ?? [],
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'market_overview',
      metric_name: 'Market Analysis',
      formula: 'Trend bias from market snapshot, sentiment from Fear & Greed Index, volatility regime from VIX',
      inputs_used: {
        fear_greed: { value: fearGreed, source: 'market_repo', timestamp: now },
        trend_bias: { value: trendBias, source: 'market_repo', timestamp: now },
      },
      computed_at: now,
      data_source: fearGreed != null ? 'cache' : 'unavailable',
      data_age_ms: 0,
      confidence: fearGreed != null ? 0.8 : 0.3,
    }],
  };
}

registerBuilder('market_analysis', buildMarketAnalysis);
