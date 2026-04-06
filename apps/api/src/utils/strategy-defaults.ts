/**
 * Strategy Default Parameters — shared mapping for the 8 quant strategy types.
 *
 * Used by:
 *   - Seed data generation
 *   - Runtime lazy migration (old backtestConfig → new format)
 *   - Fallback when AI doesn't output explicit params
 */

export type RiskLevel = 'conservative' | 'moderate' | 'aggressive';

/** Default backtest params per strategy type, tuned by risk level. */
const DEFAULTS: Record<string, Record<RiskLevel, Record<string, unknown>>> = {
  sma_crossover: {
    conservative: { fastPeriod: 20, slowPeriod: 50, positionSize: 0.8 },
    moderate:     { fastPeriod: 10, slowPeriod: 30, positionSize: 0.9 },
    aggressive:   { fastPeriod: 5,  slowPeriod: 15, positionSize: 0.95 },
  },
  macd: {
    conservative: { fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, positionSize: 0.8 },
    moderate:     { fastPeriod: 12, slowPeriod: 26, signalPeriod: 9, positionSize: 0.9 },
    aggressive:   { fastPeriod: 8,  slowPeriod: 17, signalPeriod: 9, positionSize: 0.95 },
  },
  rsi: {
    conservative: { period: 14, overbought: 75, oversold: 25, positionSize: 0.7 },
    moderate:     { period: 14, overbought: 70, oversold: 30, positionSize: 0.85 },
    aggressive:   { period: 10, overbought: 65, oversold: 35, positionSize: 0.95 },
  },
  bollinger: {
    conservative: { period: 20, stdDev: 2.5, mode: 'reversion', positionSize: 0.7 },
    moderate:     { period: 20, stdDev: 2.0, mode: 'reversion', positionSize: 0.85 },
    aggressive:   { period: 15, stdDev: 1.5, mode: 'breakout',  positionSize: 0.95 },
  },
  momentum: {
    conservative: { lookbackDays: 40, entryThreshold: 0.08, exitThreshold: -0.05, positionSize: 0.7 },
    moderate:     { lookbackDays: 20, entryThreshold: 0.05, exitThreshold: -0.03, positionSize: 0.85 },
    aggressive:   { lookbackDays: 10, entryThreshold: 0.03, exitThreshold: -0.02, positionSize: 0.95 },
  },
  mean_reversion: {
    conservative: { lookbackDays: 30, entryZ: -2.5, exitZ: 0.0, positionSize: 0.7 },
    moderate:     { lookbackDays: 20, entryZ: -2.0, exitZ: 0.0, positionSize: 0.85 },
    aggressive:   { lookbackDays: 15, entryZ: -1.5, exitZ: 0.5, positionSize: 0.95 },
  },
  dual_thrust: {
    conservative: { lookbackDays: 5, kUp: 0.9, kDown: 0.9, trailingStopPct: 0.05, positionSize: 0.7 },
    moderate:     { lookbackDays: 4, kUp: 0.7, kDown: 0.7, trailingStopPct: 0.03, positionSize: 0.85 },
    aggressive:   { lookbackDays: 3, kUp: 0.5, kDown: 0.5, trailingStopPct: 0.02, positionSize: 0.95 },
  },
  turtle: {
    conservative: { entryPeriod: 30, exitPeriod: 15, atrPeriod: 20, riskPerTrade: 0.005, atrStopMultiplier: 3.0 },
    moderate:     { entryPeriod: 20, exitPeriod: 10, atrPeriod: 20, riskPerTrade: 0.01,  atrStopMultiplier: 2.0 },
    aggressive:   { entryPeriod: 15, exitPeriod: 8,  atrPeriod: 14, riskPerTrade: 0.02,  atrStopMultiplier: 1.5 },
  },
};

/**
 * Get default backtest params for a strategy type at a given risk level.
 * Returns moderate defaults if risk level is unknown.
 */
export function getDefaultBacktestParams(
  strategyType: string,
  riskLevel: string = 'moderate',
): Record<string, unknown> {
  const typeDefaults = DEFAULTS[strategyType];
  if (!typeDefaults) return DEFAULTS.sma_crossover!.moderate;

  const normalizedRisk = riskLevel.toLowerCase();
  if (normalizedRisk.includes('conserv') || normalizedRisk === 'low') return typeDefaults.conservative;
  if (normalizedRisk.includes('aggress') || normalizedRisk === 'high') return typeDefaults.aggressive;
  return typeDefaults.moderate;
}

/**
 * Infer risk level from riskParameters object.
 */
export function inferRiskLevel(riskParams: Record<string, unknown>): RiskLevel {
  const explicit = String(riskParams.risk_level ?? riskParams.risk_tolerance ?? '').toLowerCase();
  if (explicit.includes('conserv') || explicit === 'low') return 'conservative';
  if (explicit.includes('aggress') || explicit === 'high') return 'aggressive';
  if (explicit.includes('moderate') || explicit === 'medium') return 'moderate';

  // Infer from numeric params
  const maxDD = Number(riskParams.maxDrawdown ?? riskParams.max_drawdown_pct ?? 20);
  if (maxDD <= 12) return 'conservative';
  if (maxDD >= 30) return 'aggressive';
  return 'moderate';
}
