/**
 * Monte Carlo Simulation
 *
 * Randomly reshuffles the sequence of trade returns to generate thousands
 * of alternative equity paths. Provides:
 *   - Distribution of terminal equity (confidence intervals)
 *   - Distribution of max drawdowns
 *   - Probability of ruin
 *   - Expected worst-case drawdown at 95% confidence
 *
 * This is crucial for realistic risk estimation because a single backtest
 * only shows ONE ordering of trades. Different orderings can produce
 * dramatically different drawdown profiles.
 */

import type { MonteCarloResult, Trade } from '../types.js';
import { percentile, computeMaxDrawdown } from '../../metrics/risk-computations.js';

/**
 * Run Monte Carlo simulation on backtest trade results.
 *
 * @param trades - Completed round-trip trades from backtest
 * @param initialCapital - Starting capital
 * @param numSimulations - Number of random reshuffles (default 1000)
 * @param ruinThreshold - Equity fraction below which we count as "ruin" (default 0.5 = 50% loss)
 */
export function runMonteCarlo(
  trades: Trade[],
  initialCapital: number,
  numSimulations = 1000,
  ruinThreshold = 0.5,
): MonteCarloResult {
  if (trades.length < 5) {
    return {
      numSimulations: 0,
      equityDistribution: { p5: initialCapital, p25: initialCapital, p50: initialCapital, p75: initialCapital, p95: initialCapital },
      drawdownDistribution: { p5: 0, p25: 0, p50: 0, p75: 0, p95: 0 },
      probabilityOfRuin: 0,
      expectedMaxDrawdown95: 0,
    };
  }

  // Extract trade return percentages for compounding model
  // Compounding is essential: additive PnL produces identical terminal equity
  // regardless of order (a + b = b + a), but (1+a%)(1+b%) ≠ (1+b%)(1+a%)
  // when intermediate equity affects subsequent position sizing.
  const tradeReturns = trades.map(t => t.pnlPct / 100); // Convert percentage to fraction
  const finalEquities: number[] = [];
  const maxDrawdowns: number[] = [];
  let ruinCount = 0;

  for (let sim = 0; sim < numSimulations; sim++) {
    // Fisher-Yates shuffle of trade returns
    const shuffled = [...tradeReturns];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(pseudoRandom(sim * tradeReturns.length + i) * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }

    // Build equity curve with compounding returns
    const equityCurve: number[] = [initialCapital];
    let equity = initialCapital;
    for (const ret of shuffled) {
      equity *= (1 + ret);
      equityCurve.push(equity);
    }

    finalEquities.push(equity);
    maxDrawdowns.push(computeMaxDrawdown(equityCurve));

    if (equity < initialCapital * ruinThreshold) {
      ruinCount++;
    }
  }

  // Sort for percentile calculations
  finalEquities.sort((a, b) => a - b);
  maxDrawdowns.sort((a, b) => a - b);

  return {
    numSimulations,
    equityDistribution: {
      p5: round(percentile(finalEquities, 0.05)),
      p25: round(percentile(finalEquities, 0.25)),
      p50: round(percentile(finalEquities, 0.50)),
      p75: round(percentile(finalEquities, 0.75)),
      p95: round(percentile(finalEquities, 0.95)),
    },
    drawdownDistribution: {
      p5: round(percentile(maxDrawdowns, 0.05)),
      p25: round(percentile(maxDrawdowns, 0.25)),
      p50: round(percentile(maxDrawdowns, 0.50)),
      p75: round(percentile(maxDrawdowns, 0.75)),
      p95: round(percentile(maxDrawdowns, 0.95)),
    },
    probabilityOfRuin: round(ruinCount / numSimulations, 4),
    expectedMaxDrawdown95: round(percentile(maxDrawdowns, 0.95)),
  };
}

// ─── Bootstrap Monte Carlo ────────────────────────────────────────────────

export interface BootstrapResult extends MonteCarloResult {
  /** Value at Risk: maximum expected loss at confidence level (daily %). */
  var90: number;
  var95: number;
  var99: number;
  /** Conditional VaR (Expected Shortfall): average loss beyond VaR (daily %). */
  cvar90: number;
  cvar95: number;
  cvar99: number;
}

/**
 * Block bootstrap Monte Carlo — preserves time-series autocorrelation.
 * Instead of shuffling individual trades, samples blocks of consecutive trades.
 *
 * @param trades - Completed trades
 * @param dailyReturns - Daily portfolio returns (%)
 * @param initialCapital - Starting capital
 * @param numSimulations - Number of bootstrap samples (default 1000)
 * @param blockSize - Size of each block (default 5)
 */
export function runBootstrapMonteCarlo(
  trades: Trade[],
  dailyReturns: number[],
  initialCapital: number,
  numSimulations = 1000,
  blockSize = 5,
): BootstrapResult {
  // Base Monte Carlo from trades
  const base = runMonteCarlo(trades, initialCapital, numSimulations);

  // VaR/CVaR from daily returns
  if (dailyReturns.length < 10) {
    return {
      ...base,
      var90: 0, var95: 0, var99: 0,
      cvar90: 0, cvar95: 0, cvar99: 0,
    };
  }

  // Block bootstrap the daily returns
  const sortedReturns = [...dailyReturns].sort((a, b) => a - b);

  // Also run block bootstrap simulations
  const simReturns: number[] = [];
  for (let sim = 0; sim < numSimulations; sim++) {
    // Build a simulated return series by sampling blocks
    let idx = 0;
    while (idx < dailyReturns.length) {
      const startBlock = Math.floor(pseudoRandom(sim * dailyReturns.length + idx) * (dailyReturns.length - blockSize + 1));
      for (let b = 0; b < blockSize && idx < dailyReturns.length; b++, idx++) {
        simReturns.push(dailyReturns[startBlock + b] ?? 0);
      }
    }
  }

  const allReturns = [...sortedReturns, ...simReturns].sort((a, b) => a - b);

  const var90 = -percentile(allReturns, 0.10);
  const var95 = -percentile(allReturns, 0.05);
  const var99 = -percentile(allReturns, 0.01);

  // CVaR = average of returns below VaR threshold
  const cvar90 = -computeCVaR(allReturns, 0.10);
  const cvar95 = -computeCVaR(allReturns, 0.05);
  const cvar99 = -computeCVaR(allReturns, 0.01);

  return {
    ...base,
    var90: round(var90, 4),
    var95: round(var95, 4),
    var99: round(var99, 4),
    cvar90: round(cvar90, 4),
    cvar95: round(cvar95, 4),
    cvar99: round(cvar99, 4),
  };
}

function computeCVaR(sortedReturns: number[], alpha: number): number {
  const cutoff = Math.floor(sortedReturns.length * alpha);
  if (cutoff === 0) return sortedReturns[0] ?? 0;
  let sum = 0;
  for (let i = 0; i < cutoff; i++) {
    sum += sortedReturns[i]!;
  }
  return sum / cutoff;
}

// ─── Deterministic pseudo-random (for reproducibility) ─────────────────────

/**
 * Simple hash-based PRNG. Deterministic for the same seed.
 * Not cryptographic — just for shuffling reproducibility.
 */
function pseudoRandom(seed: number): number {
  const x = Math.sin(seed + 1) * 10000;
  return x - Math.floor(x);
}

function round(v: number, decimals = 2): number {
  return Number(v.toFixed(decimals));
}
