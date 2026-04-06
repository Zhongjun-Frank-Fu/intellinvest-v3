/**
 * Parameter Optimizer
 *
 * Finds optimal strategy parameters through systematic search.
 * Supports grid search, random search, and walk-forward optimization.
 *
 * Anti-overfitting measures:
 *   - Walk-forward optimization splits data into IS/OOS windows
 *   - Random search prevents grid-aligned local optima
 *   - Reports both IS and OOS performance for each parameter set
 */

import type { Bar, BacktestConfig, PerformanceMetrics } from './types.js';
import { BacktestEngine } from './engine.js';

// ─── Configuration ───────────────────────────────────────────────────

export interface ParamRange {
  min: number;
  max: number;
  step: number;
}

export interface OptimizerConfig {
  /** Strategy ID to optimize. */
  strategy: string;
  /** Parameter ranges to search. */
  paramRanges: Record<string, ParamRange>;
  /** Objective function to maximize. */
  objective: 'sharpe' | 'totalReturn' | 'calmar' | 'sortino';
  /** Search method. */
  method: 'grid' | 'random';
  /** Maximum iterations for random search (default 200). */
  maxIterations?: number;
  /** Base backtest config (symbols, dates, capital, etc). */
  baseConfig: Omit<BacktestConfig, 'strategy' | 'strategyParams'>;
}

export interface OptimizerTrialResult {
  params: Record<string, number>;
  score: number;
  metrics: Pick<PerformanceMetrics, 'totalReturn' | 'sharpeRatio' | 'sortinoRatio' | 'calmarRatio' | 'maxDrawdown' | 'totalTrades'>;
}

export interface OptimizerResult {
  bestParams: Record<string, number>;
  bestScore: number;
  allResults: OptimizerTrialResult[];
  totalTrials: number;
  executionTimeMs: number;
}

export interface WalkForwardOptimizerResult extends OptimizerResult {
  /** Out-of-sample performance with optimal params. */
  oosScore: number;
  oosMetrics: Pick<PerformanceMetrics, 'totalReturn' | 'sharpeRatio' | 'sortinoRatio' | 'calmarRatio' | 'maxDrawdown' | 'totalTrades'>;
  /** Walk-forward efficiency: OOS score / IS score. */
  efficiency: number;
}

// ─── Optimizer ───────────────────────────────────────────────────────

export class ParameterOptimizer {
  private readonly engine: BacktestEngine;

  constructor(engine?: BacktestEngine) {
    this.engine = engine ?? new BacktestEngine();
  }

  /**
   * Run grid search: test every combination of parameters.
   */
  async gridSearch(config: OptimizerConfig, bars: Bar[]): Promise<OptimizerResult> {
    const startTime = performance.now();
    const combinations = this.generateGrid(config.paramRanges);
    const results = await this.runTrials(combinations, config, bars);

    results.sort((a, b) => b.score - a.score);
    const best = results[0] ?? { params: {}, score: -Infinity };

    return {
      bestParams: best.params,
      bestScore: best.score,
      allResults: results,
      totalTrials: results.length,
      executionTimeMs: Math.round(performance.now() - startTime),
    };
  }

  /**
   * Run random search: sample random parameter combinations.
   */
  async randomSearch(config: OptimizerConfig, bars: Bar[]): Promise<OptimizerResult> {
    const startTime = performance.now();
    const maxIter = config.maxIterations ?? 200;
    const combinations = this.generateRandom(config.paramRanges, maxIter);
    const results = await this.runTrials(combinations, config, bars);

    results.sort((a, b) => b.score - a.score);
    const best = results[0] ?? { params: {}, score: -Infinity };

    return {
      bestParams: best.params,
      bestScore: best.score,
      allResults: results,
      totalTrials: results.length,
      executionTimeMs: Math.round(performance.now() - startTime),
    };
  }

  /**
   * Walk-forward optimization: optimize on IS data, validate on OOS data.
   * Prevents overfitting by ensuring parameters generalize.
   */
  async walkForwardOptimize(
    config: OptimizerConfig,
    bars: Bar[],
    inSampleRatio = 0.7,
  ): Promise<WalkForwardOptimizerResult> {
    const startTime = performance.now();

    // Split data
    const filteredBars = bars.filter(
      b => b.date >= config.baseConfig.startDate && b.date <= config.baseConfig.endDate,
    );
    const splitIdx = Math.floor(filteredBars.length * inSampleRatio);
    const isBars = filteredBars.slice(0, splitIdx);
    const oosBars = filteredBars.slice(splitIdx);

    if (isBars.length < 30 || oosBars.length < 30) {
      throw new Error(`Insufficient data for walk-forward: IS=${isBars.length}, OOS=${oosBars.length} (need ≥30 each)`);
    }

    // Optimize on in-sample
    const isConfig: OptimizerConfig = {
      ...config,
      baseConfig: {
        ...config.baseConfig,
        startDate: isBars[0]!.date,
        endDate: isBars[isBars.length - 1]!.date,
      },
    };

    const isResult = config.method === 'grid'
      ? await this.gridSearch(isConfig, isBars)
      : await this.randomSearch(isConfig, isBars);

    // Validate on out-of-sample
    const oosBacktestConfig: BacktestConfig = {
      ...config.baseConfig,
      strategy: config.strategy,
      strategyParams: isResult.bestParams,
      startDate: oosBars[0]!.date,
      endDate: oosBars[oosBars.length - 1]!.date,
    };

    const oosResult = await this.engine.run(oosBacktestConfig, oosBars);
    const oosScore = this.getScore(oosResult.metrics, config.objective);

    const efficiency = isResult.bestScore !== 0 ? oosScore / isResult.bestScore : 0;

    return {
      ...isResult,
      oosScore,
      oosMetrics: {
        totalReturn: oosResult.metrics.totalReturn,
        sharpeRatio: oosResult.metrics.sharpeRatio,
        sortinoRatio: oosResult.metrics.sortinoRatio,
        calmarRatio: oosResult.metrics.calmarRatio,
        maxDrawdown: oosResult.metrics.maxDrawdown,
        totalTrades: oosResult.metrics.totalTrades,
      },
      efficiency,
      executionTimeMs: Math.round(performance.now() - startTime),
    };
  }

  // ─── Internal Helpers ────────────────────────────────────────────

  private async runTrials(
    combinations: Record<string, number>[],
    config: OptimizerConfig,
    bars: Bar[],
  ): Promise<OptimizerTrialResult[]> {
    const results: OptimizerTrialResult[] = [];

    for (const params of combinations) {
      try {
        const backtestConfig: BacktestConfig = {
          ...config.baseConfig,
          strategy: config.strategy,
          strategyParams: params,
        };
        const result = await this.engine.run(backtestConfig, bars);
        const score = this.getScore(result.metrics, config.objective);

        results.push({
          params,
          score,
          metrics: {
            totalReturn: result.metrics.totalReturn,
            sharpeRatio: result.metrics.sharpeRatio,
            sortinoRatio: result.metrics.sortinoRatio,
            calmarRatio: result.metrics.calmarRatio,
            maxDrawdown: result.metrics.maxDrawdown,
            totalTrades: result.metrics.totalTrades,
          },
        });
      } catch {
        // Skip invalid parameter combinations
      }
    }

    return results;
  }

  private getScore(metrics: PerformanceMetrics, objective: OptimizerConfig['objective']): number {
    switch (objective) {
      case 'sharpe': return metrics.sharpeRatio;
      case 'totalReturn': return metrics.totalReturn;
      case 'calmar': return metrics.calmarRatio;
      case 'sortino': return metrics.sortinoRatio;
    }
  }

  private generateGrid(ranges: Record<string, ParamRange>): Record<string, number>[] {
    const keys = Object.keys(ranges);
    if (keys.length === 0) return [{}];

    const values: number[][] = keys.map(key => {
      const r = ranges[key]!;
      const vals: number[] = [];
      for (let v = r.min; v <= r.max + r.step / 2; v += r.step) {
        vals.push(Number(v.toFixed(6)));
      }
      return vals;
    });

    // Cartesian product
    const combos: Record<string, number>[] = [];
    const generate = (idx: number, current: Record<string, number>) => {
      if (idx === keys.length) {
        combos.push({ ...current });
        return;
      }
      for (const val of values[idx]!) {
        current[keys[idx]!] = val;
        generate(idx + 1, current);
      }
    };
    generate(0, {});
    return combos;
  }

  private generateRandom(ranges: Record<string, ParamRange>, count: number): Record<string, number>[] {
    const keys = Object.keys(ranges);
    const combos: Record<string, number>[] = [];

    for (let i = 0; i < count; i++) {
      const params: Record<string, number> = {};
      for (const key of keys) {
        const r = ranges[key]!;
        // Random value snapped to step grid
        const steps = Math.round((r.max - r.min) / r.step);
        const randomStep = Math.floor(Math.random() * (steps + 1));
        params[key] = Number((r.min + randomStep * r.step).toFixed(6));
      }
      combos.push(params);
    }

    return combos;
  }
}
