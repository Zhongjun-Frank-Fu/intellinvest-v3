import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail, type DegradationMeta } from '../../utils/envelope.js';
import { parsePagination, paginationOffset } from '../../utils/pagination.js';
import { CACHE_TTL } from '../../utils/market-cache.js';
import {
  FRESHNESS_QUOTE_FRESH_SEC,
  FRESHNESS_SNAPSHOT_FRESH_MIN,
  FRESHNESS_OHLCV_STALE_MIN,
} from '@intellinvest/config';

const SYMBOL_RE = /^[A-Z0-9.]{1,10}$/;
/** Per-endpoint TTL policies, derived from centralized freshness constants.
 *  QUOTE → 60s (live quotes turn over fast during trading hours).
 *  DATA  → 5min — threshold for snapshot/indicators/sectors/movers to be flagged `degraded`.
 *          Tied to SNAPSHOT "acceptable" divided by 6 to stay tight in intraday. */
const QUOTE_CACHE_MS = FRESHNESS_QUOTE_FRESH_SEC * 1000;
const DATA_CACHE_MS = (FRESHNESS_SNAPSHOT_FRESH_MIN / 2) * 60 * 1000;

function isStale(updatedAt: string | undefined, maxAgeMs: number): boolean {
  if (!updatedAt) return true;
  return Date.now() - new Date(updatedAt).getTime() > maxAgeMs;
}

export async function marketRoutes(app: FastifyInstance, container: Container) {
  const { marketRepo, marketAdapters } = container;

  // ── Existing endpoints ──

  // Market endpoints are public (no auth required — market data is not user-specific)

  // GET /snapshot — latest market snapshot
  app.get('/snapshot', async (request, reply) => {
    const snapshot = await marketRepo.getLatestSnapshot();
    if (!snapshot) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'No market snapshot available');
    }
    const age = snapshot.createdAt ? Date.now() - new Date(snapshot.createdAt).getTime() : 0;
    const stale = age > DATA_CACHE_MS;
    reply.header('Cache-Control', 'public, max-age=60');
    return ok(request, { snapshot }, undefined, {
      degraded: stale,
      data_source: stale ? 'cache' : 'live',
      data_age_ms: age,
    });
  });

  // GET /snapshots — recent snapshot history
  app.get('/snapshots', async (request, reply) => {
    const snapshots = await marketRepo.findRecentSnapshots(10);
    const oldest = snapshots.length > 0 ? snapshots[snapshots.length - 1]! : undefined;
    const age = oldest?.createdAt ? Date.now() - new Date(oldest.createdAt).getTime() : 0;
    reply.header('Cache-Control', 'public, max-age=60');
    return ok(request, { snapshots }, undefined, {
      degraded: false,
      data_source: 'cache',
      data_age_ms: age,
    });
  });

  // GET /news — recent news (L2 DB → L3 adapter if empty)
  app.get('/news', async (request, reply) => {
    const { page, pageSize } = parsePagination(request);
    const query = request.query as Record<string, string>;
    const symbol = query.symbol;

    let [items, total] = await Promise.all([
      marketRepo.findNews(pageSize, paginationOffset({ page, pageSize }), symbol),
      marketRepo.countNews(),
    ]);

    let dataSource: 'live' | 'cache' = 'cache';
    let degraded = false;

    // If DB is empty or has very few articles, fetch from adapter
    if (total < 5) {
      try {
        const fresh = await marketAdapters.fetchNews({
          symbols: symbol ? [symbol] : undefined,
          limit: 20,
        });
        if (fresh.length > 0) {
          await marketRepo.insertNews(
            fresh.map((n) => ({
              title: n.title,
              summary: n.summary,
              sourceName: n.sourceName,
              sourceUrl: n.sourceUrl,
              publishedAt: n.publishedAt,
              relevanceScore: String(n.relevanceScore ?? '0.5'),
              symbols: n.symbols,
              sentiment: (n.sentiment ?? 'neutral') as 'positive' | 'neutral' | 'negative',
            })),
          );
          // Re-query after insert
          [items, total] = await Promise.all([
            marketRepo.findNews(pageSize, paginationOffset({ page, pageSize }), symbol),
            marketRepo.countNews(),
          ]);
          dataSource = 'live';
        }
      } catch {
        // Adapter failure — return whatever we have
        degraded = true;
      }
    }

    const newest = items.length > 0 ? items[0]! : undefined;
    const newsAge = (newest as any)?.publishedAt
      ? Date.now() - new Date((newest as any).publishedAt).getTime()
      : 0;

    reply.header('Cache-Control', 'public, max-age=300');
    return ok(request, { news: items }, { total, page, page_size: pageSize }, {
      degraded,
      data_source: dataSource,
      data_age_ms: newsAge,
    });
  });

  // GET /sentiment — latest sentiment snapshot
  app.get('/sentiment', async (request, reply) => {
    const sentiment = await marketRepo.getLatestSentiment();
    if (!sentiment) {
      reply.status(404);
      return fail(request, 'NOT_FOUND', 'No sentiment data available');
    }
    const age = sentiment.createdAt ? Date.now() - new Date(sentiment.createdAt).getTime() : 0;
    const stale = age > DATA_CACHE_MS;
    return ok(request, { sentiment }, undefined, {
      degraded: stale,
      data_source: stale ? 'cache' : 'live',
      data_age_ms: age,
    });
  });

  // GET /sentiment/history — sentiment history
  app.get('/sentiment/history', async (request) => {
    const history = await marketRepo.findSentimentHistory(30);
    const latest = history.length > 0 ? history[0]! : undefined;
    const age = (latest as any)?.createdAt
      ? Date.now() - new Date((latest as any).createdAt).getTime()
      : 0;
    return ok(request, { history }, undefined, {
      degraded: false,
      data_source: 'cache',
      data_age_ms: age,
    });
  });

  // ── New endpoints ──

  // GET /quote/:symbol — single stock quote (L1 → L2 → L3 cache-through)
  app.get('/quote/:symbol', async (request, reply) => {
    const { symbol } = request.params as { symbol: string };
    if (!SYMBOL_RE.test(symbol)) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Invalid symbol format');
    }

    // L1: in-memory cache
    const l1Key = `quote:${symbol}`;
    const l1Hit = container.marketCache.get<Record<string, unknown>>(l1Key);
    if (l1Hit) {
      reply.header('Cache-Control', 'public, max-age=30');
      return ok(request, { quote: l1Hit }, undefined, { data_source: 'cache' });
    }

    // L2: SQLite cache
    const cached = await marketRepo.getQuote(symbol);
    if (cached && !isStale(cached.updatedAt, QUOTE_CACHE_MS)) {
      container.marketCache.set(l1Key, cached, CACHE_TTL.QUOTE);
      reply.header('Cache-Control', 'public, max-age=30');
      return ok(request, { quote: cached }, undefined, { data_source: 'cache' });
    }

    // L3: External API
    try {
      const fresh = await marketAdapters.fetchQuote(symbol);
      await marketRepo.upsertQuote({
        symbol: fresh.symbol,
        price: String(fresh.price),
        change: String(fresh.change),
        changePct: String(fresh.changePct),
        volume: fresh.volume,
        marketCap: fresh.marketCap != null ? String(fresh.marketCap) : undefined,
        peRatio: fresh.peRatio != null ? String(fresh.peRatio) : undefined,
        dayHigh: String(fresh.dayHigh),
        dayLow: String(fresh.dayLow),
        open: String(fresh.open),
        previousClose: String(fresh.previousClose),
      });
      const updated = await marketRepo.getQuote(symbol);
      if (updated) container.marketCache.set(l1Key, updated, CACHE_TTL.QUOTE);
      reply.header('Cache-Control', 'public, max-age=30');
      return ok(request, { quote: updated }, undefined, { data_source: 'live' });
    } catch {
      // T-008: Return stale cache with degradation metadata
      if (cached) {
        const ageMs = Date.now() - new Date(cached.updatedAt).getTime();
        reply.header('Cache-Control', 'public, max-age=30');
        return ok(request, { quote: cached }, undefined, {
          degraded: true,
          data_source: 'cache',
          data_age_ms: ageMs,
        });
      }
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'Market data temporarily unavailable');
    }
  });

  // GET /quotes?symbols=AAPL,MSFT,NVDA — batch quotes (max 50)
  app.get('/quotes', async (request, reply) => {
    const query = request.query as Record<string, string>;
    const symbolsRaw = query.symbols;
    if (!symbolsRaw) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'symbols query parameter is required');
    }
    const symbols = symbolsRaw.split(',').map((s) => s.trim()).filter(Boolean);
    if (symbols.length === 0 || symbols.length > 50) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Provide 1-50 comma-separated symbols');
    }
    if (!symbols.every((s) => SYMBOL_RE.test(s))) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Invalid symbol format');
    }

    // Check cache for all
    const cached = await marketRepo.getQuotes(symbols);
    const cachedMap = new Map(cached.map((q) => [q.symbol, q]));
    const staleSymbols = symbols.filter((s) => {
      const c = cachedMap.get(s);
      return !c || isStale(c.updatedAt, QUOTE_CACHE_MS);
    });

    let degraded = false;
    let dataSource: 'live' | 'cache' = staleSymbols.length === 0 ? 'cache' : 'live';

    if (staleSymbols.length > 0) {
      try {
        const fresh = await marketAdapters.fetchQuotes(staleSymbols);
        await marketRepo.upsertQuotes(
          fresh.map((f) => ({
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
        );
      } catch {
        // Partial failure OK — return whatever we have cached
        degraded = true;
        dataSource = 'cache';
      }
    }

    const quotes = await marketRepo.getQuotes(symbols);
    const oldestUpdate = quotes.reduce((oldest, q) => {
      const t = q.updatedAt ? new Date(q.updatedAt).getTime() : 0;
      return t < oldest ? t : oldest;
    }, Date.now());
    const ageMs = Date.now() - oldestUpdate;

    return ok(request, { quotes }, undefined, {
      degraded,
      data_source: dataSource,
      data_age_ms: ageMs,
    });
  });

  // GET /indicators/:symbol — technical indicators (L1 → L2 → L3)
  app.get('/indicators/:symbol', async (request, reply) => {
    const { symbol } = request.params as { symbol: string };
    if (!SYMBOL_RE.test(symbol)) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', 'Invalid symbol format');
    }

    // L1
    const l1Key = `ind:${symbol}`;
    const l1Hit = container.marketCache.get<Record<string, unknown>>(l1Key);
    if (l1Hit) return ok(request, { indicators: l1Hit }, undefined, { data_source: 'cache' });

    // L2
    const cached = await marketRepo.getIndicators(symbol);
    if (cached && !isStale(cached.updatedAt, DATA_CACHE_MS)) {
      container.marketCache.set(l1Key, cached, CACHE_TTL.INDICATOR);
      return ok(request, { indicators: cached }, undefined, { data_source: 'cache' });
    }

    // L3
    try {
      const fresh = await marketAdapters.fetchIndicators(symbol, ['sma', 'rsi', 'macd']);
      const indicatorData: Record<string, unknown> = {};
      if (fresh.sma20 != null) indicatorData.sma_20 = fresh.sma20;
      if (fresh.sma50 != null) indicatorData.sma_50 = fresh.sma50;
      if (fresh.sma200 != null) indicatorData.sma_200 = fresh.sma200;
      if (fresh.rsi14 != null) indicatorData.rsi_14 = fresh.rsi14;
      if (fresh.macd) indicatorData.macd = fresh.macd;
      if (fresh.bollinger) indicatorData.bollinger = fresh.bollinger;

      await marketRepo.upsertIndicators({ symbol, indicatorData, source: 'adapter' });
      const updated = await marketRepo.getIndicators(symbol);
      if (updated) container.marketCache.set(l1Key, updated, CACHE_TTL.INDICATOR);
      return ok(request, { indicators: updated }, undefined, { data_source: 'live' });
    } catch {
      // T-008: Degradation transparency
      if (cached) {
        const ageMs = Date.now() - new Date(cached.updatedAt).getTime();
        return ok(request, { indicators: cached }, undefined, {
          degraded: true,
          data_source: 'cache',
          data_age_ms: ageMs,
        });
      }
      reply.status(503);
      return fail(request, 'SERVICE_UNAVAILABLE', 'Indicator data temporarily unavailable');
    }
  });

  // GET /sectors — sector performance (L1 → L2 → L3, daily refresh)
  app.get('/sectors', async (request, reply) => {
    // L1 (only use cache if non-empty)
    const l1Key = 'sectors';
    const l1Hit = container.marketCache.get<unknown[]>(l1Key);
    if (l1Hit && l1Hit.length > 0) {
      reply.header('Cache-Control', 'public, max-age=300');
      return ok(request, { sectors: l1Hit }, undefined, { data_source: 'cache' });
    }

    // L2
    const cached = await marketRepo.getLatestSectorPerformance();
    const today = new Date().toISOString().split('T')[0]!;

    if (cached.length > 0 && cached[0]!.snapshotDate === today) {
      container.marketCache.set(l1Key, cached, CACHE_TTL.SECTOR);
      reply.header('Cache-Control', 'public, max-age=300');
      return ok(request, { sectors: cached }, undefined, { data_source: 'cache' });
    }

    try {
      const fresh = await marketAdapters.fetchSectorPerformance();
      await marketRepo.insertSectorPerformance(
        fresh.map((s) => ({
          sector: s.sector,
          changePct: String(s.changePct),
          snapshotDate: today,
        })),
      );
      const updated = await marketRepo.getLatestSectorPerformance();
      if (updated.length > 0) container.marketCache.set(l1Key, updated, CACHE_TTL.SECTOR);
      reply.header('Cache-Control', 'public, max-age=300');
      return ok(request, { sectors: updated }, undefined, { data_source: 'live' });
    } catch {
      // T-008: Degradation transparency
      if (cached.length > 0) {
        reply.header('Cache-Control', 'public, max-age=300');
        return ok(request, { sectors: cached }, undefined, {
          degraded: true,
          data_source: 'cache',
        });
      }
      return ok(request, { sectors: [] }, undefined, { data_source: 'mock' });
    }
  });

  // GET /movers?type=gainer|loser — top gainers/losers (cache-through)
  app.get('/movers', async (request, reply) => {
    const query = request.query as Record<string, string>;
    const type = query.type as 'gainer' | 'loser' | undefined;
    const today = new Date().toISOString().split('T')[0]!;

    const cached = await marketRepo.getLatestMovers(type);
    if (cached.length > 0 && cached[0]!.snapshotDate === today) {
      reply.header('Cache-Control', 'public, max-age=300');
      return ok(request, { movers: cached }, undefined, {
        degraded: false,
        data_source: 'cache',
        data_age_ms: 0,
      });
    }

    try {
      const fresh = await marketAdapters.fetchMarketMovers();
      const moversToInsert = [
        ...fresh.gainers.map((m) => ({
          symbol: m.symbol,
          name: m.name,
          price: String(m.price),
          changePct: String(m.changePct),
          volume: m.volume,
          moverType: 'gainer' as const,
          snapshotDate: today,
        })),
        ...fresh.losers.map((m) => ({
          symbol: m.symbol,
          name: m.name,
          price: String(m.price),
          changePct: String(m.changePct),
          volume: m.volume,
          moverType: 'loser' as const,
          snapshotDate: today,
        })),
      ];
      await marketRepo.insertMovers(moversToInsert);
      const updated = await marketRepo.getLatestMovers(type);
      reply.header('Cache-Control', 'public, max-age=300');
      return ok(request, { movers: updated }, undefined, {
        degraded: false,
        data_source: 'live',
        data_age_ms: 0,
      });
    } catch {
      if (cached.length > 0) {
        const snapshotDate = cached[0]!.snapshotDate;
        const age = snapshotDate ? Date.now() - new Date(snapshotDate).getTime() : 0;
        reply.header('Cache-Control', 'public, max-age=300');
        return ok(request, { movers: cached }, undefined, {
          degraded: true,
          data_source: 'cache',
          data_age_ms: age,
        });
      }
      return ok(request, { movers: [] }, undefined, {
        degraded: true,
        data_source: 'cache',
        data_age_ms: 0,
      });
    }
  });

  // GET /state — composite market state (snapshot + sentiment + sectors + movers)
  app.get('/state', async (request) => {
    const [snapshot, sentiment, sectors, gainers, losers, recentNews] = await Promise.all([
      marketRepo.getLatestSnapshot(),
      marketRepo.getLatestSentiment(),
      marketRepo.getLatestSectorPerformance(),
      marketRepo.getLatestMovers('gainer'),
      marketRepo.getLatestMovers('loser'),
      marketRepo.findNews(1),
    ]);

    const { computeDataFreshness } = await import('../../services/sensors/market-sensor.js');
    const freshness = computeDataFreshness(
      snapshot?.createdAt ?? null,
      sentiment?.createdAt ?? null,
      recentNews[0]?.publishedAt ?? null,
    );

    const isDegraded = freshness.status === 'stale' || freshness.status === 'expired';
    const ageMs = freshness.snapshot_age_minutes != null ? freshness.snapshot_age_minutes * 60_000 : 0;

    return ok(request, {
      snapshot,
      sentiment,
      sectors,
      movers: { gainers, losers },
      is_stale: isDegraded,
      data_age_minutes: freshness.snapshot_age_minutes,
      data_freshness: freshness,
    }, undefined, {
      degraded: isDegraded,
      data_source: isDegraded ? 'cache' : 'live',
      data_age_ms: ageMs,
    });
  });

  // ── Phase B: Layer A data routes ──────────────────────────

  // GET /ohlcv/:symbol — OHLCV bars with date range (routed through MarketDataGateway)
  app.get<{ Params: { symbol: string } }>('/ohlcv/:symbol', async (request, reply) => {
    const symbol = request.params.symbol.toUpperCase();
    if (!SYMBOL_RE.test(symbol)) return fail(request, 'VALIDATION_ERROR', 'Invalid symbol');

    const query = request.query as Record<string, string>;
    const timeframe = (['daily', 'weekly', 'monthly'] as const).includes(query.timeframe as any)
      ? (query.timeframe as 'daily' | 'weekly' | 'monthly')
      : 'daily';
    const to = query.to ?? new Date().toISOString().slice(0, 10);
    const from = query.from ?? new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
    const days = Math.max(
      1,
      Math.ceil((new Date(to).getTime() - new Date(from).getTime()) / 86400000),
    );

    reply.header('Cache-Control', 'public, max-age=3600');
    const staleMs = FRESHNESS_OHLCV_STALE_MIN * 60 * 1000;

    try {
      const result = await container.marketDataGateway.getBars(symbol, days, { timeframe });
      const routeDegraded = result.degraded || result.age_ms > staleMs;
      return ok(
        request,
        { symbol, timeframe, from, to, bars: result.data, count: result.data.length },
        undefined,
        {
          degraded: routeDegraded,
          data_source: result.source === 'live' ? 'live' : 'cache',
          data_age_ms: result.age_ms,
        },
      );
    } catch {
      // Gateway threw MarketDataUnavailableError — surface empty bars with degraded=true
      // (preserves backward compat: clients get 200 with a clear staleness signal rather than 503)
      return ok(
        request,
        { symbol, timeframe, from, to, bars: [], count: 0 },
        undefined,
        {
          degraded: true,
          data_source: 'cache',
          data_age_ms: 0,
        },
      );
    }
  });

  // GET /fundamentals/:symbol — financials, company profile, analyst ratings, earnings
  app.get<{ Params: { symbol: string } }>('/fundamentals/:symbol', async (request, reply) => {
    const symbol = request.params.symbol.toUpperCase();
    if (!SYMBOL_RE.test(symbol)) return fail(request, 'VALIDATION_ERROR', 'Invalid symbol');

    const query = request.query as Record<string, string>;
    const statementType = (['income', 'balance_sheet', 'cash_flow'] as const).includes(query.type as any)
      ? (query.type as 'income' | 'balance_sheet' | 'cash_flow')
      : 'income';
    const period = query.period === 'quarterly' ? 'quarterly' : 'annual' as const;

    const [financials, profile, ratings, latestEarnings] = await Promise.all([
      container.financialsRepo.findBySymbol(symbol, statementType, period, 5),
      container.companyProfileRepo.getProfile(symbol),
      container.analystRatingRepo.findBySymbol(symbol, 5),
      container.earningsCalendarRepo.getLatest(symbol),
    ]);

    const profileAge = (profile as any)?.updatedAt
      ? Date.now() - new Date((profile as any).updatedAt).getTime()
      : 0;
    reply.header('Cache-Control', 'public, max-age=86400');
    return ok(request, {
      symbol,
      profile: profile ?? null,
      financials: { type: statementType, period, statements: financials },
      ratings,
      earnings: latestEarnings,
    }, undefined, {
      degraded: false,
      data_source: 'cache',
      data_age_ms: profileAge,
    });
  });

  // GET /economic — economic indicators
  app.get('/economic', async (request) => {
    const query = request.query as Record<string, string>;
    const indicator = query.indicator;
    const limit = Math.min(parseInt(query.limit ?? '20', 10) || 20, 100);

    if (indicator) {
      const data = await container.economicIndicatorRepo.findByName(indicator, limit);
      const latest = data.length > 0 ? data[0]! : undefined;
      const age = (latest as any)?.releaseDate
        ? Date.now() - new Date((latest as any).releaseDate).getTime()
        : 0;
      return ok(request, { indicator, data, count: data.length }, undefined, {
        degraded: false,
        data_source: 'cache',
        data_age_ms: age,
      });
    }

    // Without specific indicator, return latest of common indicators
    const indicators = ['GDP', 'CPI', 'UNEMPLOYMENT', 'FED_FUNDS_RATE'];
    const data = await Promise.all(
      indicators.map(async (name) => {
        const latest = await container.economicIndicatorRepo.getLatest(name);
        return latest;
      }),
    );
    return ok(request, { data: data.filter(Boolean), count: data.filter(Boolean).length }, undefined, {
      degraded: false,
      data_source: 'cache',
      data_age_ms: 0,
    });
  });
}
