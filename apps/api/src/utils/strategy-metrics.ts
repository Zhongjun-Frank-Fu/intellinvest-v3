/**
 * Strategy Metrics — quantitative feature computation for version comparison.
 *
 * Pure computation module. No DB or AI dependencies.
 */

// ─── Types ─────────────────────────────────────────────────

export interface StrategyMetrics {
  expected_return: number;
  risk_score: number;
  diversification_score: number;
  max_drawdown_estimate: number;
  sharpe_estimate: number;
}

export interface MetricDelta {
  old: number;
  new: number;
  change: number;
  pct_change: number;
  direction: 'better' | 'worse' | 'neutral';
}

export interface AllocationChange {
  asset: string;
  old_weight: number;
  new_weight: number;
  change: number;
}

export interface VersionComparison {
  metrics_delta: Record<keyof StrategyMetrics, MetricDelta>;
  allocation_changes: AllocationChange[];
  methodology_changed: boolean;
  risk_params_changed: boolean;
}

// ─── Asset Class Lookup Tables ─────────────────────────────

/** Expected annual return by asset class keyword (%) */
const RETURN_LOOKUP: Record<string, number> = {
  'us equities': 10, equities: 10, equity: 10, stocks: 10, stock: 10,
  'growth equities': 12, growth: 12,
  'tech': 13, technology: 13, 'tech sector': 13,
  'dividend': 7, 'dividend equities': 7,
  'international': 8, 'intl': 8, 'developed': 7, 'intl developed': 7,
  'emerging': 10, 'emerging markets': 10,
  'bonds': 4, bond: 4, 'fixed income': 4,
  'green bonds': 3.5, 'high-yield bonds': 5.5,
  'treasury': 3.5, 'tips': 3,
  'crypto': 15, cryptocurrency: 15, bitcoin: 15,
  'real estate': 7, reits: 7, reit: 7,
  'commodities': 5, commodity: 5,
  'gold': 4, 'silver': 5,
  'cash': 2, 'money market': 2.5,
  'alternatives': 8, alternative: 8,
  'esg': 9, sustainable: 9, 'esg us equities': 9, 'sustainable intl': 7.5,
  'clean energy': 11,
  'impact fund': 6, 'preferred stock': 5.5,
};

/** Annualized volatility by asset class (%) */
const VOL_LOOKUP: Record<string, number> = {
  'us equities': 16, equities: 16, equity: 16, stocks: 16, stock: 16,
  'growth equities': 20, growth: 20,
  'tech': 22, technology: 22, 'tech sector': 22,
  'dividend': 12, 'dividend equities': 12,
  'international': 18, 'intl': 18, 'developed': 15, 'intl developed': 15,
  'emerging': 22, 'emerging markets': 22,
  'bonds': 5, bond: 5, 'fixed income': 5,
  'green bonds': 5.5, 'high-yield bonds': 8,
  'treasury': 4, 'tips': 4.5,
  'crypto': 50, cryptocurrency: 50, bitcoin: 55,
  'real estate': 14, reits: 18, reit: 18,
  'commodities': 18, commodity: 18,
  'gold': 15, 'silver': 20,
  'cash': 0.5, 'money market': 0.5,
  'alternatives': 12, alternative: 12,
  'esg': 15, sustainable: 15, 'esg us equities': 15, 'sustainable intl': 17,
  'clean energy': 25,
  'impact fund': 10, 'preferred stock': 8,
};

/** Max drawdown by asset class (%, negative) */
const DRAWDOWN_LOOKUP: Record<string, number> = {
  'us equities': -35, equities: -35, equity: -35, stocks: -35, stock: -35,
  'growth equities': -45, growth: -45,
  'tech': -50, technology: -50, 'tech sector': -50,
  'dividend': -25, 'dividend equities': -25,
  'international': -40, 'intl': -40, 'developed': -35, 'intl developed': -35,
  'emerging': -50, 'emerging markets': -50,
  'bonds': -10, bond: -10, 'fixed income': -10,
  'green bonds': -12, 'high-yield bonds': -20,
  'treasury': -8, 'tips': -10,
  'crypto': -70, cryptocurrency: -70, bitcoin: -75,
  'real estate': -30, reits: -35, reit: -35,
  'commodities': -35, commodity: -35,
  'gold': -25, 'silver': -35,
  'cash': -0.5, 'money market': -0.5,
  'alternatives': -20, alternative: -20,
  'esg': -30, sustainable: -30, 'esg us equities': -30, 'sustainable intl': -35,
  'clean energy': -55,
  'impact fund': -15, 'preferred stock': -15,
};

const RISK_FREE_RATE = 4.5;

// ─── Helpers ───────────────────────────────────────────────

function matchAssetClass(label: string, lookup: Record<string, number>, fallback: number): number {
  const key = label.toLowerCase().trim();
  if (lookup[key] !== undefined) return lookup[key];
  // Partial match
  for (const [k, v] of Object.entries(lookup)) {
    if (key.includes(k) || k.includes(key)) return v;
  }
  return fallback;
}

/** Normalize allocation to { label: weight } format, handling both flat and nested. */
function normalizeAllocation(alloc: Record<string, unknown>): Record<string, number> {
  if (Array.isArray((alloc as any).allocations)) {
    const items = (alloc as any).allocations as Array<{ category: string; weight: number }>;
    const out: Record<string, number> = {};
    for (const a of items) out[a.category] = a.weight;
    return out;
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(alloc)) {
    if (typeof v === 'number') out[k] = v;
  }
  return out;
}

// ─── Core Computation ──────────────────────────────────────

export function computeStrategyMetrics(
  assetAllocation: Record<string, unknown>,
  riskParameters: Record<string, unknown>,
): StrategyMetrics {
  const weights = normalizeAllocation(assetAllocation);
  const entries = Object.entries(weights);
  const totalWeight = entries.reduce((s, [, w]) => s + w, 0) || 100;

  // 1. Expected return — weighted average
  let expectedReturn = 0;
  for (const [label, weight] of entries) {
    const assetReturn = matchAssetClass(label, RETURN_LOOKUP, 7);
    expectedReturn += (weight / totalWeight) * assetReturn;
  }

  // 2. Diversification — (1 - HHI) * 100
  let hhi = 0;
  for (const [, weight] of entries) {
    const normalized = weight / totalWeight;
    hhi += normalized * normalized;
  }
  const diversificationScore = Math.round((1 - hhi) * 100);

  // 3. Risk score (0-100) — base from risk_level + concentration penalty
  const riskLevel = String(riskParameters.risk_level ?? 'moderate').toLowerCase();
  const baseRisk: Record<string, number> = { conservative: 25, moderate: 50, aggressive: 75 };
  let riskScore = baseRisk[riskLevel] ?? 50;
  // Concentration penalty: max single weight above 40% adds risk
  const maxWeight = entries.reduce((m, [, w]) => Math.max(m, w / totalWeight * 100), 0);
  if (maxWeight > 40) riskScore += (maxWeight - 40) * 0.5;
  // Volatile asset penalty
  for (const [label, weight] of entries) {
    const vol = matchAssetClass(label, VOL_LOOKUP, 15);
    if (vol > 30) riskScore += (weight / totalWeight) * 10;
  }
  riskScore = Math.round(Math.min(100, Math.max(0, riskScore)));

  // 4. Max drawdown — weighted average of asset class drawdowns
  let maxDrawdown = 0;
  for (const [label, weight] of entries) {
    const dd = matchAssetClass(label, DRAWDOWN_LOOKUP, -30);
    maxDrawdown += (weight / totalWeight) * dd;
  }
  maxDrawdown = Math.round(maxDrawdown * 10) / 10;

  // 5. Sharpe estimate — (return - risk_free) / volatility
  let portfolioVol = 0;
  for (const [label, weight] of entries) {
    const vol = matchAssetClass(label, VOL_LOOKUP, 15);
    portfolioVol += (weight / totalWeight) * vol;
  }
  // Simple weighted vol (ignores correlations, conservative estimate)
  const sharpeEstimate = portfolioVol > 0
    ? Math.round(((expectedReturn - RISK_FREE_RATE) / portfolioVol) * 100) / 100
    : 0;

  expectedReturn = Math.round(expectedReturn * 10) / 10;

  return {
    expected_return: expectedReturn,
    risk_score: riskScore,
    diversification_score: diversificationScore,
    max_drawdown_estimate: maxDrawdown,
    sharpe_estimate: sharpeEstimate,
  };
}

// ─── Version Comparison ────────────────────────────────────

/** Higher-is-better metrics (positive delta = improvement) */
const HIGHER_IS_BETTER = new Set<keyof StrategyMetrics>([
  'expected_return',
  'diversification_score',
  'sharpe_estimate',
]);

/** Lower-is-better metrics (negative delta = improvement) */
const LOWER_IS_BETTER = new Set<keyof StrategyMetrics>([
  'risk_score',
]);

/** Closer-to-zero-is-better (max_drawdown_estimate: less negative = better) */
const LESS_NEGATIVE_IS_BETTER = new Set<keyof StrategyMetrics>([
  'max_drawdown_estimate',
]);

function computeDirection(key: keyof StrategyMetrics, change: number): 'better' | 'worse' | 'neutral' {
  if (Math.abs(change) < 0.01) return 'neutral';
  if (HIGHER_IS_BETTER.has(key)) return change > 0 ? 'better' : 'worse';
  if (LOWER_IS_BETTER.has(key)) return change < 0 ? 'better' : 'worse';
  if (LESS_NEGATIVE_IS_BETTER.has(key)) return change > 0 ? 'better' : 'worse'; // less negative = positive change
  return 'neutral';
}

export function compareVersions(
  oldVersion: {
    methodology: string;
    assetAllocation: Record<string, unknown>;
    riskParameters: Record<string, unknown>;
    metrics?: StrategyMetrics;
  },
  newVersion: {
    methodology: string;
    assetAllocation: Record<string, unknown>;
    riskParameters: Record<string, unknown>;
    metrics?: StrategyMetrics;
  },
): VersionComparison {
  const oldMetrics = oldVersion.metrics ?? computeStrategyMetrics(oldVersion.assetAllocation, oldVersion.riskParameters);
  const newMetrics = newVersion.metrics ?? computeStrategyMetrics(newVersion.assetAllocation, newVersion.riskParameters);

  // Metrics delta
  const metricKeys: (keyof StrategyMetrics)[] = [
    'expected_return', 'risk_score', 'diversification_score', 'max_drawdown_estimate', 'sharpe_estimate',
  ];
  const metrics_delta = {} as Record<keyof StrategyMetrics, MetricDelta>;
  for (const key of metricKeys) {
    const oldVal = oldMetrics[key];
    const newVal = newMetrics[key];
    const change = Math.round((newVal - oldVal) * 100) / 100;
    const pct_change = oldVal !== 0 ? Math.round((change / Math.abs(oldVal)) * 10000) / 100 : 0;
    metrics_delta[key] = {
      old: oldVal,
      new: newVal,
      change,
      pct_change,
      direction: computeDirection(key, change),
    };
  }

  // Allocation changes
  const oldWeights = normalizeAllocation(oldVersion.assetAllocation);
  const newWeights = normalizeAllocation(newVersion.assetAllocation);
  const allAssets = new Set([...Object.keys(oldWeights), ...Object.keys(newWeights)]);
  const allocation_changes: AllocationChange[] = [];
  for (const asset of allAssets) {
    const oldW = oldWeights[asset] ?? 0;
    const newW = newWeights[asset] ?? 0;
    if (oldW !== newW) {
      allocation_changes.push({ asset, old_weight: oldW, new_weight: newW, change: newW - oldW });
    }
  }
  allocation_changes.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

  return {
    metrics_delta,
    allocation_changes,
    methodology_changed: oldVersion.methodology !== newVersion.methodology,
    risk_params_changed: JSON.stringify(oldVersion.riskParameters) !== JSON.stringify(newVersion.riskParameters),
  };
}
