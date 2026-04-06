import { useState, useEffect, useRef } from 'react';
import { withErrorBoundary } from './ErrorBoundary';
import { api, ApiError } from '../lib/api-client';
import { STRATEGY_STATUS_CONFIG } from '../lib/status-config';

// ─── Types ───────────────────────────────────────────────

interface Goal {
  id: string;
  title: string;
  description?: string | null;
  targetAmount?: string | null;
  targetDate?: string | null;
  priority?: number | null;
  status: string;
  createdAt: string;
}

interface Strategy {
  id: string;
  goalId: string;
  name: string;
  currentVersion: number;
  status: 'draft' | 'active' | 'paused' | 'archived';
  strategyType?: string | null;
  primaryTicker?: string | null;
  createdAt: string;
  updatedAt: string;
}

const STRATEGY_TYPE_LABELS: Record<string, string> = {
  sma_crossover: 'SMA Crossover', macd: 'MACD', rsi: 'RSI', bollinger: 'Bollinger',
  momentum: 'Momentum', mean_reversion: 'Mean Reversion', dual_thrust: 'Dual Thrust', turtle: 'Turtle',
};

interface StrategyManagerProps {
  // All data flows through API (Data Architecture v0.2)
}

// ─── Normalization ───────────────────────────────────────

function normalizeGoal(raw: Record<string, unknown>): Goal {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    description: (raw.description as string | null) ?? null,
    targetAmount: String(raw.targetAmount ?? raw.target_amount ?? '') || null,
    targetDate: String(raw.targetDate ?? raw.target_date ?? '') || null,
    priority: typeof raw.priority === 'number' ? raw.priority : null,
    status: String(raw.status ?? 'active'),
    createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
  };
}

function normalizeStrategy(raw: Record<string, unknown>): Strategy {
  // Extract strategy type from latest version's backtest config if available
  const latestVersion = (raw.latestVersion ?? raw.latest_version) as Record<string, unknown> | undefined;
  const bc = (latestVersion?.backtestConfig ?? latestVersion?.backtest_config) as Record<string, unknown> | undefined;
  return {
    id: String(raw.id ?? ''),
    goalId: String(raw.goalId ?? raw.goal_id ?? ''),
    name: String(raw.name ?? ''),
    currentVersion: (typeof raw.currentVersion === 'number' ? raw.currentVersion : typeof raw.current_version === 'number' ? raw.current_version : 1),
    status: (raw.status as Strategy['status']) ?? 'draft',
    strategyType: bc?.strategy_type ? String(bc.strategy_type) : null,
    primaryTicker: bc?.primary_ticker ? String(bc.primary_ticker) : null,
    createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? ''),
  };
}

// ─── Constants ───────────────────────────────────────────

const STATUS_CONFIG = STRATEGY_STATUS_CONFIG;

const RISK_OPTIONS = [
  { value: 'conservative', label: 'Conservative', icon: 'shield', desc: 'Low risk, stable returns' },
  { value: 'moderate', label: 'Moderate', icon: 'balance', desc: 'Balanced risk/return' },
  { value: 'aggressive', label: 'Aggressive', icon: 'trending_up', desc: 'High risk, high potential' },
];

// Hard-coded demo metrics — will be replaced by API data in Part D
const DEMO_METRICS: Record<string, { ret: string; sharpe: string; dd: string; alpha: string }> = {
  'strat-001': { ret: '+12.4%', sharpe: '1.84', dd: '-6.2%', alpha: '+3.1%' },
  'strat-002': { ret: '+8.7%', sharpe: '1.22', dd: '-9.4%', alpha: '+1.5%' },
  'strat-003': { ret: '+5.1%', sharpe: '2.10', dd: '-3.1%', alpha: '+0.8%' },
  'strat-004': { ret: '+6.9%', sharpe: '1.45', dd: '-7.8%', alpha: '+2.0%' },
};

const MOCK_GOALS: Goal[] = [
  { id: 'goal-001', title: 'Retirement Fund', description: 'Build a diversified retirement portfolio for long-term growth', targetAmount: '500000', targetDate: '2045-01-01', priority: 1, status: 'active', createdAt: '2026-01-20T09:00:00Z' },
  { id: 'goal-002', title: 'Emergency Fund', description: '6 months of living expenses in liquid assets', targetAmount: '30000', targetDate: '2026-12-31', priority: 2, status: 'active', createdAt: '2026-02-01T10:00:00Z' },
];

const MOCK_STRATEGIES: Strategy[] = [
  { id: 'strat-001', goalId: 'goal-001', name: 'Growth & Dividend Blend', currentVersion: 2, status: 'active', createdAt: '2026-02-01T09:00:00Z', updatedAt: '2026-03-10T15:00:00Z' },
  { id: 'strat-002', goalId: 'goal-001', name: 'Tech Innovation Focus', currentVersion: 1, status: 'draft', createdAt: '2026-03-05T14:00:00Z', updatedAt: '2026-03-05T14:00:00Z' },
  { id: 'strat-003', goalId: 'goal-002', name: 'Conservative Income', currentVersion: 1, status: 'active', createdAt: '2026-02-10T11:00:00Z', updatedAt: '2026-03-08T09:00:00Z' },
  { id: 'strat-004', goalId: 'goal-001', name: 'Global Macro Allocation', currentVersion: 1, status: 'paused', createdAt: '2026-01-25T16:00:00Z', updatedAt: '2026-03-01T10:00:00Z' },
];

// ─── Goal Recommendation Algorithm ──────────────────────

interface GoalRecommendation {
  goal: Goal;
  score: number;
  reason: string;
}

function recommendGoal(goals: Goal[], strategies: Strategy[]): GoalRecommendation | null {
  const activeGoals = goals.filter(g => g.status === 'active');
  if (activeGoals.length === 0) return null;

  const scored = activeGoals.map(goal => {
    const goalStrategies = strategies.filter(s => s.goalId === goal.id);
    const activeCount = goalStrategies.filter(s => s.status === 'active').length;
    const totalCount = goalStrategies.length;

    let score = 0;
    let reason = '';

    if (totalCount === 0) {
      score += 100;
      reason = 'No strategy yet';
    } else if (activeCount === 0) {
      score += 50;
      reason = 'No active strategy';
    } else {
      return { goal, score: 0, reason: `${activeCount} active` };
    }

    // Tiebreaker: newer goals get slight boost
    const ageDays = (Date.now() - new Date(goal.createdAt).getTime()) / 86_400_000;
    score += Math.max(0, 10 - ageDays * 0.01);

    // Tiebreaker: higher priority (lower number) gets boost
    const priority = goal.priority ?? 3;
    score += (6 - priority) * 2;

    return { goal, score, reason };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  return top && top.score > 0 ? top : null;
}

// ─── Helpers ────────────────────────────────────────────

function toast(msg: string, type: 'success' | 'error' | 'info' = 'success') {
  (window as any).showToast?.(msg, type);
}

function getGoalTitle(goalId: string, goals: Goal[]): string {
  return goals.find(g => g.id === goalId)?.title ?? goalId;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ─── Main Component ─────────────────────────────────────

function StrategyManagerInner(_props: StrategyManagerProps) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Generation state
  const [generating, setGenerating] = useState(false);
  const [genGoalId, setGenGoalId] = useState<string | null>(null);
  const [genRisk, setGenRisk] = useState('moderate');
  const [showGenModal, setShowGenModal] = useState(false);

  // Selected strategy for expanded view
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Recommendation dismissal (session-only)
  const [recDismissed, setRecDismissed] = useState(false);

  // ─── Data Loading ──────────────────────────────────────

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [goalsResult, stratResult] = await Promise.all([
        api.goals.list(1, 50),
        api.strategies.list(1, 50),
      ]);
      const g = (goalsResult.items as Record<string, unknown>[]).map(normalizeGoal);
      const s = (stratResult.items as Record<string, unknown>[]).map(normalizeStrategy);
      setGoals(g);
      setStrategies(s);
      // Auto-select first active strategy
      const firstActive = s.find(st => st.status === 'active');
      if (firstActive) setSelectedId(firstActive.id);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : String(err);
      if (msg.includes('401') || msg.includes('Unauthorized')) {
        setGoals([]);
        setStrategies([]);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  // ─── Actions ────────────────────────────────────────────

  function openGenerate(goalId: string) {
    setGenGoalId(goalId);
    setGenRisk('moderate');
    setShowGenModal(true);
  }

  async function handleGenerate() {
    if (!genGoalId) return;
    setGenerating(true);
    try {
      const result = await api.strategies.generate({
        goal_id: genGoalId,
        risk_tolerance: genRisk,
      });
      toast('Strategy generated!');
      setShowGenModal(false);
      await loadData();
      if (result.strategy) {
        setSelectedId(String((result.strategy as any).id ?? ''));
      }
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Generation failed', 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function handleActivate(id: string) {
    try {
      await api.strategies.activate(id);
      toast('Strategy activated!');
      await loadData();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to activate', 'error');
    }
  }

  async function handlePause(id: string) {
    try {
      await api.strategies.pause(id);
      toast('Strategy paused');
      await loadData();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to pause', 'error');
    }
  }

  function navigateToChat(intent: string, goalTitle?: string, goalId?: string, strategyId?: string) {
    const params = new URLSearchParams({ intent, from: 'strategies' });
    if (goalTitle) params.set('goal', goalTitle);
    if (goalId) params.set('goal_id', goalId);
    if (strategyId) params.set('strategy_id', strategyId);
    window.location.href = `/chat?${params.toString()}`;
  }

  // ─── Loading ───────────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-4 stagger-fast max-w-7xl mx-auto" data-strategy-manager>
        <div className="h-10 w-64 skeleton rounded-lg" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 cascade">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-20 skeleton rounded-xl" />)}
        </div>
        {[1, 2, 3].map(i => <div key={i} className="h-28 skeleton rounded-xl" />)}
      </div>
    );
  }

  // ─── Error ─────────────────────────────────────────────

  if (error) {
    return (
      <div className="rounded-xl border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-6 text-center max-w-7xl mx-auto" data-strategy-manager>
        <span className="material-symbols-outlined text-3xl text-[var(--color-danger)]">error</span>
        <p className="text-sm text-[var(--color-danger)] mt-2">{error}</p>
        <button onClick={loadData} className="mt-3 px-4 py-2 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press">
          Retry
        </button>
      </div>
    );
  }

  // ─── State A: No Goals → redirect ─────────────────────

  if (goals.filter(g => g.status === 'active').length === 0 && goals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center max-w-7xl mx-auto" data-strategy-manager>
        <div className="w-16 h-16 rounded-2xl bg-[var(--color-primary)]/10 flex items-center justify-center mb-5 float-subtle">
          <span className="material-symbols-outlined text-4xl text-[var(--color-primary)]">trending_up</span>
        </div>
        <h2 className="text-xl font-bold text-[var(--color-heading)] mb-2">
          AI strategies appear after you set a goal
        </h2>
        <p className="text-sm text-[var(--color-text-muted)] max-w-md mb-6 leading-relaxed">
          Once you have a goal, your AI advisor will generate personalized investment strategies with specific tactics and tasks.
        </p>
        <a
          href="/goals"
          className="px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-glow no-underline flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-lg">flag</span>
          Set Your First Goal
        </a>
      </div>
    );
  }

  // ─── Computed Values ───────────────────────────────────

  const activeStrategies = strategies.filter(s => s.status === 'active');
  const libraryStrategies = strategies.filter(s => s.status !== 'active');
  const recommendation = recDismissed ? null : recommendGoal(goals, strategies);

  const statsActive = activeStrategies.length;
  const statsDraft = strategies.filter(s => s.status === 'draft').length;
  const avgVersion = strategies.length > 0
    ? (strategies.reduce((sum, s) => sum + s.currentVersion, 0) / strategies.length).toFixed(1)
    : '0.0';

  // ─── Render: Full Strategy Library ─────────────────────

  return (
    <div data-strategy-manager className="max-w-7xl mx-auto">
      {/* ═══ Header ═══ */}
      <div className="flex items-center justify-between mb-6 fade-up">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-heading)]">Investment Strategies</h1>
          <p className="text-sm text-[var(--color-text-muted)] mt-1">AI-generated strategies aligned with your goals</p>
        </div>
        <button
          onClick={() => {
            // If only 1 goal with no strategy → auto-select it
            const activeGoals = goals.filter(g => g.status === 'active');
            if (activeGoals.length === 1 && strategies.filter(s => s.goalId === activeGoals[0].id).length === 0) {
              openGenerate(activeGoals[0].id);
            } else if (recommendation) {
              openGenerate(recommendation.goal.id);
            } else if (activeGoals.length > 0) {
              openGenerate(activeGoals[0].id);
            }
          }}
          className="flex items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-glow btn-ripple btn-icon-hover"
        >
          <span className="material-symbols-outlined text-lg">auto_awesome</span>
          New Strategy
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* ═══ Main Column ═══ */}
        <div className="flex-1 flex flex-col gap-5">

          {/* Stats Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 cascade">
            <StatCard label="Total" value={strategies.length} />
            <StatCard label="Active" value={statsActive} accent badge={statsActive > 0 ? 'running' : undefined} />
            <StatCard label="Draft" value={statsDraft} />
            <StatCard label="Avg. Version" value={`v${avgVersion}`} />
          </div>

          {/* ═══ Goal Recommender Banner ═══ */}
          {recommendation && (
            <div className="rounded-xl border border-[var(--color-primary)]/25 bg-[var(--color-primary)]/5 p-4 relative banner-enter hover-glow-border">
              <button
                onClick={() => setRecDismissed(true)}
                className="absolute top-3 right-3 w-6 h-6 rounded flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors"
                title="Dismiss"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-[var(--color-primary)]/10 flex items-center justify-center flex-shrink-0">
                  <span className="material-symbols-outlined text-lg text-[var(--color-primary)]">flag</span>
                </div>
                <div className="flex-1 min-w-0 pr-6">
                  <p className="text-sm font-semibold text-[var(--color-heading)]">
                    {recommendation.goal.title}
                    <span className="text-xs font-normal text-[var(--color-text-muted)] ml-2">— {recommendation.reason}</span>
                  </p>
                  {recommendation.goal.description && (
                    <p className="text-xs text-[var(--color-text-muted)] mt-0.5 line-clamp-1">{recommendation.goal.description}</p>
                  )}
                  <div className="flex items-center gap-3 mt-1.5 text-[10px] text-[var(--color-text-muted)]">
                    {recommendation.goal.targetAmount && (
                      <span>${Number(recommendation.goal.targetAmount).toLocaleString()} target</span>
                    )}
                    {recommendation.goal.targetDate && (
                      <span>by {new Date(recommendation.goal.targetDate + 'T00:00:00').getFullYear()}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-3">
                    <button
                      onClick={() => openGenerate(recommendation.goal.id)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--color-primary)] text-white text-xs font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-ripple btn-icon-hover"
                    >
                      <span className="material-symbols-outlined text-sm">auto_awesome</span>
                      Generate Strategy
                    </button>
                    <GoalDropdown
                      goals={goals.filter(g => g.status === 'active')}
                      strategies={strategies}
                      onSelect={(id) => openGenerate(id)}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ═══ Active Strategies ═══ */}
          {activeStrategies.length > 0 && (
            <div>
              <h2 className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-2.5 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-xs text-[var(--color-accent)]">play_circle</span>
                Active Strategies
              </h2>
              <div className="space-y-2.5 stagger-fast">
                {activeStrategies.map(strat => (
                  <StrategyCard
                    key={strat.id}
                    strategy={strat}
                    goalTitle={getGoalTitle(strat.goalId, goals)}
                    metrics={DEMO_METRICS[strat.id]}
                    isSelected={selectedId === strat.id}
                    onSelect={() => setSelectedId(selectedId === strat.id ? null : strat.id)}
                    onPause={() => handlePause(strat.id)}
                    onChat={() => navigateToChat('strategy-refine', getGoalTitle(strat.goalId, goals), strat.goalId, strat.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* ═══ Library (non-active) ═══ */}
          {libraryStrategies.length > 0 && (
            <div>
              <h2 className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-2.5 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-xs">collections_bookmark</span>
                Library
              </h2>
              <div className="space-y-2 stagger-fast">
                {libraryStrategies.map(strat => {
                  const cfg = STATUS_CONFIG[strat.status] ?? STATUS_CONFIG.draft;
                  return (
                    <div
                      key={strat.id}
                      className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] magnetic-hover hover:border-[var(--color-border-hover)]"
                    >
                      <div className="flex items-center gap-3 px-4 py-3 group">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-medium text-[var(--color-heading)] truncate">{strat.name}</h3>
                            <span
                              className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase flex-shrink-0"
                              style={{ color: cfg.color, background: `${cfg.color}15` }}
                            >
                              {cfg.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 mt-0.5 text-[10px] text-[var(--color-text-muted)]">
                            <span className="flex items-center gap-0.5">
                              <span className="material-symbols-outlined text-[10px]">flag</span>
                              {getGoalTitle(strat.goalId, goals)}
                            </span>
                            <span>v{strat.currentVersion}</span>
                            <span>Updated {formatDate(strat.updatedAt)}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          {strat.status === 'draft' && (
                            <button
                              onClick={() => handleActivate(strat.id)}
                              className="px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--color-accent)] bg-[var(--color-accent)]/10 hover:bg-[var(--color-accent)]/20 transition-colors btn-press"
                            >
                              Activate
                            </button>
                          )}
                          {strat.status === 'paused' && (
                            <button
                              onClick={() => handleActivate(strat.id)}
                              className="px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--color-accent)] bg-[var(--color-accent)]/10 hover:bg-[var(--color-accent)]/20 transition-colors btn-press"
                            >
                              Resume
                            </button>
                          )}
                          <a
                            href={`/strategies/detail?id=${strat.id}`}
                            className="px-2.5 py-1 rounded-lg text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] border border-[var(--color-border)] hover:border-[var(--color-border-hover)] transition-colors no-underline btn-press"
                          >
                            Details
                          </a>
                        </div>
                        <a
                          href={`/strategies/detail?id=${strat.id}`}
                          className="text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors no-underline"
                        >
                          <span className="material-symbols-outlined text-sm">chevron_right</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ═══ Empty: Has Goals but No Strategies ═══ */}
          {strategies.length === 0 && (
            <div className="text-center py-8">
              <p className="text-sm text-[var(--color-text-muted)]">
                No strategies in library yet.
              </p>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                Generate your first strategy to get started.
              </p>
            </div>
          )}
        </div>

        {/* ═══ Sidebar ═══ */}
        <aside className="w-full lg:w-80 flex-shrink-0 flex flex-col gap-5 slide-in-right">
          {/* Goals Overview */}
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 hover-glow-border">
            <div className="flex items-center gap-2 mb-4">
              <span className="material-symbols-outlined text-[var(--color-primary)]">flag</span>
              <h3 className="text-sm font-semibold text-[var(--color-heading)]">Investment Goals</h3>
            </div>
            <div className="space-y-2.5">
              {goals.filter(g => g.status === 'active').map(goal => {
                const stratCount = strategies.filter(s => s.goalId === goal.id).length;
                const activeCount = strategies.filter(s => s.goalId === goal.id && s.status === 'active').length;
                return (
                  <a
                    key={goal.id}
                    href={`/goals/detail?id=${goal.id}`}
                    className="block p-3 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] magnetic-hover hover:border-[var(--color-border-hover)] no-underline"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-[var(--color-heading)]">{goal.title}</p>
                      <span className="text-[10px] text-[var(--color-text-muted)]">
                        {stratCount} {stratCount === 1 ? 'strategy' : 'strategies'}
                      </span>
                    </div>
                    {goal.description && (
                      <p className="text-[10px] text-[var(--color-text-muted)] mt-1 line-clamp-1">{goal.description}</p>
                    )}
                    <div className="flex items-center justify-between mt-1.5">
                      {goal.targetAmount && (
                        <span className="text-[10px] text-[var(--color-primary)] font-medium">
                          ${Number(goal.targetAmount).toLocaleString()}
                        </span>
                      )}
                      {activeCount > 0 && (
                        <span className="text-[10px] text-[var(--color-accent)] font-medium">
                          {activeCount} active
                        </span>
                      )}
                    </div>
                  </a>
                );
              })}
            </div>
          </div>

          {/* AI Insights */}
          <div className="rounded-xl bg-gradient-to-br from-[var(--color-surface)] to-[var(--color-surface-inset)] border border-[var(--color-border)] p-5 relative overflow-hidden hover-glow-border">
            <div className="absolute -top-10 -right-10 w-32 h-32 bg-[var(--color-primary)]/10 rounded-full blur-2xl" />
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-3">
                <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
                <h3 className="text-sm font-semibold text-[var(--color-heading)]">AI Insights</h3>
              </div>
              <div className="space-y-2.5 stagger-fast">
                {activeStrategies.length > 0 && (
                  <div className="p-3 rounded-lg bg-[var(--color-surface-inset)]/80 border border-[var(--color-border)]">
                    <div className="flex items-start gap-2">
                      <span className="material-symbols-outlined text-[var(--color-accent)] text-base mt-0.5">trending_up</span>
                      <div>
                        <p className="text-xs font-medium text-[var(--color-heading)]">
                          {activeStrategies[0].name} performing well
                        </p>
                        <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                          Outperforming benchmark this month. Consider maintaining current allocation.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                {statsDraft > 0 && (
                  <div className="p-3 rounded-lg bg-[var(--color-surface-inset)]/80 border border-[var(--color-border)]">
                    <div className="flex items-start gap-2">
                      <span className="material-symbols-outlined text-[var(--color-warning)] text-base mt-0.5">lightbulb</span>
                      <div>
                        <p className="text-xs font-medium text-[var(--color-heading)]">
                          {statsDraft} draft {statsDraft === 1 ? 'strategy' : 'strategies'} ready
                        </p>
                        <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                          Review and activate when ready to start executing.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                {recommendation && (
                  <div className="p-3 rounded-lg bg-[var(--color-surface-inset)]/80 border border-[var(--color-border)]">
                    <div className="flex items-start gap-2">
                      <span className="material-symbols-outlined text-[var(--color-primary)] text-base mt-0.5">tips_and_updates</span>
                      <div>
                        <p className="text-xs font-medium text-[var(--color-heading)]">
                          {recommendation.goal.title} needs attention
                        </p>
                        <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                          {recommendation.reason}. Generate a strategy to get started.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* ═══ Generation Modal ═══ */}
      {showGenModal && (
        <GenerateModal
          goals={goals.filter(g => g.status === 'active')}
          strategies={strategies}
          selectedGoalId={genGoalId}
          risk={genRisk}
          generating={generating}
          onGoalChange={setGenGoalId}
          onRiskChange={setGenRisk}
          onGenerate={handleGenerate}
          onClose={() => { setShowGenModal(false); setGenerating(false); }}
        />
      )}
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Strategy Card (expandable)
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface StrategyCardProps {
  strategy: Strategy;
  goalTitle: string;
  metrics?: { ret: string; sharpe: string; dd: string; alpha: string };
  isSelected: boolean;
  onSelect: () => void;
  onPause: () => void;
  onChat: () => void;
}

function StrategyCard({ strategy, goalTitle, metrics, isSelected, onSelect, onPause, onChat }: StrategyCardProps) {
  const m = metrics ?? { ret: '—', sharpe: '—', dd: '—', alpha: '—' };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={isSelected}
      aria-label={strategy.name}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(); } }}
      className={`rounded-xl bg-[var(--color-surface)] cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,0.61,0.36,1)] ${
        isSelected
          ? 'border-2 border-[var(--color-primary)]/40 card-hover-glow shadow-[0_0_0_1px_rgba(25,120,229,0.08),0_8px_24px_-6px_rgba(25,120,229,0.12)]'
          : 'border border-[var(--color-accent)]/25 hover:border-[var(--color-accent)]/40 magnetic-hover'
      }`}
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3.5 group">
        <div className="w-1 self-stretch rounded-full bg-[var(--color-accent)] flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className={`font-semibold truncate transition-all duration-300 ${
              isSelected ? 'text-lg font-bold text-[var(--color-heading)]' : 'text-sm text-[var(--color-heading)]'
            }`}>
              {strategy.name}
            </h3>
            {isSelected && (
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide text-[var(--color-primary)] bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/20">
                Selected
              </span>
            )}
            {!isSelected && (
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full uppercase text-[var(--color-accent)] bg-[var(--color-accent)]/10">
                Active
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-0.5 text-[10px] text-[var(--color-text-muted)] flex-wrap">
            <span className="flex items-center gap-0.5">
              <span className="material-symbols-outlined text-[10px]">flag</span>
              {goalTitle}
            </span>
            <span>v{strategy.currentVersion}</span>
            {strategy.strategyType && (
              <span className="font-bold px-1.5 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
                {STRATEGY_TYPE_LABELS[strategy.strategyType] ?? strategy.strategyType}
              </span>
            )}
            {strategy.primaryTicker && (
              <span className="font-mono font-bold text-[var(--color-heading)]">{strategy.primaryTicker}</span>
            )}
            <span>Updated {formatDate(strategy.updatedAt)}</span>
          </div>
        </div>
        {/* Mini allocation bar (collapsed only) */}
        {!isSelected && (
          <div className="w-24 flex-shrink-0 hidden sm:block">
            <div className="flex gap-0.5 h-1.5 rounded-full overflow-hidden">
              <div className="rounded-l-full bg-[var(--color-accent)]" style={{ width: '45%' }} />
              <div className="bg-[var(--color-accent)]/60" style={{ width: '25%' }} />
              <div className="bg-[var(--color-accent)]/35" style={{ width: '20%' }} />
              <div className="rounded-r-full bg-[var(--color-accent)]/20" style={{ width: '10%' }} />
            </div>
          </div>
        )}
        {isSelected && (
          <a
            href={`/strategies/detail?id=${strategy.id}`}
            className="text-[var(--color-primary)] hover:scale-110 transition-transform no-underline"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="material-symbols-outlined text-lg">arrow_forward</span>
          </a>
        )}
        {!isSelected && (
          <span className="material-symbols-outlined text-[var(--color-text-muted)] text-sm opacity-0 group-hover:opacity-100 transition-opacity">
            chevron_right
          </span>
        )}
      </div>

      {/* Expanded Details — CSS grid expand/collapse */}
      <div className={`expand-collapse ${isSelected ? 'open' : ''}`}>
        <div>
        <div className="px-5 pb-5 pt-1 border-t border-[var(--color-border)]/50">
          {/* Performance metrics */}
          <div className="grid grid-cols-4 gap-3 mb-4 cascade">
            {[
              { label: 'Return', value: m.ret, accent: true },
              { label: 'Sharpe', value: m.sharpe },
              { label: 'Max DD', value: m.dd },
              { label: 'Alpha', value: m.alpha, accent: true },
            ].map(metric => (
              <div key={metric.label} className="rounded-lg bg-[var(--color-surface-inset)] p-2.5">
                <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">{metric.label}</p>
                <p className={`text-sm font-black mt-0.5 ${
                  metric.accent ? 'text-[var(--color-accent)]' : 'text-[var(--color-heading)]'
                }`}>
                  {metric.value}
                </p>
              </div>
            ))}
          </div>

          {/* Allocation bar */}
          <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1.5">Allocation</p>
          <div className="flex gap-0.5 h-2.5 rounded-full overflow-hidden">
            <div className="bg-[var(--color-primary)] rounded-l-full" style={{ width: '45%' }} />
            <div className="bg-[var(--color-primary)]/60" style={{ width: '25%' }} />
            <div className="bg-[var(--color-primary)]/35" style={{ width: '20%' }} />
            <div className="bg-[var(--color-primary)]/20 rounded-r-full" style={{ width: '10%' }} />
          </div>
          <div className="flex items-center gap-4 mt-1.5 text-[10px] text-[var(--color-text-muted)]">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[var(--color-primary)]" /> US Equities 45%</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[var(--color-primary)]/60" /> Bonds 25%</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[var(--color-primary)]/35" /> Intl 20%</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[var(--color-primary)]/20" /> Crypto 10%</span>
          </div>

          {/* Tags + Actions */}
          <div className="flex items-center justify-between mt-3">
            <div className="flex items-center gap-2">
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] font-medium">Moderate Risk</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]">Monthly Rebalance</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={(e) => { e.stopPropagation(); onChat(); }}
                className="px-2.5 py-1 rounded-lg text-[10px] font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10 transition-colors btn-press flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-xs">auto_awesome</span>
                Refine
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onPause(); }}
                className="px-2.5 py-1 rounded-lg text-[10px] font-medium text-[var(--color-warning)] hover:bg-[var(--color-warning)]/10 transition-colors btn-press flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-xs">pause</span>
                Pause
              </button>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Stat Card
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function StatCard({ label, value, accent, badge }: { label: string; value: string | number; accent?: boolean; badge?: string }) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 stat-card">
      <p className="text-xs text-[var(--color-text-muted)]">{label}</p>
      <div className="flex items-baseline gap-2 mt-1">
        <p className="text-2xl font-bold text-[var(--color-heading)] count-reveal">{value}</p>
        {badge && (
          <span className="text-[10px] font-medium text-[var(--color-accent)] bg-[var(--color-accent)]/10 px-2 py-0.5 rounded badge-bounce">
            {badge}
          </span>
        )}
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Goal Dropdown
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function GoalDropdown({ goals, strategies, onSelect }: { goals: Goal[]; strategies: Strategy[]; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press"
      >
        Other Goals
        <span className="material-symbols-outlined text-sm">{open ? 'expand_less' : 'expand_more'}</span>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 w-64 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] shadow-lg py-1.5 z-50 dropdown-enter">
          {goals.map(goal => {
            const count = strategies.filter(s => s.goalId === goal.id).length;
            const active = strategies.filter(s => s.goalId === goal.id && s.status === 'active').length;
            return (
              <button
                key={goal.id}
                onClick={() => { onSelect(goal.id); setOpen(false); }}
                className="w-full flex items-center justify-between px-3 py-2 text-xs hover:bg-[var(--color-surface-inset)] transition-colors text-left"
              >
                <span className="text-[var(--color-heading)] font-medium">{goal.title}</span>
                <span className="text-[var(--color-text-muted)]">
                  {count > 0 ? `${count} strategies` : (
                    <span className="text-[var(--color-warning)]">No strategy</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Generate Modal
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface GenerateModalProps {
  goals: Goal[];
  strategies: Strategy[];
  selectedGoalId: string | null;
  risk: string;
  generating: boolean;
  onGoalChange: (id: string) => void;
  onRiskChange: (risk: string) => void;
  onGenerate: () => void;
  onClose: () => void;
}

function GenerateModal({ goals, strategies, selectedGoalId, risk, generating, onGoalChange, onRiskChange, onGenerate, onClose }: GenerateModalProps) {
  const selectedGoal = goals.find(g => g.id === selectedGoalId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative w-full max-w-lg rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] shadow-2xl scale-in">
        <div className="p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-[var(--color-primary)]">auto_awesome</span>
              <h2 className="text-lg font-bold text-[var(--color-heading)]">Generate Strategy</h2>
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:bg-[var(--color-surface-inset)] transition-colors">
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          {/* Goal Selection */}
          <div className="mb-5">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">Select Goal</label>
            <div className="space-y-2">
              {goals.map(goal => {
                const count = strategies.filter(s => s.goalId === goal.id).length;
                const isSelected = goal.id === selectedGoalId;
                return (
                  <button
                    key={goal.id}
                    onClick={() => onGoalChange(goal.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      isSelected
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/5'
                        : 'border-[var(--color-border)] hover:border-[var(--color-border-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-sm font-medium ${isSelected ? 'text-[var(--color-primary)]' : 'text-[var(--color-heading)]'}`}>
                        {goal.title}
                      </span>
                      <span className="text-[10px] text-[var(--color-text-muted)]">
                        {count} {count === 1 ? 'strategy' : 'strategies'}
                      </span>
                    </div>
                    {goal.targetAmount && (
                      <span className="text-[10px] text-[var(--color-text-muted)]">
                        ${Number(goal.targetAmount).toLocaleString()}
                        {goal.targetDate && ` by ${new Date(goal.targetDate + 'T00:00:00').getFullYear()}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Risk Tolerance */}
          <div className="mb-5">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-2">Risk Tolerance</label>
            <div className="grid grid-cols-3 gap-2">
              {RISK_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  onClick={() => onRiskChange(opt.value)}
                  className={`flex flex-col items-center gap-1 p-3 rounded-lg border text-xs transition-colors btn-press ${
                    risk === opt.value
                      ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/5 text-[var(--color-primary)]'
                      : 'border-[var(--color-border)] text-[var(--color-text-muted)] hover:border-[var(--color-border-hover)]'
                  }`}
                >
                  <span className="material-symbols-outlined text-lg">{opt.icon}</span>
                  <span className="font-medium">{opt.label}</span>
                  <span className="text-[9px] text-[var(--color-text-muted)]">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Info */}
          {selectedGoal && (
            <div className="p-3 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] mb-5">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-sm text-[var(--color-primary)] mt-0.5">info</span>
                <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
                  AI will generate a <span className="font-medium text-[var(--color-heading)]">{risk}</span> strategy for{' '}
                  <span className="font-medium text-[var(--color-heading)]">{selectedGoal.title}</span>, including asset allocation, methodology, and risk parameters. The strategy starts as a <span className="font-medium">draft</span>.
                </p>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between">
            <button
              onClick={onClose}
              disabled={generating}
              className="px-4 py-2 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press"
            >
              Cancel
            </button>
            <button
              onClick={onGenerate}
              disabled={generating || !selectedGoalId}
              className="px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-glow btn-ripple disabled:opacity-50 flex items-center gap-2"
            >
              {generating ? (
                <>
                  <span className="material-symbols-outlined text-lg btn-loading">progress_activity</span>
                  Generating...
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-lg">auto_awesome</span>
                  Generate
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default withErrorBoundary(StrategyManagerInner, 'StrategyManager');
