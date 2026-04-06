/**
 * Metric Engine — Orchestrates data fetching and metric computation.
 *
 * The engine:
 *   1. Accepts a list of metric IDs to compute for a symbol
 *   2. Deduplicates input requirements across all requested metrics
 *   3. Batches data fetches by source (quote, indicator, fundamental, ohlcv, etc.)
 *   4. Runs each metric's compute function with resolved inputs
 *   5. Returns computed values with full provenance metadata
 *
 * All external data access goes through existing repositories and resolvers
 * that implement L1/L2/L3 caching with degradation tracking.
 */

import type { Container } from '../../container.js';
import { MarketDataResolver } from '../../modules/chat/market-data-resolver.js';
import {
  METRIC_REGISTRY,
  type ComputedMetric,
  type MetricInputs,
  type MetricProvenance,
} from './metric-registry.js';
import { pricesToReturns } from './risk-computations.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface MetricComputeResult {
  metrics: Map<string, ComputedMetric | null>;
  /** Aggregated provenance from all computed metrics. */
  provenance: MetricProvenance[];
}

// ─── Input Source Categories ────────────────────────────────────────────────

/**
 * Maps input key prefixes to the data source that resolves them.
 * The engine groups inputs by prefix and makes one batch call per source.
 */
type InputCategory =
  | 'quote'         // quote_* → MarketDataResolver
  | 'indicator'     // indicator_* → marketRepo.getIndicators()
  | 'fundamental'   // fundamental_* → financialsRepo
  | 'ohlcv'         // ohlcv_* → ohlcvRepo.findBars()
  | 'sentiment'     // sentiment_* → marketRepo.getLatestSentiment()
  | 'economic'      // economic_* → economicIndicatorRepo
  | 'earnings'      // earnings_* → earningsCalendarRepo
  | 'sector'        // sector_* → marketRepo.getLatestSectorPerformance()
  | 'news';         // news_* → marketRepo.findNews()

function categorizeInput(inputKey: string): InputCategory {
  const prefix = inputKey.split('_')[0] as InputCategory;
  const valid: InputCategory[] = ['quote', 'indicator', 'fundamental', 'ohlcv', 'sentiment', 'economic', 'earnings', 'sector', 'news'];
  return valid.includes(prefix) ? prefix : 'quote';
}

// ─── Engine ─────────────────────────────────────────────────────────────────

export class MetricEngine {
  private container: Container;
  private resolver: MarketDataResolver;

  constructor(container: Container) {
    this.container = container;
    this.resolver = new MarketDataResolver(container);
  }

  /**
   * Compute a batch of metrics for a single symbol.
   * Deduplicates input fetches and batches by data source.
   */
  async computeMetrics(
    symbol: string,
    metricIds: string[],
  ): Promise<MetricComputeResult> {
    const results = new Map<string, ComputedMetric | null>();
    const provenance: MetricProvenance[] = [];

    // 1. Collect all unique input keys needed
    const definitions = metricIds
      .map(id => METRIC_REGISTRY.get(id))
      .filter(Boolean);

    if (definitions.length === 0) {
      return { metrics: results, provenance };
    }

    const allInputKeys = new Set<string>();
    for (const def of definitions) {
      for (const input of def!.inputs) {
        allInputKeys.add(input);
      }
    }

    // 2. Group inputs by category for batched fetching
    const categories = new Map<InputCategory, Set<string>>();
    for (const key of allInputKeys) {
      const cat = categorizeInput(key);
      if (!categories.has(cat)) categories.set(cat, new Set());
      categories.get(cat)!.add(key);
    }

    // 3. Resolve all inputs in parallel
    const resolvedInputs: MetricInputs = {};
    const fetchPromises: Promise<void>[] = [];

    for (const [category, keys] of categories) {
      fetchPromises.push(
        this.resolveInputCategory(symbol, category, keys, resolvedInputs)
          .catch(err => {
            // On fetch failure, leave inputs unresolved (metrics will return null)
            console.warn(`[metric-engine] Failed to resolve ${category} inputs for ${symbol}:`, err);
          }),
      );
    }

    await Promise.all(fetchPromises);

    // 4. Compute each metric
    for (const def of definitions) {
      try {
        const result = def!.compute(resolvedInputs);
        results.set(def!.id, result);
        if (result?.provenance) {
          provenance.push(result.provenance);
        }
      } catch (err) {
        console.warn(`[metric-engine] Compute error for ${def!.id}:`, err);
        results.set(def!.id, null);
      }
    }

    return { metrics: results, provenance };
  }

  /**
   * Compute metrics for multiple symbols (e.g., comparison table).
   * Each symbol gets its own independent batch.
   */
  async computeMetricsMulti(
    symbols: string[],
    metricIds: string[],
  ): Promise<Map<string, MetricComputeResult>> {
    const results = new Map<string, MetricComputeResult>();
    const promises = symbols.map(async (symbol) => {
      const result = await this.computeMetrics(symbol, metricIds);
      results.set(symbol, result);
    });
    await Promise.all(promises);
    return results;
  }

  // ─── Input Resolution by Category ───────────────────────────────────────

  private async resolveInputCategory(
    symbol: string,
    category: InputCategory,
    _keys: Set<string>,
    target: MetricInputs,
  ): Promise<void> {
    const now = new Date().toISOString();

    switch (category) {
      case 'quote': {
        const resolved = await this.resolver.resolve([symbol]);
        const data = resolved.data[symbol.toUpperCase()];
        if (data) {
          target.quote_price = data.price;
          target.quote_previous_close = data.price / (1 + (data.change_1d_pct / 100));
          target.quote_change = data.change_1d;
          target.quote_change_pct = data.change_1d_pct;
          target.quote_market_cap = data.market_cap;
          target.quote_pe_ratio = data.pe_ratio;
          target.quote_volume = data.volume_avg;
          target.quote_name = data.name;
          target.quote_sector = data.sector;
          // Provenance metadata
          target.quote_price_source = resolved.data_source;
          target.quote_price_timestamp = now;
        }
        break;
      }

      case 'indicator': {
        // L2: Check DB cache first
        const cached = await this.container.marketRepo.getIndicators(symbol);
        const INDICATOR_STALE_MS = 30 * 60 * 1000; // 30 minutes
        const isStale = !cached || (Date.now() - new Date(cached.updatedAt).getTime() > INDICATOR_STALE_MS);

        let indicatorData: Record<string, unknown> | null = null;
        let dataSource = 'cache';

        if (cached && !isStale) {
          indicatorData = cached.indicatorData as Record<string, unknown>;
          dataSource = cached.source ?? 'cache';
        } else {
          // L3: Fetch from live API via MarketAdapterManager
          try {
            const fresh = await this.container.marketAdapters.fetchIndicators(symbol, ['sma', 'rsi', 'macd']);
            const freshData: Record<string, unknown> = {};
            if (fresh.sma20 != null) freshData.sma_20 = fresh.sma20;
            if (fresh.sma50 != null) freshData.sma_50 = fresh.sma50;
            if (fresh.sma200 != null) freshData.sma_200 = fresh.sma200;
            if (fresh.rsi14 != null) freshData.rsi_14 = fresh.rsi14;
            if (fresh.macd) freshData.macd = fresh.macd;
            if (fresh.bollinger) freshData.bollinger = fresh.bollinger;

            // Cache to DB for future use
            await this.container.marketRepo.upsertIndicators({
              symbol,
              indicatorData: freshData,
              source: 'adapter',
            });
            indicatorData = freshData;
            dataSource = 'live';
          } catch (err) {
            // Fall back to stale cache if API fails
            if (cached) {
              indicatorData = cached.indicatorData as Record<string, unknown>;
              dataSource = 'cache_stale';
            } else {
              console.warn(`[metric-engine] No indicator data available for ${symbol}:`, err);
            }
          }
        }

        if (indicatorData) {
          target.indicator_rsi = this.extractIndicatorValue(indicatorData, 'rsi', 'rsi')
            ?? this.extractNum(indicatorData, 'rsi_14');
          target.indicator_sma20 = this.extractIndicatorValue(indicatorData, 'sma', 'sma', 20)
            ?? this.extractNum(indicatorData, 'sma_20');
          target.indicator_sma50 = this.extractIndicatorValue(indicatorData, 'sma', 'sma', 50)
            ?? this.extractNum(indicatorData, 'sma_50');
          target.indicator_sma200 = this.extractIndicatorValue(indicatorData, 'sma', 'sma', 200)
            ?? this.extractNum(indicatorData, 'sma_200');
          // MACD: handle both nested object and flat formats
          const macdObj = indicatorData.macd as { value?: number; signal?: number; histogram?: number } | undefined;
          if (macdObj && typeof macdObj === 'object') {
            target.indicator_macd = macdObj.value ?? null;
            target.indicator_macd_signal = macdObj.signal ?? null;
            target.indicator_macd_histogram = macdObj.histogram ?? null;
          } else {
            target.indicator_macd = this.extractIndicatorValue(indicatorData, 'macd', 'macd');
            target.indicator_macd_signal = this.extractIndicatorValue(indicatorData, 'macd', 'macd_signal');
            target.indicator_macd_histogram = this.extractIndicatorValue(indicatorData, 'macd', 'macd_hist');
          }
          // Bollinger: handle both nested object and flat formats
          const bbObj = indicatorData.bollinger as { upper?: number; middle?: number; lower?: number } | undefined;
          if (bbObj && typeof bbObj === 'object') {
            target.indicator_bb_upper = bbObj.upper ?? null;
            target.indicator_bb_middle = bbObj.middle ?? null;
            target.indicator_bb_lower = bbObj.lower ?? null;
          } else {
            target.indicator_bb_upper = this.extractIndicatorValue(indicatorData, 'bbands', 'upper_band');
            target.indicator_bb_middle = this.extractIndicatorValue(indicatorData, 'bbands', 'middle_band');
            target.indicator_bb_lower = this.extractIndicatorValue(indicatorData, 'bbands', 'lower_band');
          }
          // Provenance
          target.indicator_rsi_source = dataSource;
          target.indicator_rsi_timestamp = now;
        }
        break;
      }

      case 'fundamental': {
        // Get latest income statement for revenue, earnings, dividends
        const income = await this.container.financialsRepo.getLatest(symbol, 'income');
        if (income) {
          const data = income.data as Record<string, unknown> | undefined;
          if (data) {
            target.fundamental_revenue_ttm = this.numField(data, 'revenue', 'totalRevenue');
            target.fundamental_net_income = this.numField(data, 'netIncome', 'net_income');
            target.fundamental_eps = this.numField(data, 'eps', 'earningsPerShare');
            target.fundamental_annual_dividend = this.numField(data, 'dividendPerShare', 'annual_dividend');
            target.fundamental_total_dividends = this.numField(data, 'dividendsPaid', 'totalDividends');
            target.fundamental_revenue_ttm_source = 'financials_repo';
            target.fundamental_revenue_ttm_timestamp = income.createdAt ?? now;
          }
        }
        // Get prior year for growth calculations
        const priorStatements = await this.container.financialsRepo.findBySymbol(symbol, 'income', 'annual', 2);
        if (priorStatements.length >= 2) {
          const prior = priorStatements[1]!.data as Record<string, unknown> | undefined;
          if (prior) {
            target.fundamental_revenue_prior = this.numField(prior, 'revenue', 'totalRevenue');
          }
        }
        // Market cap from quote (already resolved if quote category was requested)
        if (target.quote_market_cap != null) {
          target.fundamental_market_cap = this.parseMarketCap(String(target.quote_market_cap));
        }
        break;
      }

      case 'ohlcv': {
        const today = new Date().toISOString().split('T')[0]!;
        const yearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]!;

        // L2: Try DB cache first
        let bars = await this.container.ohlcvRepo.findBars(symbol, yearAgo, today, 'daily');

        // L3: If DB is empty or very stale, fetch from live API
        if (bars.length < 20) {
          try {
            const freshBars = await this.container.marketAdapters.fetchHistoricalBars(symbol, yearAgo, today, 'daily');
            if (freshBars.length > 0) {
              // Cache to DB
              await this.container.ohlcvRepo.upsertBars(
                freshBars.map(b => ({
                  symbol,
                  barDate: b.date,
                  timeframe: 'daily' as const,
                  open: String(b.open),
                  high: String(b.high),
                  low: String(b.low),
                  close: String(b.close),
                  volume: b.volume,
                  source: 'metric_engine',
                })),
              );
              bars = await this.container.ohlcvRepo.findBars(symbol, yearAgo, today, 'daily');
            }
          } catch (err) {
            console.warn(`[metric-engine] Failed to fetch OHLCV from API for ${symbol}:`, err);
            // Continue with whatever bars we have (even if < 20)
          }
        }

        if (bars.length > 0) {
          const closes = bars.map(b => Number(b.close));
          const highs = bars.map(b => Number(b.high));
          const lows = bars.map(b => Number(b.low));
          const returns = pricesToReturns(closes);

          target.ohlcv_close_prices = closes;
          target.ohlcv_daily_returns = returns;
          target.ohlcv_highs_20d = highs.slice(-20);
          target.ohlcv_lows_20d = lows.slice(-20);
          target.ohlcv_close_prices_source = bars.length >= 20 ? 'ohlcv_repo' : 'ohlcv_partial';
          target.ohlcv_close_prices_timestamp = bars[bars.length - 1]!.barDate ?? now;

          // Also resolve market benchmark (SPY) for beta calculation
          if (_keys.has('ohlcv_market_returns')) {
            let spyBars = await this.container.ohlcvRepo.findBars('SPY', yearAgo, today, 'daily');
            if (spyBars.length < 20) {
              try {
                const freshSpy = await this.container.marketAdapters.fetchHistoricalBars('SPY', yearAgo, today, 'daily');
                if (freshSpy.length > 0) {
                  await this.container.ohlcvRepo.upsertBars(
                    freshSpy.map(b => ({
                      symbol: 'SPY',
                      barDate: b.date,
                      timeframe: 'daily' as const,
                      open: String(b.open),
                      high: String(b.high),
                      low: String(b.low),
                      close: String(b.close),
                      volume: b.volume,
                      source: 'metric_engine',
                    })),
                  );
                  spyBars = await this.container.ohlcvRepo.findBars('SPY', yearAgo, today, 'daily');
                }
              } catch {
                // SPY fetch failed — beta calculation will be skipped
              }
            }
            if (spyBars.length > 0) {
              const spyCloses = spyBars.map(b => Number(b.close));
              target.ohlcv_market_returns = pricesToReturns(spyCloses);
            }
          }
        }
        break;
      }

      case 'sentiment': {
        const sentiment = await this.container.marketRepo.getLatestSentiment();
        if (sentiment) {
          target.sentiment_fear_greed = sentiment.fearGreedIndex ?? null;
          target.sentiment_fear_greed_source = 'market_repo';
          target.sentiment_fear_greed_timestamp = sentiment.createdAt ?? now;
        }
        break;
      }

      case 'economic': {
        const indicators = ['GDP', 'CPI', 'FED_FUNDS_RATE', 'UNEMPLOYMENT'];
        const mapping: Record<string, string> = {
          GDP: 'economic_gdp',
          CPI: 'economic_cpi',
          FED_FUNDS_RATE: 'economic_fed_rate',
          UNEMPLOYMENT: 'economic_unemployment',
        };
        for (const name of indicators) {
          const row = await this.container.economicIndicatorRepo.getLatest(name);
          if (row) {
            const key = mapping[name]!;
            target[key] = Number(row.value);
            target[`${key}_source`] = 'economic_indicator_repo';
            target[`${key}_timestamp`] = row.createdAt ?? now;
          }
        }
        break;
      }

      case 'earnings': {
        const entry = await this.container.earningsCalendarRepo.getLatest(symbol);
        if (entry) {
          target.earnings_eps_estimate = entry.epsEstimate;
          target.earnings_eps_actual = entry.epsActual;
          target.earnings_revenue_estimate = entry.revenueEstimate;
          target.earnings_revenue_actual = entry.revenueActual;
          target.earnings_date = entry.earningsDate;
          target.earnings_eps_estimate_source = 'earnings_calendar_repo';
          target.earnings_eps_estimate_timestamp = entry.createdAt ?? now;
        }
        break;
      }

      case 'sector': {
        const sectors = await this.container.marketRepo.getLatestSectorPerformance();
        if (sectors.length > 0) {
          target.sector_performance = sectors.map(s => ({
            name: s.sector,
            change_pct: Number(s.changePct),
          }));
          target.sector_performance_source = 'market_repo';
          target.sector_performance_timestamp = sectors[0]!.createdAt ?? now;
        }
        break;
      }

      case 'news': {
        // L2: Check DB cache first
        const articles = await this.container.marketRepo.findNews(20, 0, symbol);
        if (articles.length > 0) {
          target.news_articles = articles;
          target.news_articles_source = 'market_repo';
          target.news_articles_timestamp = now;
        } else {
          // L3: Fetch from live API
          try {
            const freshNews = await this.container.marketAdapters.fetchNews({
              symbols: symbol ? [symbol] : undefined,
              limit: 20,
            });
            if (freshNews.length > 0) {
              // Cache to DB
              await this.container.marketRepo.insertNews(
                freshNews.map(item => ({
                  title: item.title,
                  summary: item.summary ?? '',
                  sourceName: item.sourceName,
                  sourceUrl: item.sourceUrl,
                  publishedAt: item.publishedAt,
                  symbols: item.symbols,
                  sentiment: (item.sentiment ?? 'neutral') as 'positive' | 'neutral' | 'negative',
                  relevanceScore: item.relevanceScore != null ? String(item.relevanceScore) : '0',
                })),
              );
              target.news_articles = freshNews;
              target.news_articles_source = 'live';
              target.news_articles_timestamp = now;
            }
          } catch (err) {
            console.warn(`[metric-engine] Failed to fetch news from API for ${symbol}:`, err);
          }
        }
        break;
      }
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  /** Extract a value from nested indicator data (handles multiple storage formats). */
  private extractIndicatorValue(
    data: Record<string, unknown>,
    indicatorName: string,
    fieldName: string,
    period?: number,
  ): number | null {
    // Format 1: { sma: { sma: 150.5 } } or { rsi: { rsi: 55.3 } }
    const group = data[indicatorName] as Record<string, unknown> | undefined;
    if (group) {
      // Check for period-specific keys: sma_20, sma_50, etc.
      if (period != null) {
        const periodKey = `${fieldName}_${period}`;
        if (group[periodKey] != null) return Number(group[periodKey]);
        // Also try the generic field if only one period exists
        if (Object.keys(group).length === 1) {
          const val = Object.values(group)[0];
          return val != null ? Number(val) : null;
        }
      }
      if (group[fieldName] != null) return Number(group[fieldName]);
    }
    // Format 2: flat { rsi: 55.3, sma20: 150.5 }
    const flatKey = period != null ? `${fieldName}${period}` : fieldName;
    if (data[flatKey] != null) return Number(data[flatKey]);
    return null;
  }

  /** Extract a simple numeric value from a flat data object. */
  private extractNum(data: Record<string, unknown>, key: string): number | null {
    const v = data[key];
    if (v == null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  /** Try multiple field name variants and return the numeric value. */
  private numField(data: Record<string, unknown>, ...keys: string[]): number | null {
    for (const key of keys) {
      if (data[key] != null) {
        const v = Number(data[key]);
        if (Number.isFinite(v)) return v;
      }
    }
    return null;
  }

  /** Parse market cap strings like "2.5T", "150B", "12M" to numbers. */
  private parseMarketCap(str: string): number | null {
    const cleaned = str.replace(/[$,\s]/g, '').toUpperCase();
    const match = cleaned.match(/^([\d.]+)([TBMK]?)$/);
    if (!match) return null;
    const num = parseFloat(match[1]!);
    const suffix = match[2] ?? '';
    const multipliers: Record<string, number> = { T: 1e12, B: 1e9, M: 1e6, K: 1e3 };
    return num * (multipliers[suffix] ?? 1);
  }
}
