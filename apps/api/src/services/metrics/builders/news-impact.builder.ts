/**
 * News Impact Card Data Builder
 *
 * Sources: marketRepo.findNews() + ticker matching
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildNewsImpact(
  params: BuilderParams,
  _engine: MetricEngine,
): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? undefined;
  const articles = await params.container.marketRepo.findNews(10, 0, symbol);
  const now = new Date().toISOString();

  let bullish = 0, bearish = 0, neutral = 0;
  const news = articles.map(a => {
    const s = (a.sentiment ?? 'neutral').toLowerCase();
    if (s === 'positive' || s === 'bullish') bullish++;
    else if (s === 'negative' || s === 'bearish') bearish++;
    else neutral++;
    return {
      headline: a.title ?? '',
      source: a.sourceName ?? null,
      source_url: a.sourceUrl ?? null,
      sentiment: s.replace('positive', 'bullish').replace('negative', 'bearish'),
      tickers: a.symbols ?? undefined,
    };
  });

  const total = bullish + bearish + neutral || 1;
  const score = Math.round((bullish * 100 + neutral * 50) / total);

  return {
    data: {
      news,
      overall_sentiment: score > 65 ? 'bullish' : score < 35 ? 'bearish' : 'neutral',
      sentiment_score: score,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'news_impact',
      metric_name: 'News Impact',
      formula: `Sentiment from ${articles.length} real news articles. Score = (bullish×100 + neutral×50) / total.`,
      inputs_used: { articles: { value: `${articles.length} articles`, source: 'market_repo', timestamp: now } },
      computed_at: now,
      data_source: articles.length > 0 ? 'computed' : 'unavailable',
      data_age_ms: 0,
      confidence: articles.length > 0 ? 0.85 : 0,
    }],
  };
}

registerBuilder('news_impact', buildNewsImpact);
