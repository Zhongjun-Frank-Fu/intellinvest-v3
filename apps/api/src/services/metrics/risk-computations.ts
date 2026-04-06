/**
 * Risk Computations — Pure mathematical functions for financial risk metrics.
 *
 * All functions are stateless, synchronous, and have no external dependencies.
 * Each function documents its formula and expected inputs.
 *
 * These are called by the MetricEngine via the MetricRegistry compute functions.
 */

// ─── Statistical Helpers ────────────────────────────────────────────────────

/** Arithmetic mean of an array. */
export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/** Population standard deviation. */
export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const squaredDiffs = values.map(v => (v - avg) ** 2);
  return Math.sqrt(mean(squaredDiffs));
}

/** Covariance between two equal-length arrays. */
export function covariance(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n < 2) return 0;
  const meanA = mean(a.slice(0, n));
  const meanB = mean(b.slice(0, n));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += (a[i]! - meanA) * (b[i]! - meanB);
  }
  return sum / n;
}

/** Variance of an array. */
export function variance(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  return mean(values.map(v => (v - avg) ** 2));
}

/** N-th percentile (0–1) of a sorted array using linear interpolation. */
export function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = p * (sorted.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sorted[lower]!;
  const frac = idx - lower;
  return sorted[lower]! * (1 - frac) + sorted[upper]! * frac;
}

// ─── Return Series Helpers ──────────────────────────────────────────────────

/** Convert a price series to daily log returns. */
export function pricesToReturns(prices: number[]): number[] {
  const returns: number[] = [];
  for (let i = 1; i < prices.length; i++) {
    if (prices[i - 1]! === 0) continue;
    returns.push((prices[i]! - prices[i - 1]!) / prices[i - 1]!);
  }
  return returns;
}

// ─── Risk Metrics ───────────────────────────────────────────────────────────

/**
 * Annualized Volatility
 * Formula: std(daily_returns) × √252
 *
 * @param dailyReturns - Array of daily simple returns (e.g., 0.01 = 1%)
 * @returns Annualized volatility as percentage (e.g., 25.5 = 25.5%)
 */
export function computeVolatility(dailyReturns: number[]): number {
  if (dailyReturns.length < 2) return 0;
  return stdDev(dailyReturns) * Math.sqrt(252) * 100;
}

/**
 * Value at Risk (Historical Simulation)
 * Formula: -percentile(daily_returns, 1 - confidence)
 *
 * @param dailyReturns - Array of daily simple returns
 * @param confidence - Confidence level (e.g., 0.95 for 95%)
 * @returns VaR as positive percentage (e.g., 2.5 = 2.5% loss threshold)
 */
export function computeVaR(dailyReturns: number[], confidence: number = 0.95): number {
  if (dailyReturns.length < 20) return 0;
  const threshold = percentile(dailyReturns, 1 - confidence);
  return -threshold * 100;
}

/**
 * Conditional Value at Risk (Expected Shortfall)
 * Formula: mean(daily_returns where return < VaR threshold)
 *
 * @param dailyReturns - Array of daily simple returns
 * @param confidence - Confidence level (e.g., 0.95)
 * @returns CVaR as positive percentage
 */
export function computeCVaR(dailyReturns: number[], confidence: number = 0.95): number {
  if (dailyReturns.length < 20) return 0;
  const threshold = percentile(dailyReturns, 1 - confidence);
  const tailLosses = dailyReturns.filter(r => r <= threshold);
  if (tailLosses.length === 0) return computeVaR(dailyReturns, confidence);
  return -mean(tailLosses) * 100;
}

/**
 * Beta (systematic risk relative to market benchmark)
 * Formula: cov(asset_returns, market_returns) / var(market_returns)
 *
 * @param assetReturns - Daily returns of the asset
 * @param marketReturns - Daily returns of the market benchmark (e.g., SPY)
 * @returns Beta coefficient (1.0 = market-neutral, >1 = more volatile than market)
 */
export function computeBeta(assetReturns: number[], marketReturns: number[]): number {
  const n = Math.min(assetReturns.length, marketReturns.length);
  if (n < 20) return 1.0;
  const a = assetReturns.slice(0, n);
  const m = marketReturns.slice(0, n);
  const v = variance(m);
  if (v === 0) return 1.0;
  return covariance(a, m) / v;
}

/**
 * Sharpe Ratio (risk-adjusted return)
 * Formula: (annualized_return - risk_free_rate) / annualized_volatility
 *
 * @param dailyReturns - Array of daily simple returns
 * @param riskFreeRate - Annual risk-free rate as decimal (e.g., 0.05 = 5%)
 * @returns Sharpe ratio (higher = better risk-adjusted return)
 */
export function computeSharpe(dailyReturns: number[], riskFreeRate: number = 0.05): number {
  if (dailyReturns.length < 20) return 0;
  const annualReturn = mean(dailyReturns) * 252;
  const annualVol = stdDev(dailyReturns) * Math.sqrt(252);
  if (annualVol === 0) return 0;
  return (annualReturn - riskFreeRate) / annualVol;
}

/**
 * Sortino Ratio (downside-risk-adjusted return)
 * Formula: (annualized_return - MAR) / downside_deviation
 *
 * @param dailyReturns - Array of daily simple returns
 * @param mar - Minimum Acceptable Return (annual, as decimal)
 * @returns Sortino ratio
 */
export function computeSortino(dailyReturns: number[], mar: number = 0.0): number {
  if (dailyReturns.length < 20) return 0;
  const annualReturn = mean(dailyReturns) * 252;
  const dailyMAR = mar / 252;
  const downsideReturns = dailyReturns.filter(r => r < dailyMAR).map(r => (r - dailyMAR) ** 2);
  if (downsideReturns.length === 0) return 0;
  const downsideDev = Math.sqrt(mean(downsideReturns)) * Math.sqrt(252);
  if (downsideDev === 0) return 0;
  return (annualReturn - mar) / downsideDev;
}

/**
 * Maximum Drawdown from a price/equity curve.
 * Formula: max((peak - trough) / peak) × 100
 *
 * @param prices - Array of prices or equity values (chronological order)
 * @returns Max drawdown as positive percentage (e.g., 15.3 = -15.3% worst drop)
 */
export function computeMaxDrawdown(prices: number[]): number {
  if (prices.length < 2) return 0;
  let peak = prices[0]!;
  let maxDd = 0;
  for (const price of prices) {
    if (price > peak) peak = price;
    const dd = (peak - price) / peak;
    if (dd > maxDd) maxDd = dd;
  }
  return maxDd * 100;
}

/**
 * Calmar Ratio
 * Formula: annualized_return / max_drawdown
 *
 * @param annualReturn - Annualized return as decimal
 * @param maxDrawdownPct - Max drawdown as percentage (e.g., 15.0)
 * @returns Calmar ratio
 */
export function computeCalmar(annualReturn: number, maxDrawdownPct: number): number {
  if (maxDrawdownPct === 0) return 0;
  return annualReturn / (maxDrawdownPct / 100);
}

/**
 * Profit Factor
 * Formula: gross_profit / |gross_loss|
 *
 * @param tradePnLs - Array of trade P&L values (positive = profit, negative = loss)
 * @returns Profit factor (>1 means profitable overall)
 */
export function computeProfitFactor(tradePnLs: number[]): number {
  let grossProfit = 0;
  let grossLoss = 0;
  for (const pnl of tradePnLs) {
    if (pnl > 0) grossProfit += pnl;
    else grossLoss += Math.abs(pnl);
  }
  if (grossLoss === 0) return grossProfit > 0 ? Infinity : 0;
  return grossProfit / grossLoss;
}

/**
 * Win Rate
 * Formula: count(profitable_trades) / total_trades × 100
 *
 * @param tradePnLs - Array of trade P&L values
 * @returns Win rate as percentage
 */
export function computeWinRate(tradePnLs: number[]): number {
  if (tradePnLs.length === 0) return 0;
  const wins = tradePnLs.filter(p => p > 0).length;
  return (wins / tradePnLs.length) * 100;
}

/**
 * Annualized Return from daily returns.
 * Formula: ((1 + mean_daily_return) ^ 252 - 1) × 100
 *
 * @param dailyReturns - Array of daily simple returns
 * @returns Annualized return as percentage
 */
export function computeAnnualizedReturn(dailyReturns: number[]): number {
  if (dailyReturns.length === 0) return 0;
  const avgDaily = mean(dailyReturns);
  return ((1 + avgDaily) ** 252 - 1) * 100;
}
