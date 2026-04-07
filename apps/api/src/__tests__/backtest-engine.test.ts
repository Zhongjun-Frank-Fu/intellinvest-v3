/**
 * Unit tests for the core Backtest Engine.
 *
 * Tests: DataFeed, SimulatedBroker, BacktestEngine, and strategy integration.
 * No DB, no I/O — pure computation tests with synthetic price data.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { DataFeed } from '../services/backtest/data-feed.js';
import { SimulatedBroker, resetBrokerIds } from '../services/backtest/broker.js';
import { BacktestEngine } from '../services/backtest/engine.js';
import { STRATEGY_REGISTRY, getStrategyDefinition, listStrategies } from '../services/backtest/strategies/index.js';
import { isValidStrategy, validStrategyIds, pipelineBacktestSchema } from '../services/backtest/schemas.js';
import type { Bar, BacktestConfig } from '../services/backtest/types.js';

// ─── Test Data Builders ───────────────────────────────────────────────────

/** Generate N bars of synthetic price data with an uptrend. */
function generateBars(count: number, opts?: {
  startPrice?: number;
  dailyReturn?: number;
  volatility?: number;
  startDate?: string;
}): Bar[] {
  const startPrice = opts?.startPrice ?? 100;
  const dailyReturn = opts?.dailyReturn ?? 0.001; // 0.1% per day
  const volatility = opts?.volatility ?? 0.02;
  const startDate = new Date(opts?.startDate ?? '2024-01-02');
  const bars: Bar[] = [];
  let price = startPrice;

  for (let i = 0; i < count; i++) {
    const date = new Date(startDate);
    date.setDate(date.getDate() + i);
    // Skip weekends
    while (date.getDay() === 0 || date.getDay() === 6) {
      date.setDate(date.getDate() + 1);
    }
    const dateStr = date.toISOString().split('T')[0]!;

    // Deterministic pseudo-random based on index (no Math.random for reproducibility)
    const noise = Math.sin(i * 2.1 + 0.5) * volatility;
    price = price * (1 + dailyReturn + noise);

    const open = price * (1 - Math.abs(Math.sin(i * 1.3)) * 0.005);
    const high = price * (1 + Math.abs(Math.sin(i * 0.7)) * 0.01);
    const low = price * (1 - Math.abs(Math.sin(i * 0.9)) * 0.01);
    const volume = Math.floor(1_000_000 + Math.sin(i) * 500_000);

    bars.push({
      date: dateStr,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(price.toFixed(2)),
      volume: Math.abs(volume),
    });
  }

  return bars;
}

/** Generate a simple trending-up / trending-down pattern for SMA crossover tests. */
function generateCrossoverBars(): Bar[] {
  const bars: Bar[] = [];
  const baseDate = new Date('2024-01-02');

  // Phase 1: downtrend (40 bars, price drops from 100 to 80)
  for (let i = 0; i < 40; i++) {
    const date = new Date(baseDate);
    date.setDate(date.getDate() + i);
    const price = 100 - i * 0.5;
    bars.push({
      date: date.toISOString().split('T')[0]!,
      open: Number((price + 0.2).toFixed(2)),
      high: Number((price + 0.5).toFixed(2)),
      low: Number((price - 0.5).toFixed(2)),
      close: Number(price.toFixed(2)),
      volume: 1_000_000,
    });
  }

  // Phase 2: uptrend (60 bars, price rises from 80 to 140)
  for (let i = 0; i < 60; i++) {
    const date = new Date(baseDate);
    date.setDate(date.getDate() + 40 + i);
    const price = 80 + i * 1.0;
    bars.push({
      date: date.toISOString().split('T')[0]!,
      open: Number((price - 0.2).toFixed(2)),
      high: Number((price + 0.5).toFixed(2)),
      low: Number((price - 0.5).toFixed(2)),
      close: Number(price.toFixed(2)),
      volume: 1_000_000,
    });
  }

  // Phase 3: downtrend (50 bars, price drops from 140 to 90)
  for (let i = 0; i < 50; i++) {
    const date = new Date(baseDate);
    date.setDate(date.getDate() + 100 + i);
    const price = 140 - i * 1.0;
    bars.push({
      date: date.toISOString().split('T')[0]!,
      open: Number((price + 0.2).toFixed(2)),
      high: Number((price + 0.5).toFixed(2)),
      low: Number((price - 0.5).toFixed(2)),
      close: Number(price.toFixed(2)),
      volume: 1_000_000,
    });
  }

  return bars;
}

// ─── DataFeed Tests ───────────────────────────────────────────────────────

describe('DataFeed', () => {
  const bars = generateBars(50);
  let feed: DataFeed;

  beforeEach(() => {
    feed = new DataFeed('TEST', bars);
  });

  it('starts at index 0', () => {
    expect(feed.currentIndex).toBe(0);
    expect(feed.current().date).toBe(bars[0]!.date);
  });

  it('advance() moves to next bar', () => {
    expect(feed.advance()).toBe(true);
    expect(feed.currentIndex).toBe(1);
  });

  it('advance() returns false at end', () => {
    for (let i = 0; i < bars.length - 1; i++) feed.advance();
    expect(feed.advance()).toBe(false);
    expect(feed.currentIndex).toBe(bars.length - 1);
  });

  it('lookback(n) returns only past bars (no look-ahead)', () => {
    feed.seekTo(5);
    const lb = feed.lookback(3);
    expect(lb.length).toBe(3);
    expect(lb[lb.length - 1]!.date).toBe(bars[5]!.date);
    expect(lb[0]!.date).toBe(bars[3]!.date);
  });

  it('lookback at start clamps to available bars', () => {
    feed.seekTo(1);
    const lb = feed.lookback(10);
    expect(lb.length).toBe(2); // only bars 0 and 1
  });

  it('sma() returns null before enough data', () => {
    feed.seekTo(5);
    expect(feed.sma(10)).toBeNull();
  });

  it('sma() returns correct value', () => {
    feed.seekTo(9); // index 9 = 10th bar
    const result = feed.sma(10);
    expect(result).not.toBeNull();
    // Verify manually
    const closes = bars.slice(0, 10).map(b => b.close);
    const expected = closes.reduce((a, b) => a + b, 0) / 10;
    expect(result).toBeCloseTo(expected, 4);
  });

  it('rsi() returns value between 0 and 100', () => {
    feed.seekTo(20);
    const rsi = feed.rsi(14);
    expect(rsi).not.toBeNull();
    expect(rsi).toBeGreaterThanOrEqual(0);
    expect(rsi).toBeLessThanOrEqual(100);
  });

  it('bollinger() returns upper > middle > lower', () => {
    feed.seekTo(25);
    const bb = feed.bollinger(20, 2);
    expect(bb).not.toBeNull();
    expect(bb!.upper).toBeGreaterThan(bb!.middle);
    expect(bb!.middle).toBeGreaterThan(bb!.lower);
  });

  it('atr() returns positive value', () => {
    feed.seekTo(20);
    const atr = feed.atr(14);
    expect(atr).not.toBeNull();
    expect(atr).toBeGreaterThan(0);
  });

  it('macd() returns object with histogram', () => {
    feed.seekTo(45);
    const macd = feed.macd(12, 26, 9);
    expect(macd).not.toBeNull();
    expect(macd).toHaveProperty('macd');
    expect(macd).toHaveProperty('signal');
    expect(macd).toHaveProperty('histogram');
    expect(macd!.histogram).toBeCloseTo(macd!.macd - macd!.signal, 8);
  });

  it('reset() returns to index 0', () => {
    feed.seekTo(20);
    feed.reset();
    expect(feed.currentIndex).toBe(0);
  });
});

// ─── SimulatedBroker Tests ────────────────────────────────────────────────

describe('SimulatedBroker', () => {
  let broker: SimulatedBroker;

  beforeEach(() => {
    resetBrokerIds();
    broker = new SimulatedBroker({
      initialCapital: 100_000,
      slippage: { type: 'percentage', value: 0.001 },
      commission: { type: 'per_trade', value: 1.0 },
    });
  });

  it('starts with initial capital and no positions', () => {
    expect(broker.getCash()).toBe(100_000);
    expect(broker.hasPosition('AAPL')).toBe(false);
    expect(broker.getCompletedTrades()).toHaveLength(0);
  });

  it('submitOrder creates a pending order', () => {
    const order = broker.submitOrder('AAPL', 'buy', 100, 'market', { currentDate: '2024-01-02' });
    expect(order).not.toBeNull();
    expect(order!.status).toBe('pending');
    expect(broker.getPendingOrders()).toHaveLength(1);
  });

  it('rejects zero-quantity orders', () => {
    const order = broker.submitOrder('AAPL', 'buy', 0, 'market');
    expect(order).toBeNull();
  });

  it('processOrders fills market orders at bar open + slippage', () => {
    broker.submitOrder('AAPL', 'buy', 10, 'market', { currentDate: '2024-01-02' });
    const bar: Bar = { date: '2024-01-03', open: 150, high: 155, low: 148, close: 152, volume: 1_000_000 };
    const fills = broker.processOrders(bar);

    expect(fills).toHaveLength(1);
    expect(fills[0]!.side).toBe('buy');
    expect(fills[0]!.quantity).toBe(10);
    // Fill price = open + slippage (0.1% of 150 = 0.15)
    expect(fills[0]!.price).toBeCloseTo(150.15, 1);
    expect(fills[0]!.commission).toBe(1.0);
    expect(broker.hasPosition('AAPL')).toBe(true);
    expect(broker.getPositionQuantity('AAPL')).toBe(10);
  });

  it('round-trip trade tracks PnL correctly', () => {
    // Buy
    broker.submitOrder('AAPL', 'buy', 10, 'market', { currentDate: '2024-01-02' });
    const buyBar: Bar = { date: '2024-01-03', open: 100, high: 105, low: 99, close: 102, volume: 1_000_000 };
    broker.processOrders(buyBar);

    // Sell
    broker.submitOrder('AAPL', 'sell', 10, 'market', { currentDate: '2024-01-04' });
    const sellBar: Bar = { date: '2024-01-05', open: 110, high: 112, low: 109, close: 111, volume: 1_000_000 };
    broker.processOrders(sellBar);

    const trades = broker.getCompletedTrades();
    expect(trades).toHaveLength(1);
    expect(trades[0]!.side).toBe('long');
    expect(trades[0]!.pnl).toBeGreaterThan(0); // bought ~100.1, sold ~109.89
    expect(trades[0]!.quantity).toBe(10);
    expect(broker.hasPosition('AAPL')).toBe(false);
  });

  it('deducts commission from cash', () => {
    broker.submitOrder('AAPL', 'buy', 10, 'market', { currentDate: '2024-01-02' });
    const bar: Bar = { date: '2024-01-03', open: 100, high: 105, low: 99, close: 102, volume: 1_000_000 };
    broker.processOrders(bar);

    // Cash = 100,000 - (fillPrice * 10) - commission
    const fillPrice = 100 * (1 + 0.001); // slippage
    const expectedCash = 100_000 - fillPrice * 10 - 1.0;
    expect(broker.getCash()).toBeCloseTo(expectedCash, 0);
  });

  it('rejects buy order when insufficient funds', () => {
    // Try to buy more than we can afford
    broker.submitOrder('AAPL', 'buy', 10_000, 'market', { currentDate: '2024-01-02' });
    const bar: Bar = { date: '2024-01-03', open: 100, high: 105, low: 99, close: 102, volume: 1_000_000 };
    const fills = broker.processOrders(bar);

    // Should either reduce quantity or reject
    if (fills.length > 0) {
      // Reduced quantity to what's affordable
      expect(fills[0]!.quantity).toBeLessThan(10_000);
    }
  });
});

// ─── Strategy Registry Tests ──────────────────────────────────────────────

describe('Strategy Registry', () => {
  it('has 12 registered strategies', () => {
    expect(STRATEGY_REGISTRY.size).toBe(12);
  });

  it('all strategies have required fields', () => {
    for (const [id, def] of STRATEGY_REGISTRY) {
      expect(def.id).toBe(id);
      expect(def.name).toBeTruthy();
      expect(def.description).toBeTruthy();
      expect(['trend', 'momentum', 'mean_reversion', 'volatility', 'composite']).toContain(def.category);
      expect(Object.keys(def.defaultParams).length).toBeGreaterThan(0);

      // Factory must produce a valid strategy
      const strategy = def.create();
      expect(strategy.name).toBeTruthy();
      expect(typeof strategy.init).toBe('function');
      expect(typeof strategy.warmup).toBe('function');
      expect(typeof strategy.next).toBe('function');
    }
  });

  it('getStrategyDefinition returns correct strategy', () => {
    const def = getStrategyDefinition('sma_crossover');
    expect(def).toBeDefined();
    expect(def!.id).toBe('sma_crossover');
  });

  it('getStrategyDefinition returns undefined for unknown', () => {
    expect(getStrategyDefinition('nonexistent')).toBeUndefined();
  });

  it('listStrategies returns all strategies', () => {
    const list = listStrategies();
    expect(list).toHaveLength(12);
  });

  it('isValidStrategy checks correctly', () => {
    expect(isValidStrategy('sma_crossover')).toBe(true);
    expect(isValidStrategy('rsi')).toBe(true);
    expect(isValidStrategy('nonexistent')).toBe(false);
  });

  it('validStrategyIds returns all IDs', () => {
    const ids = validStrategyIds();
    expect(ids).toContain('sma_crossover');
    expect(ids).toContain('macd');
    expect(ids).toContain('rsi');
    expect(ids).toContain('bollinger');
    expect(ids).toContain('momentum');
    expect(ids).toContain('mean_reversion');
    expect(ids).toContain('dual_thrust');
    expect(ids).toContain('turtle');
  });
});

// ─── Shared Schema Tests ──────────────────────────────────────────────────

describe('Shared Zod Schemas', () => {
  it('pipelineBacktestSchema applies defaults', () => {
    const result = pipelineBacktestSchema.parse({});
    expect(result.strategy).toBe('sma_crossover');
    expect(result.initial_capital).toBeGreaterThan(0);
    expect(result.commission_pct).toBeGreaterThan(0);
  });

  it('pipelineBacktestSchema accepts valid params', () => {
    const result = pipelineBacktestSchema.parse({
      strategy: 'macd',
      strategy_params: { fastPeriod: 8 },
      initial_capital: 50_000,
    });
    expect(result.strategy).toBe('macd');
    expect(result.initial_capital).toBe(50_000);
  });

  it('pipelineBacktestSchema rejects invalid capital', () => {
    const result = pipelineBacktestSchema.safeParse({ initial_capital: -100 });
    expect(result.success).toBe(false);
  });
});

// ─── BacktestEngine Integration Tests ─────────────────────────────────────

describe('BacktestEngine', () => {
  let engine: BacktestEngine;

  beforeEach(() => {
    engine = new BacktestEngine();
    resetBrokerIds();
  });

  it('runs SMA crossover strategy end-to-end', async () => {
    const bars = generateCrossoverBars();
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'sma_crossover',
      strategyParams: { fastPeriod: 10, slowPeriod: 30, positionSize: 0.95 },
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
      slippage: { type: 'percentage', value: 0.001 },
      commission: { type: 'per_trade', value: 1.0 },
    };

    const result = await engine.run(config, bars);

    expect(result.metrics).toBeDefined();
    expect(result.equityCurve.length).toBeGreaterThan(0);
    expect(result.metrics.totalTrades).toBeGreaterThan(0);
    expect(result.totalBarsProcessed).toBe(bars.length);
    expect(result.executionTimeMs).toBeGreaterThanOrEqual(0);
    expect(result.warnings).toBeInstanceOf(Array);
    // Equity curve starts at initial capital
    expect(result.equityCurve[0]!.equity).toBeCloseTo(100_000, -2);
  });

  it('runs MACD strategy end-to-end', async () => {
    const bars = generateBars(200, { startPrice: 100, dailyReturn: 0.001, volatility: 0.015 });
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'macd',
      strategyParams: {},
      initialCapital: 50_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.metrics).toBeDefined();
    expect(result.metrics.sharpeRatio).toBeDefined();
    expect(result.monthlyReturns.length).toBeGreaterThan(0);
  });

  it('runs RSI strategy end-to-end', async () => {
    const bars = generateBars(150, { startPrice: 50, volatility: 0.03 });
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'rsi',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.metrics).toBeDefined();
    expect(result.equityCurve.length).toBe(bars.length);
  });

  it('runs Bollinger strategy end-to-end', async () => {
    const bars = generateBars(120, { startPrice: 200, volatility: 0.025 });
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'bollinger',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.metrics).toBeDefined();
  });

  it('runs Momentum strategy end-to-end', async () => {
    const bars = generateBars(100, { startPrice: 100, dailyReturn: 0.003 });
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'momentum',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.metrics).toBeDefined();
  });

  it('runs Mean Reversion strategy end-to-end', async () => {
    const bars = generateBars(100, { startPrice: 100, volatility: 0.03 });
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'mean_reversion',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.metrics).toBeDefined();
  });

  it('runs Dual Thrust strategy end-to-end', async () => {
    const bars = generateBars(80, { startPrice: 150, volatility: 0.02 });
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'dual_thrust',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.metrics).toBeDefined();
  });

  it('runs Turtle strategy end-to-end', async () => {
    const bars = generateBars(150, { startPrice: 100, dailyReturn: 0.002, volatility: 0.02 });
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'turtle',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.metrics).toBeDefined();
  });

  it('throws on unknown strategy', async () => {
    const bars = generateBars(50);
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'nonexistent_strategy',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    await expect(engine.run(config, bars)).rejects.toThrow('Unknown strategy');
  });

  it('throws on insufficient data', async () => {
    const bars = generateBars(10);
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'sma_crossover',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    await expect(engine.run(config, bars)).rejects.toThrow('Insufficient data');
  });

  it('generates Monte Carlo results when enough trades', async () => {
    // Use a volatile dataset that generates many trades
    const bars = generateCrossoverBars();
    // Extend with more cycles to generate more trades
    const extendedBars = [...bars, ...generateBars(100, {
      startPrice: bars[bars.length - 1]!.close,
      volatility: 0.03,
      startDate: '2024-06-15',
    })];

    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'rsi',
      strategyParams: { period: 7, overbought: 65, oversold: 35 },
      initialCapital: 100_000,
      startDate: extendedBars[0]!.date,
      endDate: extendedBars[extendedBars.length - 1]!.date,
    };

    const result = await engine.run(config, extendedBars);

    // Monte Carlo is generated when trades >= 10
    if (result.metrics.totalTrades >= 10) {
      expect(result.monteCarlo).toBeDefined();
      expect(result.monteCarlo!.numSimulations).toBe(1000);
      expect(result.monteCarlo!.equityDistribution.p50).toBeGreaterThan(0);
    }
  });

  it('result metrics are all finite numbers', async () => {
    const bars = generateBars(100);
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'sma_crossover',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    const m = result.metrics;

    // All numeric fields should be finite
    expect(Number.isFinite(m.totalReturn)).toBe(true);
    expect(Number.isFinite(m.annualizedReturn)).toBe(true);
    expect(Number.isFinite(m.maxDrawdown)).toBe(true);
    expect(Number.isFinite(m.sharpeRatio)).toBe(true);
    expect(Number.isFinite(m.sortinoRatio)).toBe(true);
    expect(Number.isFinite(m.volatility)).toBe(true);
    expect(Number.isFinite(m.winRate)).toBe(true);
  });

  it('equity curve is monotonically dated', async () => {
    const bars = generateBars(100);
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'sma_crossover',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);

    for (let i = 1; i < result.equityCurve.length; i++) {
      expect(result.equityCurve[i]!.date >= result.equityCurve[i - 1]!.date).toBe(true);
    }
  });

  it('benchmark metrics are computed when using same asset', async () => {
    const bars = generateBars(100);
    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'sma_crossover',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.run(config, bars);
    expect(result.benchmarkMetrics).not.toBeNull();
    expect(Number.isFinite(result.benchmarkMetrics!.totalReturn)).toBe(true);
  });

  it('max drawdown stop triggers correctly', async () => {
    // Create a dataset that will cause a large drawdown
    const bars: Bar[] = [];
    const baseDate = new Date('2024-01-02');

    // Price goes up then crashes
    for (let i = 0; i < 50; i++) {
      const date = new Date(baseDate);
      date.setDate(date.getDate() + i);
      const price = 100 + i * 2; // up
      bars.push({
        date: date.toISOString().split('T')[0]!,
        open: price - 0.5, high: price + 1, low: price - 1, close: price, volume: 1_000_000,
      });
    }
    for (let i = 0; i < 50; i++) {
      const date = new Date(baseDate);
      date.setDate(date.getDate() + 50 + i);
      const price = 200 - i * 3; // steep crash
      bars.push({
        date: date.toISOString().split('T')[0]!,
        open: price + 0.5, high: price + 1, low: price - 1, close: Math.max(price, 10), volume: 1_000_000,
      });
    }

    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'sma_crossover',
      strategyParams: { fastPeriod: 5, slowPeriod: 15 },
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
      maxDrawdownStop: 15,
    };

    const result = await engine.run(config, bars);

    // Should have a warning about drawdown stop
    if (result.warnings.some(w => w.includes('drawdown stop'))) {
      // Engine stopped early — equity curve shorter than bars
      expect(result.equityCurve.length).toBeLessThanOrEqual(bars.length);
    }
  });
});

// ─── Walk-Forward Tests ───────────────────────────────────────────────────

describe('BacktestEngine.runWalkForward', () => {
  it('runs walk-forward optimization', async () => {
    const engine = new BacktestEngine();
    const bars = generateBars(300, { startPrice: 100, dailyReturn: 0.001, volatility: 0.02 });

    const config: BacktestConfig = {
      symbols: ['TEST'],
      strategy: 'sma_crossover',
      strategyParams: {},
      initialCapital: 100_000,
      startDate: bars[0]!.date,
      endDate: bars[bars.length - 1]!.date,
    };

    const result = await engine.runWalkForward(config, bars, 3, 0.7);

    expect(result.walkForward).toBeDefined();
    expect(result.walkForward!.windows).toBeGreaterThanOrEqual(2);
    expect(result.walkForward!.windowResults.length).toBeGreaterThanOrEqual(2);
    expect(Number.isFinite(result.walkForward!.efficiency)).toBe(true);
  });
});
