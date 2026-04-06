/**
 * News Analysis Card Data Builder
 *
 * Sources: marketRepo.findNews() + sentiment data
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildNewsAnalysis(
  params: BuilderParams,
  engine: MetricEngine,
): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? undefined;
  const articles = await params.container.marketRepo.findNews(15, 0, symbol);
  const sentiment = await params.container.marketRepo.getLatestSentiment();
  const now = new Date().toISOString();

  // Compute sentiment distribution from real articles
  let bullish = 0, bearish = 0, neutral = 0;
  for (const a of articles) {
    const s = (a.sentiment ?? 'neutral').toLowerCase();
    if (s === 'positive' || s === 'bullish') bullish++;
    else if (s === 'negative' || s === 'bearish') bearish++;
    else neutral++;
  }
  const total = bullish + bearish + neutral || 1;
  const sentimentScore = Math.round(((bullish * 100 + neutral * 50) / total));

  // Group articles into thematic insights
  const insights = articles.slice(0, 5).map(a => ({
    theme: a.title ?? '',
    summary: a.summary ?? '',
    sentiment: (a.sentiment ?? 'neutral').toLowerCase().replace('positive', 'bullish').replace('negative', 'bearish'),
    affected_tickers: a.symbols ?? undefined,
    source_url: a.sourceUrl ?? null,
    source_name: a.sourceName ?? null,
  }));

  const overall = sentimentScore > 65 ? 'bullish' : sentimentScore < 35 ? 'bearish' : 'mixed';

  const fearGreed = sentiment?.fearGreedIndex ?? null;

  return {
    data: {
      insights,
      overall_sentiment: overall,
      sentiment_score: sentimentScore,
      fear_greed_index: fearGreed ?? null,
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'news_sentiment',
      metric_name: 'News Sentiment Analysis',
      formula: `Sentiment score = (bullish×100 + neutral×50) / total articles. ${bullish} bullish, ${bearish} bearish, ${neutral} neutral out of ${articles.length} articles.`,
      inputs_used: {
        articles: { value: `${articles.length} articles`, source: 'market_repo', timestamp: now },
        sentiment: { value: sentimentScore, source: 'computed', timestamp: now },
      },
      computed_at: now,
      data_source: articles.length > 0 ? 'computed' : 'unavailable',
      data_age_ms: 0,
      confidence: articles.length > 3 ? 0.85 : articles.length > 0 ? 0.6 : 0,
    }],
  };
}

registerBuilder('news_analysis', buildNewsAnalysis);
