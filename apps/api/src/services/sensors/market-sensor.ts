/**
 * S2: Market Environment Sensor — Reads market data, synthesizes signals,
 * detects regime changes, computes sector heatmap.
 *
 * Fills the `relevant_signals` gap that M1 never populated.
 * Signal synthesis uses simple rule-based heuristics (v0.1 — no ML).
 */

import type { Container } from '../../container.js';
import type {
  MarketEnvironmentSnapshot,
  DataFreshness,
  SentimentSnapshot,
  SectorHeat,
  IndexData,
  SignalSummary,
  NewsSummary,
  VolatilityRegime,
  SensorDegradationMeta,
} from '@intellinvest/domain';
import {
  MARKET_RECENT_NEWS_LIMIT,
  MARKET_SIGNAL_RELEVANCE_THRESHOLD,
  FRESHNESS_SNAPSHOT_FRESH_MIN,
  FRESHNESS_SNAPSHOT_ACCEPTABLE_MIN,
  FRESHNESS_SNAPSHOT_STALE_MIN,
  FRESHNESS_SENTIMENT_FRESH_MIN,
  FRESHNESS_SENTIMENT_ACCEPTABLE_MIN,
  FRESHNESS_SENTIMENT_STALE_MIN,
  FRESHNESS_NEWS_FRESH_MIN,
  FRESHNESS_NEWS_ACCEPTABLE_MIN,
  FRESHNESS_NEWS_STALE_MIN,
} from '@intellinvest/config';

// ── Public API ───────────────────────────────────────────

/**
 * Sense the current market environment.
 * @param heldSymbols — symbols the user currently holds (for relevance filtering)
 */
export async function senseMarketEnvironment(
  heldSymbols: string[],
  container: Container,
): Promise<MarketEnvironmentSnapshot> {
  const { marketRepo } = container;

  // Track which data sources degraded (T-008: transparency)
  const degradedFields: string[] = [];

  // Fetch all market data in parallel
  const [
    currentSnapshot,
    previousSnapshots,
    sentiment,
    recentNews,
    sectorPerf,
  ] = await Promise.all([
    marketRepo.getLatestSnapshot(),
    marketRepo.findRecentSnapshots(2), // current + previous
    marketRepo.getLatestSentiment().catch(() => {
      degradedFields.push('sentiment');
      return null;
    }),
    marketRepo.findNews(MARKET_RECENT_NEWS_LIMIT),
    marketRepo.getLatestSectorPerformance().catch(() => {
      degradedFields.push('sector_heatmap');
      return [];
    }),
  ]);

  if (!currentSnapshot) {
    return emptyMarketSnapshot();
  }

  // Regime detection
  const regime = mapRegime(currentSnapshot.volatilityRegime);
  const previousSnapshot = previousSnapshots.length > 1 ? previousSnapshots[1] : null;
  const previousRegime = previousSnapshot ? mapRegime(previousSnapshot.volatilityRegime) : undefined;
  const regimeChanged = previousRegime !== undefined && regime !== previousRegime;

  // Sentiment snapshot
  const sentimentSnapshot = buildSentimentSnapshot(sentiment);

  // Key indices
  const keyIndices = currentSnapshot.indices as Record<string, IndexData>;

  // Sector heatmap
  const sectorHeatmap = buildSectorHeatmap(sectorPerf);

  // News digest
  const newsDigest = buildNewsDigest(recentNews);

  // Signal synthesis — the key new capability
  const signals = await synthesizeSignals(heldSymbols, container);

  // Data freshness assessment
  const freshness = computeDataFreshness(
    currentSnapshot.createdAt,
    sentiment?.createdAt ?? null,
    recentNews.length > 0 ? recentNews[0]!.publishedAt : null,
  );

  // Build degradation metadata (T-008)
  const meta: SensorDegradationMeta | undefined = degradedFields.length > 0
    ? { degraded_fields: degradedFields, detected_at: new Date().toISOString() }
    : undefined;

  return {
    snapshot_id: currentSnapshot.id,
    snapshot_time: `${currentSnapshot.snapshotDate}T${currentSnapshot.snapshotTime}`,
    regime,
    regime_changed: regimeChanged,
    previous_regime: previousRegime,
    sentiment: sentimentSnapshot,
    key_indices: keyIndices,
    relevant_signals: signals,
    sector_heatmap: sectorHeatmap,
    recent_news_digest: newsDigest,
    data_freshness: freshness,
    _meta: meta,
  };
}

// ── Signal Synthesis ────────────────────────────────────

/**
 * Synthesize market signals from multiple data sources.
 * v0.1: Simple rule-based heuristics. No ML models.
 * Filters to relevance >= MARKET_SIGNAL_RELEVANCE_THRESHOLD.
 */
async function synthesizeSignals(
  heldSymbols: string[],
  container: Container,
): Promise<SignalSummary[]> {
  const { marketRepo } = container;
  const signals: SignalSummary[] = [];

  // Process signals for each held symbol (with limits to avoid too many queries)
  const symbolsToCheck = heldSymbols.slice(0, 20);

  for (const symbol of symbolsToCheck) {
    // Technical indicator signals
    const techSignals = await synthesizeTechnicalSignals(symbol, marketRepo);
    signals.push(...techSignals);

    // Analyst rating signals
    const ratingSignals = await synthesizeAnalystSignals(symbol, container);
    signals.push(...ratingSignals);

    // Earnings calendar signals
    const earningsSignals = await synthesizeEarningsSignals(symbol, container);
    signals.push(...earningsSignals);
  }

  // Economic indicator signals (not per-symbol)
  const econSignals = await synthesizeEconomicSignals(container);
  signals.push(...econSignals);

  // News-based signals (cluster by symbol)
  const newsSignals = await synthesizeNewsSignals(heldSymbols, container);
  signals.push(...newsSignals);

  // Sector rotation signals
  const sectorSignals = await synthesizeSectorSignals(heldSymbols, container);
  signals.push(...sectorSignals);

  // Filter by relevance threshold and deduplicate
  return signals
    .filter(s => s.relevance_score >= MARKET_SIGNAL_RELEVANCE_THRESHOLD)
    .slice(0, 20); // Hard cap for token optimization
}

async function synthesizeTechnicalSignals(
  symbol: string,
  marketRepo: Container['marketRepo'],
): Promise<SignalSummary[]> {
  const signals: SignalSummary[] = [];

  try {
    const indicators = await marketRepo.getIndicators(symbol);
    if (!indicators) return signals;

    const data = indicators.indicatorData as Record<string, unknown>;
    const rsi = parseFloat(String(data.rsi ?? data.RSI ?? '50'));

    if (rsi > 70) {
      signals.push({
        signal_id: `tech_overbought_${symbol}`,
        signal_type: 'technical_breakout',
        summary: `${symbol} RSI at ${rsi.toFixed(0)} — overbought territory`,
        relevance_score: rsi > 80 ? 1.0 : 0.7,
      });
    } else if (rsi < 30) {
      signals.push({
        signal_id: `tech_oversold_${symbol}`,
        signal_type: 'technical_breakout',
        summary: `${symbol} RSI at ${rsi.toFixed(0)} — oversold territory`,
        relevance_score: rsi < 20 ? 1.0 : 0.7,
      });
    }

    // SMA crossover — check if price is significantly above/below 50-day SMA
    const sma50 = parseFloat(String(data.sma50 ?? data.SMA50 ?? '0'));
    const price = parseFloat(String(data.price ?? data.close ?? '0'));
    if (sma50 > 0 && price > 0) {
      const deviation = ((price - sma50) / sma50) * 100;
      if (Math.abs(deviation) > 10) {
        signals.push({
          signal_id: `tech_sma_${symbol}`,
          signal_type: 'technical_breakout',
          summary: `${symbol} is ${deviation > 0 ? 'above' : 'below'} 50-day SMA by ${Math.abs(deviation).toFixed(1)}%`,
          relevance_score: 0.6,
        });
      }
    }
  } catch {
    // Graceful degradation — missing indicators is not an error
  }

  return signals;
}

async function synthesizeAnalystSignals(
  symbol: string,
  container: Container,
): Promise<SignalSummary[]> {
  const signals: SignalSummary[] = [];

  try {
    const ratings = await container.analystRatingRepo.findBySymbol(symbol, 3);
    if (ratings.length === 0) return signals;

    const latest = ratings[0]!;
    const ratingData = latest as Record<string, unknown>;
    const ratingValue = String(ratingData.rating ?? ratingData.consensus ?? '');

    if (ratingValue.toLowerCase().includes('strong buy') || ratingValue.toLowerCase().includes('upgrade')) {
      signals.push({
        signal_id: `analyst_${symbol}_${latest.id}`,
        signal_type: 'analyst_upgrade',
        summary: `${symbol} analyst rating: ${ratingValue}`,
        relevance_score: 0.8,
      });
    } else if (ratingValue.toLowerCase().includes('sell') || ratingValue.toLowerCase().includes('downgrade')) {
      signals.push({
        signal_id: `analyst_${symbol}_${latest.id}`,
        signal_type: 'analyst_downgrade',
        summary: `${symbol} analyst rating: ${ratingValue}`,
        relevance_score: 0.8,
      });
    }
  } catch {
    // Graceful degradation
  }

  return signals;
}

async function synthesizeEarningsSignals(
  symbol: string,
  container: Container,
): Promise<SignalSummary[]> {
  const signals: SignalSummary[] = [];

  try {
    const today = new Date().toISOString().slice(0, 10);
    const weekLater = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const events = await container.earningsCalendarRepo.findByDateRange(today, weekLater, symbol);

    for (const event of events.slice(0, 1)) {
      const eventData = event as Record<string, unknown>;
      signals.push({
        signal_id: `earnings_${symbol}_${String(eventData.date ?? today)}`,
        signal_type: 'earnings_upcoming',
        summary: `${symbol} earnings report expected by ${String(eventData.date ?? weekLater)}`,
        relevance_score: 0.7,
      });
    }
  } catch {
    // Graceful degradation
  }

  return signals;
}

async function synthesizeEconomicSignals(
  container: Container,
): Promise<SignalSummary[]> {
  const signals: SignalSummary[] = [];
  const majorIndicators = ['CPI', 'Federal Funds Rate', 'Unemployment Rate', 'GDP'];

  for (const name of majorIndicators) {
    try {
      const latest = await container.economicIndicatorRepo.getLatest(name);
      if (!latest) continue;

      const data = latest as Record<string, unknown>;
      const publishDate = String(data.date ?? data.publishedAt ?? '');

      // Signal if published within last 3 days
      const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      if (publishDate >= threeDaysAgo) {
        signals.push({
          signal_id: `econ_${name.replace(/\s+/g, '_').toLowerCase()}_${publishDate}`,
          signal_type: 'economic_event',
          summary: `${name} data released on ${publishDate}`,
          relevance_score: 0.9,
        });
      }
    } catch {
      // Graceful degradation
    }
  }

  return signals;
}

async function synthesizeNewsSignals(
  heldSymbols: string[],
  container: Container,
): Promise<SignalSummary[]> {
  const signals: SignalSummary[] = [];

  try {
    // Look for clustered negative news on held symbols
    const recentNews = await container.marketRepo.findNews(50);
    const symbolNewsCount = new Map<string, { negative: number; total: number }>();

    for (const item of recentNews) {
      const symbols = (item.symbols ?? []) as string[];
      for (const sym of symbols) {
        if (!heldSymbols.includes(sym)) continue;
        const counts = symbolNewsCount.get(sym) ?? { negative: 0, total: 0 };
        counts.total++;
        if (item.sentiment === 'negative') counts.negative++;
        symbolNewsCount.set(sym, counts);
      }
    }

    for (const [symbol, counts] of symbolNewsCount) {
      if (counts.negative >= 3) {
        signals.push({
          signal_id: `news_cluster_neg_${symbol}`,
          signal_type: 'news_sentiment_cluster',
          summary: `${symbol} has ${counts.negative} negative news items recently (out of ${counts.total} total)`,
          relevance_score: 0.6,
        });
      }
    }
  } catch {
    // Graceful degradation
  }

  return signals;
}

async function synthesizeSectorSignals(
  heldSymbols: string[],
  container: Container,
): Promise<SignalSummary[]> {
  const signals: SignalSummary[] = [];

  try {
    const sectorPerf = await container.marketRepo.getLatestSectorPerformance();
    for (const sp of sectorPerf) {
      const changePct = parseFloat(sp.changePct);
      if (Math.abs(changePct) >= 3) {
        signals.push({
          signal_id: `sector_${sp.sector}_${sp.snapshotDate}`,
          signal_type: 'sector_rotation',
          summary: `${sp.sector} sector ${changePct > 0 ? 'up' : 'down'} ${Math.abs(changePct).toFixed(1)}% today`,
          relevance_score: 0.7,
        });
      }
    }
  } catch {
    // Graceful degradation
  }

  return signals;
}

// ── Data Freshness SLA ──────────────────────────────────

/**
 * Compute data freshness from timestamps of latest data sources.
 * Pure function — exported for unit testing.
 */
export function computeDataFreshness(
  snapshotCreatedAt: string | null,
  sentimentCreatedAt: string | null,
  latestNewsAt: string | null,
  now: Date = new Date(),
): DataFreshness {
  const ageMinutes = (ts: string | null): number => {
    if (!ts) return Infinity;
    const parsed = new Date(ts).getTime();
    if (isNaN(parsed)) return Infinity;
    return Math.max(0, (now.getTime() - parsed) / 60_000);
  };

  const snapshotAge = ageMinutes(snapshotCreatedAt);
  const sentimentAge = ageMinutes(sentimentCreatedAt);
  const newsAge = ageMinutes(latestNewsAt);

  // Classify each data source
  const snapshotStatus = classifyAge(snapshotAge, FRESHNESS_SNAPSHOT_FRESH_MIN, FRESHNESS_SNAPSHOT_ACCEPTABLE_MIN, FRESHNESS_SNAPSHOT_STALE_MIN);
  const sentimentStatus = classifyAge(sentimentAge, FRESHNESS_SENTIMENT_FRESH_MIN, FRESHNESS_SENTIMENT_ACCEPTABLE_MIN, FRESHNESS_SENTIMENT_STALE_MIN);
  const newsStatus = classifyAge(newsAge, FRESHNESS_NEWS_FRESH_MIN, FRESHNESS_NEWS_ACCEPTABLE_MIN, FRESHNESS_NEWS_STALE_MIN);

  // Overall status = worst of the three
  const statuses: DataFreshness['status'][] = [snapshotStatus, sentimentStatus, newsStatus];
  const statusRank: Record<DataFreshness['status'], number> = { fresh: 0, acceptable: 1, stale: 2, expired: 3 };
  const worstStatus = statuses.reduce((worst, s) =>
    statusRank[s] > statusRank[worst] ? s : worst,
  );

  // Build summary
  const parts: string[] = [];
  if (snapshotAge !== Infinity) parts.push(`snapshot: ${Math.round(snapshotAge)}min (${snapshotStatus})`);
  else parts.push('snapshot: no data');
  if (sentimentAge !== Infinity) parts.push(`sentiment: ${Math.round(sentimentAge)}min (${sentimentStatus})`);
  else parts.push('sentiment: no data');
  if (newsAge !== Infinity) parts.push(`news: ${Math.round(newsAge)}min (${newsStatus})`);
  else parts.push('news: no data');

  return {
    snapshot_age_minutes: snapshotAge === Infinity ? -1 : Math.round(snapshotAge),
    sentiment_age_minutes: sentimentAge === Infinity ? -1 : Math.round(sentimentAge),
    news_age_minutes: newsAge === Infinity ? -1 : Math.round(newsAge),
    status: worstStatus,
    summary: `${worstStatus.toUpperCase()}: ${parts.join(', ')}`,
  };
}

function classifyAge(
  ageMinutes: number,
  freshThreshold: number,
  acceptableThreshold: number,
  staleThreshold: number,
): DataFreshness['status'] {
  if (ageMinutes === Infinity) return 'expired';
  if (ageMinutes <= freshThreshold) return 'fresh';
  if (ageMinutes <= acceptableThreshold) return 'acceptable';
  if (ageMinutes <= staleThreshold) return 'stale';
  return 'expired';
}

// ── Helpers ──────────────────────────────────────────────

const REGIME_MAP: Record<string, VolatilityRegime> = {
  low: 'low_vol', normal: 'normal', high: 'high_vol', extreme: 'crisis',
  low_vol: 'low_vol', elevated_vol: 'elevated_vol', high_vol: 'high_vol', crisis: 'crisis',
};

function mapRegime(raw: string): VolatilityRegime {
  return REGIME_MAP[raw] ?? 'normal';
}

function buildSentimentSnapshot(
  raw: { sentimentRegime: string; fearGreedIndex: number; confidence: string } | null,
): SentimentSnapshot {
  if (!raw) {
    return { regime: 'neutral', fear_greed_index: 50, confidence: 0 };
  }
  return {
    regime: raw.sentimentRegime as 'fear' | 'neutral' | 'greed',
    fear_greed_index: raw.fearGreedIndex,
    confidence: parseFloat(raw.confidence),
  };
}

function buildSectorHeatmap(
  sectorPerf: Array<{ sector: string; changePct: string }>,
): Record<string, SectorHeat> {
  const heatmap: Record<string, SectorHeat> = {};
  for (const sp of sectorPerf) {
    const change = parseFloat(sp.changePct);
    if (change >= 1.5) heatmap[sp.sector] = 'hot';
    else if (change <= -1.5) heatmap[sp.sector] = 'cold';
    else heatmap[sp.sector] = 'neutral';
  }
  return heatmap;
}

function buildNewsDigest(
  items: Array<{ title: string; symbols: string[] | null; sentiment: string; publishedAt: string }>,
): NewsSummary[] {
  return items.map(n => ({
    headline: n.title,
    related_assets: n.symbols ?? [],
    sentiment: n.sentiment as 'positive' | 'neutral' | 'negative',
    published_at: n.publishedAt,
  }));
}

function emptyMarketSnapshot(): MarketEnvironmentSnapshot {
  return {
    snapshot_id: 'no_market_data',
    snapshot_time: new Date().toISOString(),
    regime: 'normal',
    regime_changed: false,
    sentiment: { regime: 'neutral', fear_greed_index: 50, confidence: 0 },
    key_indices: {},
    relevant_signals: [],
    sector_heatmap: {},
    recent_news_digest: [],
    data_freshness: {
      snapshot_age_minutes: -1,
      sentiment_age_minutes: -1,
      news_age_minutes: -1,
      status: 'expired',
      summary: 'EXPIRED: no market data available',
    },
  };
}
