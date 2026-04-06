/**
 * BacktestPipeline — Chat analysis pipeline that delegates to the core BacktestEngine.
 *
 * Supports all 8 registered strategies via the shared engine. No duplicate
 * simulation logic — this is a thin adapter between the Chat pipeline interface
 * and services/backtest/engine.
 *
 * FEAT-15 · CP-13
 */

import {
  BacktestEngine,
  listStrategies,
  isValidStrategy,
  validStrategyIds,
  pipelineBacktestSchema,
} from '../../../../services/backtest/index.js';
import type {
  Bar,
  BacktestConfig,
} from '../../../../services/backtest/types.js';
import type { IAnalysisPipeline, PipelineInput, PipelineResult, PipelineProgressUpdate } from './index.js';

// ─── BacktestPipeline ──────────────────────────────────────────────────────

export class BacktestPipeline implements IAnalysisPipeline {
  readonly id = 'backtest';

  canHandle(card_type: string): boolean {
    return card_type === 'backtest_result';
  }

  async run(input: PipelineInput): Promise<PipelineResult> {
    // Parse and validate params via shared schema
    const parsed = pipelineBacktestSchema.safeParse(input.params);
    const cfg = parsed.success ? parsed.data : {
      strategy: 'sma_crossover' as const,
      strategy_params: undefined,
      initial_capital: 10_000,
      commission_pct: 0.001,
    };

    // Validate strategy exists
    if (!isValidStrategy(cfg.strategy)) {
      return {
        data: {
          error: `Unknown strategy: ${cfg.strategy}. Available: ${validStrategyIds().join(', ')}`,
          symbols: input.symbols,
        },
        metadata: { data_source: 'mock', degraded: true },
      };
    }

    // Extract OHLCV data from pipeline input
    const closes = (input.params._closes as number[] | undefined) ?? [];
    const dates = (input.params._dates as string[] | undefined) ?? [];
    const opens = (input.params._opens as number[] | undefined) ?? closes;
    const highs = (input.params._highs as number[] | undefined) ?? closes;
    const lows = (input.params._lows as number[] | undefined) ?? closes;
    const volumes = (input.params._volumes as number[] | undefined) ?? closes.map(() => 0);

    if (closes.length < 30) {
      return {
        data: {
          error: `Insufficient data for backtest: ${closes.length} bars (need ≥ 30)`,
          symbols: input.symbols,
          data_points: closes.length,
        },
        metadata: { data_source: 'mock', degraded: true },
      };
    }

    // Build Bar[] from raw arrays
    const bars: Bar[] = closes.map((close, i) => ({
      date: dates[i] ?? `2024-01-${String(i + 1).padStart(2, '0')}`,
      open: opens[i] ?? close,
      high: highs[i] ?? close,
      low: lows[i] ?? close,
      close,
      volume: volumes[i] ?? 0,
    }));

    const startDate = bars[0]!.date;
    const endDate = bars[bars.length - 1]!.date;

    // Build BacktestConfig for core engine
    const config: BacktestConfig = {
      symbols: input.symbols.length > 0 ? input.symbols : ['UNKNOWN'],
      strategy: cfg.strategy,
      strategyParams: cfg.strategy_params ?? {},
      initialCapital: cfg.initial_capital,
      startDate,
      endDate,
      commission: { type: 'percentage', value: cfg.commission_pct },
      slippage: { type: 'percentage', value: 0.001 },
    };

    // Run via core engine
    const engine = new BacktestEngine();
    try {
      const result = await engine.run(config, bars);

      // Downsample equity curve for card rendering (max 100 points)
      const sampleRate = Math.max(1, Math.floor(result.equityCurve.length / 100));
      const equityCurve = result.equityCurve
        .filter((_, i) => i % sampleRate === 0 || i === result.equityCurve.length - 1)
        .map(s => ({ date: s.date, equity: s.equity, drawdown: s.drawdown }));

      // Map trades to card-friendly format
      const trades = result.trades.map(t => ({
        date: t.entryDate,
        action: t.side === 'long' ? 'buy' as const : 'sell' as const,
        entry_price: t.entryPrice,
        exit_date: t.exitDate,
        exit_price: t.exitPrice,
        shares: t.quantity,
        pnl: t.pnl,
        pnl_pct: t.pnlPct,
        holding_days: t.holdingDays,
      }));

      return {
        data: {
          symbols: input.symbols,
          timeframe: input.timeframe ?? '1Y',
          strategy: cfg.strategy,
          strategy_name: listStrategies().find(s => s.id === cfg.strategy)?.name ?? cfg.strategy,
          config: {
            initial_capital: cfg.initial_capital,
            commission_pct: cfg.commission_pct,
            strategy_params: cfg.strategy_params,
          },
          metrics: {
            total_return: result.metrics.totalReturn,
            annual_return: result.metrics.annualizedReturn,
            max_drawdown: result.metrics.maxDrawdown,
            sharpe_ratio: result.metrics.sharpeRatio,
            sortino_ratio: result.metrics.sortinoRatio,
            win_rate: result.metrics.winRate,
            profit_factor: result.metrics.profitFactor,
            total_trades: result.metrics.totalTrades,
            volatility: result.metrics.volatility,
            initial_capital: cfg.initial_capital,
            final_capital: result.equityCurve[result.equityCurve.length - 1]?.equity ?? cfg.initial_capital,
          },
          equity_curve: equityCurve,
          trades,
          monthly_returns: result.monthlyReturns,
          monte_carlo: result.monteCarlo,
          execution_time_ms: result.executionTimeMs,
          warnings: result.warnings,
        },
        metadata: { data_source: 'cache' },
      };
    } catch (err) {
      return {
        data: {
          error: err instanceof Error ? err.message : 'Backtest execution failed',
          symbols: input.symbols,
        },
        metadata: { data_source: 'mock', degraded: true },
      };
    }
  }

  async *runStreaming(input: PipelineInput): AsyncIterable<PipelineProgressUpdate> {
    yield { phase: 'progress', progress: 0.1, message: 'Validating configuration...' };
    yield { phase: 'progress', progress: 0.3, message: 'Loading historical data...' };
    yield { phase: 'progress', progress: 0.5, message: 'Running simulation...' };
    const result = await this.run(input);
    yield { phase: 'progress', progress: 0.9, message: 'Computing analytics...' };
    yield { phase: 'complete', result };
  }
}
