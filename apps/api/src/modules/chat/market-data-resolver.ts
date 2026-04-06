import { DEMO_MARKET_DATA, type MarketDataPoint } from '@intellinvest/domain';
import type { Container } from '../../container.js';
import type { RawQuote } from '@intellinvest/connectors';

/** Data source indicator for T-008 degradation metadata. */
export type MarketDataSource = 'live' | 'cache' | 'mock';

export interface MarketResolveResult {
  data: Record<string, MarketDataPoint>;
  /** Which tier served the data: live (L3 API), cache (L2 DB), or mock (static fallback). */
  data_source: MarketDataSource;
  /** Symbols that failed to resolve from live/cache and fell back to mock or were missing. */
  degraded_symbols: string[];
}

/** Cache TTL: 60s for quotes (matches market module QUOTE_CACHE_MS). */
const QUOTE_STALE_MS = 60_000;

/**
 * Resolves market data for a list of stock symbols.
 *
 * v2: 3-tier resolution with degradation tracking:
 *   L2 (DB cache) → L3 (external API via MarketAdapterManager) → static DEMO_MARKET_DATA fallback
 *
 * When MARKET_DATA_PROVIDER=mock, skips L2/L3 and returns static data directly.
 */
export class MarketDataResolver {
  private container: Container;

  constructor(container: Container) {
    this.container = container;
  }

  async resolve(symbols: string[]): Promise<MarketResolveResult> {
    if (symbols.length === 0) {
      return { data: {}, data_source: 'mock', degraded_symbols: [] };
    }

    const normalized = symbols.map((s) => s.toUpperCase());

    // Fast path: mock mode — skip all external lookups
    if (this.container.env.MARKET_DATA_PROVIDER === 'mock') {
      return this.resolveFromMock(normalized);
    }

    const result: Record<string, MarketDataPoint> = {};
    const degradedSymbols: string[] = [];
    let overallSource: MarketDataSource = 'live';

    // ── L2: DB cache (bulk fetch) ──
    const pending = new Set(normalized);
    try {
      const cached = await this.container.marketRepo.getQuotes(normalized);
      for (const row of cached) {
        const sym = row.symbol.toUpperCase();
        const age = row.updatedAt ? Date.now() - new Date(row.updatedAt).getTime() : Infinity;
        if (age <= QUOTE_STALE_MS) {
          result[sym] = this.dbRowToMarketDataPoint(row);
          pending.delete(sym);
        }
      }
    } catch {
      // L2 failure is non-fatal — proceed to L3
    }

    // If all resolved from fresh cache, return early
    if (pending.size === 0) {
      return { data: result, data_source: 'cache', degraded_symbols: [] };
    }

    // ── L3: External API via MarketAdapterManager ──
    const pendingSymbols = [...pending];
    try {
      const quotes = await this.container.marketAdapters.fetchQuotes(pendingSymbols);
      for (const quote of quotes) {
        const sym = quote.symbol.toUpperCase();
        result[sym] = this.rawQuoteToMarketDataPoint(quote);
        pending.delete(sym);
      }

      // Persist fresh quotes to L2 cache in background (fire-and-forget)
      this.persistQuotesAsync(quotes);
    } catch {
      // L3 failure — try stale cache for remaining symbols
      overallSource = 'cache';
      try {
        const staleCache = await this.container.marketRepo.getQuotes(pendingSymbols);
        for (const row of staleCache) {
          const sym = row.symbol.toUpperCase();
          if (pending.has(sym)) {
            result[sym] = this.dbRowToMarketDataPoint(row);
            pending.delete(sym);
            degradedSymbols.push(sym);
          }
        }
      } catch {
        // Stale cache also failed — fall through to mock
      }
    }

    // ── Fallback: static DEMO_MARKET_DATA for any remaining unresolved symbols ──
    if (pending.size > 0) {
      overallSource = degradedSymbols.length > 0 || Object.keys(result).length > 0 ? overallSource : 'mock';
      for (const sym of pending) {
        const demo = DEMO_MARKET_DATA[sym];
        if (demo) {
          result[sym] = demo;
          degradedSymbols.push(sym);
        }
      }
    }

    return { data: result, data_source: overallSource, degraded_symbols: degradedSymbols };
  }

  /** Mock-only fast path. */
  private resolveFromMock(symbols: string[]): MarketResolveResult {
    const data: Record<string, MarketDataPoint> = {};
    for (const sym of symbols) {
      const demo = DEMO_MARKET_DATA[sym];
      if (demo) data[sym] = demo;
    }
    return { data, data_source: 'mock', degraded_symbols: [] };
  }

  /** Map DB stock_quotes row → MarketDataPoint (card-friendly shape). */
  private dbRowToMarketDataPoint(row: {
    symbol: string;
    price: string;
    change: string;
    changePct: string;
    volume?: number | null;
    marketCap?: string | null;
    peRatio?: string | null;
  }): MarketDataPoint {
    return {
      price: parseFloat(row.price),
      change_1d: parseFloat(row.change),
      change_1d_pct: parseFloat(row.changePct),
      name: DEMO_MARKET_DATA[row.symbol]?.name ?? row.symbol,
      sector: DEMO_MARKET_DATA[row.symbol]?.sector ?? '',
      market_cap: row.marketCap ?? undefined,
      pe_ratio: row.peRatio ? parseFloat(row.peRatio) : undefined,
      volume_avg: row.volume != null ? String(row.volume) : undefined,
    };
  }

  /** Map RawQuote (from external API adapter) → MarketDataPoint. */
  private rawQuoteToMarketDataPoint(quote: RawQuote): MarketDataPoint {
    return {
      price: quote.price,
      change_1d: quote.change,
      change_1d_pct: quote.changePct,
      name: DEMO_MARKET_DATA[quote.symbol]?.name ?? quote.symbol,
      sector: DEMO_MARKET_DATA[quote.symbol]?.sector ?? '',
      market_cap: quote.marketCap != null ? this.formatMarketCap(quote.marketCap) : undefined,
      pe_ratio: quote.peRatio ?? undefined,
      volume_avg: quote.volume != null ? String(quote.volume) : undefined,
    };
  }

  /** Format market cap number to human-readable string (e.g., 3050000000000 → "3.05T"). */
  private formatMarketCap(value: number): string {
    if (value >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
    if (value >= 1e9) return `${(value / 1e9).toFixed(0)}B`;
    if (value >= 1e6) return `${(value / 1e6).toFixed(0)}M`;
    return String(value);
  }

  /** Fire-and-forget: persist fresh quotes to L2 DB cache. */
  private persistQuotesAsync(quotes: RawQuote[]): void {
    if (quotes.length === 0) return;
    this.container.marketRepo
      .upsertQuotes(
        quotes.map((f) => ({
          symbol: f.symbol,
          price: String(f.price),
          change: String(f.change),
          changePct: String(f.changePct),
          volume: f.volume,
          marketCap: f.marketCap != null ? String(f.marketCap) : undefined,
          peRatio: f.peRatio != null ? String(f.peRatio) : undefined,
          dayHigh: String(f.dayHigh),
          dayLow: String(f.dayLow),
          open: String(f.open),
          previousClose: String(f.previousClose),
        })),
      )
      .catch(() => {
        // L2 write failure is non-fatal — data was already returned from L3
      });
  }
}

// ─── IMarketDataLayer (FEAT-15 · CP-02 stub → CP-08 full implementation) ────

export interface MarketRequest {
  symbols: string[];
  data_types: Array<'quote' | 'news' | 'sentiment' | 'fundamentals'>;
}

export interface MarketResolveResultV2 {
  primary: Record<string, MarketDataPoint>;
  supplementary?: {
    news?: unknown[];
    sentiment?: Record<string, unknown>;
    fundamentals?: Record<string, unknown>;
  };
  data_source: MarketDataSource;
  degraded_symbols: string[];
}

/**
 * IMarketDataLayer — Unified real-time market data interface (FEAT-15).
 *
 * Handles real-time quotes and supplementary data.
 * Historical OHLCV is NOT part of this layer — ChartResolver uses container.ohlcvRepo directly.
 */
export interface IMarketDataLayer {
  resolve(request: MarketRequest): Promise<MarketResolveResultV2>;
  resolveQuote(symbols: string[]): Promise<Record<string, MarketDataPoint>>;
}

// ─── DefaultMarketDataLayer (FEAT-15 · CP-09) ──────────────────────────────

/**
 * DefaultMarketDataLayer — Wraps the existing MarketDataResolver for real-time data.
 *
 * This adapter enables Card Pipeline V2 resolvers to use a clean interface
 * while the existing MarketDataResolver implementation remains unchanged.
 */
export class DefaultMarketDataLayer implements IMarketDataLayer {
  private readonly inner: MarketDataResolver;

  constructor(container: Container) {
    this.inner = new MarketDataResolver(container);
  }

  async resolve(request: MarketRequest): Promise<MarketResolveResultV2> {
    // Resolve quotes via inner resolver
    const quoteResult = await this.inner.resolve(request.symbols);

    return {
      primary: quoteResult.data,
      data_source: quoteResult.data_source,
      degraded_symbols: quoteResult.degraded_symbols,
      // Supplementary data will be populated by specific adapter calls in future
    };
  }

  async resolveQuote(symbols: string[]): Promise<Record<string, MarketDataPoint>> {
    const result = await this.inner.resolve(symbols);
    return result.data;
  }
}
