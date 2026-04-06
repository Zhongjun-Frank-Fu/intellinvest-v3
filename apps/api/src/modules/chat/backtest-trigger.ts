/**
 * Fire-and-forget backtest trigger for newly created strategies.
 * Called from strategy-handler after strategy creation.
 * Runs the backtest in the background and persists metrics to the strategy version.
 */
import type { Container } from '../../container.js';
import type { FastifyBaseLogger } from 'fastify';
import { BacktestEngine } from '../../services/backtest/index.js';
import type { Bar, BacktestConfig } from '../../services/backtest/types.js';

const ALLOCATION_TICKER_MAP: Record<string, string> = {
  'us equities': 'SPY', 'us equity': 'SPY', 'us stocks': 'SPY', 'domestic equity': 'SPY',
  'large cap': 'SPY', 'large-cap': 'SPY', 's&p 500': 'SPY', 's&p500': 'SPY',
  'tech': 'QQQ', 'technology': 'QQQ', 'nasdaq': 'QQQ', 'growth': 'QQQ',
  'international': 'VEA', 'international equities': 'VEA', 'developed markets': 'VEA',
  'emerging': 'VWO', 'emerging markets': 'VWO',
  'bonds': 'BND', 'fixed income': 'BND', 'bond': 'BND',
  'treasury': 'TLT', 'treasuries': 'TLT',
  'real estate': 'VNQ', 'reits': 'VNQ',
  'commodities': 'DBC', 'gold': 'GLD',
  'crypto': 'BITO', 'cryptocurrency': 'BITO',
  'small cap': 'IWM', 'small-cap': 'IWM',
  'dividend': 'VYM', 'dividends': 'VYM', 'income': 'VYM',
  'value': 'VTV', 'cash': 'SHV',
};

function resolveAllocationTicker(allocation: Record<string, unknown>): string {
  let maxWeight = 0;
  let maxKey = '';
  for (const [key, value] of Object.entries(allocation)) {
    const weight = typeof value === 'number' ? value : parseFloat(String(value)) || 0;
    if (weight > maxWeight) { maxWeight = weight; maxKey = key; }
  }
  if (!maxKey) return 'SPY';
  if (/^[A-Z]{1,5}$/.test(maxKey)) return maxKey;
  return ALLOCATION_TICKER_MAP[maxKey.toLowerCase().trim()] ?? 'SPY';
}

function inferBacktestStrategy(riskParams: Record<string, unknown>): string {
  const riskLevel = String(riskParams.risk_level ?? riskParams.risk_tolerance ?? '').toLowerCase();
  const methodology = String(riskParams.methodology ?? riskParams.approach ?? '').toLowerCase();
  if (methodology.includes('momentum')) return 'momentum';
  if (methodology.includes('mean reversion') || methodology.includes('value')) return 'mean_reversion';
  if (methodology.includes('turtle') || methodology.includes('breakout')) return 'turtle';
  if (methodology.includes('bollinger')) return 'bollinger';
  if (riskLevel === 'aggressive' || riskLevel === 'high') return 'momentum';
  if (riskLevel === 'conservative' || riskLevel === 'low') return 'sma_crossover';
  if (riskLevel === 'moderate' || riskLevel === 'medium') return 'macd';
  return 'sma_crossover';
}

async function fetchBars(symbol: string, startDate: string, endDate: string, container: Container): Promise<Bar[]> {
  let rawBars = await container.ohlcvRepo.findBars(symbol, startDate, endDate, 'daily');
  if (rawBars.length < 30) {
    try {
      const freshBars = await container.marketAdapters.fetchHistoricalBars(symbol, startDate, endDate, 'daily');
      if (freshBars.length > 0) {
        await container.ohlcvRepo.upsertBars(
          freshBars.map(b => ({
            symbol, barDate: b.date, timeframe: 'daily' as const,
            open: String(b.open), high: String(b.high), low: String(b.low), close: String(b.close),
            volume: b.volume, source: 'auto_backtest',
          })),
        );
        rawBars = await container.ohlcvRepo.findBars(symbol, startDate, endDate, 'daily');
      }
    } catch { /* API unavailable */ }
  }
  return rawBars.map(b => ({
    date: (b.barDate ?? '') as string,
    open: Number(b.open), high: Number(b.high), low: Number(b.low), close: Number(b.close),
    volume: Number(b.volume ?? 0),
  }));
}

/**
 * Fire-and-forget: run a backtest for a newly created strategy and persist metrics.
 * Does NOT block the caller — errors are logged but not thrown.
 */
export function triggerAutoBacktest(
  strategyId: string,
  versionId: string,
  container: Container,
  log: FastifyBaseLogger,
): void {
  // Run async without awaiting
  runBacktest(strategyId, versionId, container, log).catch(err => {
    log.warn({ err, strategyId, versionId }, 'Auto-backtest failed (non-blocking)');
  });
}

async function runBacktest(
  strategyId: string,
  versionId: string,
  container: Container,
  log: FastifyBaseLogger,
): Promise<void> {
  const { strategyRepo } = container;

  // Get version data
  const versions = await strategyRepo.findVersionsByStrategyId(strategyId);
  const version = versions.find((v: { id: string }) => v.id === versionId) ?? versions[0];
  if (!version) return;

  const allocation = (version.assetAllocation ?? {}) as Record<string, unknown>;
  const riskParams = (version.riskParameters ?? {}) as Record<string, unknown>;
  const backtestConfig = version.backtestConfig as Record<string, unknown> | null;

  const ticker = backtestConfig?.primary_ticker
    ? String(backtestConfig.primary_ticker)
    : resolveAllocationTicker(allocation);
  const backtestStrategyId = backtestConfig?.strategy_type
    ? String(backtestConfig.strategy_type)
    : inferBacktestStrategy(riskParams);
  const strategyParams = (backtestConfig?.params ?? {}) as Record<string, unknown>;

  const today = new Date().toISOString().split('T')[0]!;
  const yearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]!;

  const bars = await fetchBars(ticker, yearAgo, today, container);
  if (bars.length < 30) {
    log.info({ strategyId, ticker, bars: bars.length }, 'Auto-backtest skipped: insufficient data');
    return;
  }

  const config: BacktestConfig = {
    symbols: [ticker],
    strategy: backtestStrategyId,
    strategyParams,
    initialCapital: 10000,
    startDate: yearAgo,
    endDate: today,
    benchmark: 'SPY',
    slippage: { type: 'percentage', value: 0.001 },
    commission: { type: 'per_trade', value: 1.0 },
  };

  const engine = new BacktestEngine();
  const result = await engine.run(config, bars);
  const m = result.metrics;

  // Persist key metrics to the strategy version
  await strategyRepo.updateVersion(versionId, {
    expectedReturn: m.annualizedReturn,
    riskScore: m.volatility,
    maxDrawdownEstimate: m.maxDrawdown,
    sharpeEstimate: m.sharpeRatio,
  });

  log.info({
    strategyId,
    versionId,
    ticker,
    strategy: backtestStrategyId,
    totalReturn: m.totalReturn,
    sharpe: m.sharpeRatio,
    trades: m.totalTrades,
    executionMs: result.executionTimeMs,
  }, 'Auto-backtest completed');
}
