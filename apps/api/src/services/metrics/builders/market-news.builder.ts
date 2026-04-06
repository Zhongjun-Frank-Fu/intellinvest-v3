/**
 * Market News Card Data Builder
 *
 * Sources: marketRepo.findNews() — real news articles from Newsdata/Finnhub/MarketAux/FMP
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';

async function buildMarketNews(
  params: BuilderParams,
  _engine: MetricEngine,
): Promise<BuilderResult> {
  const symbol = params.symbols[0] ?? undefined;
  const articles = await params.container.marketRepo.findNews(10, 0, symbol);
  const now = new Date().toISOString();

  const data = {
    symbol: symbol ?? null,
    articles: articles.map(a => ({
      title: a.title,
      summary: a.summary ?? null,
      source_name: a.sourceName ?? null,
      source_url: a.sourceUrl ?? null,
      published_at: a.publishedAt ?? null,
      sentiment: a.sentiment ?? 'neutral',
      symbols: a.symbols ?? null,
    })),
  };

  return {
    data,
    provenance: [{
      metric_id: 'news_articles',
      metric_name: 'Market News',
      formula: 'Real-time news from Newsdata.io / Finnhub / MarketAux / FMP',
      inputs_used: { articles: { value: `${articles.length} articles`, source: 'market_repo', timestamp: now } },
      computed_at: now,
      data_source: articles.length > 0 ? 'cache' : 'unavailable',
      data_age_ms: 0,
      confidence: articles.length > 0 ? 0.9 : 0,
    }],
  };
}

registerBuilder('market_news', buildMarketNews);
