/**
 * Card Pipeline V2 — Resolver + FormCage + CompositeInferrer + ChartAnalysis tests.
 *
 * FEAT-15 · CP-18
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CardEvent } from '../modules/chat/pipeline/card-event.js';

// ═════════════════════════════════════════════════════════════════════════════
// ChartAnalysisEngine Tests
// ═════════════════════════════════════════════════════════════════════════════

describe('ChartAnalysisEngine', () => {
  it('computes SMA correctly', async () => {
    const { ChartAnalysisEngine } = await import('../modules/chat/resolvers/chart-analysis-engine.js');
    const engine = new ChartAnalysisEngine();

    const bars = Array.from({ length: 20 }, (_, i) => ({
      date: `2024-01-${String(i + 1).padStart(2, '0')}`,
      open: 100 + i,
      high: 105 + i,
      low: 95 + i,
      close: 100 + i, // linear close: 100, 101, 102, ...
      volume: 1000,
    }));

    const result = engine.compute(bars, [{ name: 'SMA', period: 5 }]);

    expect(result.overlays.length).toBe(1);
    expect(result.overlays[0]!.name).toBe('SMA(5)');
    // SMA produces period-1 offset entries, aligned with dates
    const smaValues = result.overlays[0]!.data;
    expect(smaValues.length).toBe(16); // 20 - 5 + 1
    // First value = (100+101+102+103+104)/5 = 102
    expect(smaValues[0]!.value).toBeCloseTo(102, 1);
  });

  it('computes RSI correctly', async () => {
    const { ChartAnalysisEngine } = await import('../modules/chat/resolvers/chart-analysis-engine.js');
    const engine = new ChartAnalysisEngine();

    // All up: RSI should be 100
    const bars = Array.from({ length: 30 }, (_, i) => ({
      date: `2024-01-${String(i + 1).padStart(2, '0')}`,
      open: 100 + i,
      high: 105 + i,
      low: 95 + i,
      close: 100 + i,
      volume: 1000,
    }));

    const result = engine.compute(bars, [{ name: 'RSI', period: 14 }]);

    expect(result.panels.length).toBe(1);
    expect(result.panels[0]!.name).toBe('RSI(14)');
    // All gains, no losses → RSI should be 100
    const lastVal = result.panels[0]!.data[result.panels[0]!.data.length - 1]!;
    expect(lastVal.value).toBeCloseTo(100, 0);
  });

  it('computes MACD correctly', async () => {
    const { ChartAnalysisEngine } = await import('../modules/chat/resolvers/chart-analysis-engine.js');
    const engine = new ChartAnalysisEngine();

    const bars = Array.from({ length: 50 }, (_, i) => ({
      date: `2024-01-${String(i + 1).padStart(2, '0')}`,
      open: 100,
      high: 105,
      low: 95,
      close: 100 + Math.sin(i / 5) * 10,
      volume: 1000,
    }));

    const result = engine.compute(bars, [{ name: 'MACD' }]);
    expect(result.panels.length).toBeGreaterThanOrEqual(1);
  });

  it('computes Bollinger Bands correctly', async () => {
    const { ChartAnalysisEngine } = await import('../modules/chat/resolvers/chart-analysis-engine.js');
    const engine = new ChartAnalysisEngine();

    const bars = Array.from({ length: 30 }, (_, i) => ({
      date: `2024-01-${String(i + 1).padStart(2, '0')}`,
      open: 100,
      high: 105,
      low: 95,
      close: 100 + (i % 2 === 0 ? 2 : -2),
      volume: 1000,
    }));

    const result = engine.compute(bars, [{ name: 'BOLLINGER', period: 20 }]);
    expect(result.overlays.length).toBe(3); // upper, middle, lower
  });

  it('handles empty bars gracefully', async () => {
    const { ChartAnalysisEngine } = await import('../modules/chat/resolvers/chart-analysis-engine.js');
    const engine = new ChartAnalysisEngine();

    const result = engine.compute([], [{ name: 'SMA', period: 5 }]);
    // Empty bars → series has 1 (candlestick with 0 data), overlays 0
    expect(result.series[0]!.data.length).toBe(0);
    expect(result.overlays.length).toBe(1); // SMA overlay produced with 0 data points
    expect(result.overlays[0]!.data.length).toBe(0);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// AnalysisPipelineRegistry Tests
// ═════════════════════════════════════════════════════════════════════════════

describe('AnalysisPipelineRegistry', () => {
  it('registers and retrieves pipelines', async () => {
    const { AnalysisPipelineRegistry } = await import('../modules/chat/resolvers/analysis-pipelines/index.js');
    const { BacktestPipeline } = await import('../modules/chat/resolvers/analysis-pipelines/backtest.pipeline.js');

    const reg = new AnalysisPipelineRegistry();
    reg.register(new BacktestPipeline());

    expect(reg.listPipelines()).toEqual(['backtest']);
    expect(reg.getPipeline('backtest_result')).toBeDefined();
    expect(reg.getPipeline('unknown_type')).toBeUndefined();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// BacktestPipeline Tests
// ═════════════════════════════════════════════════════════════════════════════

describe('BacktestPipeline', () => {
  it('runs buy_and_hold backtest with valid data', async () => {
    const { BacktestPipeline } = await import('../modules/chat/resolvers/analysis-pipelines/backtest.pipeline.js');
    const pipeline = new BacktestPipeline();

    const closes = [100, 102, 105, 103, 108, 110, 107, 112, 115, 120];
    const dates = closes.map((_, i) => `2024-01-${String(i + 1).padStart(2, '0')}`);

    const result = await pipeline.run({
      user_id: 'user-1',
      symbols: ['AAPL'],
      timeframe: '1M',
      params: {
        strategy: 'buy_and_hold',
        initial_capital: 100_000,
        _closes: closes,
        _dates: dates,
      },
    });

    expect(result.data.strategy).toBe('buy_and_hold');
    const metrics = result.data.metrics as Record<string, number>;
    expect(metrics.initial_capital).toBe(100_000);
    expect(metrics.total_return).toBeGreaterThan(0); // Price went up
    expect(metrics.total_trades).toBe(2); // Buy + Sell
  });

  it('runs sma_crossover backtest', async () => {
    const { BacktestPipeline } = await import('../modules/chat/resolvers/analysis-pipelines/backtest.pipeline.js');
    const pipeline = new BacktestPipeline();

    // Generate enough data for SMA crossover signals
    const closes = Array.from({ length: 60 }, (_, i) =>
      100 + Math.sin(i / 10) * 20
    );
    const dates = closes.map((_, i) => `2024-01-${String(i + 1).padStart(2, '0')}`);

    const result = await pipeline.run({
      user_id: 'user-1',
      symbols: ['AAPL'],
      params: {
        strategy: 'sma_crossover',
        initial_capital: 100_000,
        sma_fast: 5,
        sma_slow: 15,
        _closes: closes,
        _dates: dates,
      },
    });

    expect(result.data.strategy).toBe('sma_crossover');
    const metrics = result.data.metrics as Record<string, number>;
    expect(metrics.initial_capital).toBe(100_000);
  });

  it('returns error for insufficient data', async () => {
    const { BacktestPipeline } = await import('../modules/chat/resolvers/analysis-pipelines/backtest.pipeline.js');
    const pipeline = new BacktestPipeline();

    const result = await pipeline.run({
      user_id: 'user-1',
      symbols: ['AAPL'],
      params: { _closes: [100], _dates: ['2024-01-01'] },
    });

    expect(result.data.error).toBe('Insufficient data for backtest');
    expect(result.metadata?.degraded).toBe(true);
  });

  it('supports streaming mode', async () => {
    const { BacktestPipeline } = await import('../modules/chat/resolvers/analysis-pipelines/backtest.pipeline.js');
    const pipeline = new BacktestPipeline();

    const closes = [100, 105, 110, 108, 112];
    const dates = closes.map((_, i) => `2024-01-${String(i + 1).padStart(2, '0')}`);

    const updates: Array<{ phase: string }> = [];
    for await (const update of pipeline.runStreaming({
      user_id: 'user-1',
      symbols: ['AAPL'],
      params: { _closes: closes, _dates: dates },
    })) {
      updates.push(update);
    }

    expect(updates.length).toBeGreaterThanOrEqual(3);
    expect(updates[updates.length - 1]!.phase).toBe('complete');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// FormCage Tests
// ═════════════════════════════════════════════════════════════════════════════

describe('FormCage (InMemoryFormStore)', () => {
  function makeCageInput(overrides: Partial<{
    form_type: string; card_id: string; session_id: string; user_id: string;
  }> = {}) {
    return {
      form_type: overrides.form_type ?? 'strategy',
      card_id: overrides.card_id ?? 'card-1',
      session_id: overrides.session_id ?? 'session-1',
      user_id: overrides.user_id ?? 'user-1',
      status: 'caged' as const,
      ttl_ms: 1800000,
      schema: { fields: [], required_fields: [], optional_fields: [] },
      draft: {},
      history: [],
      prefilled: {},
    };
  }

  it('creates and retrieves a cage', async () => {
    const { InMemoryFormStore } = await import('../modules/chat/form-cage.js');
    const store = new InMemoryFormStore();

    const cage = await store.createCage(makeCageInput());

    expect(cage).toBeDefined();
    expect(cage.status).toBe('caged');
    expect(cage.form_type).toBe('strategy');

    const retrieved = await store.getCage(cage.cage_id);
    expect(retrieved).toBeDefined();
    expect(retrieved!.cage_id).toBe(cage.cage_id);
  });

  it('updates status through lifecycle', async () => {
    const { InMemoryFormStore } = await import('../modules/chat/form-cage.js');
    const store = new InMemoryFormStore();

    const cage = await store.createCage(makeCageInput({ form_type: 'goal', card_id: 'card-2' }));

    await store.updateStatus(cage.cage_id, 'active');
    let updated = await store.getCage(cage.cage_id);
    expect(updated!.status).toBe('active');

    await store.updateStatus(cage.cage_id, 'published');
    updated = await store.getCage(cage.cage_id);
    expect(updated!.status).toBe('published');
  });

  it('saves and loads drafts', async () => {
    const { InMemoryFormStore } = await import('../modules/chat/form-cage.js');
    const store = new InMemoryFormStore();

    const cage = await store.createCage(makeCageInput({ card_id: 'card-3' }));

    await store.saveDraft(cage.cage_id, { risk: 'low', target: 50000 });
    const draft = await store.loadDraft(cage.cage_id);
    expect(draft).toEqual({ risk: 'low', target: 50000 });
  });

  it('lists cages for a session', async () => {
    const { InMemoryFormStore } = await import('../modules/chat/form-cage.js');
    const store = new InMemoryFormStore();

    await store.createCage(makeCageInput({ form_type: 'strategy', card_id: 'c1', session_id: 's1', user_id: 'user-A' }));
    await store.createCage(makeCageInput({ form_type: 'goal', card_id: 'c2', session_id: 's1', user_id: 'user-A' }));
    await store.createCage(makeCageInput({ form_type: 'strategy', card_id: 'c3', session_id: 's2', user_id: 'user-B' }));

    const cagesS1 = await store.listCages('s1');
    expect(cagesS1.length).toBe(2);

    const cagesS2 = await store.listCages('s2');
    expect(cagesS2.length).toBe(1);
  });

  it('clones a cage', async () => {
    const { InMemoryFormStore } = await import('../modules/chat/form-cage.js');
    const store = new InMemoryFormStore();

    const original = await store.createCage(makeCageInput({ card_id: 'c1', session_id: 's1' }));

    await store.saveDraft(original.cage_id, { x: 'hello' });

    const clone = await store.cloneFrom(original.cage_id, 'new-session');
    expect(clone).toBeDefined();
    expect(clone.cage_id).not.toBe(original.cage_id);
    expect(clone.form_type).toBe('strategy');

    const cloneDraft = await store.loadDraft(clone.cage_id);
    expect(cloneDraft).toEqual({ x: 'hello' });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// CompositeInferrer Tests
// ═════════════════════════════════════════════════════════════════════════════

describe('CompositeInferrer', () => {
  it('returns null for simple queries (no composite match)', async () => {
    const { CompositeInferrer } = await import('../modules/chat/pipeline/composite-inferrer.js');
    const inferrer = new CompositeInferrer();

    const result = inferrer.infer({
      intent: 'analyze-stock',
      intent_confidence: 0.9,
      tickers: ['AAPL'],
      sectors: [],
      indicators: [],
      has_backtest: false,
      has_risk_analysis: false,
      has_comparison: false,
      complexity_level: 'simple',
      entity_count: 1,
    });

    expect(result).toBeNull();
  });

  it('R-C1: comparison + indicators → comparison layout', async () => {
    const { CompositeInferrer } = await import('../modules/chat/pipeline/composite-inferrer.js');
    const inferrer = new CompositeInferrer();

    const result = inferrer.infer({
      intent: 'comparison',
      intent_confidence: 0.9,
      tickers: ['AAPL', 'MSFT'],
      sectors: [],
      indicators: ['sma'],
      has_backtest: false,
      has_risk_analysis: false,
      has_comparison: true,
      complexity_level: 'moderate',
      entity_count: 3,
    });

    expect(result).not.toBeNull();
    expect(result!.layout).toBe('comparison');
    expect(result!.slots.length).toBe(2);
  });

  it('R-C2: backtest intent → drill_down layout with waterfall', async () => {
    const { CompositeInferrer } = await import('../modules/chat/pipeline/composite-inferrer.js');
    const inferrer = new CompositeInferrer();

    const result = inferrer.infer({
      intent: 'backtest',
      intent_confidence: 0.85,
      tickers: ['AAPL'],
      sectors: [],
      indicators: [],
      has_backtest: true,
      has_risk_analysis: false,
      has_comparison: false,
      complexity_level: 'complex',
      entity_count: 2,
    });

    expect(result).not.toBeNull();
    expect(result!.layout).toBe('drill_down');
    expect(result!.merge_strategy).toBe('waterfall');
    expect(result!.slots.length).toBe(2);
    // Second slot should depend on first
    expect(result!.slots[1]!.depends_on).toContain('analysis');
  });

  it('R-C4: multi_step with many entities → dashboard layout', async () => {
    const { CompositeInferrer } = await import('../modules/chat/pipeline/composite-inferrer.js');
    const inferrer = new CompositeInferrer();

    const result = inferrer.infer({
      intent: 'market-analysis',
      intent_confidence: 0.8,
      tickers: ['AAPL', 'MSFT', 'GOOG'],
      sectors: ['tech'],
      indicators: ['rsi'],
      has_backtest: false,
      has_risk_analysis: false,
      has_comparison: false,
      complexity_level: 'multi_step',
      entity_count: 5,
    });

    expect(result).not.toBeNull();
    expect(result!.layout).toBe('dashboard');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// CardEmitter Tests
// ═════════════════════════════════════════════════════════════════════════════

describe('CardEmitter', () => {
  it('emits card events as SSE frames', async () => {
    const { emitCardEvent, emitAllCardEvents } = await import('../modules/chat/pipeline/card-emitter.js');

    const emitted: Array<{ event: string; data: Record<string, unknown> }> = [];
    const sse = (event: string, data: Record<string, unknown>) => {
      emitted.push({ event, data });
    };

    const events: CardEvent[] = [
      { type: 'shell', card_id: 'c1', shell: { card_id: 'c1', card_type: 'stock_analysis', status: 'shell', title: 'AAPL', shell_data: {}, expected_fields: ['price'] } as any },
      { type: 'card_ready', card_id: 'c1', data: { price: 150 } },
    ];

    emitAllCardEvents(sse as any, events);

    expect(emitted.length).toBe(2);
    expect(emitted[0]!.event).toBe('card_shell');
    expect(emitted[1]!.event).toBe('card_data');
  });

  it('emits composite_shell with layout and slots', async () => {
    const { emitCardEvent } = await import('../modules/chat/pipeline/card-emitter.js');

    const emitted: Array<{ event: string; data: Record<string, unknown> }> = [];
    const sse = (event: string, data: Record<string, unknown>) => {
      emitted.push({ event, data });
    };

    emitCardEvent(sse as any, {
      type: 'composite_shell',
      shell: {
        card_id: 'comp-1',
        card_type: 'composite',
        status: 'shell',
        title: 'Dashboard',
        layout: 'dashboard',
        slots: [
          { slot_id: 's1', card_type: 'stock_analysis', position: { col: 0, row: 0 } },
        ],
      } as any,
    } as any);

    expect(emitted.length).toBe(1);
    expect(emitted[0]!.event).toBe('composite_shell');
    expect(emitted[0]!.data.layout).toBe('dashboard');
  });
});
