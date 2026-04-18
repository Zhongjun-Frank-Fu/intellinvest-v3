/** Adapter manager with priority-based failover and circuit breaker protection. */

import type {
  MarketDataAdapter,
  TechnicalIndicatorAdapter,
  NewsDataAdapter,
  SocialSentimentAdapter,
  HistoricalDataAdapter,
} from './market-data-adapter.js';
import { AdapterError } from './market-data-adapter.js';
import type {
  RawQuote,
  RawMarketData,
  RawSectorPerformance,
  RawMover,
  RawTechnicalIndicators,
  RawNewsItem,
  RawSocialSentiment,
  RawOHLCV,
} from './market-data-types.js';
import { CircuitBreakerRegistry, type CircuitBreakerOptions, type CircuitBreakerMetrics } from './circuit-breaker.js';

/** Try adapters in priority order, skipping those with open circuit breakers. */
async function tryAdapters<A extends { name: string; priority: number }, R>(
  adapters: A[],
  registry: CircuitBreakerRegistry,
  fn: (adapter: A) => Promise<R>,
  operationName: string,
): Promise<R> {
  const sorted = [...adapters].sort((a, b) => a.priority - b.priority);
  let lastError: unknown;
  let allCircuitOpen = true;

  for (const adapter of sorted) {
    const breaker = registry.get(adapter.name);

    if (!breaker.canAttempt()) {
      continue; // circuit is open — fail-fast, skip to next adapter
    }

    allCircuitOpen = false;

    try {
      const result = await fn(adapter);
      breaker.onSuccess();
      return result;
    } catch (err) {
      lastError = err;
      breaker.onFailure();
    }
  }

  const reason = allCircuitOpen
    ? `All adapters circuit-open for ${operationName}`
    : `All adapters failed for ${operationName}`;

  throw new AdapterError('manager', 'ALL_ADAPTERS_FAILED', reason, lastError);
}

export class MarketAdapterManager {
  private dataAdapters: MarketDataAdapter[];
  private indicatorAdapters: TechnicalIndicatorAdapter[];
  private newsAdapters: NewsDataAdapter[];
  private sentimentAdapters: SocialSentimentAdapter[];
  private historicalAdapters: HistoricalDataAdapter[];
  private registry: CircuitBreakerRegistry;

  constructor(opts: {
    dataAdapters: MarketDataAdapter[];
    indicatorAdapters: TechnicalIndicatorAdapter[];
    newsAdapters: NewsDataAdapter[];
    sentimentAdapters: SocialSentimentAdapter[];
    historicalAdapters?: HistoricalDataAdapter[];
    circuitBreakerOptions?: CircuitBreakerOptions;
  }) {
    this.dataAdapters = opts.dataAdapters;
    this.indicatorAdapters = opts.indicatorAdapters;
    this.newsAdapters = opts.newsAdapters;
    this.sentimentAdapters = opts.sentimentAdapters;
    this.historicalAdapters = opts.historicalAdapters ?? [];
    this.registry = new CircuitBreakerRegistry(opts.circuitBreakerOptions);

    // Pre-initialize breakers for all adapters
    for (const a of [...opts.dataAdapters, ...opts.indicatorAdapters, ...opts.newsAdapters, ...opts.sentimentAdapters, ...this.historicalAdapters]) {
      this.registry.get(a.name);
    }
  }

  async fetchQuote(symbol: string): Promise<RawQuote> {
    return tryAdapters(this.dataAdapters, this.registry, (a) => a.fetchQuote(symbol), `fetchQuote(${symbol})`);
  }

  async fetchQuotes(symbols: string[]): Promise<RawQuote[]> {
    return tryAdapters(this.dataAdapters, this.registry, (a) => a.fetchQuotes(symbols), 'fetchQuotes');
  }

  async fetchSnapshot(symbols: string[]): Promise<RawMarketData> {
    return tryAdapters(this.dataAdapters, this.registry, (a) => a.fetchSnapshot(symbols), 'fetchSnapshot');
  }

  async fetchSectorPerformance(): Promise<RawSectorPerformance[]> {
    return tryAdapters(this.dataAdapters, this.registry, (a) => a.fetchSectorPerformance(), 'fetchSectorPerformance');
  }

  async fetchMarketMovers(): Promise<{ gainers: RawMover[]; losers: RawMover[] }> {
    return tryAdapters(this.dataAdapters, this.registry, (a) => a.fetchMarketMovers(), 'fetchMarketMovers');
  }

  async fetchIndicators(symbol: string, indicators: string[]): Promise<RawTechnicalIndicators> {
    return tryAdapters(this.indicatorAdapters, this.registry, (a) => a.fetchIndicators(symbol, indicators), `fetchIndicators(${symbol})`);
  }

  async fetchNews(params: { symbols?: string[]; limit?: number }): Promise<RawNewsItem[]> {
    return tryAdapters(this.newsAdapters, this.registry, (a) => a.fetchNews(params), 'fetchNews');
  }

  async fetchSocialSentiment(symbol: string): Promise<RawSocialSentiment> {
    return tryAdapters(this.sentimentAdapters, this.registry, (a) => a.fetchSentiment(symbol), `fetchSentiment(${symbol})`);
  }

  async fetchHistoricalBars(symbol: string, from: string, to: string, timeframe?: 'daily' | 'weekly' | 'monthly'): Promise<RawOHLCV[]> {
    if (this.historicalAdapters.length === 0) {
      throw new AdapterError(
        'manager',
        'NO_HISTORICAL_ADAPTERS',
        `No historical data adapters registered. Check FMP_API_KEY / FINNHUB_API_KEY / TWELVE_DATA_API_KEY env vars.`,
      );
    }
    return tryAdapters(this.historicalAdapters, this.registry, (a) => a.fetchHistoricalBars(symbol, from, to, timeframe), `fetchHistoricalBars(${symbol})`);
  }

  /** Run health checks on all registered adapters. Resets breakers on success. */
  async runHealthChecks(): Promise<Map<string, { healthy: boolean; latencyMs: number; circuit: CircuitBreakerMetrics }>> {
    const all = [
      ...this.dataAdapters,
      ...this.indicatorAdapters,
      ...this.newsAdapters,
      ...this.sentimentAdapters,
      ...this.historicalAdapters,
    ];
    const unique = new Map<string, { name: string; healthCheck: () => Promise<{ healthy: boolean; latencyMs: number }> }>();
    for (const a of all) {
      if (!unique.has(a.name)) unique.set(a.name, a);
    }

    const results = new Map<string, { healthy: boolean; latencyMs: number; circuit: CircuitBreakerMetrics }>();

    await Promise.allSettled(
      [...unique.values()].map(async (a) => {
        try {
          const result = await a.healthCheck();
          if (result.healthy) {
            this.registry.reset(a.name); // successful health check closes circuit
          }
          results.set(a.name, {
            healthy: result.healthy,
            latencyMs: result.latencyMs,
            circuit: this.registry.get(a.name).getMetrics(),
          });
        } catch {
          const breaker = this.registry.get(a.name);
          breaker.onFailure();
          results.set(a.name, {
            healthy: false,
            latencyMs: -1,
            circuit: breaker.getMetrics(),
          });
        }
      }),
    );

    return results;
  }

  /** Get circuit breaker metrics for all adapters. */
  getCircuitBreakerStatus(): Map<string, CircuitBreakerMetrics> {
    return this.registry.getAllMetrics();
  }

  /** @deprecated Use getCircuitBreakerStatus() instead. Kept for backward compatibility. */
  getHealthStatus(): Map<string, { healthy: boolean; consecutiveFailures: number; lastCheck: Date }> {
    const metrics = this.registry.getAllMetrics();
    const result = new Map<string, { healthy: boolean; consecutiveFailures: number; lastCheck: Date }>();
    for (const [name, m] of metrics) {
      result.set(name, {
        healthy: m.state === 'closed' || m.state === 'half_open',
        consecutiveFailures: m.failureCount,
        lastCheck: new Date(Math.max(m.lastFailureTime, m.lastSuccessTime) || Date.now()),
      });
    }
    return result;
  }
}
