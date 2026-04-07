import { useState, useEffect } from 'react';
import { api, ApiError } from '../lib/api-client';
import type { StrategyMetrics, VersionComparison, RefinePreviewData, AllocationChange, MetricDelta } from '../lib/api-client';

// ─── Types ───────────────────────────────────────────────

interface StrategyData {
  id: string;
  goalId: string;
  name: string;
  currentVersion: number;
  status: string;
}

interface VersionData {
  id: string;
  version: number;
  methodology: string;
  assetAllocation: Record<string, unknown>;
  riskParameters: Record<string, unknown>;
  constraints?: Record<string, unknown> | null;
  rationale?: string | null;
  changeReason?: string | null;
  backtestConfig?: { strategy_type?: string; primary_ticker?: string; params?: Record<string, unknown> } | null;
  createdAt: string;
  expectedReturn?: number;
  riskScore?: number;
  diversificationScore?: number;
  maxDrawdownEstimate?: number;
  sharpeEstimate?: number;
}

interface TacticPreview {
  title: string;
  action_type: string;
  target_asset?: string | null;
  frequency: string;
}

interface MetricDerivation {
  formula: string;
  components: Array<{ asset: string; weight: number; value: number }>;
  assumptions: string;
}

// ─── Normalization ───────────────────────────────────────

function normalizeStrategy(raw: Record<string, unknown>): StrategyData {
  return {
    id: String(raw.id ?? ''),
    goalId: String(raw.goalId ?? raw.goal_id ?? ''),
    name: String(raw.name ?? ''),
    currentVersion: (typeof raw.currentVersion === 'number' ? raw.currentVersion : typeof raw.current_version === 'number' ? raw.current_version : 1),
    status: String(raw.status ?? 'draft'),
  };
}

function normalizeVersion(raw: Record<string, unknown>): VersionData {
  const alloc = raw.assetAllocation ?? raw.asset_allocation;
  const risk = raw.riskParameters ?? raw.risk_parameters;
  return {
    id: String(raw.id ?? ''),
    version: typeof raw.version === 'number' ? raw.version : 1,
    methodology: String(raw.methodology ?? ''),
    assetAllocation: typeof alloc === 'object' && alloc !== null ? (alloc as Record<string, unknown>) : {},
    riskParameters: typeof risk === 'object' && risk !== null ? (risk as Record<string, unknown>) : {},
    constraints: (raw.constraints as Record<string, unknown> | null) ?? null,
    rationale: (raw.rationale as string | null) ?? null,
    changeReason: (raw.changeReason ?? raw.change_reason) as string | null ?? null,
    createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
    expectedReturn: raw.expectedReturn as number | undefined ?? raw.expected_return as number | undefined,
    riskScore: raw.riskScore as number | undefined ?? raw.risk_score as number | undefined,
    diversificationScore: raw.diversificationScore as number | undefined ?? raw.diversification_score as number | undefined,
    maxDrawdownEstimate: raw.maxDrawdownEstimate as number | undefined ?? raw.max_drawdown_estimate as number | undefined,
    sharpeEstimate: raw.sharpeEstimate as number | undefined ?? raw.sharpe_estimate as number | undefined,
  };
}

function normalizeAlloc(alloc: Record<string, unknown>): Record<string, number> {
  if (Array.isArray((alloc as any).allocations)) {
    const items = (alloc as any).allocations as Array<Record<string, unknown>>;
    const out: Record<string, number> = {};
    for (const a of items) {
      const name = String(a.asset_class ?? a.category ?? 'Unknown');
      const pct = Number(a.target_pct ?? a.weight ?? 0);
      out[name] = pct;
    }
    return out;
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(alloc)) {
    if (typeof v === 'number') out[k] = v;
  }
  return out;
}

function toast(msg: string, type: 'success' | 'error' | 'info' = 'success') {
  (window as any).showToast?.(msg, type);
}

// ─── Demo Data ───────────────────────────────────────────

const DEMO_STRATEGY: StrategyData = { id: 'strat-001', goalId: 'goal-001', name: 'Growth & Dividend Blend', currentVersion: 2, status: 'active' };

const DEMO_VERSIONS: VersionData[] = [
  {
    id: 'ver-001', version: 1, methodology: 'Initial balanced approach with broad market index funds and dividend-paying stocks for long-term growth.',
    assetAllocation: { 'US Equities': 50, 'Bonds': 30, 'International': 20 },
    riskParameters: { risk_level: 'moderate', stop_loss: '-10%', rebalance_frequency: 'quarterly' },
    rationale: 'Initial strategy creation for retirement goal.',
    changeReason: null, createdAt: '2026-02-01T09:00:00Z',
  },
  {
    id: 'ver-002', version: 2, methodology: 'Blended growth and dividend approach combining large-cap growth equities with established dividend-paying stocks. Target allocation favors US equities with diversification through international exposure and alternative assets. Monthly rebalancing to target weights with ±3% drift tolerance.',
    assetAllocation: { 'US Equities': 45, 'Bonds': 25, 'International': 20, 'Crypto': 10 },
    riskParameters: { risk_level: 'moderate', stop_loss: '-8%', rebalance_frequency: 'monthly' },
    rationale: 'Balanced risk-return profile suitable for long-term retirement planning.',
    changeReason: 'Added crypto exposure and adjusted to monthly rebalancing', createdAt: '2026-03-10T15:00:00Z',
  },
];

// ─── Metric Computation (transparent) ────────────────────

const RETURN_TABLE: Record<string, number> = {
  'us equities': 10, equities: 10, stocks: 10, 'growth equities': 12, 'growth': 12,
  tech: 13, 'tech sector': 13, dividend: 7, 'dividend equities': 7,
  international: 8, intl: 8, 'intl developed': 7, emerging: 10, 'emerging markets': 10,
  bonds: 4, 'green bonds': 3.5, 'high-yield bonds': 5.5, treasury: 3.5,
  crypto: 15, 'real estate': 7, reits: 7, commodities: 5,
  cash: 2, 'money market': 2.5, esg: 9, 'esg us equities': 9, 'sustainable intl': 7.5,
  'clean energy': 11, 'impact fund': 6, 'preferred stock': 5.5,
};

const VOL_TABLE: Record<string, number> = {
  'us equities': 16, equities: 16, stocks: 16, 'growth equities': 20, growth: 20,
  tech: 22, dividend: 12, international: 18, intl: 18, emerging: 22, 'emerging markets': 22,
  bonds: 5, 'green bonds': 5.5, 'high-yield bonds': 8, crypto: 50,
  'real estate': 14, reits: 18, commodities: 18, cash: 0.5,
  esg: 15, 'clean energy': 25, 'impact fund': 10, 'preferred stock': 8,
};

const DD_TABLE: Record<string, number> = {
  'us equities': -35, equities: -35, stocks: -35, 'growth equities': -45, growth: -45,
  tech: -50, dividend: -25, international: -40, emerging: -50,
  bonds: -10, 'green bonds': -12, 'high-yield bonds': -20, crypto: -70,
  'real estate': -30, reits: -35, commodities: -35, cash: -0.5,
  esg: -30, 'clean energy': -55, 'impact fund': -15, 'preferred stock': -15,
};

function matchTable(label: string, table: Record<string, number>, fb: number): number {
  const key = label.toLowerCase().trim();
  if (table[key] !== undefined) return table[key];
  for (const [k, v] of Object.entries(table)) { if (key.includes(k) || k.includes(key)) return v; }
  return fb;
}

function computeMetricsWithDerivations(alloc: Record<string, number>, risk: Record<string, unknown>): {
  metrics: StrategyMetrics;
  derivations: Record<string, MetricDerivation>;
} {
  const entries = Object.entries(alloc);
  const total = entries.reduce((s, [, w]) => s + w, 0) || 100;

  // Expected return
  const retComponents: MetricDerivation['components'] = [];
  let expRet = 0;
  for (const [label, weight] of entries) {
    const r = matchTable(label, RETURN_TABLE, 7);
    expRet += (weight / total) * r;
    retComponents.push({ asset: label, weight: weight / total * 100, value: r });
  }
  expRet = Math.round(expRet * 10) / 10;

  // Diversification (HHI)
  let hhi = 0;
  const divComponents: MetricDerivation['components'] = [];
  for (const [label, weight] of entries) {
    const n = weight / total;
    hhi += n * n;
    divComponents.push({ asset: label, weight: n * 100, value: Math.round(n * n * 10000) / 100 });
  }
  const divScore = Math.round((1 - hhi) * 100);

  // Risk score
  const rl = String(risk.risk_level ?? 'moderate').toLowerCase();
  let riskScore = rl === 'conservative' ? 25 : rl === 'aggressive' ? 75 : 50;
  const maxW = entries.reduce((m, [, w]) => Math.max(m, w / total * 100), 0);
  if (maxW > 40) riskScore += (maxW - 40) * 0.5;
  for (const [label, weight] of entries) {
    const vol = matchTable(label, VOL_TABLE, 15);
    if (vol > 30) riskScore += (weight / total) * 10;
  }
  riskScore = Math.round(Math.min(100, Math.max(0, riskScore)));

  // Drawdown
  let dd = 0;
  const ddComponents: MetricDerivation['components'] = [];
  for (const [label, weight] of entries) {
    const d = matchTable(label, DD_TABLE, -30);
    dd += (weight / total) * d;
    ddComponents.push({ asset: label, weight: weight / total * 100, value: d });
  }
  dd = Math.round(dd * 10) / 10;

  // Sharpe
  let vol = 0;
  for (const [label, weight] of entries) {
    vol += (weight / total) * matchTable(label, VOL_TABLE, 15);
  }
  const sharpe = vol > 0 ? Math.round(((expRet - 4.5) / vol) * 100) / 100 : 0;

  const retFormula = retComponents.map(c => `${c.weight.toFixed(0)}% × ${c.value}%`).join(' + ');

  return {
    metrics: {
      expected_return: expRet,
      risk_score: riskScore,
      diversification_score: divScore,
      max_drawdown_estimate: dd,
      sharpe_estimate: sharpe,
    },
    derivations: {
      expected_return: { formula: retFormula, components: retComponents, assumptions: 'Based on 20-year historical average annual returns by asset class.' },
      risk_score: { formula: `Base(${rl})=${rl === 'conservative' ? 25 : rl === 'aggressive' ? 75 : 50} + concentration + volatility penalties`, components: [], assumptions: 'Composite score: risk level + concentration penalty (>40% single asset) + volatile asset penalty (>30% vol).' },
      diversification_score: { formula: `(1 - HHI) × 100 = (1 - ${hhi.toFixed(3)}) × 100 = ${divScore}`, components: divComponents, assumptions: 'Herfindahl-Hirschman Index (HHI) on normalized portfolio weights. Higher = more diversified.' },
      max_drawdown_estimate: { formula: ddComponents.map(c => `${c.weight.toFixed(0)}% × ${c.value}%`).join(' + '), components: ddComponents, assumptions: 'Weighted average of historical max drawdowns by asset class.' },
      sharpe_estimate: { formula: `(${expRet}% - 4.5%) / ${vol.toFixed(1)}% = ${sharpe}`, components: [], assumptions: 'Risk-free rate: 4.5% (US Treasury). Volatility: weighted average of asset class annualized volatility.' },
    },
  };
}

// ─── LLM-Style Demo Preview ──────────────────────────────

function buildLLMStylePreview(instruction: string, currentVersion: VersionData): RefinePreviewData {
  const input = instruction.toLowerCase();
  const curAlloc = normalizeAlloc(currentVersion.assetAllocation);
  const curRisk = currentVersion.riskParameters as Record<string, unknown>;

  // Parse intent signals from instruction
  const wantsLowerRisk = /lower|reduce|less|conservative|safe|protect|preserv/i.test(input);
  const wantsHigherRisk = /higher|more|aggressive|growth|maximize|boost/i.test(input);
  const wantsESG = /esg|sustain|green|responsible|clean|impact|ethical/i.test(input);
  const wantsDiversify = /diversif|spread|broaden|more asset|multi-asset/i.test(input);
  const wantsIncome = /income|dividend|yield|cash flow|distribution/i.test(input);
  const mentionedAssets = Object.keys(RETURN_TABLE).filter(k => input.includes(k));

  // Start from current allocation and apply proportional shifts
  let newAlloc: Record<string, number> = { ...curAlloc };
  let newRisk = { ...curRisk };
  let methodology = currentVersion.methodology;
  let rationale = `Refined based on: "${instruction}". `;

  if (wantsESG) {
    // Transform existing assets to ESG equivalents
    const esgMap: Record<string, string> = {};
    for (const key of Object.keys(newAlloc)) {
      const lk = key.toLowerCase();
      if (lk.includes('equit') || lk.includes('stock')) esgMap[key] = `ESG ${key}`;
      else if (lk.includes('bond')) esgMap[key] = `Green ${key}`;
      else if (lk.includes('intl') || lk.includes('international')) esgMap[key] = `Sustainable ${key}`;
      else if (lk.includes('crypto')) esgMap[key] = 'Clean Energy';
      else esgMap[key] = key;
    }
    const transformed: Record<string, number> = {};
    for (const [k, v] of Object.entries(newAlloc)) transformed[esgMap[k] ?? k] = v;
    newAlloc = transformed;
    methodology = `ESG-aligned strategy applying environmental, social, and governance screens to all holdings. ${instruction}.`;
    rationale += 'Converted holdings to ESG-screened equivalents while maintaining target risk-return profile.';
  } else if (wantsLowerRisk) {
    // Shift toward bonds/cash proportionally
    const equityKeys = Object.keys(newAlloc).filter(k => { const lk = k.toLowerCase(); return lk.includes('equit') || lk.includes('stock') || lk.includes('crypto') || lk.includes('growth') || lk.includes('tech'); });
    const bondKeys = Object.keys(newAlloc).filter(k => { const lk = k.toLowerCase(); return lk.includes('bond') || lk.includes('cash') || lk.includes('treasury'); });
    const shiftPct = 0.25; // shift 25% of equity weight to bonds
    let shiftTotal = 0;
    for (const k of equityKeys) { const shift = Math.round(newAlloc[k] * shiftPct); newAlloc[k] -= shift; shiftTotal += shift; }
    if (bondKeys.length > 0) { const perBond = Math.round(shiftTotal / bondKeys.length); for (const k of bondKeys) newAlloc[k] += perBond; }
    else { newAlloc['Bonds'] = (newAlloc['Bonds'] ?? 0) + shiftTotal; }
    // Remove zero/negative
    newAlloc = Object.fromEntries(Object.entries(newAlloc).filter(([, v]) => v > 0));
    newRisk = { ...newRisk, risk_level: 'conservative', stop_loss: '-5%' };
    methodology = `Conservative approach with reduced equity exposure and increased fixed-income allocation. ${instruction}.`;
    rationale += `Reduced equity/volatile exposure by ${shiftTotal}% and shifted to bonds/cash for capital preservation.`;
  } else if (wantsHigherRisk) {
    const bondKeys = Object.keys(newAlloc).filter(k => { const lk = k.toLowerCase(); return lk.includes('bond') || lk.includes('cash') || lk.includes('treasury'); });
    const equityKeys = Object.keys(newAlloc).filter(k => { const lk = k.toLowerCase(); return lk.includes('equit') || lk.includes('stock') || lk.includes('growth'); });
    const shiftPct = 0.3;
    let shiftTotal = 0;
    for (const k of bondKeys) { const shift = Math.round(newAlloc[k] * shiftPct); newAlloc[k] -= shift; shiftTotal += shift; }
    if (equityKeys.length > 0) { const perEq = Math.round(shiftTotal / equityKeys.length); for (const k of equityKeys) newAlloc[k] += perEq; }
    else { newAlloc['Growth Equities'] = (newAlloc['Growth Equities'] ?? 0) + shiftTotal; }
    newAlloc = Object.fromEntries(Object.entries(newAlloc).filter(([, v]) => v > 0));
    newRisk = { ...newRisk, risk_level: 'aggressive', stop_loss: '-12%' };
    methodology = `Growth-oriented strategy with higher equity concentration for maximum return potential. ${instruction}.`;
    rationale += `Increased equity exposure by ${shiftTotal}% from fixed-income reallocation.`;
  } else if (wantsDiversify) {
    const currentCount = Object.keys(newAlloc).length;
    const newClasses = ['Commodities', 'Real Estate', 'Emerging Markets', 'Cash'].filter(c => !Object.keys(newAlloc).some(k => k.toLowerCase().includes(c.toLowerCase())));
    if (newClasses.length > 0) {
      const takeFrom = Math.round(15 / currentCount);
      for (const k of Object.keys(newAlloc)) newAlloc[k] = Math.max(5, newAlloc[k] - takeFrom);
      const perNew = Math.round((100 - Object.values(newAlloc).reduce((s, v) => s + v, 0)) / newClasses.length);
      for (const c of newClasses) newAlloc[c] = Math.max(5, perNew);
    }
    // Normalize to 100
    const tot = Object.values(newAlloc).reduce((s, v) => s + v, 0);
    for (const k of Object.keys(newAlloc)) newAlloc[k] = Math.round(newAlloc[k] / tot * 100);
    methodology = `Multi-asset diversified approach across ${Object.keys(newAlloc).length} asset classes. ${instruction}.`;
    rationale += `Expanded to ${Object.keys(newAlloc).length} asset classes (from ${currentCount}) for reduced correlation risk.`;
  } else if (wantsIncome) {
    // Shift toward dividend/income assets
    newAlloc = { 'Dividend Equities': 35, 'REITs': 15, 'High-Yield Bonds': 20, 'Preferred Stock': 10, 'Bonds': 15, 'Dividend Intl': 5 };
    methodology = `Income-focused strategy targeting consistent cash flow through dividend equities, REITs, and fixed income. ${instruction}.`;
    rationale += 'Restructured for income generation with target yield of 4-5% annually.';
  } else {
    // Generic: proportional adjustment based on mentioned assets or slight rebalance
    if (mentionedAssets.length > 0) {
      // Boost mentioned assets
      for (const asset of mentionedAssets) {
        const key = Object.keys(newAlloc).find(k => k.toLowerCase().includes(asset)) ?? asset;
        newAlloc[key] = (newAlloc[key] ?? 0) + 5;
      }
    } else {
      // Slight diversification shift
      for (const k of Object.keys(newAlloc)) newAlloc[k] = Math.max(5, newAlloc[k] + (Math.random() > 0.5 ? 2 : -2));
    }
    const tot = Object.values(newAlloc).reduce((s, v) => s + v, 0);
    for (const k of Object.keys(newAlloc)) newAlloc[k] = Math.round(newAlloc[k] / tot * 100);
    methodology = `${currentVersion.methodology.split('.')[0]}. Adjusted per instruction: ${instruction}.`;
    rationale += 'Applied proportional allocation adjustments based on the refinement instruction.';
  }

  const { metrics: newMetrics, derivations: newDerivations } = computeMetricsWithDerivations(newAlloc, newRisk);
  const { metrics: oldMetrics } = computeMetricsWithDerivations(curAlloc, curRisk);

  // Build comparison
  const metricKeys: (keyof StrategyMetrics)[] = ['expected_return', 'risk_score', 'diversification_score', 'max_drawdown_estimate', 'sharpe_estimate'];
  const higherBetter = new Set(['expected_return', 'diversification_score', 'sharpe_estimate']);
  const lowerBetter = new Set(['risk_score']);
  const metrics_delta = {} as Record<keyof StrategyMetrics, MetricDelta>;
  for (const mk of metricKeys) {
    const change = Math.round((newMetrics[mk] - oldMetrics[mk]) * 100) / 100;
    const dir = Math.abs(change) < 0.01 ? 'neutral' as const : higherBetter.has(mk) ? (change > 0 ? 'better' as const : 'worse' as const) : lowerBetter.has(mk) ? (change < 0 ? 'better' as const : 'worse' as const) : (change > 0 ? 'better' as const : 'worse' as const);
    metrics_delta[mk] = { old: oldMetrics[mk], new: newMetrics[mk], change, pct_change: oldMetrics[mk] !== 0 ? Math.round((change / Math.abs(oldMetrics[mk])) * 10000) / 100 : 0, direction: dir };
  }

  const oldW = normalizeAlloc(currentVersion.assetAllocation);
  const allAssets = new Set([...Object.keys(oldW), ...Object.keys(newAlloc)]);
  const allocation_changes: AllocationChange[] = [];
  for (const asset of allAssets) {
    const ow = oldW[asset] ?? 0;
    const nw = newAlloc[asset] ?? 0;
    if (ow !== nw) allocation_changes.push({ asset, old_weight: ow, new_weight: nw, change: nw - ow });
  }
  allocation_changes.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

  return {
    preview: {
      methodology,
      asset_allocation: newAlloc,
      risk_parameters: newRisk,
      constraints: null,
      rationale,
      metrics: newMetrics,
    },
    current: {
      version: currentVersion.version,
      methodology: currentVersion.methodology,
      asset_allocation: currentVersion.assetAllocation,
      risk_parameters: currentVersion.riskParameters,
      metrics: oldMetrics,
    },
    comparison: { metrics_delta, allocation_changes, methodology_changed: true, risk_params_changed: JSON.stringify(curRisk) !== JSON.stringify(newRisk) },
    _derivations: newDerivations,
  } as RefinePreviewData & { _derivations: Record<string, MetricDerivation> };
}

// ─── Predicted Tactics ───────────────────────────────────

function predictTactics(alloc: Record<string, number>): TacticPreview[] {
  const entries = Object.entries(alloc).sort((a, b) => b[1] - a[1]);
  const tactics: TacticPreview[] = [];
  for (const [asset, weight] of entries) {
    if (weight >= 15) {
      tactics.push({ title: `Monthly DCA into ${asset}`, action_type: 'buy', target_asset: asset.split(' ')[0], frequency: 'monthly' });
    }
    if (weight >= 20) {
      tactics.push({ title: `Rebalance ${asset} to ${weight}%`, action_type: 'rebalance', target_asset: asset.split(' ')[0], frequency: 'quarterly' });
    }
  }
  tactics.push({ title: 'Monitor portfolio drift', action_type: 'monitor', target_asset: null, frequency: 'weekly' });
  return tactics;
}

// ─── Constants ───────────────────────────────────────────

const METRIC_CONFIG: Record<string, { label: string; format: (v: number) => string; icon: string; unit: string }> = {
  expected_return: { label: 'Expected Return', format: v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`, icon: 'trending_up', unit: '% p.a.' },
  risk_score: { label: 'Risk Score', format: v => `${v.toFixed(0)}`, icon: 'shield', unit: '/100' },
  diversification_score: { label: 'Diversification', format: v => `${v.toFixed(0)}`, icon: 'donut_large', unit: '/100' },
  max_drawdown_estimate: { label: 'Max Drawdown', format: v => `${v.toFixed(1)}%`, icon: 'trending_down', unit: '' },
  sharpe_estimate: { label: 'Sharpe Ratio', format: v => v.toFixed(2), icon: 'balance', unit: '' },
};

const ALLOC_COLORS = ['#1978e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16'];

const TACTIC_ICONS: Record<string, string> = { buy: 'shopping_cart', sell: 'sell', hold: 'front_hand', rebalance: 'sync', monitor: 'visibility', research: 'search' };

// ─── Main Component ─────────────────────────────────────

export default function StrategyRefineWorkspace() {
  const [strategyId, setStrategyId] = useState('');
  const [strategy, setStrategy] = useState<StrategyData | null>(null);
  const [versions, setVersions] = useState<VersionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  // Refine state
  const [instruction, setInstruction] = useState('');
  const [generating, setGenerating] = useState(false);
  const [preview, setPreview] = useState<(RefinePreviewData & { _derivations?: Record<string, MetricDerivation> }) | null>(null);
  const [predictedTactics, setPredictedTactics] = useState<TacticPreview[]>([]);
  const [applying, setApplying] = useState(false);
  const [activeTab, setActiveTab] = useState<'metrics' | 'allocation' | 'methodology' | 'tactics' | 'rationale'>('metrics');
  const [compareVersionIdx, setCompareVersionIdx] = useState<number | null>(null);
  const [expandedDerivation, setExpandedDerivation] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id') ?? '';
    setStrategyId(id);
    if (!id) { setLoading(false); return; }
    loadStrategy(id);
  }, []);

  async function loadStrategy(id: string) {
    setLoading(true);
    try {
      const result = await api.strategies.get(id);
      const s = normalizeStrategy(result.strategy as unknown as Record<string, unknown>);
      const vs = (result.versions as unknown as Record<string, unknown>[]).map(normalizeVersion);
      setStrategy(s);
      setVersions(vs.sort((a, b) => b.version - a.version));
      // Update breadcrumb
      const el = document.getElementById('refine-breadcrumb-detail');
      if (el) { el.textContent = s.name; (el as HTMLAnchorElement).href = `/strategies/detail?id=${id}`; }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
        // Fallback to demo
        setStrategy(DEMO_STRATEGY);
        setVersions(DEMO_VERSIONS.sort((a, b) => b.version - a.version));
        setIsDemo(true);
        const el = document.getElementById('refine-breadcrumb-detail');
        if (el) { el.textContent = DEMO_STRATEGY.name; (el as HTMLAnchorElement).href = `/strategies/detail?id=${id}`; }
      }
    } finally {
      setLoading(false);
    }
  }

  const currentVersion = versions[0] ?? null;

  async function handleGeneratePreview() {
    if (!instruction.trim() || !currentVersion) return;
    setGenerating(true);

    // Always try the API first — use LLM when available
    try {
      const result = await api.strategies.previewRefine(strategyId, { instructions: instruction.trim() });
      // Use LLM-generated predicted tactics if available, else compute locally
      const tactics = result.preview.predicted_tactics?.length
        ? result.preview.predicted_tactics as TacticPreview[]
        : predictTactics(normalizeAlloc(result.preview.asset_allocation));
      setPreview({ ...result, source: result.source ?? 'llm' });
      setPredictedTactics(tactics);
      setActiveTab('metrics');
      setGenerating(false);
      return;
    } catch (err) {
      // Only fall back to local if API is unavailable (503/401/404), not on other errors
      const isUnavailable = err instanceof ApiError && (err.status === 503 || err.status === 401 || err.status === 404);
      if (!isUnavailable) {
        toast(err instanceof ApiError ? err.message : 'Preview generation failed', 'error');
        setGenerating(false);
        return;
      }
      // Fall through to local simulation
    }

    // Fallback: local simulation (no API key or strategy not in DB)
    await new Promise(r => setTimeout(r, 1200));
    const p = buildLLMStylePreview(instruction.trim(), currentVersion);
    const localPreview = { ...p, source: 'local' as const };
    setPreview(localPreview);
    setPredictedTactics(predictTactics(normalizeAlloc(p.preview.asset_allocation)));
    setActiveTab('metrics');
    setGenerating(false);
  }

  async function handleApply() {
    if (!preview || !strategy) return;
    setApplying(true);
    if (isDemo) {
      await new Promise(r => setTimeout(r, 1000));
      toast('Strategy refined! Redirecting...');
      setTimeout(() => { window.location.href = `/strategies/detail?id=${strategyId}`; }, 500);
      return;
    }
    try {
      const p = preview.preview;
      await api.strategies.applyRefine(strategyId, {
        methodology: p.methodology,
        asset_allocation: p.asset_allocation,
        risk_parameters: p.risk_parameters,
        constraints: p.constraints ?? undefined,
        rationale: p.rationale,
        change_reason: instruction.trim(),
        ai_run_id: preview.ai_run_id,
      });
      toast('Strategy refined! Redirecting...');
      setTimeout(() => { window.location.href = `/strategies/detail?id=${strategyId}`; }, 500);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Apply failed', 'error');
      setApplying(false);
    }
  }

  // ─── Loading ─────────────────────────────────────

  if (loading) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5">
        <div className="space-y-4">
          <div className="h-10 skeleton rounded-lg" />
          <div className="h-32 skeleton rounded-xl" />
          <div className="h-48 skeleton rounded-xl" />
        </div>
        <div className="h-96 skeleton rounded-xl" />
      </div>
    );
  }

  if (!strategy || !currentVersion) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <span className="material-symbols-outlined text-4xl text-[var(--color-text-muted)] mb-3">search_off</span>
        <h2 className="text-lg font-bold text-[var(--color-heading)]">Strategy Not Found</h2>
        <a href="/strategies" className="mt-4 px-4 py-2 rounded-lg bg-[var(--color-primary)] text-white text-sm no-underline">Back to Strategies</a>
      </div>
    );
  }

  const curAlloc = normalizeAlloc(currentVersion.assetAllocation);
  const { metrics: curMetrics, derivations: curDerivations } = computeMetricsWithDerivations(curAlloc, currentVersion.riskParameters as Record<string, unknown>);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Render
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-5 fade-up">
      {/* ═══ LEFT PANEL — Input & History ═══ */}
      <div className="flex flex-col gap-4">
        {/* Strategy header */}
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-base font-bold text-[var(--color-heading)]">{strategy.name}</h2>
            <span className="text-[9px] px-2 py-0.5 rounded-full font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10">v{strategy.currentVersion}</span>
          </div>
          <p className="text-xs text-[var(--color-text-muted)] line-clamp-2">{currentVersion.methodology.slice(0, 100)}...</p>
        </div>

        {/* Refine input */}
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">auto_awesome</span>
            <h3 className="text-xs font-semibold text-[var(--color-heading)] uppercase tracking-wider">Refinement Instructions</h3>
          </div>
          <textarea
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && instruction.trim()) { e.preventDefault(); handleGeneratePreview(); } }}
            placeholder="Describe how to adjust this strategy...&#10;e.g., Reduce crypto exposure and add ESG constraints"
            rows={3}
            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-2 text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none resize-none"
          />
          <div className="flex flex-wrap gap-1.5 mt-2 mb-3">
            {['Lower risk', 'Add ESG', 'Diversify more', 'Focus on income', 'More aggressive'].map(s => (
              <button key={s} onClick={() => setInstruction(s)} className="text-[10px] px-2 py-1 rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 transition-colors">
                {s}
              </button>
            ))}
          </div>
          <button
            onClick={handleGeneratePreview}
            disabled={generating || !instruction.trim()}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-colors btn-press"
          >
            {generating ? (
              <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
            ) : (
              <span className="material-symbols-outlined text-sm">visibility</span>
            )}
            {generating ? 'Generating Preview...' : 'Generate Preview'}
          </button>
        </div>

        {/* Version history */}
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
          <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm">history</span>
            Version History
          </h3>
          <div className="space-y-1.5">
            {versions.map((v, idx) => (
              <button
                key={v.id}
                onClick={() => setCompareVersionIdx(compareVersionIdx === idx ? null : idx)}
                className={`w-full text-left rounded-lg p-2.5 text-xs transition-colors ${compareVersionIdx === idx ? 'bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/30' : 'hover:bg-[var(--color-surface-inset)] border border-transparent'}`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[var(--color-heading)]">v{v.version}</span>
                  {v.version === strategy.currentVersion && (
                    <span className="text-[8px] px-1.5 py-0.5 rounded bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-bold">current</span>
                  )}
                  <span className="text-[var(--color-text-muted)] ml-auto">{new Date(v.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                </div>
                {v.changeReason && (
                  <p className="text-[10px] text-[var(--color-text-muted)] mt-1 truncate">"{v.changeReason}"</p>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ RIGHT PANEL — Preview & Comparison ═══ */}
      <div className="flex flex-col gap-4">
        {!preview && !compareVersionIdx && compareVersionIdx !== 0 ? (
          /* Empty state */
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] flex flex-col items-center justify-center min-h-[400px] text-center p-8">
            <div className="w-16 h-16 rounded-2xl bg-[var(--color-primary)]/10 flex items-center justify-center mb-4">
              <span className="material-symbols-outlined text-3xl text-[var(--color-primary)]">auto_awesome</span>
            </div>
            <h3 className="text-base font-bold text-[var(--color-heading)] mb-2">Enter refinement instructions</h3>
            <p className="text-xs text-[var(--color-text-muted)] max-w-sm">
              Describe how you'd like to adjust this strategy. AI will generate a full preview with metric derivations, allocation changes, and predicted tactic updates.
            </p>
          </div>
        ) : (
          <>
            {/* Header + Tabs */}
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[var(--color-heading)] flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">compare_arrows</span>
                  {preview ? `Preview: v${currentVersion.version} → v${currentVersion.version + 1}` : compareVersionIdx !== null ? `Comparing v${versions[compareVersionIdx]?.version}` : 'Comparison'}
                </h3>
                {preview && (
                  <div className="flex items-center gap-2">
                    {preview.source === 'llm' ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-medium flex items-center gap-1">
                        <span className="material-symbols-outlined text-[10px]">auto_awesome</span>
                        AI Generated
                      </span>
                    ) : (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-text-muted)]/10 text-[var(--color-text-muted)] font-medium flex items-center gap-1">
                        <span className="material-symbols-outlined text-[10px]">info</span>
                        Simulated
                      </span>
                    )}
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-warning)]/10 text-[var(--color-warning)] font-medium">Not yet applied</span>
                  </div>
                )}
              </div>
              {/* Tabs */}
              <div className="flex gap-1 border-b border-[var(--color-border)] -mx-4 px-4">
                {(['metrics', 'allocation', 'methodology', 'tactics', 'rationale'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-3 py-2 text-xs font-medium capitalize transition-colors border-b-2 -mb-px ${activeTab === tab ? 'text-[var(--color-primary)] border-[var(--color-primary)]' : 'text-[var(--color-text-muted)] border-transparent hover:text-[var(--color-heading)]'}`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab content */}
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 min-h-[300px]">

              {/* ── Metrics Tab ── */}
              {activeTab === 'metrics' && preview && (() => {
                const cmp = preview.comparison;
                const derivs = (preview as any)._derivations ?? {};
                return (
                  <div className="space-y-4">
                    {Object.entries(METRIC_CONFIG).map(([key, cfg]) => {
                      const delta = cmp.metrics_delta[key as keyof typeof cmp.metrics_delta];
                      if (!delta) return null;
                      const dirColor = delta.direction === 'better' ? 'var(--color-accent)' : delta.direction === 'worse' ? 'var(--color-danger)' : 'var(--color-text-muted)';
                      const deriv = derivs[key] as MetricDerivation | undefined;
                      const isExpanded = expandedDerivation === key;
                      return (
                        <div key={key} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-4">
                          <div className="flex items-center justify-between cursor-pointer" onClick={() => setExpandedDerivation(isExpanded ? null : key)}>
                            <div className="flex items-center gap-2">
                              <span className="material-symbols-outlined text-base text-[var(--color-text-muted)]">{cfg.icon}</span>
                              <span className="text-sm font-medium text-[var(--color-heading)]">{cfg.label}</span>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="text-sm text-[var(--color-text-muted)] line-through">{cfg.format(delta.old)}{cfg.unit}</span>
                              <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)]">arrow_forward</span>
                              <span className="text-sm font-bold" style={{ color: dirColor }}>{cfg.format(delta.new)}{cfg.unit}</span>
                              {delta.change !== 0 && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded" style={{ color: dirColor, background: `${dirColor}15` }}>
                                  {delta.change > 0 ? '+' : ''}{delta.change.toFixed(1)}
                                </span>
                              )}
                              <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)] transition-transform" style={{ transform: isExpanded ? 'rotate(180deg)' : '' }}>expand_more</span>
                            </div>
                          </div>
                          {/* Derivation detail */}
                          {isExpanded && deriv && (
                            <div className="mt-3 pt-3 border-t border-[var(--color-border)]">
                              <p className="text-[10px] font-bold text-[var(--color-primary)] uppercase tracking-wider mb-1.5">Derivation</p>
                              <p className="text-xs text-[var(--color-text)] font-mono bg-[var(--color-bg)] rounded p-2 mb-2 leading-relaxed break-all">{deriv.formula}</p>
                              {deriv.components.length > 0 && (
                                <div className="space-y-1 mb-2">
                                  {deriv.components.map((c, i) => (
                                    <div key={i} className="flex items-center gap-2 text-[10px]">
                                      <span className="w-2 h-2 rounded-full" style={{ background: ALLOC_COLORS[i % ALLOC_COLORS.length] }} />
                                      <span className="flex-1 text-[var(--color-text-muted)]">{c.asset}</span>
                                      <span className="text-[var(--color-text)]">{c.weight.toFixed(0)}% × {c.value}{key.includes('drawdown') ? '%' : key.includes('return') ? '% p.a.' : ''}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <p className="text-[10px] text-[var(--color-text-muted)] italic">{deriv.assumptions}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* ── Allocation Tab ── */}
              {activeTab === 'allocation' && preview && (() => {
                const changes = preview.comparison.allocation_changes;
                const newAlloc = normalizeAlloc(preview.preview.asset_allocation);
                return (
                  <div>
                    <div className="grid grid-cols-2 gap-4 mb-5">
                      {/* Current */}
                      <div>
                        <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Current (v{preview.current.version})</p>
                        <div className="space-y-2">
                          {Object.entries(normalizeAlloc(preview.current.asset_allocation)).map(([k, v], i) => (
                            <div key={k}>
                              <div className="flex justify-between text-[10px] mb-0.5">
                                <span className="text-[var(--color-text-muted)]">{k}</span>
                                <span className="text-[var(--color-text)]">{v}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[var(--color-border)]">
                                <div className="h-1.5 rounded-full" style={{ width: `${v}%`, background: ALLOC_COLORS[i % ALLOC_COLORS.length], opacity: 0.5 }} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      {/* Proposed */}
                      <div>
                        <p className="text-[10px] font-bold text-[var(--color-accent)] uppercase tracking-wider mb-2">Proposed (v{preview.current.version + 1})</p>
                        <div className="space-y-2">
                          {Object.entries(newAlloc).map(([k, v], i) => (
                            <div key={k}>
                              <div className="flex justify-between text-[10px] mb-0.5">
                                <span className="text-[var(--color-heading)] font-medium">{k}</span>
                                <span className="font-bold text-[var(--color-heading)]">{v}%</span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[var(--color-border)]">
                                <div className="h-1.5 rounded-full" style={{ width: `${v}%`, background: ALLOC_COLORS[i % ALLOC_COLORS.length] }} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    {/* Change summary */}
                    {changes.length > 0 && (
                      <div className="border-t border-[var(--color-border)] pt-3">
                        <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Changes</p>
                        <div className="space-y-1.5">
                          {changes.map(ac => (
                            <div key={ac.asset} className="flex items-center gap-2 text-xs">
                              <span className="w-24 text-[var(--color-text-muted)] truncate">{ac.asset}</span>
                              <span className="w-8 text-right text-[var(--color-text-muted)]">{ac.old_weight}%</span>
                              <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)]">arrow_forward</span>
                              <span className="w-8 font-medium text-[var(--color-heading)]">{ac.new_weight}%</span>
                              <span className="text-[10px] font-bold" style={{ color: ac.change > 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                                {ac.change > 0 ? '+' : ''}{ac.change}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* ── Methodology Tab ── */}
              {activeTab === 'methodology' && preview && (
                <div className="space-y-4">
                  {/* Strategy type change */}
                  {(() => {
                    const curBc = (preview.current as any).backtest_config as Record<string, unknown> | undefined;
                    const newBc = (preview.preview as any).backtest_config as Record<string, unknown> | undefined;
                    const curType = curBc?.strategy_type as string | undefined;
                    const newType = newBc?.strategy_type as string | undefined;
                    const typeChanged = curType !== newType && newType;
                    const LABELS: Record<string, string> = { sma_crossover: 'SMA Crossover', macd: 'MACD', rsi: 'RSI', bollinger: 'Bollinger', momentum: 'Momentum', mean_reversion: 'Mean Reversion', dual_thrust: 'Dual Thrust', turtle: 'Turtle' };

                    return (curType || newType) ? (
                      <div className="flex items-center gap-3 p-3 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]">
                        <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">insights</span>
                        <div className="flex items-center gap-2 text-xs flex-wrap">
                          {curType && (
                            <span className={`font-bold px-2 py-0.5 rounded-full ${typeChanged ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)] line-through' : 'bg-[var(--color-primary)]/10 text-[var(--color-primary)]'}`}>
                              {LABELS[curType] ?? curType}
                            </span>
                          )}
                          {typeChanged && (
                            <>
                              <span className="material-symbols-outlined text-xs text-[var(--color-primary)]">arrow_forward</span>
                              <span className="font-bold px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)]">
                                {LABELS[newType!] ?? newType}
                              </span>
                            </>
                          )}
                          {newBc?.primary_ticker && (
                            <span className="font-mono font-bold text-[var(--color-heading)] bg-[var(--color-surface)] px-1.5 py-0.5 rounded border border-[var(--color-border)]">
                              {String(newBc.primary_ticker)}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : null;
                  })()}

                  <div>
                    <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Current</p>
                    <p className="text-xs text-[var(--color-danger)] leading-relaxed line-through opacity-60">{preview.current.methodology}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-[var(--color-accent)] uppercase tracking-wider mb-2">Proposed</p>
                    <p className="text-xs text-[var(--color-accent)] leading-relaxed">{preview.preview.methodology}</p>
                  </div>
                </div>
              )}

              {/* ── Tactics Tab ── */}
              {activeTab === 'tactics' && preview && (
                <div className="space-y-3">
                  <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">
                    Predicted Tactics ({predictedTactics.length})
                  </p>
                  {predictedTactics.map((t, i) => (
                    <div key={i} className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-3">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--color-primary)]/10">
                        <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">{TACTIC_ICONS[t.action_type] ?? 'task'}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium text-[var(--color-heading)]">{t.title}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--color-primary)]/10 text-[var(--color-primary)] capitalize">{t.action_type}</span>
                          {t.target_asset && <span className="text-[9px] font-bold text-[var(--color-accent)]">{t.target_asset}</span>}
                          <span className="text-[9px] text-[var(--color-text-muted)] capitalize">{t.frequency}</span>
                        </div>
                      </div>
                      <span className="text-[8px] px-1.5 py-0.5 rounded bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-bold">NEW</span>
                    </div>
                  ))}
                  <p className="text-[10px] text-[var(--color-text-muted)] italic mt-2">
                    These tactics will be auto-generated when you apply the refinement. Existing tactics from v{currentVersion.version} will be superseded.
                  </p>
                </div>
              )}

              {/* ── Rationale Tab ── */}
              {activeTab === 'rationale' && preview && (
                <div className="space-y-4">
                  <div className="rounded-lg bg-[var(--color-primary)]/5 border border-[var(--color-primary)]/15 p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">lightbulb</span>
                      <p className="text-xs font-bold text-[var(--color-primary)] uppercase tracking-wider">
                        {preview.source === 'llm' ? 'AI Rationale' : 'Simulated Rationale'}
                      </p>
                    </div>
                    <p className="text-sm text-[var(--color-text)] leading-relaxed">{preview.preview.rationale}</p>
                  </div>
                  {/* Detailed rationale from LLM */}
                  {preview.preview.rationale_detailed && (
                    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-4">
                      <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Detailed Analysis</p>
                      <p className="text-xs text-[var(--color-text)] leading-relaxed">{preview.preview.rationale_detailed}</p>
                    </div>
                  )}
                  {/* Risk assessment from LLM */}
                  {preview.preview.risk_assessment && (
                    <div className="rounded-lg border border-[var(--color-warning)]/20 bg-[var(--color-warning)]/5 p-4">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="material-symbols-outlined text-sm text-[var(--color-warning)]">shield</span>
                        <p className="text-[10px] font-bold text-[var(--color-warning)] uppercase tracking-wider">Risk Assessment</p>
                      </div>
                      <p className="text-xs text-[var(--color-text)] leading-relaxed">{preview.preview.risk_assessment}</p>
                    </div>
                  )}
                  <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-4">
                    <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Your Instruction</p>
                    <p className="text-xs text-[var(--color-text)]">"{instruction}"</p>
                  </div>
                </div>
              )}

              {/* ── Version comparison (when clicking history) ── */}
              {!preview && compareVersionIdx !== null && versions[compareVersionIdx] && (() => {
                const v = versions[compareVersionIdx];
                const vAlloc = normalizeAlloc(v.assetAllocation);
                const { metrics: vMetrics } = computeMetricsWithDerivations(vAlloc, v.riskParameters as Record<string, unknown>);
                return (
                  <div className="space-y-4">
                    <div className="grid grid-cols-5 gap-2">
                      {Object.entries(METRIC_CONFIG).map(([key, cfg]) => {
                        const val = vMetrics[key as keyof StrategyMetrics];
                        return (
                          <div key={key} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-3 text-center">
                            <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)]">{cfg.icon}</span>
                            <p className="text-[9px] text-[var(--color-text-muted)] mt-0.5">{cfg.label}</p>
                            <p className="text-sm font-bold text-[var(--color-heading)] mt-1">{cfg.format(val)}{cfg.unit}</p>
                          </div>
                        );
                      })}
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Methodology</p>
                      <p className="text-xs text-[var(--color-text)] leading-relaxed">{v.methodology}</p>
                    </div>
                    {v.rationale && (
                      <div className="rounded-lg bg-[var(--color-primary)]/5 border border-[var(--color-primary)]/15 p-3">
                        <p className="text-[10px] font-bold text-[var(--color-primary)] mb-1">Rationale</p>
                        <p className="text-xs text-[var(--color-text)]">{v.rationale}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Allocation</p>
                      <div className="space-y-1.5">
                        {Object.entries(vAlloc).map(([k, w], i) => (
                          <div key={k} className="flex items-center gap-2 text-xs">
                            <span className="w-2 h-2 rounded-full" style={{ background: ALLOC_COLORS[i % ALLOC_COLORS.length] }} />
                            <span className="flex-1 text-[var(--color-text-muted)]">{k}</span>
                            <span className="font-medium text-[var(--color-heading)]">{w}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Action footer */}
            {preview && (
              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 flex items-center gap-3">
                <button
                  onClick={handleApply}
                  disabled={applying}
                  className="flex items-center gap-2 rounded-lg bg-[var(--color-accent)] px-5 py-2.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-colors btn-press"
                >
                  {applying ? <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span> : <span className="material-symbols-outlined text-sm">check_circle</span>}
                  {applying ? 'Applying...' : 'Apply Changes'}
                </button>
                <button
                  onClick={() => { setPreview(null); setPredictedTactics([]); }}
                  disabled={applying}
                  className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] px-4 py-2.5 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                  Cancel
                </button>
                <button
                  onClick={() => { setPreview(null); setPredictedTactics([]); }}
                  disabled={applying}
                  className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] px-4 py-2.5 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)] transition-colors btn-press ml-auto"
                >
                  <span className="material-symbols-outlined text-sm">refresh</span>
                  Refine Again
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
