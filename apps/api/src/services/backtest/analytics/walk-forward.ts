/**
 * Walk-Forward Optimization
 *
 * Divides historical data into rolling windows of:
 *   - In-Sample (IS): optimize strategy parameters
 *   - Out-of-Sample (OOS): validate with optimized parameters
 *
 * Then rolls forward and repeats, producing a continuous OOS equity curve
 * that simulates real-world adaptive trading.
 *
 * Key metric: Walk-Forward Efficiency = OOS Sharpe / IS Sharpe
 *   - > 0.5 is acceptable
 *   - < 0.3 suggests overfitting
 *
 * This module provides the framework; actual parameter optimization
 * is done by the engine by running multiple backtests per window.
 */

import type {
  WalkForwardResult,
  Bar,
  BacktestConfig,
  PerformanceMetrics,
  PortfolioSnapshot,
} from '../types.js';
import { computePerformanceMetrics } from './performance.js';

export interface WalkForwardConfig {
  /** Total bars available. */
  bars: Bar[];
  /** Fraction of each window used for in-sample (e.g., 0.7 = 70% IS, 30% OOS). */
  inSampleRatio: number;
  /** Number of windows (rolls). Default 5. */
  numWindows: number;
  /** Overlap: how many bars each window advances. If 0, computed automatically. */
  stepSize?: number;
}

export interface WalkForwardWindow {
  inSampleBars: Bar[];
  outOfSampleBars: Bar[];
  inSampleStart: string;
  inSampleEnd: string;
  oosStart: string;
  oosEnd: string;
}

/**
 * Generate walk-forward windows from a bar series.
 */
export function generateWindows(config: WalkForwardConfig): WalkForwardWindow[] {
  const { bars, inSampleRatio, numWindows } = config;
  const totalBars = bars.length;

  // Each window covers windowSize bars; they advance by stepSize
  const windowSize = Math.floor(totalBars / (numWindows * (1 - inSampleRatio) + inSampleRatio));
  const isSize = Math.floor(windowSize * inSampleRatio);
  const oosSize = windowSize - isSize;
  const stepSize = config.stepSize || oosSize;

  const windows: WalkForwardWindow[] = [];

  for (let w = 0; w < numWindows; w++) {
    const start = w * stepSize;
    const isEnd = start + isSize;
    const oosEnd = isEnd + oosSize;

    if (oosEnd > totalBars) break;

    const isBars = bars.slice(start, isEnd);
    const oosBars = bars.slice(isEnd, oosEnd);

    windows.push({
      inSampleBars: isBars,
      outOfSampleBars: oosBars,
      inSampleStart: isBars[0]?.date ?? '',
      inSampleEnd: isBars[isBars.length - 1]?.date ?? '',
      oosStart: oosBars[0]?.date ?? '',
      oosEnd: oosBars[oosBars.length - 1]?.date ?? '',
    });
  }

  return windows;
}

/**
 * Assemble walk-forward results from per-window IS and OOS metrics.
 *
 * The caller (engine) runs the backtest on each IS and OOS segment
 * and passes the results here for assembly.
 */
export function assembleWalkForwardResult(
  windowResults: Array<{
    isMetrics: PerformanceMetrics;
    oosMetrics: PerformanceMetrics;
    oosEquityCurve: PortfolioSnapshot[];
    inSampleStart: string;
    inSampleEnd: string;
    oosStart: string;
    oosEnd: string;
  }>,
): WalkForwardResult {
  // Combine OOS equity curves into one continuous curve
  const combinedOosCurve: Array<{ date: string; value: number }> = [];
  let scaleFactor = 1.0;

  for (const w of windowResults) {
    if (w.oosEquityCurve.length === 0) continue;

    const firstEquity = w.oosEquityCurve[0]!.equity;
    if (combinedOosCurve.length > 0 && firstEquity > 0) {
      // Scale so the OOS curve starts where the previous one ended
      const prevEnd = combinedOosCurve[combinedOosCurve.length - 1]!.value;
      scaleFactor = prevEnd / firstEquity;
    }

    for (const snap of w.oosEquityCurve) {
      combinedOosCurve.push({
        date: snap.date,
        value: Number((snap.equity * scaleFactor).toFixed(2)),
      });
    }
  }

  // Combined OOS metrics
  const oosSnapshots: PortfolioSnapshot[] = combinedOosCurve.map(p => ({
    date: p.date,
    equity: p.value,
    cash: 0,
    marketValue: 0,
    positions: [],
    dailyReturn: 0,
    drawdown: 0,
  }));
  const oosMetrics = computePerformanceMetrics(oosSnapshots, []);

  // Walk-forward efficiency
  const isSharpes = windowResults.map(w => w.isMetrics.sharpeRatio).filter(s => s !== 0);
  const oosSharpes = windowResults.map(w => w.oosMetrics.sharpeRatio).filter(s => s !== 0);
  const avgIsSharpe = isSharpes.length > 0 ? isSharpes.reduce((s, v) => s + v, 0) / isSharpes.length : 0;
  const avgOosSharpe = oosSharpes.length > 0 ? oosSharpes.reduce((s, v) => s + v, 0) / oosSharpes.length : 0;
  const efficiency = avgIsSharpe !== 0 ? avgOosSharpe / avgIsSharpe : 0;

  return {
    windows: windowResults.length,
    windowResults: windowResults.map(w => ({
      inSample: {
        startDate: w.inSampleStart,
        endDate: w.inSampleEnd,
        sharpe: w.isMetrics.sharpeRatio,
        return: w.isMetrics.totalReturn,
      },
      outOfSample: {
        startDate: w.oosStart,
        endDate: w.oosEnd,
        sharpe: w.oosMetrics.sharpeRatio,
        return: w.oosMetrics.totalReturn,
      },
    })),
    efficiency: Number(efficiency.toFixed(3)),
    oosEquityCurve: combinedOosCurve,
    oosMetrics,
  };
}
