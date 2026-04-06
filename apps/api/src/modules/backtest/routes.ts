/**
 * Backtest API Routes
 *
 * POST /backtest/run       — Run a backtest with specified strategy and parameters
 * POST /backtest/walk-forward — Run walk-forward optimization
 * GET  /backtest/strategies — List available strategies with parameter definitions
 */

import type { FastifyInstance } from 'fastify';
import type { Container } from '../../container.js';
import { ok, fail } from '../../utils/envelope.js';
import { parseBodyWithSchema } from '../../utils/validate.js';
import {
  BacktestEngine,
  listStrategies,
  getStrategyDefinition,
  backtestRunSchema,
  walkForwardSchema,
} from '../../services/backtest/index.js';
import type { Bar, BacktestConfig, SlippageModel, CommissionModel } from '../../services/backtest/types.js';

export async function backtestRoutes(app: FastifyInstance, container: Container) {
  const { ohlcvRepo, marketAdapters } = container;

  // ─── GET /strategies — list available strategies ────────────────────────
  app.get('/strategies', async (request) => {
    const strategies = listStrategies().map(s => ({
      id: s.id,
      name: s.name,
      description: s.description,
      category: s.category,
      parameters: Object.entries(s.defaultParams).map(([key, def]) => ({
        name: key,
        default: def.value,
        description: def.description,
        min: def.min,
        max: def.max,
      })),
    }));

    return ok(request, { strategies });
  });

  // ─── POST /run — run a backtest ─────────────────────────────────────────
  app.post('/run', async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, backtestRunSchema, request, reply);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    // Validate strategy exists
    const stratDef = getStrategyDefinition(body.strategy);
    if (!stratDef) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Unknown strategy: ${body.strategy}. Available: ${listStrategies().map(s => s.id).join(', ')}`);
    }

    // Date range defaults
    const today = new Date().toISOString().split('T')[0]!;
    const yearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]!;
    const startDate = body.start_date ?? yearAgo;
    const endDate = body.end_date ?? today;

    // Fetch OHLCV data
    const bars = await fetchBars(body.symbol, startDate, endDate, ohlcvRepo, marketAdapters);
    if (bars.length < 30) {
      reply.status(422);
      return fail(request, 'INSUFFICIENT_DATA', `Only ${bars.length} bars available for ${body.symbol} (need ≥ 30)`);
    }

    // Fetch benchmark bars
    let benchmarkBars: Bar[] | undefined;
    if (body.benchmark && body.benchmark !== body.symbol) {
      benchmarkBars = await fetchBars(body.benchmark, startDate, endDate, ohlcvRepo, marketAdapters);
    }

    // Build config
    const config: BacktestConfig = {
      symbols: [body.symbol],
      strategy: body.strategy,
      strategyParams: body.strategy_params ?? {},
      initialCapital: body.initial_capital ?? 10000,
      startDate,
      endDate,
      benchmark: body.benchmark,
      slippage: body.slippage as SlippageModel ?? { type: 'percentage', value: 0.001 },
      commission: body.commission as CommissionModel ?? { type: 'per_trade', value: 1.0 },
      maxPositionSize: body.max_position_size,
      maxDrawdownStop: body.max_drawdown_stop,
    };

    // Run backtest
    const engine = new BacktestEngine();
    try {
      const result = await engine.run(config, bars, benchmarkBars);

      // Format response
      const sampleRate = Math.max(1, Math.floor(result.equityCurve.length / 100));
      return ok(request, {
        config: {
          symbol: body.symbol,
          strategy: stratDef.name,
          strategy_id: body.strategy,
          period: `${startDate} to ${endDate}`,
          initial_capital: config.initialCapital,
          bars_processed: result.totalBarsProcessed,
          execution_time_ms: result.executionTimeMs,
        },
        metrics: result.metrics,
        benchmark_metrics: result.benchmarkMetrics,
        equity_curve: result.equityCurve
          .filter((_, i) => i % sampleRate === 0 || i === result.equityCurve.length - 1)
          .map(s => ({ date: s.date, equity: s.equity, drawdown: s.drawdown })),
        monthly_returns: result.monthlyReturns,
        trades: result.trades.map(t => ({
          symbol: t.symbol,
          side: t.side,
          entry_date: t.entryDate,
          entry_price: t.entryPrice,
          exit_date: t.exitDate,
          exit_price: t.exitPrice,
          quantity: t.quantity,
          pnl: t.pnl,
          pnl_pct: t.pnlPct,
          holding_days: t.holdingDays,
          mae: t.mae,
          mfe: t.mfe,
        })),
        monte_carlo: body.include_monte_carlo ? result.monteCarlo : undefined,
        warnings: result.warnings,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Backtest execution failed';
      reply.status(500);
      return fail(request, 'BACKTEST_ERROR', message);
    }
  });

  // ─── POST /walk-forward — run walk-forward optimization ─────────────────
  app.post('/walk-forward', async (request, reply) => {
    const parsed = parseBodyWithSchema(request.body, walkForwardSchema, request, reply);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const stratDef = getStrategyDefinition(body.strategy);
    if (!stratDef) {
      reply.status(400);
      return fail(request, 'VALIDATION_ERROR', `Unknown strategy: ${body.strategy}`);
    }

    const today = new Date().toISOString().split('T')[0]!;
    const twoYearsAgo = new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]!;
    const startDate = body.start_date ?? twoYearsAgo;
    const endDate = body.end_date ?? today;

    const bars = await fetchBars(body.symbol, startDate, endDate, ohlcvRepo, marketAdapters);
    if (bars.length < 100) {
      reply.status(422);
      return fail(request, 'INSUFFICIENT_DATA', `Need ≥ 100 bars for walk-forward (got ${bars.length})`);
    }

    const config: BacktestConfig = {
      symbols: [body.symbol],
      strategy: body.strategy,
      strategyParams: body.strategy_params ?? {},
      initialCapital: body.initial_capital ?? 10000,
      startDate,
      endDate,
      slippage: body.slippage as SlippageModel ?? { type: 'percentage', value: 0.001 },
      commission: body.commission as CommissionModel ?? { type: 'per_trade', value: 1.0 },
    };

    const engine = new BacktestEngine();
    try {
      const result = await engine.runWalkForward(config, bars, body.num_windows, body.in_sample_ratio);

      return ok(request, {
        config: {
          symbol: body.symbol,
          strategy: stratDef.name,
          strategy_id: body.strategy,
          num_windows: body.num_windows,
          in_sample_ratio: body.in_sample_ratio,
        },
        full_backtest_metrics: result.metrics,
        walk_forward: result.walkForward,
        warnings: result.warnings,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Walk-forward execution failed';
      reply.status(500);
      return fail(request, 'BACKTEST_ERROR', message);
    }
  });
}

// ─── Data Fetching Helper ──────────────────────────────────────────────────

async function fetchBars(
  symbol: string,
  startDate: string,
  endDate: string,
  ohlcvRepo: Container['ohlcvRepo'],
  marketAdapters: Container['marketAdapters'],
): Promise<Bar[]> {
  // L2: Try DB cache
  let rawBars = await ohlcvRepo.findBars(symbol, startDate, endDate, 'daily');

  // L3: Fetch from API if cache insufficient
  if (rawBars.length < 30) {
    try {
      const freshBars = await marketAdapters.fetchHistoricalBars(symbol, startDate, endDate, 'daily');
      if (freshBars.length > 0) {
        await ohlcvRepo.upsertBars(
          freshBars.map(b => ({
            symbol,
            barDate: b.date,
            timeframe: 'daily' as const,
            open: String(b.open),
            high: String(b.high),
            low: String(b.low),
            close: String(b.close),
            volume: b.volume,
            source: 'backtest_api',
          })),
        );
        rawBars = await ohlcvRepo.findBars(symbol, startDate, endDate, 'daily');
      }
    } catch { /* API unavailable */ }
  }

  return rawBars.map(b => ({
    date: (b.barDate ?? '') as string,
    open: Number(b.open),
    high: Number(b.high),
    low: Number(b.low),
    close: Number(b.close),
    volume: Number(b.volume ?? 0),
  }));
}
