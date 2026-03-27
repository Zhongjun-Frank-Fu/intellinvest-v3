/**
 * Market Sync Scheduler — In-process interval-based orchestrator.
 *
 * Manages setInterval timers for each sync job type.
 * Adjusts intervals based on US market trading hours (ET).
 * Gracefully shuts down on stop().
 *
 * Gated by MARKET_SYNC_ENABLED env var (default: false).
 */

import type { Container } from '../container.js';
import type { MarketCache } from '../utils/market-cache.js';
import type { Logger } from './market-sync-jobs.js';
import {
  collectHeldSymbols,
  syncQuotes,
  syncMarketSnapshot,
  syncSentiment,
  syncNews,
  syncSectors,
  syncMovers,
  runAdapterHealthCheck,
} from './market-sync-jobs.js';
import {
  SYNC_INTERVAL_QUOTES_TRADING,
  SYNC_INTERVAL_SNAPSHOT_TRADING,
  SYNC_INTERVAL_SENTIMENT_TRADING,
  SYNC_INTERVAL_NEWS_TRADING,
  SYNC_INTERVAL_QUOTES_OFF,
  SYNC_INTERVAL_SNAPSHOT_OFF,
  SYNC_INTERVAL_SENTIMENT_OFF,
  SYNC_INTERVAL_NEWS_OFF,
  SYNC_INTERVAL_SECTORS,
  SYNC_INTERVAL_MOVERS,
  SYNC_INTERVAL_HEALTH_CHECK,
  MARKET_OPEN_HOUR,
  MARKET_OPEN_MINUTE,
  MARKET_CLOSE_HOUR,
  MARKET_CLOSE_MINUTE,
} from '@intellinvest/config';

// ── Market Hours Detection ────────────────────────────────

/**
 * Check if the US stock market is currently open.
 * Uses ET (UTC-5 in winter, UTC-4 in summer).
 * Returns false on weekends.
 */
export function isMarketOpen(now: Date = new Date()): boolean {
  // Convert to ET — approximate via fixed offset (good enough for scheduling)
  const utcHour = now.getUTCHours();
  const utcMinute = now.getUTCMinutes();
  const utcDay = now.getUTCDay();

  // Rough ET offset: -5 (EST) or -4 (EDT)
  // Use -4 Mar–Nov, -5 Nov–Mar (simplified)
  const month = now.getUTCMonth(); // 0-indexed
  const isDST = month >= 2 && month <= 10; // Mar–Nov (approx)
  const etOffset = isDST ? -4 : -5;

  let etHour = utcHour + etOffset;
  let etDay = utcDay;
  if (etHour < 0) {
    etHour += 24;
    etDay = (etDay + 6) % 7; // previous day
  }

  // Weekend check (0=Sun, 6=Sat)
  if (etDay === 0 || etDay === 6) return false;

  // Trading hours: 9:30 – 16:00 ET
  const etMinutes = etHour * 60 + utcMinute;
  const openMinutes = MARKET_OPEN_HOUR * 60 + MARKET_OPEN_MINUTE;
  const closeMinutes = MARKET_CLOSE_HOUR * 60 + MARKET_CLOSE_MINUTE;

  return etMinutes >= openMinutes && etMinutes < closeMinutes;
}

// ── Scheduler ─────────────────────────────────────────────

interface SchedulerJob {
  name: string;
  timer: ReturnType<typeof setInterval> | null;
  lastRun: number;
}

export class MarketSyncScheduler {
  private jobs = new Map<string, SchedulerJob>();
  private running = false;
  private symbolCache: string[] = [];
  private symbolCacheTime = 0;
  private readonly SYMBOL_CACHE_TTL = 5 * 60 * 1000; // 5min

  constructor(
    private container: Container,
    private cache: MarketCache | null,
    private log: Logger,
  ) {}

  /** Start all sync jobs. Safe to call multiple times — no-ops if already running. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.log.info('[scheduler] Market sync scheduler started');

    // Schedule each job type
    this.scheduleJob('quotes', () => this.runQuotesJob());
    this.scheduleJob('snapshot', () => this.runSnapshotJob());
    this.scheduleJob('sentiment', () => this.runSentimentJob());
    this.scheduleJob('news', () => this.runNewsJob());
    this.scheduleJob('sectors', () => this.runSectorsJob(), SYNC_INTERVAL_SECTORS);
    this.scheduleJob('movers', () => this.runMoversJob(), SYNC_INTERVAL_MOVERS);
    this.scheduleJob('health', () => this.runHealthJob(), SYNC_INTERVAL_HEALTH_CHECK);

    // Run initial sync immediately (staggered to avoid thundering herd)
    setTimeout(() => this.runQuotesJob(), 1_000);
    setTimeout(() => this.runSnapshotJob(), 3_000);
    setTimeout(() => this.runSentimentJob(), 5_000);
    setTimeout(() => this.runNewsJob(), 7_000);
    setTimeout(() => this.runSectorsJob(), 9_000);
    setTimeout(() => this.runMoversJob(), 11_000);
    setTimeout(() => this.runHealthJob(), 13_000);

    // Re-evaluate intervals every 15 minutes (adjusts for market hours)
    this.scheduleJob('_interval_check', () => this.rebalanceIntervals(), 15 * 60 * 1000);
  }

  /** Stop all sync jobs and clear timers. */
  stop(): void {
    if (!this.running) return;
    this.running = false;

    for (const [name, job] of this.jobs) {
      if (job.timer) {
        clearInterval(job.timer);
        job.timer = null;
      }
    }
    this.jobs.clear();
    this.log.info('[scheduler] Market sync scheduler stopped');
  }

  /** Check if the scheduler is currently running. */
  isRunning(): boolean {
    return this.running;
  }

  // ── Job Runners ──────────────────────────────────────────

  private async getSymbols(): Promise<string[]> {
    const now = Date.now();
    if (now - this.symbolCacheTime < this.SYMBOL_CACHE_TTL && this.symbolCache.length > 0) {
      return this.symbolCache;
    }
    this.symbolCache = await collectHeldSymbols(this.container);
    this.symbolCacheTime = now;
    return this.symbolCache;
  }

  private async runQuotesJob(): Promise<void> {
    if (!this.running) return;
    const symbols = await this.getSymbols();
    await syncQuotes(symbols, this.container, this.cache, this.log);
  }

  private async runSnapshotJob(): Promise<void> {
    if (!this.running) return;
    const symbols = await this.getSymbols();
    await syncMarketSnapshot(symbols, this.container, this.cache, this.log);
  }

  private async runSentimentJob(): Promise<void> {
    if (!this.running) return;
    const symbols = await this.getSymbols();
    await syncSentiment(symbols, this.container, this.cache, this.log);
  }

  private async runNewsJob(): Promise<void> {
    if (!this.running) return;
    const symbols = await this.getSymbols();
    await syncNews(symbols, this.container, this.cache, this.log);
  }

  private async runSectorsJob(): Promise<void> {
    if (!this.running) return;
    await syncSectors(this.container, this.cache, this.log);
  }

  private async runMoversJob(): Promise<void> {
    if (!this.running) return;
    await syncMovers(this.container, this.cache, this.log);
  }

  private async runHealthJob(): Promise<void> {
    if (!this.running) return;
    await runAdapterHealthCheck(this.container, this.log);
  }

  // ── Interval Management ──────────────────────────────────

  private scheduleJob(name: string, fn: () => Promise<void>, fixedInterval?: number): void {
    const interval = fixedInterval ?? this.getAdaptiveInterval(name);
    const timer = setInterval(() => {
      fn().catch(err => {
        this.log.error(`[scheduler] Job ${name} threw: ${err instanceof Error ? err.message : err}`);
      });
    }, interval);

    // Prevent timer from keeping the process alive
    if (timer.unref) timer.unref();

    this.jobs.set(name, { name, timer, lastRun: 0 });
  }

  private getAdaptiveInterval(jobName: string): number {
    const trading = isMarketOpen();

    switch (jobName) {
      case 'quotes':    return trading ? SYNC_INTERVAL_QUOTES_TRADING    : SYNC_INTERVAL_QUOTES_OFF;
      case 'snapshot':  return trading ? SYNC_INTERVAL_SNAPSHOT_TRADING  : SYNC_INTERVAL_SNAPSHOT_OFF;
      case 'sentiment': return trading ? SYNC_INTERVAL_SENTIMENT_TRADING : SYNC_INTERVAL_SENTIMENT_OFF;
      case 'news':      return trading ? SYNC_INTERVAL_NEWS_TRADING      : SYNC_INTERVAL_NEWS_OFF;
      default:          return 60 * 60 * 1000; // 1h fallback
    }
  }

  /** Recalculate intervals based on current market hours and reschedule. */
  private async rebalanceIntervals(): Promise<void> {
    if (!this.running) return;

    for (const jobName of ['quotes', 'snapshot', 'sentiment', 'news']) {
      const job = this.jobs.get(jobName);
      if (!job) continue;

      const newInterval = this.getAdaptiveInterval(jobName);

      // Clear old timer and set new one
      if (job.timer) clearInterval(job.timer);

      const fn = this.getJobFn(jobName);
      if (!fn) continue;

      const timer = setInterval(() => {
        fn().catch(err => {
          this.log.error(`[scheduler] Job ${jobName} threw: ${err instanceof Error ? err.message : err}`);
        });
      }, newInterval);
      if (timer.unref) timer.unref();

      job.timer = timer;
    }

    const mode = isMarketOpen() ? 'trading' : 'off-hours';
    this.log.info(`[scheduler] Intervals rebalanced for ${mode} mode`);
  }

  private getJobFn(name: string): (() => Promise<void>) | null {
    switch (name) {
      case 'quotes':    return () => this.runQuotesJob();
      case 'snapshot':  return () => this.runSnapshotJob();
      case 'sentiment': return () => this.runSentimentJob();
      case 'news':      return () => this.runNewsJob();
      default:          return null;
    }
  }
}

// ── Factory ───────────────────────────────────────────────

/**
 * Create and optionally start the market sync scheduler.
 * Returns null if MARKET_SYNC_ENABLED is false.
 */
export function createMarketSyncScheduler(
  container: Container,
  cache: MarketCache | null,
  log: Logger,
): MarketSyncScheduler | null {
  if (!container.env.MARKET_SYNC_ENABLED) {
    log.info('[scheduler] Market sync disabled (MARKET_SYNC_ENABLED=false)');
    return null;
  }

  if (container.env.MARKET_DATA_PROVIDER === 'mock') {
    log.info('[scheduler] Market sync disabled (MARKET_DATA_PROVIDER=mock)');
    return null;
  }

  const scheduler = new MarketSyncScheduler(container, cache, log);
  scheduler.start();
  return scheduler;
}
