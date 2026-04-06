/**
 * MarketDataResolver (MK) — Resolves market data cards.
 *
 * Wraps IMarketDataLayer (which encapsulates the existing MarketDataResolver)
 * to produce structured card data for stock analysis, market news, etc.
 *
 * FEAT-15 · CP-08
 */

import type { ResolverType } from '@intellinvest/config';
import type { ICardResolver, ResolverContext, ResolverResult, ResolverPartialUpdate } from './base-resolver.js';
import type { IMarketDataLayer } from '../market-data-resolver.js';

// ─── Market card types ──────────────────────────────────────────────────────

const MK_CARD_TYPES = new Set([
  'stock_analysis',
  'market_analysis',
  'market_news',
  'news_analysis',
  'news_impact',
  'earnings_analysis',
  'momentum_scan',
  'sector_analysis',
  'comparison_table',
  'macro_dashboard',
  // Extended: market-adjacent cards
  'performance_report',
  'dividend_analysis',
  'tactic_generated',
  // Split from stock_analysis (Step 1 — false alias removal)
  'etf_analysis',
  'watchlist_view',
]);

// ─── API route preferences per data_type ────────────────────────────────────

const MARKET_API_ROUTES: Record<string, { primary: string; fallback: string | null }> = {
  quote:        { primary: 'fmp',        fallback: 'twelvedata' },
  news:         { primary: 'finnhub',    fallback: 'fmp' },
  sentiment:    { primary: 'stocktwits', fallback: null },
  fundamentals: { primary: 'fmp',        fallback: null },
};

// ─── MarketDataCardResolver ─────────────────────────────────────────────────

export class MarketDataCardResolver implements ICardResolver {
  readonly type: ResolverType = 'MK';

  canResolve(card_type: string): boolean {
    return MK_CARD_TYPES.has(card_type);
  }

  async resolve(ctx: ResolverContext): Promise<ResolverResult> {
    const { container, intent } = ctx;

    // Extract symbols from entities
    const symbols = ctx.entities
      .filter(e => e.type === 'ticker' || e.type === 'symbol')
      .map(e => (e.value ?? '').toUpperCase())
      .filter(s => s.length > 0);

    // Determine data types needed from intent
    const dataTypes = this.inferDataTypes(intent);

    // Use IMarketDataLayer if available, fallback to existing MarketDataResolver
    const marketLayer = container.marketDataLayer;
    if (marketLayer) {
      const result = await marketLayer.resolve({
        symbols,
        data_types: dataTypes,
      });
      return {
        card_type: this.resolveCardType(intent, symbols),
        data: {
          symbols,
          quotes: result.primary,
          supplementary: result.supplementary,
          degraded_symbols: result.degraded_symbols,
        },
        metadata: {
          data_source: result.data_source,
          degraded: result.degraded_symbols.length > 0,
        },
      };
    }

    // Fallback: use existing MarketDataResolver directly
    const { MarketDataResolver } = await import('../market-data-resolver.js');
    const resolver = new MarketDataResolver(container);
    const resolved = await resolver.resolve(symbols);

    return {
      card_type: this.resolveCardType(intent, symbols),
      data: {
        symbols,
        quotes: resolved.data,
        degraded_symbols: resolved.degraded_symbols,
      },
      metadata: {
        data_source: resolved.data_source,
        degraded: resolved.degraded_symbols.length > 0,
      },
    };
  }

  /**
   * Streaming resolution — yields progress while waiting for API responses.
   * Market data APIs have variable latency (50ms–2s), so progressive updates
   * let the frontend show partial results as data arrives.
   */
  async *resolveStreaming(ctx: ResolverContext): AsyncIterable<ResolverPartialUpdate> {
    const symbols = ctx.entities
      .filter(e => e.type === 'ticker' || e.type === 'symbol')
      .map(e => (e.value ?? '').toUpperCase())
      .filter(s => s.length > 0);

    yield { phase: 'progress', progress: 0.2, message: `Fetching data for ${symbols.join(', ') || 'market'}...` };

    const result = await this.resolve(ctx);

    // Emit partial with symbol list before complete
    if (symbols.length > 0) {
      yield { phase: 'partial', data: { symbols, status: 'enriching' } };
    }

    yield { phase: 'progress', progress: 0.9, message: 'Data ready' };
    yield { phase: 'complete', result };
  }

  // ─── Helpers ──────────────────────────────────────────────────────────

  private inferDataTypes(intent: string): Array<'quote' | 'news' | 'sentiment' | 'fundamentals'> {
    switch (intent) {
      case 'analyze-stock':
      case 'comparison':
        return ['quote', 'fundamentals'];
      case 'market-news':
      case 'analyze-news':
      case 'news-analysis':
        return ['quote', 'news'];
      case 'earnings-analysis':
        return ['quote', 'fundamentals'];
      case 'momentum-scan':
      case 'sector-analysis':
        return ['quote'];
      case 'market-analysis':
      case 'macro-overview':
        return ['quote', 'news', 'sentiment'];
      case 'dividend-analysis':
        return ['quote', 'fundamentals'];
      case 'etf-analysis':
        return ['quote', 'fundamentals'];
      case 'watchlist':
        return ['quote'];
      case 'generate-report':
        return ['quote', 'fundamentals'];
      default:
        return ['quote'];
    }
  }

  private resolveCardType(intent: string, symbols: string[]): string {
    // Use existing intent → card_type mapping
    const intentCardMap: Record<string, string> = {
      'analyze-stock': 'stock_analysis',
      'market-analysis': 'market_analysis',
      'market-news': 'market_news',
      'analyze-news': 'news_impact',
      'news-analysis': 'news_analysis',
      'earnings-analysis': 'earnings_analysis',
      'momentum-scan': 'momentum_scan',
      'sector-analysis': 'sector_analysis',
      'comparison': 'comparison_table',
      'macro-overview': 'macro_dashboard',
      'dividend-analysis': 'dividend_analysis',
      'etf-analysis': 'etf_analysis',
      'watchlist': 'watchlist_view',
      'generate-report': 'performance_report',
      'tactic-generate': 'tactic_generated',
    };
    return intentCardMap[intent] ?? 'stock_analysis';
  }
}
