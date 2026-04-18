/**
 * Backtest Result Card Data Builder
 *
 * Integrates the full BacktestEngine with the card system.
 * Runs a real backtest using OHLCV data from ohlcvRepo/API
 * and produces comprehensive metrics with provenance.
 *
 * The AI provides the strategy choice and parameters via narrative;
 * all numeric results are computed by the engine.
 */

import { registerBuilder, type BuilderParams, type BuilderResult } from '../card-data-builder.js';
import type { MetricEngine } from '../metric-engine.js';
import { BacktestEngine, getStrategyDefinition, listStrategies } from '../../backtest/index.js';
import type { Bar, BacktestConfig } from '../../backtest/types.js';
import { BACKTEST_LOOKBACK_DAYS, BACKTEST_MIN_BARS } from '@intellinvest/config';
import { MarketDataUnavailableError } from '../../market-data-gateway.js';

async function buildBacktestResult(
  params: BuilderParams,
  _engine: MetricEngine,
): Promise<BuilderResult> {
  const now = new Date().toISOString();
  const symbol = params.symbols[0] ?? 'SPY';

  // ─── 1. Fetch OHLCV Data via MarketDataGateway (unified L1/L2/L3 pipeline) ─
  let rawBars: Array<{ date: string; open: number; high: number; low: number; close: number; volume: number }> = [];
  try {
    const result = await params.container.marketDataGateway.getBars(
      symbol,
      BACKTEST_LOOKBACK_DAYS,
      { timeframe: 'daily' },
    );
    rawBars = result.data;
  } catch (err) {
    if (!(err instanceof MarketDataUnavailableError)) throw err;
    // no data anywhere — fall through to insufficient-data branch below
  }

  if (!rawBars || rawBars.length < BACKTEST_MIN_BARS) {
    return {
      data: {
        summary: params.aiNarrative?.summary ?? 'Insufficient data for backtest.',
        _insufficient_data: true,
      },
      provenance: [{
        metric_id: 'backtest',
        metric_name: 'Backtest Result',
        formula: `Insufficient OHLCV data for ${symbol} (${rawBars?.length ?? 0} bars, need ≥ ${BACKTEST_MIN_BARS})`,
        inputs_used: {},
        computed_at: now,
        data_source: 'unavailable',
        data_age_ms: 0,
        confidence: 0,
      }],
    };
  }

  // Convert to engine Bar format
  const bars: Bar[] = rawBars.map(b => ({
    date: b.date,
    open: Number(b.open),
    high: Number(b.high),
    low: Number(b.low),
    close: Number(b.close),
    volume: Number(b.volume ?? 0),
  }));

  // ─── 2. Determine Strategy ────────────────────────────────────────────
  // AI may suggest a strategy in the narrative; default to SMA crossover
  const aiStrategy = params.aiNarrative?.strategy as string | undefined;
  const strategyId = resolveStrategy(aiStrategy);
  const strategyDef = getStrategyDefinition(strategyId)!;
  const strategyParams = params.aiNarrative?.strategyParams as Record<string, unknown> | undefined;

  // ─── 3. Build Config ──────────────────────────────────────────────────
  const config: BacktestConfig = {
    symbols: [symbol],
    strategy: strategyId,
    strategyParams: strategyParams ?? {},
    initialCapital: 10000,
    startDate: bars[0]!.date,
    endDate: bars[bars.length - 1]!.date,
    benchmark: 'SPY',
    slippage: { type: 'percentage', value: 0.001 },
    commission: { type: 'per_trade', value: 1.0 },
  };

  // ─── 4. Run Backtest ──────────────────────────────────────────────────
  const engine = new BacktestEngine();
  const result = await engine.run(config, bars);

  // ─── 5. Build Card Data ───────────────────────────────────────────────
  const m = result.metrics;
  const sampleRate = Math.max(1, Math.floor(result.equityCurve.length / 60));

  return {
    data: {
      strategy_name: strategyDef.name,
      strategy_id: strategyId,
      strategy_description: strategyDef.description,
      strategy_category: strategyDef.category,
      ticker: symbol,
      period: `${config.startDate} to ${config.endDate}`,
      initial_capital: config.initialCapital,
      final_capital: result.equityCurve[result.equityCurve.length - 1]?.equity ?? config.initialCapital,

      // Return metrics
      total_return: m.totalReturn,
      annual_return: m.annualizedReturn,
      volatility: m.volatility,

      // Risk metrics
      max_drawdown: m.maxDrawdown,
      var_95: m.var95,
      cvar_95: m.cvar95,

      // Risk-adjusted
      sharpe_ratio: m.sharpeRatio,
      sortino_ratio: m.sortinoRatio,
      calmar_ratio: m.calmarRatio,
      omega_ratio: m.omegaRatio,
      information_ratio: m.informationRatio,

      // Trade metrics
      total_trades: m.totalTrades,
      win_rate: m.winRate,
      profit_factor: m.profitFactor,
      payoff_ratio: m.payoffRatio,
      avg_trade_pnl: m.avgTradePnL,
      avg_holding_days: m.avgHoldingDays,
      max_consecutive_wins: m.maxConsecutiveWins,
      max_consecutive_losses: m.maxConsecutiveLosses,
      expectancy: m.expectancy,
      sqn: m.sqn,

      // Relative metrics
      alpha: m.alpha,
      beta: m.beta,
      benchmark: config.benchmark,
      benchmark_return: result.benchmarkMetrics?.totalReturn ?? null,

      // Curves (sampled for frontend)
      equity_curve: result.equityCurve
        .filter((_, i) => i % sampleRate === 0 || i === result.equityCurve.length - 1)
        .map(s => ({ date: s.date, value: s.equity })),

      drawdown_curve: result.drawdownSeries
        .filter((_, i) => i % sampleRate === 0 || i === result.drawdownSeries.length - 1),

      monthly_returns: result.monthlyReturns,

      // Recent trades
      trades: result.trades.slice(-30).map(t => ({
        date: t.exitDate,
        ticker: t.symbol,
        side: t.side,
        action: t.exitDate === t.entryDate ? 'buy' : 'sell',
        entry_date: t.entryDate,
        entry_price: t.entryPrice,
        exit_price: t.exitPrice,
        quantity: t.quantity,
        pnl: t.pnl,
        pnl_pct: t.pnlPct,
        holding_days: t.holdingDays,
        mae: t.mae,
        mfe: t.mfe,
      })),

      // Monte Carlo summary
      monte_carlo: result.monteCarlo ? {
        simulations: result.monteCarlo.numSimulations,
        equity_p5: result.monteCarlo.equityDistribution.p5,
        equity_p50: result.monteCarlo.equityDistribution.p50,
        equity_p95: result.monteCarlo.equityDistribution.p95,
        max_drawdown_p95: result.monteCarlo.drawdownDistribution.p95,
        probability_of_ruin: result.monteCarlo.probabilityOfRuin,
      } : null,

      // Available strategies for the frontend
      available_strategies: listStrategies().map(s => ({
        id: s.id,
        name: s.name,
        category: s.category,
        description: s.description,
      })),

      // Warnings
      warnings: result.warnings,

      // Execution info
      _real_data: true,
      _bars_processed: result.totalBarsProcessed,
      _execution_time_ms: result.executionTimeMs,

      // Preserve AI narrative
      summary: params.aiNarrative?.summary ?? null,
    },
    provenance: [{
      metric_id: 'backtest_simulation',
      metric_name: 'Backtest Result',
      formula: `${strategyDef.name} strategy on ${bars.length} daily bars (${config.startDate} to ${config.endDate}). Slippage: 0.1%, Commission: $1/trade.`,
      inputs_used: {
        ohlcv: { value: `${bars.length} daily bars`, source: 'ohlcv_repo', timestamp: now },
        strategy: { value: strategyId, source: 'engine', timestamp: now },
        initial_capital: { value: config.initialCapital, source: 'default', timestamp: now },
      },
      computed_at: now,
      data_source: 'computed',
      data_age_ms: 0,
      confidence: bars.length > 200 ? 0.9 : bars.length > 100 ? 0.8 : 0.6,
    }],
  };
}

/**
 * Resolve AI-suggested strategy name to a strategy ID.
 * Handles fuzzy matching for natural language strategy names.
 */
function resolveStrategy(aiSuggestion?: string): string {
  if (!aiSuggestion) return 'sma_crossover';

  const lower = aiSuggestion.toLowerCase();

  if (lower.includes('macd')) return 'macd';
  if (lower.includes('rsi')) return 'rsi';
  if (lower.includes('bollinger') || lower.includes('bb')) return 'bollinger';
  if (lower.includes('momentum') || lower.includes('mom')) return 'momentum';
  if (lower.includes('mean') || lower.includes('reversion') || lower.includes('z-score') || lower.includes('zscore')) return 'mean_reversion';
  if (lower.includes('dual') || lower.includes('thrust')) return 'dual_thrust';
  if (lower.includes('turtle') || lower.includes('donchian') || lower.includes('breakout')) return 'turtle';
  if (lower.includes('sma') || lower.includes('crossover') || lower.includes('moving average')) return 'sma_crossover';

  return 'sma_crossover';
}

registerBuilder('backtest_result', buildBacktestResult);
