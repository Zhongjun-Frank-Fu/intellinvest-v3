/**
 * Integration tests for BacktestPipeline (Chat analysis pipeline adapter).
 *
 * Verifies that the pipeline correctly delegates to the core BacktestEngine,
 * handles all 8 strategies, and returns proper error responses for edge cases.
 */

import { describe, it, expect } from 'vitest';
import { BacktestPipeline } from '../modules/chat/resolvers/analysis-pipelines/backtest.pipeline.js';
import type { PipelineInput, PipelineProgressUpdate } from '../modules/chat/resolvers/analysis-pipelines/index.js';

// ─── Test Data ────────────────────────────────────────────────────────────

/** Generate N closing prices with a simple pattern. */
function generateCloses(count: number, start = 100): number[] {
  const closes: number[] = [];
  let price = start;
  for (let i = 0; i < count; i++) {
    price = price * (1 + 0.001 + Math.sin(i * 2.1) * 0.02);
    closes.push(Number(price.toFixed(2)));
  }
  return closes;
}

function generateDates(count: number, start = '2024-01-02'): string[] {
  const dates: string[] = [];
  const base = new Date(start);
  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(d.getDate() + i);
    dates.push(d.toISOString().split('T')[0]!);
  }
  return dates;
}

function makePipelineInput(overrides?: Partial<PipelineInput> & { params?: Record<string, unknown> }): PipelineInput {
  const count = 100;
  const closes = generateCloses(count);
  const dates = generateDates(count);
  return {
    user_id: 'test-user',
    symbols: ['SPY'],
    timeframe: '1Y',
    params: {
      _closes: closes,
      _dates: dates,
      _opens: closes.map(c => c * 0.999),
      _highs: closes.map(c => c * 1.01),
      _lows: closes.map(c => c * 0.99),
      _volumes: closes.map(() => 1_000_000),
      ...overrides?.params,
    },
    ...overrides,
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────

describe('BacktestPipeline', () => {
  const pipeline = new BacktestPipeline();

  it('canHandle returns true for backtest_result', () => {
    expect(pipeline.canHandle('backtest_result')).toBe(true);
    expect(pipeline.canHandle('portfolio_summary')).toBe(false);
  });

  it('returns error for insufficient data', async () => {
    const input = makePipelineInput({
      params: { _closes: [100, 101], _dates: ['2024-01-02', '2024-01-03'] },
    });
    const result = await pipeline.run(input);
    expect(result.data.error).toContain('Insufficient data');
    expect(result.metadata?.degraded).toBe(true);
  });

  it('returns error for unknown strategy', async () => {
    const input = makePipelineInput({ params: { strategy: 'nonexistent_strategy' } });
    // Need to add closes/dates separately since they'd be overridden
    const closes = generateCloses(100);
    const dates = generateDates(100);
    input.params._closes = closes;
    input.params._dates = dates;
    input.params._opens = closes;
    input.params._highs = closes;
    input.params._lows = closes;
    input.params._volumes = closes.map(() => 1_000_000);

    const result = await pipeline.run(input);
    expect(result.data.error).toContain('Unknown strategy');
  });

  it('runs sma_crossover successfully', async () => {
    const input = makePipelineInput({ params: { strategy: 'sma_crossover' } });
    const closes = generateCloses(100);
    const dates = generateDates(100);
    input.params._closes = closes;
    input.params._dates = dates;

    const result = await pipeline.run(input);
    expect(result.data.error).toBeUndefined();
    expect(result.data.strategy).toBe('sma_crossover');
    expect(result.data.metrics).toBeDefined();
    expect((result.data.metrics as Record<string, unknown>).total_return).toBeDefined();
    expect((result.data.metrics as Record<string, unknown>).sharpe_ratio).toBeDefined();
    expect(result.data.equity_curve).toBeDefined();
    expect((result.data.equity_curve as unknown[]).length).toBeGreaterThan(0);
  });

  it('runs macd strategy via pipeline', async () => {
    const input = makePipelineInput({ params: { strategy: 'macd' } });
    const closes = generateCloses(200);
    const dates = generateDates(200);
    input.params._closes = closes;
    input.params._dates = dates;
    input.params._opens = closes;
    input.params._highs = closes;
    input.params._lows = closes;
    input.params._volumes = closes.map(() => 1_000_000);

    const result = await pipeline.run(input);
    expect(result.data.error).toBeUndefined();
    expect(result.data.strategy).toBe('macd');
  });

  it('runs rsi strategy via pipeline', async () => {
    const input = makePipelineInput({ params: { strategy: 'rsi' } });
    const closes = generateCloses(100);
    const dates = generateDates(100);
    input.params._closes = closes;
    input.params._dates = dates;

    const result = await pipeline.run(input);
    expect(result.data.error).toBeUndefined();
    expect(result.data.strategy).toBe('rsi');
  });

  it('runs bollinger strategy via pipeline', async () => {
    const input = makePipelineInput({ params: { strategy: 'bollinger' } });
    const closes = generateCloses(100);
    const dates = generateDates(100);
    input.params._closes = closes;
    input.params._dates = dates;

    const result = await pipeline.run(input);
    expect(result.data.error).toBeUndefined();
    expect(result.data.strategy).toBe('bollinger');
  });

  it('runs all 8 strategies without errors', async () => {
    const strategies = [
      'sma_crossover', 'macd', 'rsi', 'bollinger',
      'momentum', 'mean_reversion', 'dual_thrust', 'turtle',
    ];

    for (const strategy of strategies) {
      const closes = generateCloses(200);
      const dates = generateDates(200);
      const input: PipelineInput = {
        user_id: 'test-user',
        symbols: ['TEST'],
        params: {
          strategy,
          _closes: closes,
          _dates: dates,
          _opens: closes.map(c => c * 0.999),
          _highs: closes.map(c => c * 1.01),
          _lows: closes.map(c => c * 0.99),
          _volumes: closes.map(() => 1_000_000),
        },
      };

      const result = await pipeline.run(input);
      expect(result.data.error).toBeUndefined();
      expect(result.data.strategy).toBe(strategy);
      expect(result.data.metrics).toBeDefined();
    }
  });

  it('defaults to sma_crossover when no strategy specified', async () => {
    const input = makePipelineInput();
    const result = await pipeline.run(input);
    expect(result.data.strategy).toBe('sma_crossover');
  });

  it('returns execution_time_ms and warnings', async () => {
    const input = makePipelineInput();
    const result = await pipeline.run(input);
    expect(result.data.execution_time_ms).toBeGreaterThanOrEqual(0);
    expect(result.data.warnings).toBeInstanceOf(Array);
  });

  it('runStreaming yields progress updates', async () => {
    const input = makePipelineInput();
    const updates: PipelineProgressUpdate[] = [];

    for await (const update of pipeline.runStreaming(input)) {
      updates.push(update);
    }

    expect(updates.length).toBeGreaterThanOrEqual(3);
    // Should have progress updates and a complete event
    const complete = updates.find(u => u.phase === 'complete');
    expect(complete).toBeDefined();
    if (complete?.phase === 'complete') {
      expect(complete.result.data.metrics).toBeDefined();
    }
  });

  it('equity curve is downsampled to ≤ 100 points', async () => {
    // Use 200 bars to trigger downsampling
    const closes = generateCloses(200);
    const dates = generateDates(200);
    const input: PipelineInput = {
      user_id: 'test-user',
      symbols: ['TEST'],
      params: {
        _closes: closes,
        _dates: dates,
        _opens: closes,
        _highs: closes,
        _lows: closes,
        _volumes: closes.map(() => 1_000_000),
      },
    };

    const result = await pipeline.run(input);
    const curve = result.data.equity_curve as unknown[];
    // Should be at most ~102 (100 sampled + last point)
    expect(curve.length).toBeLessThanOrEqual(105);
  });
});
