/**
 * Performance Analytics — Comprehensive metrics from backtest results.
 *
 * Computes 25+ metrics covering:
 *   - Return metrics: total, annualized, monthly grid
 *   - Risk metrics: volatility, VaR, CVaR, max drawdown
 *   - Risk-adjusted: Sharpe, Sortino, Calmar, Information, Omega, Tail
 *   - Trade metrics: win rate, profit factor, expectancy, SQN
 *   - Streak metrics: max consecutive wins/losses
 *   - Relative metrics: alpha, beta vs benchmark
 */

import type { PerformanceMetrics, PortfolioSnapshot, Trade } from '../types.js';
import {
  mean,
  stdDev,
  computeVolatility,
  computeVaR,
  computeCVaR,
  computeBeta,
  computeSharpe,
  computeSortino,
  computeMaxDrawdown,
  pricesToReturns,
  percentile,
} from '../../metrics/risk-computations.js';

/**
 * Compute full performance metrics from equity curve and trade list.
 */
export function computePerformanceMetrics(
  equityCurve: PortfolioSnapshot[],
  trades: Trade[],
  benchmarkEquityCurve?: PortfolioSnapshot[],
  riskFreeRate = 0.05,
): PerformanceMetrics {
  const equityValues = equityCurve.map(s => s.equity);
  const dailyReturns = pricesToReturns(equityValues);
  const tradePnls = trades.map(t => t.pnl);
  const tradePnlPcts = trades.map(t => t.pnlPct);

  // ─── Return Metrics ────────────────────────────────────────────────────
  const initialEquity = equityValues[0] ?? 0;
  const finalEquity = equityValues[equityValues.length - 1] ?? 0;
  const totalReturn = initialEquity > 0 ? ((finalEquity - initialEquity) / initialEquity) * 100 : 0;

  const tradingDays = equityValues.length;
  const years = tradingDays / 252;
  const annualizedReturn = years > 0
    ? (Math.pow(finalEquity / (initialEquity || 1), 1 / years) - 1) * 100
    : 0;

  // ─── Risk Metrics ──────────────────────────────────────────────────────
  const maxDrawdown = computeMaxDrawdown(equityValues);
  const volatility = computeVolatility(dailyReturns);
  const var95 = computeVaR(dailyReturns, 0.95);
  const cvar95 = computeCVaR(dailyReturns, 0.95);

  // ─── Risk-Adjusted Metrics ─────────────────────────────────────────────
  const sharpeRatio = computeSharpe(dailyReturns, riskFreeRate);
  const sortinoRatio = computeSortino(dailyReturns);
  const calmarRatio = maxDrawdown > 0 ? annualizedReturn / maxDrawdown : 0;

  // ─── Trade Metrics ─────────────────────────────────────────────────────
  const wins = tradePnls.filter(p => p > 0);
  const losses = tradePnls.filter(p => p <= 0);
  const winRate = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;

  const grossProfit = wins.reduce((s, v) => s + v, 0);
  const grossLoss = Math.abs(losses.reduce((s, v) => s + v, 0));
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : 0);

  const avgWin = wins.length > 0 ? mean(wins) : 0;
  const avgLoss = losses.length > 0 ? mean(losses.map(Math.abs)) : 0;
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : (avgWin > 0 ? Infinity : 0);

  const avgTradePnL = trades.length > 0 ? mean(tradePnls) : 0;
  const avgHoldingDays = trades.length > 0 ? mean(trades.map(t => t.holdingDays)) : 0;

  // Expectancy: average $ per trade
  const expectancy = avgTradePnL;

  // SQN: System Quality Number = sqrt(N) * mean(R) / stdDev(R)
  // Requires ≥5 trades for minimum reliability (Van Tharp recommends 30+ for full validity)
  const sqn = tradePnlPcts.length >= 5
    ? Math.sqrt(Math.min(tradePnlPcts.length, 100)) * mean(tradePnlPcts) / (stdDev(tradePnlPcts) || 1)
    : 0;

  // ─── Streak Metrics ────────────────────────────────────────────────────
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let currentWinStreak = 0;
  let currentLossStreak = 0;

  for (const pnl of tradePnls) {
    if (pnl > 0) {
      currentWinStreak++;
      currentLossStreak = 0;
      if (currentWinStreak > maxConsecutiveWins) maxConsecutiveWins = currentWinStreak;
    } else {
      currentLossStreak++;
      currentWinStreak = 0;
      if (currentLossStreak > maxConsecutiveLosses) maxConsecutiveLosses = currentLossStreak;
    }
  }

  // ─── Relative Metrics (vs benchmark) ───────────────────────────────────
  let beta = 1.0;
  let alpha = 0;
  let informationRatio = 0;

  if (benchmarkEquityCurve && benchmarkEquityCurve.length > 0) {
    const benchmarkValues = benchmarkEquityCurve.map(s => s.equity);
    const benchmarkReturns = pricesToReturns(benchmarkValues);
    const n = Math.min(dailyReturns.length, benchmarkReturns.length);

    if (n >= 20) {
      beta = computeBeta(dailyReturns.slice(0, n), benchmarkReturns.slice(0, n));

      // Alpha: annualized excess return after adjusting for beta
      const benchAnnualReturn = mean(benchmarkReturns) * 252;
      const assetAnnualReturn = mean(dailyReturns) * 252;
      alpha = (assetAnnualReturn - (riskFreeRate + beta * (benchAnnualReturn - riskFreeRate))) * 100;

      // Information Ratio: excess return / tracking error
      const excessReturns = dailyReturns.slice(0, n).map((r, i) => r - benchmarkReturns[i]!);
      const trackingError = stdDev(excessReturns) * Math.sqrt(252);
      informationRatio = trackingError > 0 ? (mean(excessReturns) * 252) / trackingError : 0;
    }
  }

  // ─── Tail Ratio: 95th percentile gain / |5th percentile loss| ──────────
  const tailRatio = dailyReturns.length >= 20
    ? (() => {
        const p95 = percentile(dailyReturns, 0.95);
        const p5 = percentile(dailyReturns, 0.05);
        return Math.abs(p5) > 0 ? Math.abs(p95 / p5) : 0;
      })()
    : 0;

  // ─── Omega Ratio: sum of gains above threshold / sum of losses below ──
  const omegaRatio = (() => {
    const threshold = 0; // daily return threshold
    const gains = dailyReturns.filter(r => r > threshold).reduce((s, r) => s + (r - threshold), 0);
    const losses2 = dailyReturns.filter(r => r <= threshold).reduce((s, r) => s + (threshold - r), 0);
    return losses2 > 0 ? gains / losses2 : (gains > 0 ? Infinity : 0);
  })();

  return {
    totalReturn: round(totalReturn),
    annualizedReturn: round(annualizedReturn),
    maxDrawdown: round(maxDrawdown),
    sharpeRatio: round(sharpeRatio),
    sortinoRatio: round(sortinoRatio),
    calmarRatio: round(calmarRatio),
    volatility: round(volatility),
    winRate: round(winRate),
    profitFactor: clampInf(round(profitFactor)),
    payoffRatio: clampInf(round(payoffRatio)),
    totalTrades: trades.length,
    avgTradePnL: round(avgTradePnL),
    avgHoldingDays: round(avgHoldingDays),
    maxConsecutiveWins,
    maxConsecutiveLosses,
    expectancy: round(expectancy),
    sqn: round(sqn),
    var95: round(var95),
    cvar95: round(cvar95),
    beta: round(beta),
    alpha: round(alpha),
    informationRatio: round(informationRatio),
    tailRatio: round(tailRatio),
    omegaRatio: clampInf(round(omegaRatio)),
  };
}

/**
 * Compute monthly returns grid from equity curve.
 */
export function computeMonthlyReturns(
  equityCurve: PortfolioSnapshot[],
): Array<{ year: number; month: number; return: number }> {
  if (equityCurve.length < 2) return [];

  const monthly: Array<{ year: number; month: number; return: number }> = [];
  let prevMonthEnd = equityCurve[0]!.equity;
  let prevYear = parseInt(equityCurve[0]!.date.slice(0, 4));
  let prevMonth = parseInt(equityCurve[0]!.date.slice(5, 7));

  for (let i = 1; i < equityCurve.length; i++) {
    const year = parseInt(equityCurve[i]!.date.slice(0, 4));
    const month = parseInt(equityCurve[i]!.date.slice(5, 7));

    if (year !== prevYear || month !== prevMonth) {
      // End of month — record return
      const monthEndEquity = equityCurve[i - 1]!.equity;
      const ret = prevMonthEnd > 0 ? ((monthEndEquity - prevMonthEnd) / prevMonthEnd) * 100 : 0;
      monthly.push({ year: prevYear, month: prevMonth, return: round(ret) });
      prevMonthEnd = monthEndEquity;
      prevYear = year;
      prevMonth = month;
    }
  }

  // Last partial month
  const lastEquity = equityCurve[equityCurve.length - 1]!.equity;
  const ret = prevMonthEnd > 0 ? ((lastEquity - prevMonthEnd) / prevMonthEnd) * 100 : 0;
  monthly.push({ year: prevYear, month: prevMonth, return: round(ret) });

  return monthly;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function round(v: number, decimals = 2): number {
  return Number(v.toFixed(decimals));
}

function clampInf(v: number): number {
  if (!Number.isFinite(v)) return 999.99;
  return v;
}
