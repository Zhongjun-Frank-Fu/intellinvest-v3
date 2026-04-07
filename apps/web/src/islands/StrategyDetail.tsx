import { useState, useEffect } from 'react';
import { withErrorBoundary } from './ErrorBoundary';
import { api, ApiError } from '../lib/api-client';
import type { StrategyMetrics, VersionComparison, RefinePreviewData } from '../lib/api-client';
import StrategyPortfolioLink from './StrategyPortfolioLink';
import {
  STRATEGY_STATUS_CONFIG,
  TACTIC_ACTION_ICONS as TACTIC_ICON,
  TACTIC_ACTION_COLORS as TACTIC_COLOR,
} from '../lib/status-config';

// ─── Types ───────────────────────────────────────────────

interface StrategyData {
  id: string;
  goalId: string;
  name: string;
  currentVersion: number;
  status: 'draft' | 'active' | 'paused' | 'archived';
  createdAt: string;
  updatedAt: string;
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
}

/** Human-readable strategy type labels */
const STRATEGY_TYPE_LABELS: Record<string, string> = {
  sma_crossover: 'SMA Crossover',
  macd: 'MACD',
  rsi: 'RSI',
  bollinger: 'Bollinger',
  momentum: 'Momentum',
  mean_reversion: 'Mean Reversion',
  dual_thrust: 'Dual Thrust',
  turtle: 'Turtle',
};

interface TacticData {
  id: string;
  title: string;
  description: string;
  actionType: string;
  targetAsset?: string | null;
  frequency: string;
  status: string;
  aiRunId?: string | null;
}

interface StrategyDetailProps {
  strategyId: string;
  demo?: boolean;
}

// ─── Normalization ───────────────────────────────────────

function normalizeStrategy(raw: Record<string, unknown>): StrategyData {
  return {
    id: String(raw.id ?? ''),
    goalId: String(raw.goalId ?? raw.goal_id ?? ''),
    name: String(raw.name ?? ''),
    currentVersion: (typeof raw.currentVersion === 'number' ? raw.currentVersion : typeof raw.current_version === 'number' ? raw.current_version : 1),
    status: (raw.status as StrategyData['status']) ?? 'draft',
    createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? ''),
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
    backtestConfig: (raw.backtestConfig ?? raw.backtest_config) as VersionData['backtestConfig'] ?? null,
    createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
  };
}

function normalizeTactic(raw: Record<string, unknown>): TacticData {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    description: String(raw.description ?? ''),
    actionType: String(raw.actionType ?? raw.action_type ?? ''),
    targetAsset: (raw.targetAsset ?? raw.target_asset) as string | null ?? null,
    frequency: String(raw.frequency ?? ''),
    status: String(raw.status ?? 'active'),
    aiRunId: (raw.aiRunId ?? raw.ai_run_id) as string | null ?? null,
  };
}

function toast(msg: string, type: 'success' | 'error' | 'info' = 'success') {
  (window as any).showToast?.(msg, type);
}

// ─── Constants ───────────────────────────────────────────

const STATUS_CONFIG = STRATEGY_STATUS_CONFIG;

// TACTIC_ICON and TACTIC_COLOR imported from status-config.ts

const ALLOCATION_COLORS = [
  'var(--color-primary)', 'var(--color-accent)', 'var(--color-warning)',
  'var(--color-danger)', 'var(--color-secondary)',
];

// ─── Demo Data ───────────────────────────────────────────

const DEMO_STRATEGIES: Record<string, StrategyData> = {
  'strat-001': { id: 'strat-001', goalId: 'goal-001', name: 'Growth & Dividend Blend', currentVersion: 2, status: 'active', createdAt: '2026-02-01T09:00:00Z', updatedAt: '2026-03-10T15:00:00Z' },
  'strat-002': { id: 'strat-002', goalId: 'goal-001', name: 'Tech Innovation Focus', currentVersion: 1, status: 'draft', createdAt: '2026-03-05T14:00:00Z', updatedAt: '2026-03-05T14:00:00Z' },
  'strat-003': { id: 'strat-003', goalId: 'goal-002', name: 'Conservative Income', currentVersion: 1, status: 'active', createdAt: '2026-02-10T11:00:00Z', updatedAt: '2026-03-08T09:00:00Z' },
  'strat-004': { id: 'strat-004', goalId: 'goal-001', name: 'Global Macro Allocation', currentVersion: 1, status: 'paused', createdAt: '2026-01-25T16:00:00Z', updatedAt: '2026-03-01T10:00:00Z' },
};

const DEMO_GOALS: Record<string, string> = {
  'goal-001': 'Retirement Fund',
  'goal-002': 'Emergency Fund',
};

const DEMO_VERSION: VersionData = {
  id: 'ver-001', version: 2,
  methodology: 'Blended growth and dividend approach combining large-cap growth equities with established dividend-paying stocks. Target allocation favors US equities with diversification through international exposure and alternative assets. Monthly rebalancing to target weights with ±3% drift tolerance.',
  assetAllocation: { 'US Equities': 45, 'Bonds': 25, 'International': 20, 'Crypto': 10 },
  riskParameters: { risk_level: 'moderate', stop_loss: '-8%', rebalance_frequency: 'monthly' },
  constraints: { max_single_position: '10%', min_diversification: '4 asset classes' },
  rationale: 'Balanced risk-return profile suitable for long-term retirement planning.',
  changeReason: null,
  createdAt: '2026-03-10T15:00:00Z',
};

const DEMO_TACTICS: TacticData[] = [
  { id: 'tac-001', title: 'Monthly DCA into VTI', description: 'Buy $2,000 of VTI on the 1st of each month. This provides broad US equity exposure at a low cost basis through dollar-cost averaging.', actionType: 'buy', targetAsset: 'VTI', frequency: 'monthly', status: 'active', aiRunId: 'ai-001' },
  { id: 'tac-002', title: 'Track bond yield curve', description: 'Monitor 10Y Treasury yield for rebalance triggers. If yield exceeds 4.5% or drops below 3.5%, reassess bond allocation.', actionType: 'monitor', targetAsset: null, frequency: 'weekly', status: 'active', aiRunId: 'ai-001' },
  { id: 'tac-003', title: 'Quarterly portfolio rebalance', description: 'Rebalance to target allocation weights every quarter. Sell over-weighted positions and buy under-weighted ones.', actionType: 'rebalance', targetAsset: null, frequency: 'quarterly', status: 'active', aiRunId: 'ai-001' },
];

// ─── Helpers ─────────────────────────────────────────────

function resolveId(prop: string): string {
  if (prop) return prop;
  if (typeof window !== 'undefined') {
    return new URLSearchParams(window.location.search).get('id') ?? '';
  }
  return '';
}

// ─── Main Component ─────────────────────────────────────

function StrategyDetailInner({ strategyId: idProp, demo = false }: StrategyDetailProps) {
  const [id] = useState(() => resolveId(idProp));

  const [strategy, setStrategy] = useState<StrategyData | null>(null);
  const [version, setVersion] = useState<VersionData | null>(null);
  const [versionHistory, setVersionHistory] = useState<VersionData[]>([]);
  const [tactics, setTactics] = useState<TacticData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Action states
  const [activating, setActivating] = useState(false);
  const [generatingTactics, setGeneratingTactics] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [fitnessResult, setFitnessResult] = useState<Record<string, unknown> | null>(null);

  // Strategy-level refine state
  const [showRefinePanel, setShowRefinePanel] = useState(false);
  const [refineStrategyInput, setRefineStrategyInput] = useState('');
  const [refiningStrategy, setRefiningStrategy] = useState(false);
  const [refinePreview, setRefinePreview] = useState<RefinePreviewData | null>(null);
  const [applyingRefine, setApplyingRefine] = useState(false);

  // Backtest state
  const [backtesting, setBacktesting] = useState(false);
  const [backtestResult, setBacktestResult] = useState<Record<string, unknown> | null>(null);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [btConfigOpen, setBtConfigOpen] = useState(false);
  const [btStrategy, setBtStrategy] = useState('');
  const [btStartDate, setBtStartDate] = useState('');
  const [btEndDate, setBtEndDate] = useState('');
  const [btCapital, setBtCapital] = useState(10000);

  // AI text generation state
  const [showTextGen, setShowTextGen] = useState(false);
  const [textGenMetric, setTextGenMetric] = useState<'return' | 'sharpe' | 'max_drawdown'>('return');
  const [textGenResults, setTextGenResults] = useState<string[] | null>(null);
  const [generatingText, setGeneratingText] = useState(false);

  // Tactic interaction states
  const [expandedTacticId, setExpandedTacticId] = useState<string | null>(null);
  const [busyTacticIds, setBusyTacticIds] = useState<Set<string>>(new Set());
  const [refiningTacticId, setRefiningTacticId] = useState<string | null>(null);
  const [refineInput, setRefineInput] = useState('');

  const [isDemo, setIsDemo] = useState(demo);

  useEffect(() => {
    if (demo) {
      loadDemoData();
      return;
    }
    if (!id) {
      setLoading(false);
      setError('No strategy ID found. Please navigate from the Strategies page.');
      return;
    }
    fetchStrategy(id);
  }, [id, demo]);

  function loadDemoData() {
    const s = DEMO_STRATEGIES[id] ?? Object.values(DEMO_STRATEGIES)[0]!;
    setStrategy(s);
    setVersion(DEMO_VERSION);
    setTactics(DEMO_TACTICS);
    setLoading(false);
    setIsDemo(true);
    updateBreadcrumb(s.name);
  }

  async function fetchStrategy(stratId: string) {
    setLoading(true);
    setError(null);
    try {
      const [stratResult, tacticsResult] = await Promise.all([
        api.strategies.get(stratId),
        api.strategies.tactics(stratId),
      ]);

      const s = normalizeStrategy(stratResult.strategy as unknown as Record<string, unknown>);
      const allVersions = (stratResult.versions as unknown as Record<string, unknown>[]).map(normalizeVersion);
      const latestVersion = allVersions.length > 0 ? allVersions[allVersions.length - 1] : null;
      const tacs = (tacticsResult.tactics as unknown as Record<string, unknown>[]).map(normalizeTactic);

      setStrategy(s);
      setVersion(latestVersion);
      setVersionHistory(allVersions);
      setTactics(tacs);
      updateBreadcrumb(s.name);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) {
        // Fallback to demo data if not authenticated or strategy not found by mock ID
        if (DEMO_STRATEGIES[id]) {
          loadDemoData();
          return;
        }
        setError(err.status === 401 ? 'Please log in to view strategy details.' : 'Strategy not found. It may have been deleted.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to load strategy.');
      }
    } finally {
      setLoading(false);
    }
  }

  function updateBreadcrumb(title: string) {
    const el = document.getElementById('strategy-breadcrumb-title');
    if (el) el.textContent = title;
    document.title = `${title} — IntelliInvest`;
  }

  // ─── Actions ────────────────────────────────────────────

  async function handleActivate() {
    if (!strategy) return;
    setActivating(true);
    if (isDemo) {
      setStrategy(s => s ? { ...s, status: 'active' } : s);
      toast('Strategy activated!');
      setActivating(false);
      return;
    }
    try {
      await api.strategies.activate(id);
      toast('Strategy activated!');
      await fetchStrategy(id);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to activate', 'error');
    } finally {
      setActivating(false);
    }
  }

  async function handlePause() {
    if (!strategy) return;
    if (isDemo) {
      setStrategy(s => s ? { ...s, status: 'paused' } : s);
      toast('Strategy paused');
      return;
    }
    try {
      await api.strategies.pause(id);
      toast('Strategy paused');
      await fetchStrategy(id);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to pause', 'error');
    }
  }

  async function handleGenerateTactics() {
    if (!strategy) return;
    setGeneratingTactics(true);
    if (isDemo) {
      await new Promise(r => setTimeout(r, 2000));
      // Simulate AI-generated tactics in demo mode
      const newTactics: TacticData[] = [
        { id: `tac-${Date.now()}-1`, title: 'Monthly DCA into US Equities', description: 'Invest $2,500 monthly into broad US equity index for consistent long-term exposure.', actionType: 'buy', targetAsset: 'VTI', frequency: 'monthly', status: 'active', aiRunId: `demo-${Date.now()}` },
        { id: `tac-${Date.now()}-2`, title: 'Quarterly Bond Rebalance', description: 'Rebalance bond allocation to maintain 25% target weight each quarter.', actionType: 'rebalance', targetAsset: 'BND', frequency: 'quarterly', status: 'active', aiRunId: `demo-${Date.now()}` },
        { id: `tac-${Date.now()}-3`, title: 'Monitor Sector Rotation', description: 'Track sector performance weekly and flag rotation opportunities based on relative strength.', actionType: 'monitor', targetAsset: null, frequency: 'weekly', status: 'active', aiRunId: `demo-${Date.now()}` },
        { id: `tac-${Date.now()}-4`, title: 'Research International Exposure', description: 'Evaluate emerging market ETFs for potential allocation increase when valuations are favorable.', actionType: 'research', targetAsset: 'VWO', frequency: 'quarterly', status: 'active', aiRunId: `demo-${Date.now()}` },
      ];
      setTactics(newTactics);
      toast(`Generated ${newTactics.length} tactics with tasks!`);
      setGeneratingTactics(false);
      return;
    }
    try {
      // Try v2 pipeline first (Context → Decompose → Validate → Score)
      try {
        const v2 = await api.tasks.generateV2({ strategy_id: id, trigger: 'manual_recompute', enable_llm: true });
        toast(`V2: Generated ${v2.total_tasks_created} tasks (${v2.runs.length} runs)`);
      } catch {
        // Fallback to v1 (tactics + tasks chain)
        const result = await api.strategies.generateTasks(id);
        toast(`Generated ${result.tasks_generated} tasks!`);
      }
      await fetchStrategy(id);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to generate tactics', 'error');
    } finally {
      setGeneratingTactics(false);
    }
  }

  // ─── Tactic action handlers ──────────────────────────────
  const TACTIC_STATUS_TOGGLE: Record<string, string> = { active: 'paused', paused: 'active' };
  const TACTIC_TERMINAL = new Set(['completed', 'cancelled']);

  function markTacticBusy(tacticId: string, busy: boolean) {
    setBusyTacticIds(prev => {
      const next = new Set(prev);
      busy ? next.add(tacticId) : next.delete(tacticId);
      return next;
    });
  }

  async function handleToggleTacticStatus(tactic: TacticData) {
    const next = TACTIC_STATUS_TOGGLE[tactic.status];
    if (!next || isDemo) return;
    markTacticBusy(tactic.id, true);
    try {
      const result = await api.strategies.updateTactic(id, tactic.id, { status: next });
      setTactics(prev => prev.map(t => t.id === tactic.id ? normalizeTactic(result.tactic as unknown as Record<string, unknown>) : t));
      toast(next === 'paused' ? 'Tactic paused' : 'Tactic resumed');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to update tactic', 'error');
    } finally {
      markTacticBusy(tactic.id, false);
    }
  }

  async function handleCompleteTactic(tactic: TacticData) {
    if (isDemo) return;
    markTacticBusy(tactic.id, true);
    try {
      const result = await api.strategies.updateTactic(id, tactic.id, { status: 'completed' });
      setTactics(prev => prev.map(t => t.id === tactic.id ? normalizeTactic(result.tactic as unknown as Record<string, unknown>) : t));
      toast('Tactic marked complete');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to complete tactic', 'error');
    } finally {
      markTacticBusy(tactic.id, false);
    }
  }

  async function handleRegenerateTacticTasks(tactic: TacticData) {
    if (isDemo) return;
    markTacticBusy(tactic.id, true);
    try {
      const result = await api.strategies.regenerateTacticTasks(id, tactic.id);
      toast(`${result.tasks_generated} tasks regenerated`);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to regenerate tasks', 'error');
    } finally {
      markTacticBusy(tactic.id, false);
    }
  }

  async function handleRefineTactic(tactic: TacticData) {
    if (isDemo || !refineInput.trim()) return;
    markTacticBusy(tactic.id, true);
    try {
      const result = await api.strategies.refineTactic(id, tactic.id, refineInput.trim());
      setTactics(prev => prev.map(t => t.id === tactic.id ? normalizeTactic(result.tactic as unknown as Record<string, unknown>) : t));
      setRefiningTacticId(null);
      setRefineInput('');
      toast(result.rationale ? `Refined: ${result.rationale.slice(0, 60)}...` : 'Tactic refined');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to refine tactic', 'error');
    } finally {
      markTacticBusy(tactic.id, false);
    }
  }

  async function handleDeleteTactic(tactic: TacticData) {
    if (isDemo) return;
    markTacticBusy(tactic.id, true);
    try {
      await api.strategies.deleteTactic(id, tactic.id);
      setTactics(prev => prev.filter(t => t.id !== tactic.id));
      setExpandedTacticId(null);
      toast('Tactic deleted');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to delete tactic', 'error');
      markTacticBusy(tactic.id, false);
    }
  }

  async function handleEvaluateFitness() {
    if (!strategy) return;
    setEvaluating(true);
    if (isDemo) {
      await new Promise(r => setTimeout(r, 1500));
      setFitnessResult({
        fitness_score: 78,
        grade: 'B',
        summary: 'This strategy is a good fit for your retirement goal. Timeline alignment is strong, but risk level could be more conservative as you approach the target date.',
        criteria: [
          { name: 'timeline_alignment', score: 85, weight: 0.25, detail: 'Investment horizon matches goal timeline well' },
          { name: 'risk_appropriateness', score: 70, weight: 0.25, detail: 'Moderate risk is acceptable but consider reducing exposure closer to target' },
          { name: 'asset_allocation_fit', score: 82, weight: 0.20, detail: 'Diversified allocation suits long-term growth objective' },
          { name: 'amount_feasibility', score: 75, weight: 0.15, detail: 'Monthly contributions may need to increase by ~15% to meet target' },
          { name: 'constraint_compatibility', score: 78, weight: 0.15, detail: 'No conflicting constraints detected' },
        ],
        strengths: ['Well-diversified across asset classes', 'Regular rebalancing schedule', 'Low-cost index fund focus'],
        gaps: [
          { issue: 'No inflation hedge allocation', severity: 'medium', fix: 'Consider adding 5-10% TIPS or commodities' },
          { issue: 'Crypto allocation may be too aggressive for retirement', severity: 'low', fix: 'Cap crypto at 5% as goal date approaches' },
        ],
        recommendation: 'refine',
      });
      toast('Fitness evaluation complete!');
      setEvaluating(false);
      return;
    }
    try {
      const result = await api.strategies.evaluate(id);
      setFitnessResult(result as Record<string, unknown>);
      toast('Fitness evaluation complete!');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Evaluation failed', 'error');
    } finally {
      setEvaluating(false);
    }
  }

  async function handleBacktest() {
    if (!strategy) return;
    setBacktesting(true);
    setBacktestError(null);
    if (isDemo) {
      await new Promise(r => setTimeout(r, 2000));
      setBacktestResult({
        config: { symbol: 'SPY', strategy: 'SMA Crossover', period: '2025-04-05 to 2026-04-05', initial_capital: 10000, bars_processed: 252 },
        metrics: { totalReturn: 12.4, annualizedReturn: 12.4, maxDrawdown: -8.2, sharpeRatio: 1.15, sortinoRatio: 1.62, winRate: 58.3, totalTrades: 24, profitFactor: 1.85, expectancy: 51.7, volatility: 14.2 },
        equity_curve: Array.from({ length: 50 }, (_, i) => ({ date: `2025-${String(Math.floor(i / 4) + 4).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, equity: 10000 + i * 25 + Math.sin(i * 0.5) * 200 })),
        trades: [],
        monte_carlo: { simulations: 1000, equity_p5: 9200, equity_p50: 11200, equity_p95: 13800, max_drawdown_p95: -15.4, probability_of_ruin: 0.02 },
      });
      toast('Backtest complete!');
      setBacktesting(false);
      return;
    }
    try {
      const opts: Record<string, unknown> = {};
      if (btStrategy) opts.strategy_id = btStrategy;
      if (btStartDate) opts.start_date = btStartDate;
      if (btEndDate) opts.end_date = btEndDate;
      if (btCapital && btCapital !== 10000) opts.initial_capital = btCapital;
      const result = await api.strategies.backtest(id, opts as Parameters<typeof api.strategies.backtest>[1]);
      setBacktestResult(result as Record<string, unknown>);
      toast('Backtest complete!');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Backtest failed';
      setBacktestError(msg);
      toast(msg, 'error');
    } finally {
      setBacktesting(false);
    }
  }

  // ─── Demo Refine Data Generator ────────────────────────
  function buildDemoRefinePreview(input: string): RefinePreviewData {
    const key = input.toLowerCase();
    const currentAlloc = version?.assetAllocation ?? {};
    const currentRisk = (version?.riskParameters ?? {}) as Record<string, unknown>;
    const currentMethodology = version?.methodology ?? '';

    // Build proposed state based on keywords
    let newAlloc: Record<string, unknown> = {};
    let newRisk: Record<string, unknown> = { ...currentRisk };
    let newMethodology = currentMethodology;
    let rationale = '';

    if (key.includes('lower risk') || key.includes('conservative') || key.includes('reduce risk')) {
      newAlloc = { 'US Equities': 30, 'Bonds': 40, 'International': 15, 'Cash': 10, 'Real Estate': 5 };
      newRisk = { ...newRisk, risk_level: 'conservative', stop_loss: '-5%' };
      newMethodology = 'Conservative income-focused approach emphasizing capital preservation through higher bond allocation and reduced equity exposure. Includes cash reserves and real estate for stability.';
      rationale = 'Shifted to conservative profile: increased bonds from 25% to 40%, reduced equities from 45% to 30%, added 10% cash buffer and 5% real estate for stability.';
    } else if (key.includes('esg') || key.includes('sustainable') || key.includes('green')) {
      newAlloc = { 'ESG US Equities': 40, 'Green Bonds': 25, 'Sustainable Intl': 20, 'Clean Energy': 10, 'Impact Fund': 5 };
      newRisk = { ...newRisk, rebalance_frequency: 'quarterly' };
      newMethodology = 'ESG-aligned investment approach focusing on sustainable and socially responsible assets.';
      rationale = 'Converted all holdings to ESG equivalents.';
    } else if (key.includes('diversif') || key.includes('spread')) {
      newAlloc = { 'US Equities': 25, 'Intl Developed': 15, 'Emerging Markets': 10, 'Bonds': 20, 'Real Estate': 10, 'Commodities': 10, 'Crypto': 5, 'Cash': 5 };
      newRisk = { ...newRisk, rebalance_frequency: 'monthly' };
      newMethodology = 'Maximally diversified multi-asset approach across 8 asset classes.';
      rationale = 'Expanded from 4 to 8 asset classes.';
    } else if (key.includes('dividend') || key.includes('income')) {
      newAlloc = { 'Dividend Equities': 40, 'REITs': 15, 'High-Yield Bonds': 20, 'Preferred Stock': 15, 'Dividend Intl': 10 };
      newRisk = { ...newRisk, risk_level: 'moderate' };
      newMethodology = 'Income-focused strategy targeting 4-5% annual yield.';
      rationale = 'Restructured for income generation. Target yield: 4-5%.';
    } else if (key.includes('aggressive') || key.includes('growth') || key.includes('high return')) {
      newAlloc = { 'Growth Equities': 50, 'Tech Sector': 20, 'Emerging Markets': 15, 'Crypto': 10, 'Commodities': 5 };
      newRisk = { ...newRisk, risk_level: 'aggressive', stop_loss: '-12%' };
      newMethodology = 'Aggressive growth strategy with high equity concentration.';
      rationale = 'Shifted to aggressive growth profile.';
    } else {
      newAlloc = { ...currentAlloc };
      Object.keys(newAlloc).forEach((k, i) => { (newAlloc as any)[k] = Math.max(5, ((newAlloc as any)[k] ?? 25) + (i % 2 === 0 ? 3 : -3)); });
      const total = Object.values(newAlloc as Record<string, number>).reduce((s, v) => s + (v as number), 0) as number;
      Object.keys(newAlloc).forEach(k => { (newAlloc as any)[k] = Math.round(((newAlloc as any)[k] / total) * 100); });
      newMethodology = `${currentMethodology.split('.')[0]}. Refined to incorporate: ${input}.`;
      rationale = `Applied refinement: "${input}".`;
    }

    // Compute mock metrics
    const computeSimpleMetrics = (alloc: Record<string, unknown>, risk: Record<string, unknown>): StrategyMetrics => {
      const entries = Object.entries(alloc).filter(([, v]) => typeof v === 'number') as [string, number][];
      const total = entries.reduce((s, [, w]) => s + w, 0) || 100;
      const retLookup: Record<string, number> = { equities: 10, bonds: 4, international: 8, crypto: 15, cash: 2, 'real estate': 7, reits: 7, commodities: 5, growth: 12, tech: 13, emerging: 10, dividend: 7, esg: 9, clean: 11 };
      const volLookup: Record<string, number> = { equities: 16, bonds: 5, international: 18, crypto: 50, cash: 0.5, 'real estate': 14, reits: 18, commodities: 18, growth: 20, tech: 22, emerging: 22, dividend: 12, esg: 15, clean: 25 };
      const ddLookup: Record<string, number> = { equities: -35, bonds: -10, international: -40, crypto: -70, cash: -0.5, 'real estate': -30, reits: -35, commodities: -35, growth: -45, tech: -50, emerging: -50, dividend: -25, esg: -30, clean: -55 };

      const match = (label: string, table: Record<string, number>, fb: number) => {
        const lk = label.toLowerCase();
        for (const [k, v] of Object.entries(table)) if (lk.includes(k)) return v;
        return fb;
      };

      let ret = 0, vol = 0, dd = 0, hhi = 0;
      for (const [l, w] of entries) {
        const n = w / total;
        ret += n * match(l, retLookup, 7);
        vol += n * match(l, volLookup, 15);
        dd += n * match(l, ddLookup, -30);
        hhi += n * n;
      }
      const rl = String(risk.risk_level ?? 'moderate').toLowerCase();
      let rs = rl === 'conservative' ? 25 : rl === 'aggressive' ? 75 : 50;
      const maxW = entries.reduce((m, [, w]) => Math.max(m, w / total * 100), 0);
      if (maxW > 40) rs += (maxW - 40) * 0.5;
      return {
        expected_return: Math.round(ret * 10) / 10,
        risk_score: Math.round(Math.min(100, Math.max(0, rs))),
        diversification_score: Math.round((1 - hhi) * 100),
        max_drawdown_estimate: Math.round(dd * 10) / 10,
        sharpe_estimate: vol > 0 ? Math.round(((ret - 4.5) / vol) * 100) / 100 : 0,
      };
    };

    const newMetrics = computeSimpleMetrics(newAlloc, newRisk);
    const oldMetrics = computeSimpleMetrics(currentAlloc, currentRisk);

    // Build comparison
    const metricKeys: (keyof StrategyMetrics)[] = ['expected_return', 'risk_score', 'diversification_score', 'max_drawdown_estimate', 'sharpe_estimate'];
    const higherBetter = new Set(['expected_return', 'diversification_score', 'sharpe_estimate']);
    const lowerBetter = new Set(['risk_score']);
    const metrics_delta = {} as any;
    for (const mk of metricKeys) {
      const change = Math.round((newMetrics[mk] - oldMetrics[mk]) * 100) / 100;
      const dir = Math.abs(change) < 0.01 ? 'neutral' : higherBetter.has(mk) ? (change > 0 ? 'better' : 'worse') : lowerBetter.has(mk) ? (change < 0 ? 'better' : 'worse') : (change > 0 ? 'better' : 'worse');
      metrics_delta[mk] = { old: oldMetrics[mk], new: newMetrics[mk], change, pct_change: oldMetrics[mk] !== 0 ? Math.round((change / Math.abs(oldMetrics[mk])) * 10000) / 100 : 0, direction: dir };
    }

    const oldW = Object.entries(currentAlloc).filter(([, v]) => typeof v === 'number') as [string, number][];
    const newW = Object.entries(newAlloc).filter(([, v]) => typeof v === 'number') as [string, number][];
    const allAssets = new Set([...oldW.map(([k]) => k), ...newW.map(([k]) => k)]);
    const allocation_changes: any[] = [];
    for (const asset of allAssets) {
      const ow = oldW.find(([k]) => k === asset)?.[1] ?? 0;
      const nw = newW.find(([k]) => k === asset)?.[1] ?? 0;
      if (ow !== nw) allocation_changes.push({ asset, old_weight: ow, new_weight: nw, change: nw - ow });
    }
    allocation_changes.sort((a, b) => Math.abs(b.change) - Math.abs(a.change));

    return {
      preview: { methodology: newMethodology, asset_allocation: newAlloc, risk_parameters: newRisk, constraints: null, rationale, metrics: newMetrics },
      current: { version: version?.version ?? 1, methodology: currentMethodology, asset_allocation: currentAlloc, risk_parameters: currentRisk, metrics: oldMetrics },
      comparison: { metrics_delta, allocation_changes, methodology_changed: currentMethodology !== newMethodology, risk_params_changed: JSON.stringify(currentRisk) !== JSON.stringify(newRisk) },
    };
  }

  async function handleRefineStrategy() {
    if (!strategy || !refineStrategyInput.trim()) return;
    setRefiningStrategy(true);
    if (isDemo) {
      await new Promise(r => setTimeout(r, 1500));
      const preview = buildDemoRefinePreview(refineStrategyInput.trim());
      setRefinePreview(preview);
      setRefiningStrategy(false);
      return;
    }
    try {
      const result = await api.strategies.previewRefine(id, { instructions: refineStrategyInput.trim() });
      setRefinePreview(result);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Preview failed', 'error');
    } finally {
      setRefiningStrategy(false);
    }
  }

  async function handleApplyRefine() {
    if (!strategy || !refinePreview) return;
    setApplyingRefine(true);
    if (isDemo) {
      await new Promise(r => setTimeout(r, 1000));
      const p = refinePreview.preview;
      setVersion(v => v ? {
        ...v,
        version: v.version + 1,
        methodology: p.methodology,
        assetAllocation: p.asset_allocation as Record<string, number>,
        riskParameters: p.risk_parameters,
        constraints: (p.constraints as Record<string, unknown> | null) ?? null,
        rationale: p.rationale ?? null,
        changeReason: refineStrategyInput.trim(),
        createdAt: new Date().toISOString(),
      } : v);
      setStrategy(s => s ? { ...s, currentVersion: s.currentVersion + 1 } : s);
      // Generate matching demo tactics for new allocation
      const newTacticNames = Object.keys(p.asset_allocation).slice(0, 3);
      setTactics(newTacticNames.map((name, i) => ({
        id: `tac-${Date.now()}-${i}`,
        title: `Manage ${name} allocation`,
        description: `Maintain target ${(p.asset_allocation as any)[name]}% weight in ${name} with periodic rebalancing.`,
        actionType: i === 0 ? 'buy' : i === 1 ? 'rebalance' : 'monitor',
        targetAsset: name.split(' ')[0],
        frequency: i === 0 ? 'monthly' : 'quarterly',
        status: 'active',
        aiRunId: `demo-${Date.now()}`,
      })));
      toast('Strategy refined! New version + tactics created.');
      setRefinePreview(null);
      setShowRefinePanel(false);
      setRefineStrategyInput('');
      setApplyingRefine(false);
      return;
    }
    try {
      const p = refinePreview.preview;
      await api.strategies.applyRefine(id, {
        methodology: p.methodology,
        asset_allocation: p.asset_allocation,
        risk_parameters: p.risk_parameters,
        constraints: p.constraints ?? undefined,
        rationale: p.rationale,
        change_reason: refineStrategyInput.trim(),
        ai_run_id: refinePreview.ai_run_id,
      });
      toast('Strategy refined! New version + tactics created.');
      setRefinePreview(null);
      setShowRefinePanel(false);
      setRefineStrategyInput('');
      await fetchStrategy(id);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Apply failed', 'error');
    } finally {
      setApplyingRefine(false);
    }
  }

  function handleCancelPreview() {
    setRefinePreview(null);
  }

  async function handleTextGeneration() {
    if (!strategy) return;
    setGeneratingText(true);
    if (isDemo) {
      await new Promise(r => setTimeout(r, 1500));
      const metricTexts: Record<string, string[]> = {
        return: [
          'This strategy targets 12-15% annualized returns through a blend of growth equities and dividend-paying stocks, with quarterly rebalancing to capture market momentum.',
          'Expected annual return of 10-14% achieved via diversified index fund allocation with tactical overweighting in high-growth sectors during favorable market conditions.',
          'Conservative return estimate of 8-12% APY, prioritizing capital preservation with opportunistic allocation shifts during market corrections.',
        ],
        sharpe: [
          'Risk-adjusted performance targeting a Sharpe ratio of 1.5+ through systematic volatility management and cross-asset diversification.',
          'Optimized for Sharpe ratio above 1.3 by combining low-correlation assets and implementing dynamic stop-loss mechanisms.',
          'Targeting Sharpe ratio of 1.8+ via factor-based allocation with momentum and quality tilts, reducing drawdown risk.',
        ],
        max_drawdown: [
          'Maximum drawdown limited to -8% through strict position sizing, stop-loss triggers at -5% per position, and defensive rebalancing.',
          'Drawdown protection targeting -10% maximum via diversified allocation across 5+ asset classes with automatic de-risking during high-volatility regimes.',
          'Conservative risk budget with -6% max drawdown target, achieved through 60/40 equity-bond split with tactical hedging overlay.',
        ],
      };
      setTextGenResults(metricTexts[textGenMetric] ?? metricTexts.return);
      setGeneratingText(false);
      return;
    }
    try {
      // Use the refine endpoint with a text generation instruction
      const result = await api.strategies.refine(id, {
        instructions: `Generate 3 alternative strategy descriptions optimized for ${textGenMetric === 'return' ? 'expected returns' : textGenMetric === 'sharpe' ? 'Sharpe ratio (risk-adjusted performance)' : 'minimizing maximum drawdown'}. Return the descriptions as a JSON array of 3 strings.`,
      });
      // Parse the rationale for 3 descriptions
      const rationale = (result.version as any)?.rationale ?? '';
      try {
        const parsed = JSON.parse(rationale);
        if (Array.isArray(parsed) && parsed.length >= 3) {
          setTextGenResults(parsed.slice(0, 3).map(String));
        } else {
          setTextGenResults([rationale, '', '']);
        }
      } catch {
        setTextGenResults([rationale, '', '']);
      }
      toast('Text options generated!');
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Generation failed', 'error');
    } finally {
      setGeneratingText(false);
    }
  }

  // ─── Loading ───────────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-5 stagger-fast">
        <div className="h-8 w-24 skeleton rounded-lg" />
        <div className="h-40 skeleton rounded-xl" />
        <div className="grid grid-cols-4 gap-3 cascade">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-20 skeleton rounded-xl" />)}
        </div>
        <div className="h-48 skeleton rounded-xl" />
      </div>
    );
  }

  // ─── Error ─────────────────────────────────────────────

  if (error || !strategy) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center fade-up">
        <div className="w-16 h-16 rounded-2xl bg-[var(--color-danger)]/10 flex items-center justify-center mb-5">
          <span className="material-symbols-outlined text-3xl text-[var(--color-danger)]">
            {error?.includes('log in') ? 'lock' : error?.includes('not found') ? 'search_off' : 'error'}
          </span>
        </div>
        <h2 className="text-lg font-bold text-[var(--color-heading)] mb-2">
          {error?.includes('log in') ? 'Authentication Required' : error?.includes('not found') ? 'Strategy Not Found' : 'Something Went Wrong'}
        </h2>
        <p className="text-sm text-[var(--color-text-muted)] max-w-md mb-6">{error ?? 'Strategy not found'}</p>
        <div className="flex items-center gap-3">
          <a href="/strategies" className="px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-ripple no-underline flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">arrow_back</span>
            All Strategies
          </a>
          {!error?.includes('log in') && !error?.includes('not found') && (
            <button onClick={() => fetchStrategy(id)} className="px-4 py-2.5 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press btn-ripple flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">refresh</span>
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  // ─── Computed ──────────────────────────────────────────

  const cfg = STATUS_CONFIG[strategy.status] ?? STATUS_CONFIG.draft;
  const goalTitle = DEMO_GOALS[strategy.goalId] ?? strategy.goalId;

  // Handle both flat { "US Equities": 45 } and nested { allocations: [...] } formats from AI
  const rawAlloc = version?.assetAllocation ?? {};
  let allocEntries: [string, number][] = [];
  let allocSymbols: Record<string, string[]> = {};
  if (Array.isArray((rawAlloc as any).allocations)) {
    // New format: { allocations: [{ asset_class: "US Equities", target_pct: 60, symbols: ["VTI"] }] }
    const allocs = (rawAlloc as any).allocations as Array<Record<string, unknown>>;
    allocEntries = allocs.map(a => [
      String(a.asset_class ?? a.category ?? 'Unknown'),
      Number(a.target_pct ?? a.weight ?? 0),
    ] as [string, number]);
    // Extract symbols per allocation
    for (const a of allocs) {
      const name = String(a.asset_class ?? a.category ?? '');
      const syms = Array.isArray(a.symbols) ? a.symbols.map(String) : [];
      if (name && syms.length > 0) allocSymbols[name] = syms;
    }
  } else {
    // Legacy flat format: { "US Equities": 45, "Bonds": 25 }
    allocEntries = Object.entries(rawAlloc).filter(([k, v]) => typeof v === 'number' && k !== 'allocations') as [string, number][];
  }
  const allocTotal = allocEntries.reduce((sum, [, v]) => sum + v, 0) || 100;

  const riskLevel = version?.riskParameters?.risk_level as string | undefined;
  const rebalanceFreq = version?.riskParameters?.rebalance_frequency as string | undefined;
  const stopLoss = version?.riskParameters?.stop_loss as string | undefined;

  // Dynamic performance metrics computed from allocation data
  const computedReturn = allocEntries.length > 0
    ? allocEntries.reduce((sum, [label, pct]) => {
        // Rough expected return by asset class
        const returns: Record<string, number> = { 'US Equities': 10, 'International': 8, 'Bonds': 4, 'Crypto': 15, 'Real Estate': 7, 'Commodities': 5, 'Cash': 2 };
        const match = Object.entries(returns).find(([k]) => label.toLowerCase().includes(k.toLowerCase()));
        return sum + (pct / 100) * (match?.[1] ?? 7);
      }, 0)
    : null;
  const computedSharpe = computedReturn != null ? (computedReturn - 2) / (computedReturn * 0.6 || 1) : null;
  const computedDrawdown = riskLevel === 'conservative' ? -5 : riskLevel === 'aggressive' ? -15 : -8.5;

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Main View
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  return (
    <div className="fade-up">
      <div className="flex flex-col lg:flex-row gap-6 max-w-7xl">
        {/* ═══ Main Column ═══ */}
        <div className="flex-1 flex flex-col gap-5">

          {/* Top bar */}
          <div className="flex items-center justify-between">
            <a href="/strategies" className="flex items-center gap-1.5 text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors no-underline btn-press">
              <span className="material-symbols-outlined text-lg">arrow_back</span>
              All Strategies
            </a>
            <div className="flex items-center gap-2">
              <button
                onClick={() => window.location.href = `/strategies/refine?id=${id}`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 transition-colors btn-press btn-ripple btn-icon-hover"
              >
                <span className="material-symbols-outlined text-sm">auto_awesome</span>
                Ask AI
              </button>
            </div>
          </div>

          {/* ═══ Strategy Header ═══ */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 hover-glow-border">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2.5 flex-wrap mb-1.5">
                  <h1 className="text-xl font-bold text-[var(--color-heading)]">{strategy.name}</h1>
                  <span className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase" style={{ color: cfg.color, background: `${cfg.color}15` }}>
                    {cfg.label}
                  </span>
                  <span className="text-xs text-[var(--color-text-muted)] bg-[var(--color-surface-inset)] px-2 py-0.5 rounded">
                    v{strategy.currentVersion}
                  </span>
                  {version?.backtestConfig?.strategy_type ? (
                    <span className="text-[9px] px-2 py-0.5 rounded-full font-bold bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
                      {STRATEGY_TYPE_LABELS[version.backtestConfig.strategy_type] ?? version.backtestConfig.strategy_type}
                    </span>
                  ) : version?.backtestConfig && (
                    <span className="text-[9px] px-2 py-0.5 rounded-full font-bold bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]">
                      Backtest Config
                    </span>
                  )}
                  {version?.backtestConfig?.primary_ticker && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-bold bg-[var(--color-surface-inset)] text-[var(--color-heading)]">
                      {version.backtestConfig.primary_ticker}
                    </span>
                  )}
                  {!version?.backtestConfig?.primary_ticker && (version?.backtestConfig as any)?.benchmark && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-bold bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]">
                      vs {(version.backtestConfig as any).benchmark}
                    </span>
                  )}
                </div>
                {version?.methodology && (
                  <p className="text-sm text-[var(--color-text-muted)] leading-relaxed line-clamp-3">{version.methodology}</p>
                )}
              </div>
            </div>

            {/* Metadata row */}
            <div className="flex items-center gap-3 mt-3 flex-wrap text-[10px] text-[var(--color-text-muted)]">
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-xs">flag</span>
                {goalTitle}
              </span>
              {riskLevel && (
                <span className="font-medium text-[var(--color-warning)] capitalize">{riskLevel} Risk</span>
              )}
              {rebalanceFreq && (
                <span className="capitalize">{rebalanceFreq} Rebalance</span>
              )}
              {stopLoss && (
                <span className="font-medium text-[var(--color-danger)]">Stop Loss {stopLoss}</span>
              )}
              <span>Updated {new Date(strategy.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2 mt-4 pt-3 border-t border-[var(--color-border)]">
              {strategy.status === 'draft' && (
                <button
                  onClick={handleActivate}
                  disabled={activating}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-accent)] text-white text-xs font-medium hover:opacity-90 transition-colors btn-press btn-ripple btn-glow-accent disabled:opacity-50"
                >
                  {activating && <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>}
                  <span className="material-symbols-outlined text-sm">play_arrow</span>
                  Activate
                </button>
              )}
              {strategy.status === 'active' && (
                <button
                  onClick={handlePause}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-warning)] text-xs font-medium text-[var(--color-warning)] hover:bg-[var(--color-warning)]/10 transition-colors btn-press btn-ripple"
                >
                  <span className="material-symbols-outlined text-sm">pause</span>
                  Pause
                </button>
              )}
              {strategy.status === 'paused' && (
                <button
                  onClick={handleActivate}
                  disabled={activating}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-accent)] text-white text-xs font-medium hover:opacity-90 transition-colors btn-press btn-ripple btn-glow-accent disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-sm">play_arrow</span>
                  Resume
                </button>
              )}
              <a
                href={`/strategies/refine?id=${id}`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 transition-colors btn-press btn-ripple btn-icon-hover no-underline"
              >
                <span className="material-symbols-outlined text-sm">auto_awesome</span>
                Refine with AI
              </a>
              <button
                onClick={() => setShowTextGen(p => !p)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors btn-press btn-ripple btn-icon-hover ${showTextGen ? 'border-[var(--color-accent)] text-[var(--color-accent)] bg-[var(--color-accent)]/5' : 'border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)]/30'}`}
              >
                <span className="material-symbols-outlined text-sm">edit_note</span>
                AI Text
              </button>
              <button
                onClick={handleEvaluateFitness}
                disabled={evaluating}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-warning)] hover:border-[var(--color-warning)]/30 transition-colors btn-press btn-ripple disabled:opacity-50"
              >
                {evaluating
                  ? <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
                  : <span className="material-symbols-outlined text-sm">fitness_center</span>}
                {evaluating ? 'Evaluating...' : 'Evaluate Fitness'}
              </button>
            </div>

            {/* ═══ Inline Refine Panel ═══ */}
            {showRefinePanel && !refinePreview && (
              <div className="mt-4 pt-4 border-t border-[var(--color-border)] section-enter">
                <div className="flex items-center gap-2 mb-3">
                  <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">auto_awesome</span>
                  <h4 className="text-xs font-semibold text-[var(--color-heading)]">Refine Strategy</h4>
                </div>
                <p className="text-[11px] text-[var(--color-text-muted)] mb-3">
                  Describe how you'd like to adjust. AI will generate a preview before applying.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={refineStrategyInput}
                    onChange={(e) => setRefineStrategyInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && refineStrategyInput.trim()) handleRefineStrategy(); }}
                    placeholder="e.g. Increase bond allocation for lower risk, add ESG constraints..."
                    className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-2 text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none transition-colors"
                    autoFocus
                  />
                  <button
                    onClick={handleRefineStrategy}
                    disabled={refiningStrategy || !refineStrategyInput.trim()}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-colors btn-press btn-ripple"
                  >
                    {refiningStrategy ? (
                      <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
                    ) : (
                      <span className="material-symbols-outlined text-sm">visibility</span>
                    )}
                    {refiningStrategy ? 'Generating Preview...' : 'Preview'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {['Lower risk exposure', 'Add ESG constraints', 'Increase diversification', 'Focus on dividends'].map(s => (
                    <button key={s} onClick={() => setRefineStrategyInput(s)} className="text-[10px] px-2 py-1 rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 transition-colors">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ═══ Refine Preview Panel ═══ */}
            {refinePreview && (() => {
              const { preview: pv, current: cur, comparison: cmp } = refinePreview;
              const METRIC_LABELS: Record<string, { label: string; format: (v: number) => string; icon: string }> = {
                expected_return: { label: 'Expected Return', format: v => `${v > 0 ? '+' : ''}${v.toFixed(1)}%`, icon: 'trending_up' },
                risk_score: { label: 'Risk Score', format: v => `${v.toFixed(0)}/100`, icon: 'shield' },
                diversification_score: { label: 'Diversification', format: v => `${v.toFixed(0)}/100`, icon: 'donut_large' },
                max_drawdown_estimate: { label: 'Max Drawdown', format: v => `${v.toFixed(1)}%`, icon: 'trending_down' },
                sharpe_estimate: { label: 'Sharpe Ratio', format: v => v.toFixed(2), icon: 'balance' },
              };
              return (
                <div className="mt-4 pt-4 border-t border-[var(--color-border)] section-enter">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">compare_arrows</span>
                      <h4 className="text-xs font-semibold text-[var(--color-heading)]">
                        Preview: v{cur.version} → v{cur.version + 1}
                      </h4>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-warning)]/10 text-[var(--color-warning)] font-medium">
                      Not yet applied
                    </span>
                  </div>

                  {/* Metrics comparison grid */}
                  <div className="grid grid-cols-5 gap-2 mb-4">
                    {Object.entries(METRIC_LABELS).map(([key, cfg]) => {
                      const delta = cmp.metrics_delta[key as keyof typeof cmp.metrics_delta];
                      if (!delta) return null;
                      const dirColor = delta.direction === 'better' ? 'var(--color-accent)' : delta.direction === 'worse' ? 'var(--color-danger)' : 'var(--color-text-muted)';
                      return (
                        <div key={key} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-2.5 text-center">
                          <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)]">{cfg.icon}</span>
                          <p className="text-[9px] text-[var(--color-text-muted)] mt-0.5">{cfg.label}</p>
                          <p className="text-xs font-bold text-[var(--color-text-muted)] line-through mt-1">{cfg.format(delta.old)}</p>
                          <p className="text-sm font-bold" style={{ color: dirColor }}>{cfg.format(delta.new)}</p>
                          {delta.change !== 0 && (
                            <p className="text-[9px] font-medium mt-0.5" style={{ color: dirColor }}>
                              {delta.change > 0 ? '+' : ''}{delta.change.toFixed(1)}
                              <span className="material-symbols-outlined text-[9px] ml-0.5">{delta.direction === 'better' ? 'arrow_upward' : delta.direction === 'worse' ? 'arrow_downward' : 'remove'}</span>
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Allocation changes */}
                  {cmp.allocation_changes.length > 0 && (
                    <div className="mb-4">
                      <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Allocation Changes</p>
                      <div className="space-y-1.5">
                        {cmp.allocation_changes.map(ac => (
                          <div key={ac.asset} className="flex items-center gap-2 text-xs">
                            <span className="w-28 text-[var(--color-text-muted)] truncate">{ac.asset}</span>
                            <span className="w-10 text-right text-[var(--color-text-muted)]">{ac.old_weight}%</span>
                            <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)]">arrow_forward</span>
                            <span className="w-10 font-medium text-[var(--color-heading)]">{ac.new_weight}%</span>
                            <span className="text-[10px] font-medium" style={{ color: ac.change > 0 ? 'var(--color-accent)' : ac.change < 0 ? 'var(--color-danger)' : 'var(--color-text-muted)' }}>
                              {ac.change > 0 ? '+' : ''}{ac.change}%
                            </span>
                            <div className="flex-1 h-1 rounded-full bg-[var(--color-border)] overflow-hidden">
                              <div className="h-full rounded-full" style={{
                                width: `${ac.new_weight}%`,
                                background: ac.change > 0 ? 'var(--color-accent)' : ac.change < 0 ? 'var(--color-danger)' : 'var(--color-primary)',
                              }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Methodology preview */}
                  {cmp.methodology_changed && (
                    <div className="mb-4">
                      <p className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">Methodology</p>
                      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-3">
                        <p className="text-[10px] text-[var(--color-danger)] line-through mb-2 leading-relaxed">{cur.methodology.slice(0, 120)}...</p>
                        <p className="text-xs text-[var(--color-accent)] leading-relaxed">{pv.methodology}</p>
                      </div>
                    </div>
                  )}

                  {/* Rationale */}
                  {pv.rationale && (
                    <div className="mb-4 rounded-lg bg-[var(--color-primary)]/5 border border-[var(--color-primary)]/15 p-3">
                      <p className="text-[10px] font-bold text-[var(--color-primary)] uppercase tracking-wider mb-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs">lightbulb</span>
                        AI Rationale
                      </p>
                      <p className="text-xs text-[var(--color-text)] leading-relaxed">{pv.rationale}</p>
                    </div>
                  )}

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 pt-2 border-t border-[var(--color-border)]">
                    <button
                      onClick={handleApplyRefine}
                      disabled={applyingRefine}
                      className="flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-colors btn-press btn-ripple"
                    >
                      {applyingRefine ? (
                        <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
                      ) : (
                        <span className="material-symbols-outlined text-sm">check_circle</span>
                      )}
                      {applyingRefine ? 'Applying...' : 'Apply Changes'}
                    </button>
                    <button
                      onClick={handleCancelPreview}
                      disabled={applyingRefine}
                      className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-4 py-2 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press"
                    >
                      <span className="material-symbols-outlined text-sm">close</span>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* ═══ AI Text Generation Panel ═══ */}
            {showTextGen && (
              <div className="mt-4 pt-4 border-t border-[var(--color-border)] section-enter">
                <div className="flex items-center gap-2 mb-3">
                  <span className="material-symbols-outlined text-sm text-[var(--color-accent)]">edit_note</span>
                  <h4 className="text-xs font-semibold text-[var(--color-heading)]">AI Text Generation</h4>
                </div>
                <p className="text-[11px] text-[var(--color-text-muted)] mb-3">
                  Generate strategy descriptions optimized for a specific metric. Choose your focus:
                </p>
                <div className="flex gap-2 mb-3">
                  {([
                    { key: 'return' as const, label: 'Return', icon: 'trending_up', color: 'var(--color-accent)' },
                    { key: 'sharpe' as const, label: 'Sharpe Ratio', icon: 'balance', color: 'var(--color-primary)' },
                    { key: 'max_drawdown' as const, label: 'Max Drawdown', icon: 'shield', color: 'var(--color-warning)' },
                  ]).map(m => (
                    <button
                      key={m.key}
                      onClick={() => setTextGenMetric(m.key)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-all ${textGenMetric === m.key ? 'border-current bg-current/5' : 'border-[var(--color-border)] text-[var(--color-text-muted)] hover:border-[var(--color-border-hover)]'}`}
                      style={textGenMetric === m.key ? { color: m.color } : {}}
                    >
                      <span className="material-symbols-outlined text-sm">{m.icon}</span>
                      {m.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={handleTextGeneration}
                  disabled={generatingText}
                  className="flex items-center gap-1.5 rounded-lg bg-[var(--color-accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-colors btn-press btn-ripple"
                >
                  {generatingText ? (
                    <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
                  ) : (
                    <span className="material-symbols-outlined text-sm">auto_awesome</span>
                  )}
                  {generatingText ? 'Generating...' : 'Generate 3 Options'}
                </button>

                {/* Results */}
                {textGenResults && (
                  <div className="mt-3 space-y-2 stagger-fast">
                    {textGenResults.filter(Boolean).map((text, i) => (
                      <div key={i} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-3 group hover:border-[var(--color-accent)]/30 transition-colors cursor-pointer"
                        onClick={() => {
                          navigator.clipboard.writeText(text);
                          toast('Copied to clipboard!', 'info');
                        }}>
                        <div className="flex items-start gap-2">
                          <span className="text-[10px] font-bold text-[var(--color-accent)] bg-[var(--color-accent)]/10 px-1.5 py-0.5 rounded mt-0.5 shrink-0">
                            {String.fromCharCode(65 + i)}
                          </span>
                          <p className="text-xs text-[var(--color-text)] leading-relaxed flex-1">{text}</p>
                          <span className="material-symbols-outlined text-xs text-[var(--color-text-muted)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5">content_copy</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ═══ Fitness Score (if evaluated) ═══ */}
          {fitnessResult && (() => {
            const score = typeof fitnessResult.fitness_score === 'number' ? fitnessResult.fitness_score : 0;
            const grade = String(fitnessResult.grade ?? 'N/A');
            const summary = String(fitnessResult.summary ?? '');
            const criteria = (fitnessResult.criteria ?? []) as any[];
            const strengths = (fitnessResult.strengths ?? []) as string[];
            const gaps = (fitnessResult.gaps ?? []) as any[];
            const recommendation = String(fitnessResult.recommendation ?? 'keep');
            const scoreColor = score >= 80 ? 'var(--color-accent)' : score >= 60 ? 'var(--color-primary)' : score >= 40 ? 'var(--color-warning)' : 'var(--color-danger)';
            const gradeColor: Record<string, string> = { A: 'var(--color-accent)', B: 'var(--color-primary)', C: 'var(--color-warning)', D: 'var(--color-danger)', F: 'var(--color-danger)' };
            const recCfg: Record<string, { label: string; color: string; icon: string }> = {
              keep: { label: 'Good Fit', color: 'var(--color-accent)', icon: 'check_circle' },
              refine: { label: 'Needs Refinement', color: 'var(--color-warning)', icon: 'tune' },
              replace: { label: 'Replace Strategy', color: 'var(--color-danger)', icon: 'swap_horiz' },
            };
            const rec = recCfg[recommendation] ?? recCfg.keep;
            return (
              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 section-enter hover-glow-border">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">fitness_center</span>
                    Goal Fitness Score
                  </h3>
                  <span className="text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1" style={{ color: rec.color, border: `1px solid ${rec.color}40` }}>
                    <span className="material-symbols-outlined text-xs">{rec.icon}</span> {rec.label}
                  </span>
                </div>

                <div className="flex items-center gap-4 mb-4">
                  <div className="relative w-14 h-14 flex items-center justify-center flex-shrink-0">
                    <svg viewBox="0 0 36 36" className="w-14 h-14 -rotate-90">
                      <circle cx="18" cy="18" r="16" fill="none" stroke="var(--color-border)" strokeWidth="2" />
                      <circle cx="18" cy="18" r="16" fill="none" stroke={scoreColor} strokeWidth="2.5"
                        strokeDasharray={`${Math.round(score)} 100`} strokeLinecap="round" />
                    </svg>
                    <span className="absolute text-lg font-bold" style={{ color: scoreColor }}>{score}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-2xl font-black" style={{ color: gradeColor[grade] ?? 'var(--color-text)' }}>{grade}</span>
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)] line-clamp-2">{summary}</p>
                  </div>
                </div>

                {/* Criteria bars */}
                {criteria.length > 0 && (
                  <div className="space-y-1.5 mb-4">
                    {criteria.map((c: any) => (
                      <div key={c.name} className="flex items-center gap-2 text-xs">
                        <span className="w-28 text-[var(--color-text-muted)] truncate capitalize">{String(c.name).replace(/_/g, ' ')}</span>
                        <div className="flex-1 h-1.5 rounded-full bg-[var(--color-border)] overflow-hidden">
                          <div className="h-full rounded-full transition-all" style={{
                            width: `${c.score}%`,
                            background: c.score >= 70 ? 'var(--color-accent)' : c.score >= 40 ? 'var(--color-warning)' : 'var(--color-danger)',
                          }} />
                        </div>
                        <span className="w-8 text-right text-[10px] font-medium text-[var(--color-text-muted)]">{c.score}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Strengths + Gaps */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {strengths.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-1.5 tracking-wider">Strengths</p>
                      <div className="space-y-1">
                        {strengths.map((s, i) => (
                          <div key={i} className="text-[11px] text-[var(--color-accent)] flex items-start gap-1">
                            <span className="material-symbols-outlined text-xs mt-0.5">check_circle</span>
                            {s}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {gaps.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-1.5 tracking-wider">Gaps</p>
                      <div className="space-y-1">
                        {gaps.map((g: any, i: number) => (
                          <div key={i} className="text-[11px] flex items-start gap-1">
                            <span className="material-symbols-outlined text-xs mt-0.5" style={{ color: g.severity === 'high' ? 'var(--color-danger)' : g.severity === 'medium' ? 'var(--color-warning)' : 'var(--color-text-muted)' }}>error_outline</span>
                            <span className="text-[var(--color-text)]">{g.issue}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* ═══ Backtest ═══ */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 section-enter hover-glow-border">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">query_stats</span>
                Backtest
              </h3>
              <button
                onClick={handleBacktest}
                disabled={backtesting}
                className="flex items-center gap-1 rounded-lg bg-[var(--color-primary)]/10 px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary)]/20 transition-colors btn-press disabled:opacity-50"
              >
                {backtesting ? (
                  <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
                ) : (
                  <span className="material-symbols-outlined text-sm">play_arrow</span>
                )}
                {backtesting ? 'Running...' : backtestResult ? 'Re-run' : 'Run Backtest'}
              </button>
            </div>

            {/* Config panel (collapsible) */}
            <div className="mb-3">
              <button
                onClick={() => setBtConfigOpen(!btConfigOpen)}
                className="flex items-center gap-1 text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors"
              >
                <span className="material-symbols-outlined text-xs" style={{ transform: btConfigOpen ? 'rotate(90deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>chevron_right</span>
                Advanced Settings
              </button>
              {btConfigOpen && (
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {/* Strategy selector */}
                  <div>
                    <label className="text-[9px] text-[var(--color-text-muted)] block mb-0.5">Strategy</label>
                    <select
                      value={btStrategy}
                      onChange={e => setBtStrategy(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-[10px] text-[var(--color-text)] px-2 py-1.5 focus:border-[var(--color-primary)] outline-none"
                    >
                      <option value="">Auto-detect</option>
                      {((backtestResult?.available_strategies ?? []) as Array<{ id: string; name: string; category: string }>).map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                  {/* Start date */}
                  <div>
                    <label className="text-[9px] text-[var(--color-text-muted)] block mb-0.5">Start Date</label>
                    <input
                      type="date"
                      value={btStartDate}
                      onChange={e => setBtStartDate(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-[10px] text-[var(--color-text)] px-2 py-1.5 focus:border-[var(--color-primary)] outline-none"
                    />
                  </div>
                  {/* End date */}
                  <div>
                    <label className="text-[9px] text-[var(--color-text-muted)] block mb-0.5">End Date</label>
                    <input
                      type="date"
                      value={btEndDate}
                      onChange={e => setBtEndDate(e.target.value)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-[10px] text-[var(--color-text)] px-2 py-1.5 focus:border-[var(--color-primary)] outline-none"
                    />
                  </div>
                  {/* Initial capital */}
                  <div>
                    <label className="text-[9px] text-[var(--color-text-muted)] block mb-0.5">Capital ($)</label>
                    <input
                      type="number"
                      value={btCapital}
                      onChange={e => setBtCapital(Number(e.target.value) || 10000)}
                      min={1000}
                      step={1000}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-[10px] text-[var(--color-text)] px-2 py-1.5 focus:border-[var(--color-primary)] outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {backtestError && (
              <div className="rounded-lg bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/20 p-3 mb-3">
                <p className="text-xs text-[var(--color-danger)]">{backtestError}</p>
              </div>
            )}

            {!backtestResult && !backtesting && !backtestError && (
              <p className="text-xs text-[var(--color-text-muted)]">Run a backtest to see how this strategy would have performed historically using real market data.</p>
            )}

            {backtestResult && (() => {
              const m = (backtestResult.metrics ?? {}) as Record<string, unknown>;
              const mc = (backtestResult.monte_carlo ?? null) as Record<string, unknown> | null;
              const eq = (backtestResult.equity_curve ?? []) as Array<{ date: string; equity: number }>;
              const trades = (backtestResult.trades ?? []) as Array<Record<string, unknown>>;

              const num = (v: unknown) => typeof v === 'number' ? v : 0;
              const pct = (v: unknown, d = 1) => `${num(v) >= 0 ? '+' : ''}${num(v).toFixed(d)}%`;

              return (
                <div className="space-y-4">
                  {/* Config summary — API returns ticker, backtest_strategy, period, bars_processed at top level */}
                  <div className="flex flex-wrap gap-2 text-[10px] text-[var(--color-text-muted)]">
                    <span className="px-2 py-0.5 rounded bg-[var(--color-surface-inset)] border border-[var(--color-border)]">{String(backtestResult.ticker ?? '—')}</span>
                    <span className="px-2 py-0.5 rounded bg-[var(--color-surface-inset)] border border-[var(--color-border)]">{String(backtestResult.backtest_strategy_name ?? backtestResult.backtest_strategy ?? '—')}</span>
                    <span className="px-2 py-0.5 rounded bg-[var(--color-surface-inset)] border border-[var(--color-border)]">{String(backtestResult.period ?? '—')}</span>
                    <span className="px-2 py-0.5 rounded bg-[var(--color-surface-inset)] border border-[var(--color-border)]">{String(backtestResult.bars_processed ?? 0)} bars</span>
                  </div>

                  {/* Key metrics grid — API returns snake_case field names */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: 'Total Return', value: pct(m.total_return), color: num(m.total_return) >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' },
                      { label: 'Annual Return', value: pct(m.annualized_return), color: num(m.annualized_return) >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' },
                      { label: 'Max Drawdown', value: `-${num(m.max_drawdown).toFixed(1)}%`, color: 'var(--color-danger)' },
                      { label: 'Sharpe Ratio', value: num(m.sharpe_ratio).toFixed(2), color: num(m.sharpe_ratio) >= 1 ? 'var(--color-accent)' : 'var(--color-heading)' },
                      { label: 'Win Rate', value: `${num(m.win_rate).toFixed(1)}%`, color: num(m.win_rate) >= 50 ? 'var(--color-accent)' : 'var(--color-warning)' },
                      { label: 'Profit Factor', value: num(m.profit_factor).toFixed(2), color: num(m.profit_factor) >= 1.5 ? 'var(--color-accent)' : 'var(--color-heading)' },
                      { label: 'Trades', value: String(m.total_trades ?? 0), color: 'var(--color-heading)' },
                      { label: 'Volatility', value: `${num(m.volatility).toFixed(1)}%`, color: 'var(--color-heading)' },
                    ].map(s => (
                      <div key={s.label} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-2.5">
                        <p className="text-[10px] text-[var(--color-text-muted)]">{s.label}</p>
                        <p className="text-sm font-bold mt-0.5" style={{ color: s.color }}>{s.value}</p>
                      </div>
                    ))}
                  </div>

                  {/* Equity curve with benchmark overlay */}
                  {eq.length > 0 && (() => {
                    const bench = (backtestResult.benchmark_curve ?? []) as Array<{ date: string; equity: number }>;
                    const benchReturn = backtestResult.benchmark_return as number | null;
                    // Strategy uses its own scale for bars
                    const eqValues = eq.map(e => e.equity);
                    const min = Math.min(...eqValues);
                    const max = Math.max(...eqValues);
                    const range = max - min || 1;
                    const startEquity = eq[0]?.equity ?? 0;

                    // Benchmark normalized to % return for SVG overlay (same visual scale as strategy)
                    const benchMap = new Map(bench.map(b => [b.date, b.equity]));
                    const benchStart = bench[0]?.equity ?? startEquity;

                    return (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider">Equity Curve</p>
                          {bench.length > 0 && (
                            <div className="flex items-center gap-3 text-[9px] text-[var(--color-text-muted)]">
                              <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-0.5 rounded-full bg-[var(--color-accent)]" />Strategy</span>
                              <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-0.5 rounded-full bg-[var(--color-text-muted)]" style={{ opacity: 0.5 }} />Buy&Hold{benchReturn != null ? ` (${benchReturn >= 0 ? '+' : ''}${benchReturn.toFixed(1)}%)` : ''}</span>
                            </div>
                          )}
                        </div>
                        <div className="relative h-28 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] p-2 overflow-hidden">
                          {/* Strategy bars */}
                          <div className="absolute inset-2 flex items-end gap-px">
                            {eq.map((e, i) => {
                              const h = ((e.equity - min) / range) * 100;
                              const isPositive = e.equity >= startEquity;
                              return (
                                <div
                                  key={`s-${i}`}
                                  className="flex-1 min-w-[2px] rounded-t-sm"
                                  style={{
                                    height: `${Math.max(2, h)}%`,
                                    backgroundColor: isPositive ? 'var(--color-accent)' : 'var(--color-danger)',
                                    opacity: 0.7 + (i / eq.length) * 0.3,
                                  }}
                                  title={`${e.date}: $${e.equity.toFixed(0)}`}
                                />
                              );
                            })}
                          </div>
                          {/* Benchmark line overlay (SVG) — normalized to strategy's % return scale */}
                          {bench.length > 1 && (
                            <svg className="absolute inset-2 pointer-events-none" viewBox={`0 0 ${eq.length} 100`} preserveAspectRatio="none">
                              <polyline
                                fill="none"
                                stroke="var(--color-text-muted)"
                                strokeWidth="1.5"
                                strokeOpacity="0.4"
                                strokeDasharray="3,2"
                                points={eq.map((e, i) => {
                                  const bEq = benchMap.get(e.date) ?? bench[Math.min(Math.floor(i * bench.length / eq.length), bench.length - 1)]?.equity ?? benchStart;
                                  // Map benchmark equity to strategy's scale using % return equivalence
                                  const benchPctReturn = (bEq - benchStart) / (benchStart || 1);
                                  const mappedEquity = startEquity * (1 + benchPctReturn);
                                  const y = 100 - ((mappedEquity - min) / range) * 100;
                                  return `${i},${y}`;
                                }).join(' ')}
                              />
                            </svg>
                          )}
                        </div>
                        <div className="flex justify-between mt-1 text-[9px] text-[var(--color-text-faint)]">
                          <span>{eq[0]?.date ?? ''}</span>
                          <span>{eq[eq.length - 1]?.date ?? ''}</span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Drawdown chart */}
                  {(() => {
                    const dd = (backtestResult.drawdown_series ?? []) as Array<{ date: string; drawdown: number }>;
                    if (dd.length === 0) return null;
                    const maxDD = Math.max(...dd.map(d => d.drawdown), 1);
                    return (
                      <div>
                        <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Drawdown</p>
                        <div className="h-16 flex items-start gap-px rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] p-2 overflow-hidden">
                          {dd.map((d, i) => {
                            const h = (d.drawdown / maxDD) * 100;
                            return (
                              <div
                                key={i}
                                className="flex-1 min-w-[2px] rounded-b-sm"
                                style={{
                                  height: `${Math.max(h > 0 ? 2 : 0, h)}%`,
                                  backgroundColor: 'var(--color-danger)',
                                  opacity: 0.3 + (d.drawdown / maxDD) * 0.7,
                                }}
                                title={`${d.date}: -${d.drawdown.toFixed(1)}%`}
                              />
                            );
                          })}
                        </div>
                        <div className="flex justify-between mt-1 text-[9px] text-[var(--color-text-faint)]">
                          <span>0%</span>
                          <span>-{maxDD.toFixed(1)}%</span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Additional risk metrics row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: 'Sortino', value: num(m.sortino_ratio).toFixed(2) },
                      { label: 'Calmar', value: num(m.calmar_ratio).toFixed(2) },
                      { label: 'Expectancy', value: `$${num(m.expectancy).toFixed(0)}` },
                      { label: 'SQN', value: num(m.sqn).toFixed(2) },
                    ].map(s => (
                      <div key={s.label} className="flex items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-2.5 py-1.5">
                        <span className="text-[10px] text-[var(--color-text-muted)]">{s.label}</span>
                        <span className="text-xs font-semibold text-[var(--color-heading)]">{s.value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Monte Carlo summary */}
                  {mc && (
                    <div>
                      <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Monte Carlo ({String(mc.simulations ?? 1000)} simulations)</p>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-2.5 text-center">
                          <p className="text-[9px] text-[var(--color-text-muted)]">5th Pctl</p>
                          <p className="text-xs font-bold text-[var(--color-danger)]">${num(mc.equity_p5).toLocaleString()}</p>
                        </div>
                        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-2.5 text-center">
                          <p className="text-[9px] text-[var(--color-text-muted)]">Median</p>
                          <p className="text-xs font-bold text-[var(--color-heading)]">${num(mc.equity_p50).toLocaleString()}</p>
                        </div>
                        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-2.5 text-center">
                          <p className="text-[9px] text-[var(--color-text-muted)]">95th Pctl</p>
                          <p className="text-xs font-bold text-[var(--color-accent)]">${num(mc.equity_p95).toLocaleString()}</p>
                        </div>
                      </div>
                      {num(mc.probability_of_ruin) > 0 && (
                        <p className="text-[10px] text-[var(--color-warning)] mt-1.5 flex items-center gap-1">
                          <span className="material-symbols-outlined text-xs">warning</span>
                          Probability of ruin: {(num(mc.probability_of_ruin) * 100).toFixed(1)}%
                        </p>
                      )}
                    </div>
                  )}

                  {/* Recent trades (last 10) */}
                  {trades.length > 0 && (
                    <div>
                      <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Recent Trades ({trades.length})</p>
                      <div className="overflow-x-auto">
                        <table className="w-full text-[10px]">
                          <thead>
                            <tr className="border-b border-[var(--color-border)]">
                              <th className="text-left py-1 text-[var(--color-text-muted)] font-medium">Date</th>
                              <th className="text-left py-1 text-[var(--color-text-muted)] font-medium">Side</th>
                              <th className="text-right py-1 text-[var(--color-text-muted)] font-medium">Entry</th>
                              <th className="text-right py-1 text-[var(--color-text-muted)] font-medium">Exit</th>
                              <th className="text-right py-1 text-[var(--color-text-muted)] font-medium">P&L</th>
                              <th className="text-right py-1 text-[var(--color-text-muted)] font-medium">Days</th>
                            </tr>
                          </thead>
                          <tbody>
                            {trades.slice(-10).map((t, i) => (
                              <tr key={i} className="border-b border-[var(--color-border)]/50 hover:bg-[var(--color-surface-inset)]">
                                <td className="py-1 text-[var(--color-text)]">{String(t.exit_date ?? t.entry_date ?? '').slice(0, 10)}</td>
                                <td className="py-1">
                                  <span className={`px-1 py-0.5 rounded text-[9px] font-bold ${String(t.side) === 'long' ? 'text-[var(--color-accent)] bg-[var(--color-accent)]/10' : 'text-[var(--color-danger)] bg-[var(--color-danger)]/10'}`}>
                                    {String(t.side ?? 'long').toUpperCase()}
                                  </span>
                                </td>
                                <td className="py-1 text-right text-[var(--color-text)]">${num(t.entry_price).toFixed(2)}</td>
                                <td className="py-1 text-right text-[var(--color-text)]">${num(t.exit_price).toFixed(2)}</td>
                                <td className="py-1 text-right font-medium" style={{ color: num(t.pnl) >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                                  {num(t.pnl) >= 0 ? '+' : ''}{num(t.pnl).toFixed(2)}
                                </td>
                                <td className="py-1 text-right text-[var(--color-text-muted)]">{String(t.holding_days ?? '—')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                  {/* Warnings */}
                  {(() => {
                    const w = (backtestResult as Record<string, unknown>).warnings as string[] | undefined;
                    if (!w || w.length === 0) return null;
                    return (
                      <div className="space-y-1.5">
                        {w.map((msg, i) => (
                          <p key={i} className="text-[10px] text-[var(--color-warning)] flex items-start gap-1.5 rounded-lg border border-[var(--color-warning)]/20 bg-[var(--color-warning)]/5 px-2.5 py-2">
                            <span className="material-symbols-outlined text-xs mt-px shrink-0">warning</span>
                            <span>{msg}</span>
                          </p>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              );
            })()}
          </div>

          {/* ═══ Performance Stats ═══ */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 cascade">
            {[
              { label: 'Est. Return', value: computedReturn != null ? `+${computedReturn.toFixed(1)}%` : 'N/A', sub: 'Annual estimate', color: 'var(--color-accent)' },
              { label: 'Monthly Est.', value: computedReturn != null ? `+${(computedReturn / 12).toFixed(1)}%` : 'N/A', sub: 'Estimated monthly', color: 'var(--color-accent)' },
              { label: 'Sharpe Ratio', value: computedSharpe != null ? computedSharpe.toFixed(2) : 'N/A', sub: 'Risk-adjusted', color: 'var(--color-heading)' },
              { label: 'Max Drawdown', value: `${computedDrawdown}%`, sub: 'Estimated worst', color: 'var(--color-danger)' },
            ].map(s => (
              <div key={s.label} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 stat-card">
                <p className="text-xs text-[var(--color-text-muted)]">{s.label}</p>
                <p className="text-xl font-bold mt-1 count-reveal" style={{ color: s.color }}>{s.value}</p>
                <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">{s.sub}</p>
              </div>
            ))}
          </div>

          {/* ═══ Methodology ═══ */}
          {version?.methodology && (
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 section-enter hover-glow-border">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-sm">description</span>
                  Methodology
                </h3>
                {version.changeReason && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-medium text-[var(--color-primary)] bg-[var(--color-primary)]/10 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[10px]">auto_awesome</span>
                    Refined v{version.version}
                  </span>
                )}
              </div>
              <p className="text-sm text-[var(--color-text)] leading-relaxed">{version.methodology}</p>
              {version.rationale && (
                <div className="mt-3 rounded-lg bg-[var(--color-primary)]/5 border border-[var(--color-primary)]/15 p-3">
                  <p className="text-[10px] font-bold text-[var(--color-primary)] uppercase tracking-wider mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-xs">lightbulb</span>
                    {version.changeReason ? 'Changes Applied' : 'Rationale'}
                  </p>
                  <p className="text-xs text-[var(--color-text)] leading-relaxed">{version.rationale}</p>
                </div>
              )}
              {version.changeReason && (
                <p className="text-[10px] text-[var(--color-text-muted)] mt-2 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[10px]">edit</span>
                  Instruction: "{version.changeReason}"
                </p>
              )}
            </div>
          )}

          {/* ═══ Tactics ═══ */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 section-enter hover-glow-border">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">target</span>
                Tactics ({tactics.length})
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--color-primary)]/10 text-[var(--color-primary)] font-bold normal-case">
                  v{strategy.currentVersion}
                </span>
              </h3>
              <button
                onClick={handleGenerateTactics}
                disabled={generatingTactics}
                className="flex items-center gap-1 rounded-lg bg-[var(--color-primary)]/10 px-3 py-1.5 text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary)]/20 transition-colors btn-press btn-ripple btn-icon-hover disabled:opacity-50"
              >
                {generatingTactics ? (
                  <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
                ) : (
                  <span className="material-symbols-outlined text-sm">auto_awesome</span>
                )}
                {generatingTactics ? 'Generating...' : 'Generate'}
              </button>
            </div>

            {tactics.length > 0 ? (
              <div className="space-y-2.5 stagger-fast">
                {tactics.map(tactic => {
                  const tColor = TACTIC_COLOR[tactic.actionType] ?? 'var(--color-text-muted)';
                  const tIcon = TACTIC_ICON[tactic.actionType] ?? 'task';
                  const tStatusColor = tactic.status === 'active' ? 'var(--color-accent)' : tactic.status === 'completed' ? 'var(--color-primary)' : 'var(--color-text-muted)';
                  const isExpanded = expandedTacticId === tactic.id;
                  const isBusy = busyTacticIds.has(tactic.id);
                  const isTerminal = TACTIC_TERMINAL.has(tactic.status);
                  return (
                    <div key={tactic.id} className={`rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] transition-all hover:border-[var(--color-border-hover)] ${isTerminal ? 'opacity-60' : ''} ${isBusy ? 'pointer-events-none' : ''}`}>
                      {/* Clickable main row */}
                      <div className="flex items-start gap-3 p-4 cursor-pointer" onClick={() => setExpandedTacticId(isExpanded ? null : tactic.id)}>
                        <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${tColor}15` }}>
                          <span className="material-symbols-outlined text-lg" style={{ color: tColor }}>{tIcon}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-medium text-[var(--color-heading)]">{tactic.title}</h4>
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded capitalize" style={{ color: tStatusColor, background: `${tStatusColor}15` }}>
                              {tactic.status}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--color-text-muted)] mt-1 leading-relaxed">{tactic.description}</p>
                          <div className="flex items-center gap-3 mt-2">
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded capitalize" style={{ color: tColor, background: `${tColor}15` }}>
                              {tactic.actionType}
                            </span>
                            {tactic.targetAsset && (
                              <span className="text-[10px] font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-1.5 py-0.5 rounded">
                                {tactic.targetAsset}
                              </span>
                            )}
                            <span className="text-[10px] text-[var(--color-text-muted)] flex items-center gap-0.5 capitalize">
                              <span className="material-symbols-outlined text-[10px]">schedule</span>
                              {tactic.frequency}
                            </span>
                            {tactic.aiRunId && (
                              <span className="text-[10px] text-[var(--color-warning)] flex items-center gap-0.5 ml-auto">
                                <span className="material-symbols-outlined text-[10px]">auto_awesome</span>
                                AI
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 mt-1">
                          {isBusy && <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--color-primary)]/30 border-t-[var(--color-primary)]" />}
                          <span className="material-symbols-outlined text-sm text-[var(--color-text-muted)] transition-transform" style={{ transform: isExpanded ? 'rotate(180deg)' : '' }}>expand_more</span>
                        </div>
                      </div>
                      {/* Action bar (expanded) */}
                      {isExpanded && (<>
                        <div className="flex items-center gap-1.5 px-4 pb-3 pt-0">
                          {TACTIC_STATUS_TOGGLE[tactic.status] && (
                            <button onClick={(e) => { e.stopPropagation(); handleToggleTacticStatus(tactic); }} disabled={isBusy}
                              className="flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-1 text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-text-muted)] transition-colors">
                              <span className="material-symbols-outlined text-xs">{tactic.status === 'active' ? 'pause' : 'play_arrow'}</span>
                              {tactic.status === 'active' ? 'Pause' : 'Resume'}
                            </button>
                          )}
                          {!isTerminal && tactic.status === 'active' && (
                            <button onClick={(e) => { e.stopPropagation(); handleCompleteTactic(tactic); }} disabled={isBusy}
                              className="flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-1 text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)] transition-colors">
                              <span className="material-symbols-outlined text-xs">done</span>
                              Complete
                            </button>
                          )}
                          {!isTerminal && (
                            <button onClick={(e) => { e.stopPropagation(); handleRegenerateTacticTasks(tactic); }} disabled={isBusy}
                              className="flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-1 text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)] transition-colors">
                              <span className="material-symbols-outlined text-xs">auto_awesome</span>
                              Regenerate Tasks
                            </button>
                          )}
                          {!isTerminal && (
                            <button onClick={(e) => { e.stopPropagation(); setRefiningTacticId(refiningTacticId === tactic.id ? null : tactic.id); setRefineInput(''); }} disabled={isBusy}
                              className="flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-1 text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-warning)] hover:border-[var(--color-warning)] transition-colors">
                              <span className="material-symbols-outlined text-xs">tune</span>
                              Refine
                            </button>
                          )}
                          <div className="flex-1" />
                          <button onClick={(e) => { e.stopPropagation(); handleDeleteTactic(tactic); }} disabled={isBusy}
                            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[var(--color-danger)]/70 hover:text-[var(--color-danger)] hover:bg-[var(--color-danger)]/5 transition-colors">
                            <span className="material-symbols-outlined text-xs">delete</span>
                            Delete
                          </button>
                        </div>
                        {/* Inline refine input */}
                        {refiningTacticId === tactic.id && (
                          <div className="flex items-center gap-2 px-4 pb-3" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={refineInput}
                              onChange={(e) => setRefineInput(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter' && refineInput.trim()) handleRefineTactic(tactic); }}
                              placeholder="e.g. Increase frequency to weekly, target VTI..."
                              className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-xs text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
                              autoFocus
                            />
                            <button
                              onClick={() => handleRefineTactic(tactic)}
                              disabled={isBusy || !refineInput.trim()}
                              className="flex items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-colors"
                            >
                              {isBusy ? (
                                <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                              ) : (
                                <span className="material-symbols-outlined text-xs">auto_awesome</span>
                              )}
                              Refine
                            </button>
                          </div>
                        )}
                      </>)}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center">
                <span className="material-symbols-outlined text-[var(--color-text-muted)] text-3xl">target</span>
                <p className="text-sm text-[var(--color-text-muted)] mt-2">No tactics yet.</p>
                <p className="text-xs text-[var(--color-text-muted)] mt-0.5">Generate tactics to create actionable steps.</p>
              </div>
            )}
          </div>

          {/* ═══ Related Tasks ═══ */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 section-enter hover-glow-border">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm text-[var(--color-warning)]">checklist</span>
                Active Tasks
              </h3>
              <a href="/tasks" className="flex items-center gap-1 text-[10px] font-bold text-[var(--color-primary)] no-underline hover:underline">
                View All <span className="material-symbols-outlined text-xs">arrow_forward</span>
              </a>
            </div>

            {strategy?.status === 'active' ? (
              <div className="space-y-2">
                {/* Tasks linked to this strategy — version-aware */}
                {(tactics.length > 0 ? tactics.slice(0, 3).map(tac => ({
                  title: `${tac.actionType === 'buy' ? 'Execute' : tac.actionType === 'monitor' ? 'Check' : tac.actionType === 'rebalance' ? 'Review' : 'Process'}: ${tac.title}`,
                  type: tac.actionType,
                  asset: tac.targetAsset,
                  status: 'pending' as const,
                  version: strategy.currentVersion,
                })) : [
                  { title: 'Review AAPL Q1 earnings report', type: 'research', asset: 'AAPL', status: 'pending' as const, version: strategy.currentVersion },
                  { title: 'Monthly DCA — VTI Purchase', type: 'buy', asset: 'VTI', status: 'pending' as const, version: strategy.currentVersion },
                  { title: 'Rebalance bond allocation to 25%', type: 'rebalance', asset: 'BND', status: 'completed' as const, version: strategy.currentVersion },
                ]).map((t, i) => {
                  const tIcon = TACTIC_ICON[t.type as keyof typeof TACTIC_ICON] ?? 'task';
                  const tColor = TACTIC_COLOR[t.type as keyof typeof TACTIC_COLOR] ?? 'var(--color-text-muted)';
                  return (
                    <a key={i} href="/tasks"
                      className={`flex items-center gap-3 rounded-lg p-3 no-underline transition-colors ${t.status === 'completed' ? 'bg-[var(--color-surface-inset)] opacity-50' : 'hover:bg-[var(--color-surface-inset)]/50'}`}>
                      <span className="material-symbols-outlined text-sm" style={{ color: t.status === 'completed' ? 'var(--color-accent)' : tColor }}>
                        {t.status === 'completed' ? 'check_circle' : tIcon}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className={`text-xs font-medium truncate ${t.status === 'completed' ? 'line-through text-[var(--color-text-muted)]' : 'text-[var(--color-heading)]'}`}>{t.title}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[9px] text-[var(--color-text-faint)]">{t.type}{t.asset ? ` · ${t.asset}` : ''}</span>
                          <span className="text-[8px] px-1 py-0.5 rounded bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-bold">v{t.version}</span>
                        </div>
                      </div>
                      <span className="material-symbols-outlined text-xs text-[var(--color-text-faint)] opacity-0 group-hover:opacity-60">chevron_right</span>
                    </a>
                  );
                })}
              </div>
            ) : (
              <div className="py-4 text-center">
                <p className="text-xs text-[var(--color-text-muted)]">Activate this strategy to generate tasks.</p>
              </div>
            )}
          </div>

          {/* ═══ Quick Actions ═══ */}
          <div className="grid grid-cols-3 gap-3 cascade">
            <button
              onClick={handleGenerateTactics}
              disabled={generatingTactics}
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left card-hover-glow group disabled:opacity-50"
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span className="material-symbols-outlined text-base text-[var(--color-primary)] icon-lift-hover">auto_awesome</span>
                <span className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-primary)] transition-colors">
                  Generate Tactics
                </span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">
                AI creates actionable tactics and tasks
              </p>
            </button>
            <a
              href={`/strategies/refine?id=${id}`}
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left card-hover-glow group no-underline"
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span className="material-symbols-outlined text-base text-[var(--color-accent)]">auto_awesome</span>
                <span className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-accent)] transition-colors">
                  Refine Strategy
                </span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">
                AI-powered strategy refinement
              </p>
            </a>
            <a
              href="/tasks"
              className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left card-hover-glow group no-underline"
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span className="material-symbols-outlined text-base text-[var(--color-warning)]">checklist</span>
                <span className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-warning)] transition-colors">
                  View Tasks
                </span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">
                See generated tasks from tactics
              </p>
            </a>
          </div>

          {/* Connected Portfolios */}
          <StrategyPortfolioLink
            strategyId={strategy.id}
            strategyName={strategy.name}
            goalId={strategy.goalId}
          />

          {/* ═══ Version History ═══ */}
          {versionHistory.length > 0 && (
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <h2 className="text-sm font-semibold text-[var(--color-heading)] mb-4 flex items-center gap-2">
                <span className="material-symbols-outlined text-base text-[var(--color-primary)]">history</span>
                Version History
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]">
                  {versionHistory.length}
                </span>
              </h2>
              <div className="space-y-2">
                {[...versionHistory].reverse().map((v, idx) => {
                  const isCurrent = v.version === strategy.currentVersion;
                  const stratType = v.backtestConfig?.strategy_type;
                  const stratLabel = stratType ? (STRATEGY_TYPE_LABELS[stratType] ?? stratType) : null;
                  const prevVersion = idx < versionHistory.length - 1 ? [...versionHistory].reverse()[idx + 1] : null;
                  const typeChanged = prevVersion && prevVersion.backtestConfig?.strategy_type !== stratType;

                  return (
                    <div
                      key={v.id}
                      className={`flex items-start gap-3 rounded-lg px-3 py-2.5 border transition-colors ${
                        isCurrent
                          ? 'border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5'
                          : 'border-transparent hover:bg-[var(--color-surface-inset)]'
                      }`}
                    >
                      {/* Timeline dot */}
                      <div className="flex flex-col items-center mt-1">
                        <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${isCurrent ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-border)]'}`} />
                        {idx < versionHistory.length - 1 && (
                          <div className="w-px h-6 bg-[var(--color-border)] mt-1" />
                        )}
                      </div>

                      {/* Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs font-bold ${isCurrent ? 'text-[var(--color-primary)]' : 'text-[var(--color-heading)]'}`}>
                            v{v.version}
                          </span>
                          {isCurrent && (
                            <span className="text-[8px] px-1.5 py-0.5 rounded-full bg-[var(--color-primary)]/15 text-[var(--color-primary)] font-bold uppercase">
                              Current
                            </span>
                          )}
                          {stratLabel && (
                            <span className={`text-[8px] px-1.5 py-0.5 rounded-full font-bold ${typeChanged ? 'bg-[var(--color-warning)]/15 text-[var(--color-warning)]' : 'bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]'}`}>
                              {stratLabel}
                            </span>
                          )}
                          {v.backtestConfig?.primary_ticker && (
                            <span className="text-[8px] font-mono font-bold text-[var(--color-text-muted)]">
                              {v.backtestConfig.primary_ticker}
                            </span>
                          )}
                        </div>
                        {v.changeReason && (
                          <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5 line-clamp-1">
                            {v.changeReason}
                          </p>
                        )}
                        <p className="text-[9px] text-[var(--color-text-faint)] mt-0.5">
                          {new Date(v.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* ═══ Sidebar ═══ */}
        <aside className="w-full lg:w-80 flex-shrink-0 flex flex-col gap-5 slide-in-right">
          {/* Asset Allocation */}
          {allocEntries.length > 0 && (
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 hover-glow-border">
              <h3 className="text-sm font-semibold text-[var(--color-heading)] mb-4">Asset Allocation</h3>
              <div className="space-y-3">
                {allocEntries.map(([label, pct], idx) => {
                  const color = ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length];
                  const percent = (pct / allocTotal) * 100;
                  const symbols = allocSymbols[label];
                  return (
                    <div key={label}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs text-[var(--color-text-muted)]">{label}</span>
                        <span className="text-xs font-medium text-[var(--color-heading)]">{pct}%</span>
                      </div>
                      {symbols && symbols.length > 0 && (
                        <div className="flex gap-1 mb-1 flex-wrap">
                          {symbols.map(s => (
                            <span key={s} className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-heading)]">{s}</span>
                          ))}
                        </div>
                      )}
                      <div className="h-2 rounded-full bg-[var(--color-surface-inset)]">
                        <div className="h-2 rounded-full progress-bar" style={{ width: `${percent}%`, background: color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Linked Goal */}
          <a href={`/goals/detail?id=${strategy.goalId}`} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 no-underline card-hover-glow group">
            <div className="flex items-center gap-2 mb-2">
              <span className="material-symbols-outlined text-[var(--color-primary)]">flag</span>
              <h3 className="text-sm font-semibold text-[var(--color-heading)]">Linked Goal</h3>
            </div>
            <p className="text-sm text-[var(--color-heading)] font-medium group-hover:text-[var(--color-primary)] transition-colors">
              {goalTitle}
            </p>
            <p className="text-[10px] text-[var(--color-text-muted)] mt-1 flex items-center gap-1">
              View goal details <span className="material-symbols-outlined text-[10px]">arrow_forward</span>
            </p>
          </a>

          {/* AI Recommendation */}
          <div className="rounded-xl bg-gradient-to-br from-[var(--color-surface)] to-[var(--color-surface-inset)] border border-[var(--color-border)] p-5 relative overflow-hidden hover-glow-border">
            <div className="absolute -top-10 -right-10 w-32 h-32 bg-[var(--color-primary)]/10 rounded-full blur-2xl" />
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-3">
                <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
                <h3 className="text-sm font-semibold text-[var(--color-heading)]">AI Recommendation</h3>
              </div>
              <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                Consider increasing bond allocation by 3% given current market volatility. This would reduce max drawdown to -6.2% while maintaining 90% of expected returns.
              </p>
              <button
                onClick={() => window.location.href = `/strategies/refine?id=${id}`}
                className="mt-3 text-xs text-[var(--color-primary)] font-medium hover:text-[var(--color-heading)] transition-colors flex items-center gap-1 link-slide"
              >
                Apply Suggestion <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default withErrorBoundary(StrategyDetailInner, 'StrategyDetail');
