import { useMemo, useState } from 'react';
import { withErrorBoundary } from './ErrorBoundary';
import {
  computeSectorWeights,
  computeRiskMetrics,
  computeAlignmentScore,
  generatePerformanceData,
  generateAISummary,
  generateQuickTasks,
  getSectorInfo,
  formatUsd,
  formatPct,
  type NPos,
  type TimeRange,
  type SectorWeight,
  type AlignmentScore,
  type RiskMetrics,
  type ChartPoint,
  type AISummaryData,
  type QuickTask,
} from '../lib/portfolio-dashboard-utils.js';

// ─── Types ──────────────────────────────────────────────────

interface NormalizedPortfolio {
  id: string;
  name: string;
  portfolioType: string;
  baseCurrency: string;
  initialCash: string;
  status: string;
  linkedStrategyId: string | null;
  linkedGoalId: string | null;
}

interface NormalizedPosition {
  id: string;
  portfolioId: string;
  symbol: string;
  assetType: string;
  quantity: string;
  costBasis: string;
  currentPrice: string | null;
  marketValue: string | null;
  unrealizedPnl: string | null;
}

interface StrategyRef { id: string; name: string; goalId: string | null; }

interface PortfolioDashboardProps {
  portfolio: NormalizedPortfolio;
  positions: NormalizedPosition[];
  linkedStrategyName: string | null;
  // CRUD handlers from PortfolioManager
  onEditCash?: () => void;
  onAddPosition?: () => void;
  onRemovePosition?: (positionId: string, symbol: string) => void;
  onLinkStrategy?: () => void;
  onUnlinkStrategy?: () => void;
  // Form state passed through
  showAddPosition?: boolean; setShowAddPosition?: (v: boolean) => void;
  addSymbol?: string; setAddSymbol?: (v: string) => void;
  addAssetType?: string; setAddAssetType?: (v: string) => void;
  addQuantity?: string; setAddQuantity?: (v: string) => void;
  addCostBasis?: string; setAddCostBasis?: (v: string) => void;
  onSubmitAddPosition?: () => void;
  showEditCash?: boolean; setShowEditCash?: (v: boolean) => void;
  editCashMode?: string; setEditCashMode?: (v: any) => void;
  editCashAmount?: string; setEditCashAmount?: (v: string) => void;
  onSubmitEditCash?: () => void;
  showLinkStrategy?: boolean; setShowLinkStrategy?: (v: boolean) => void;
  availableStrategies?: StrategyRef[];
  onSelectStrategy?: (id: string) => void;
  portfolioId?: string;
  holdingsSummary?: string;
}

// ─── Main Component ─────────────────────────────────────────

function PortfolioDashboardInner(props: PortfolioDashboardProps) {
  const { portfolio, positions, linkedStrategyName } = props;
  const [timeRange, setTimeRange] = useState<TimeRange>('1M');
  const [sortField, setSortField] = useState<string>('weight');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [dismissedTaskIds, setDismissedTaskIds] = useState<Set<string>>(new Set());
  const [evaluating, setEvaluating] = useState(false);

  // ─── Derived data ───
  const cashPosition = positions.find(p => p.assetType === 'cash');
  const holdingPositions = positions.filter(p => p.assetType !== 'cash');

  const totalValue = useMemo(() => {
    let sum = Number(cashPosition?.quantity ?? 0);
    for (const p of holdingPositions) {
      sum += Number(p.marketValue ?? 0) || (Number(p.quantity) * Number(p.currentPrice ?? 0));
    }
    return sum;
  }, [cashPosition, holdingPositions]);

  const totalReturn = useMemo(() => {
    const invested = Number(portfolio.initialCash);
    return invested > 0 ? ((totalValue - invested) / invested) * 100 : 0;
  }, [totalValue, portfolio.initialCash]);

  const sectorWeights = useMemo(
    () => computeSectorWeights(holdingPositions as NPos[], totalValue),
    [holdingPositions, totalValue],
  );

  const riskMetrics = useMemo(
    () => computeRiskMetrics(holdingPositions as NPos[], totalValue, portfolio.id),
    [holdingPositions, totalValue, portfolio.id],
  );

  const alignmentScore = useMemo(
    () => computeAlignmentScore(portfolio.id, holdingPositions as NPos[], !!portfolio.linkedStrategyId),
    [portfolio.id, holdingPositions, portfolio.linkedStrategyId],
  );

  const perfData = useMemo(
    () => generatePerformanceData(portfolio.id, totalValue, timeRange),
    [portfolio.id, totalValue, timeRange],
  );

  const aiSummary = useMemo(
    () => generateAISummary(holdingPositions as NPos[], sectorWeights, riskMetrics, totalValue, linkedStrategyName),
    [holdingPositions, sectorWeights, riskMetrics, totalValue, linkedStrategyName],
  );

  const quickTasks = useMemo(() => {
    const all = generateQuickTasks({
      positions: holdingPositions as NPos[],
      totalValue,
      alignmentScore,
      riskMetrics,
      sectorWeights,
      strategyName: linkedStrategyName,
      portfolioId: portfolio.id,
      lastRefreshedAt: portfolio.linkedStrategyId ? '2026-03-10T00:00:00Z' : null,
    });
    return all.filter(t => !dismissedTaskIds.has(t.id));
  }, [holdingPositions, totalValue, alignmentScore, riskMetrics, sectorWeights, linkedStrategyName, portfolio.id, portfolio.linkedStrategyId, dismissedTaskIds]);

  const handleDismissTask = (taskId: string) => {
    setDismissedTaskIds(prev => new Set([...prev, taskId]));
  };

  const handleEvaluate = () => {
    setEvaluating(true);
    // Simulate AI evaluation delay, then scroll to AI Summary
    setTimeout(() => {
      setEvaluating(false);
      const el = document.getElementById('ai-summary-panel');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 1500);
  };

  const ASSET_TYPES = ['stock', 'etf', 'bond', 'crypto'];
  const chatHref = `/chat?intent=portfolio-review&portfolio_id=${portfolio.id}&from=portfolio&source=system`;

  // ─── Render ───
  return (
    <div className="space-y-4 stagger">
      {/* 1. Overview Cards with inline actions */}
      <OverviewCards
        totalValue={totalValue}
        totalReturn={totalReturn}
        cashBalance={Number(cashPosition?.quantity ?? 0)}
        strategyName={linkedStrategyName}
        positionCount={holdingPositions.length}
        onEditCash={() => props.setShowEditCash?.(!props.showEditCash)}
        onLinkStrategy={props.onLinkStrategy}
        onUnlinkStrategy={props.onUnlinkStrategy}
        hasStrategy={!!portfolio.linkedStrategyId}
      />

      {/* Edit Cash Inline (shows below overview cards when active) */}
      {props.showEditCash && (
        <div className="p-3 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]" style={{ animation: 'fade-up 250ms ease-out both' }}>
          <div className="flex items-center gap-2">
            <select value={props.editCashMode} onChange={e => props.setEditCashMode?.(e.target.value)}
              className="rounded border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-2 py-1.5 text-xs text-[var(--color-text)] focus:outline-none focus:border-[var(--color-primary)] transition-colors">
              <option value="deposit">Deposit</option>
              <option value="withdraw">Withdraw</option>
            </select>
            <input type="text" value={props.editCashAmount} onChange={e => props.setEditCashAmount?.(e.target.value)}
              placeholder="Amount" autoFocus
              className="flex-1 rounded border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-2 py-1.5 text-xs text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[var(--shadow-focus)] transition-all duration-200" />
            <button onClick={props.onSubmitEditCash} disabled={!props.editCashAmount || Number(props.editCashAmount) <= 0}
              className="rounded bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40 btn-press btn-glow transition-all">Apply</button>
            <button onClick={() => props.setShowEditCash?.(false)}
              className="rounded border border-[var(--color-border)] px-2 py-1.5 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text)] btn-press transition-colors">Cancel</button>
          </div>
        </div>
      )}

      {/* Strategy link picker (shows when linking) */}
      {props.showLinkStrategy && (
        <div className="p-3 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)]" style={{ animation: 'fade-up 250ms ease-out both' }}>
          <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-2">Select Strategy</p>
          {(props.availableStrategies?.length ?? 0) === 0 ? (
            <p className="text-xs text-[var(--color-text-muted)]">No strategies available.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5 stagger-fast">
              {props.availableStrategies?.map(s => (
                <button key={s.id} onClick={() => props.onSelectStrategy?.(s.id)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-xs text-[var(--color-text)] hover:border-[var(--color-primary)] hover:bg-[var(--color-primary)]/5 hover:shadow-[var(--shadow-primary)] transition-all btn-press fade-up">
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <button onClick={() => props.setShowLinkStrategy?.(false)} className="mt-2 text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors">Cancel</button>
        </div>
      )}

      {/* 2. Performance Chart (hero — first thing users scan) */}
      <PerformanceChart
        data={perfData}
        timeRange={timeRange}
        onTimeRangeChange={setTimeRange}
      />

      {/* 3. Compact Action Bar */}
      <div className="flex items-center gap-2 flex-wrap fade-up">
        <button onClick={handleEvaluate} disabled={evaluating}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 text-[10px] font-bold text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10 transition-colors disabled:opacity-50 btn-press">
          {evaluating
            ? <span className="material-symbols-outlined text-sm send-spinner">progress_activity</span>
            : <span className="material-symbols-outlined text-sm">bar_chart</span>}
          {evaluating ? 'Evaluating...' : 'Evaluate'}
        </button>
        <a href={chatHref}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-accent)]/20 bg-[var(--color-accent)]/5 text-[10px] font-bold text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10 transition-colors no-underline btn-press">
          <span className="material-symbols-outlined text-sm">chat</span>
          Discuss with AI
        </a>
        {/* Inline AI recommendation (max 1) */}
        {quickTasks.length > 0 && (() => {
          const t = quickTasks[0];
          return (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--color-warning)]/5 border border-[var(--color-warning)]/20 text-[10px] text-[var(--color-warning)] font-medium ml-auto">
              <span className="material-symbols-outlined text-xs">{t.icon}</span>
              <span className="text-[var(--color-text-muted)]">{t.title}</span>
              {t.chatIntent && (
                <a href={t.chatIntent} className="text-[var(--color-primary)] font-bold no-underline hover:underline ml-1">{t.actionLabel}</a>
              )}
              <button onClick={() => handleDismissTask(t.id)} className="text-[var(--color-text-faint)] hover:text-[var(--color-text-muted)] ml-0.5">
                <span className="material-symbols-outlined text-xs">close</span>
              </button>
            </div>
          );
        })()}
      </div>

      {/* 4. Holdings Table with inline CRUD */}
      <DashboardHoldingsTable
        positions={holdingPositions}
        totalValue={totalValue}
        sortField={sortField}
        sortDir={sortDir}
        onSort={(field) => {
          if (field === sortField) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
          else { setSortField(field); setSortDir('desc'); }
        }}
        onRemovePosition={props.onRemovePosition}
        showAddForm={props.showAddPosition}
        onToggleAddForm={() => props.setShowAddPosition?.(!props.showAddPosition)}
        addFormProps={{
          symbol: props.addSymbol ?? '', setSymbol: props.setAddSymbol,
          assetType: props.addAssetType ?? 'stock', setAssetType: props.setAddAssetType,
          quantity: props.addQuantity ?? '', setQuantity: props.setAddQuantity,
          costBasis: props.addCostBasis ?? '', setCostBasis: props.setAddCostBasis,
          onSubmit: props.onSubmitAddPosition,
          onCancel: () => props.setShowAddPosition?.(false),
          assetTypes: ASSET_TYPES,
        }}
      />

      {/* 5. Strategy Alignment + Risk Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 fade-up">
        <StrategyAlignmentGauge
          score={alignmentScore}
          strategyName={linkedStrategyName}
          onLink={props.onLinkStrategy}
        />
        <RiskDistribution
          sectorWeights={sectorWeights}
          metrics={riskMetrics}
        />
      </div>

      {/* 6. AI Summary */}
      <div id="ai-summary-panel">
        <AISummaryPanel summary={aiSummary} />
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Module 1: Overview Cards
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// Module 1: Overview Cards
// ═══════════════════════════════════════════════════════════════

function OverviewCards({
  totalValue, totalReturn, cashBalance, strategyName, positionCount,
  onEditCash, onLinkStrategy, onUnlinkStrategy, hasStrategy,
}: {
  totalValue: number; totalReturn: number; cashBalance: number;
  strategyName: string | null; positionCount: number;
  onEditCash?: () => void; onLinkStrategy?: () => void; onUnlinkStrategy?: () => void;
  hasStrategy?: boolean;
}) {
  // Mock daily change (deterministic)
  const dailyChange = totalValue * 0.0032;
  const dailyPct = 0.32;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 cascade">
      {/* Total Value — hero card */}
      <div className="bg-gradient-to-br from-[var(--color-primary)]/8 to-[var(--color-surface)] rounded-xl border border-[var(--color-primary)]/20 p-4 fade-up card-lift hover:border-[var(--color-primary)]/40">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">account_balance_wallet</span>
          <span className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Total Value</span>
        </div>
        <p className="text-lg font-bold text-[var(--color-heading)]">{formatUsd(totalValue)}</p>
        <div className="flex items-center gap-1 mt-0.5">
          <span className="material-symbols-outlined text-xs" style={{ color: dailyChange >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
            {dailyChange >= 0 ? 'trending_up' : 'trending_down'}
          </span>
          <span className="text-[10px] font-medium" style={{ color: dailyChange >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
            {dailyChange >= 0 ? '+' : ''}{formatUsd(dailyChange)} ({dailyPct >= 0 ? '+' : ''}{dailyPct.toFixed(2)}%)
          </span>
        </div>
      </div>

      {/* Cash Balance — with edit action */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 fade-up stat-card">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="material-symbols-outlined text-[var(--color-accent)] text-sm">payments</span>
          <span className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Cash Balance</span>
          {onEditCash && (
            <button onClick={onEditCash} className="ml-auto text-[var(--color-text-faint)] hover:text-[var(--color-primary)] transition-colors btn-press" title="Adjust cash">
              <span className="material-symbols-outlined text-xs">edit</span>
            </button>
          )}
        </div>
        <p className="text-lg font-bold text-[var(--color-heading)]">{formatUsd(cashBalance)}</p>
        <span className="text-[10px] text-[var(--color-text-muted)]">
          {totalValue > 0 ? ((cashBalance / totalValue) * 100).toFixed(1) : 0}% of portfolio
        </span>
      </div>

      {/* Active Strategy — with link/unlink */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 fade-up stat-card">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="material-symbols-outlined text-[var(--color-purple)] text-sm">target</span>
          <span className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Strategy</span>
        </div>
        {strategyName ? (
          <>
            <p className="text-sm font-bold text-[var(--color-heading)] truncate">{strategyName}</p>
            <div className="flex items-center gap-1 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-accent)]" />
              <span className="text-[10px] text-[var(--color-accent)] font-medium">Active</span>
              {onUnlinkStrategy && (
                <button onClick={onUnlinkStrategy} className="ml-1 text-[10px] text-[var(--color-text-faint)] hover:text-[var(--color-danger)]">Unlink</button>
              )}
            </div>
          </>
        ) : (
          <>
            {onLinkStrategy ? (
              <button onClick={onLinkStrategy} className="text-xs font-medium text-[var(--color-primary)] hover:underline btn-press transition-colors">Link Strategy</button>
            ) : (
              <p className="text-sm font-medium text-[var(--color-text-muted)]">Not linked</p>
            )}
            <div className="flex items-center gap-1 mt-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-warning)]" />
              <span className="text-[10px] text-[var(--color-warning)] font-medium">Unlinked</span>
            </div>
          </>
        )}
      </div>

      {/* Positions Count */}
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-4 fade-up stat-card">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="material-symbols-outlined text-[var(--color-secondary)] text-sm">pie_chart</span>
          <span className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Positions</span>
        </div>
        <p className="text-lg font-bold text-[var(--color-heading)]">{positionCount}</p>
        <span className="text-[10px] text-[var(--color-text-muted)]">
          {totalReturn >= 0 ? '+' : ''}{totalReturn.toFixed(2)}% total return
        </span>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Module 2: Strategy Alignment Gauge
// ═══════════════════════════════════════════════════════════════

function StrategyAlignmentGauge({
  score, strategyName, onLink,
}: {
  score: AlignmentScore | null;
  strategyName: string | null;
  onLink?: () => void;
}) {
  if (!score) {
    return (
      <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 flex flex-col items-center justify-center text-center min-h-[200px]">
        <span className="material-symbols-outlined text-3xl text-[var(--color-text-faint)] mb-2">link_off</span>
        <p className="text-sm font-medium text-[var(--color-text-muted)] mb-1">No Strategy Linked</p>
        <p className="text-xs text-[var(--color-text-faint)] mb-3 max-w-[200px]">
          Link a strategy to see alignment analysis and AI optimization suggestions.
        </p>
        {onLink && (
          <button onClick={onLink}
            className="rounded-lg bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--color-primary-dark)] transition-colors">
            Link Strategy
          </button>
        )}
      </div>
    );
  }

  const gaugeColor = score.overall >= 70
    ? 'var(--color-accent)' : score.overall >= 50
    ? 'var(--color-warning)' : 'var(--color-danger)';
  const circumference = 2 * Math.PI * 40; // r=40

  const subScores = [
    { label: 'Allocation Fit', value: score.allocationFit, color: 'var(--color-primary)' },
    { label: 'Risk Match', value: score.riskMatch, color: 'var(--color-accent)' },
    { label: 'Sector Drift', value: score.sectorDrift, color: 'var(--color-warning)' },
  ];

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
      <div className="flex items-center gap-2 mb-4">
        <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">verified</span>
        <h3 className="text-xs font-bold text-[var(--color-heading)] uppercase tracking-wider">Strategy Alignment</h3>
        {strategyName && (
          <span className="text-[10px] text-[var(--color-text-faint)] ml-auto truncate max-w-[120px]">{strategyName}</span>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        {/* SVG Gauge */}
        <div className="relative w-24 h-24 shrink-0">
          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 96 96">
            <circle cx="48" cy="48" r="40" fill="none" stroke="var(--color-border-hover)" strokeWidth="6" />
            <circle cx="48" cy="48" r="40" fill="none" stroke={gaugeColor}
              strokeWidth="6" strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - score.overall / 100)}
              className="gauge-animate"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-bold text-[var(--color-heading)]">{score.overall}</span>
            <span className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Score</span>
          </div>
        </div>

        {/* Sub-scores */}
        <div className="flex-1 w-full space-y-3">
          {subScores.map(s => (
            <div key={s.label}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[10px] text-[var(--color-text-muted)] font-medium">{s.label}</span>
                <span className="text-[10px] font-bold text-[var(--color-heading)]">{s.value}</span>
              </div>
              <div className="h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
                <div className="h-full rounded-full progress-bar" style={{ width: `${s.value}%`, backgroundColor: s.color }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Warning banner if score < 70 */}
      {score.overall < 70 && (
        <div className="mt-4 bg-[var(--color-warning)]/5 border border-[var(--color-warning)]/20 rounded-lg p-3 flex items-center gap-2">
          <span className="material-symbols-outlined text-[var(--color-warning)] text-sm">warning</span>
          <p className="text-[10px] text-[var(--color-text-muted)]">
            Portfolio alignment is below target. Consider rebalancing to match your strategy.
          </p>
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Module 3: Risk Distribution
// ═══════════════════════════════════════════════════════════════

function RiskDistribution({
  sectorWeights, metrics,
}: {
  sectorWeights: SectorWeight[];
  metrics: RiskMetrics;
}) {
  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
      <div className="flex items-center gap-2 mb-4">
        <span className="material-symbols-outlined text-sm text-[var(--color-warning)]">shield</span>
        <h3 className="text-xs font-bold text-[var(--color-heading)] uppercase tracking-wider">Risk Distribution</h3>
      </div>

      {/* Sector Exposure Bars */}
      <div className="space-y-2 mb-5">
        {sectorWeights.map(sw => (
          <div key={sw.sector} className="flex items-center gap-2">
            <span className="text-[10px] text-[var(--color-text-muted)] w-24 truncate shrink-0">{sw.sector}</span>
            <div className="flex-1 h-3 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
              <div className="h-full rounded-full progress-bar" style={{ width: `${sw.weight}%`, backgroundColor: sw.color }} />
            </div>
            <span className="text-[10px] font-bold text-[var(--color-heading)] w-10 text-right">{sw.weight.toFixed(0)}%</span>
          </div>
        ))}
      </div>

      {/* Risk Metrics Grid */}
      <div className="grid grid-cols-3 gap-2">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]">
          <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-0.5">HHI Score</p>
          <p className="text-sm font-bold" style={{ color: metrics.hhiColor }}>{(metrics.hhi * 100).toFixed(0)}</p>
          <p className="text-[9px] font-medium" style={{ color: metrics.hhiColor }}>{metrics.hhiLabel}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]">
          <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-0.5">Max Drawdown</p>
          <p className="text-sm font-bold text-[var(--color-danger)]">{(metrics.maxDrawdown * 100).toFixed(1)}%</p>
          <p className="text-[9px] text-[var(--color-text-muted)]">6-month</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]">
          <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-0.5">Style Drift</p>
          <p className="text-sm font-bold text-[var(--color-heading)]">{metrics.styleDrift}%</p>
          <p className="text-[9px] text-[var(--color-text-muted)]">from target</p>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Module 4: Performance Chart (Pure SVG)
// ═══════════════════════════════════════════════════════════════

function PerformanceChart({
  data, timeRange, onTimeRangeChange,
}: {
  data: { portfolio: ChartPoint[]; benchmark: ChartPoint[] };
  timeRange: TimeRange;
  onTimeRangeChange: (r: TimeRange) => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const W = 600, H = 200, PX = 48, PY = 20;
  const chartW = W - PX * 2, chartH = H - PY * 2;

  const allValues = [...data.portfolio, ...data.benchmark].map(p => p.value);
  const minVal = Math.min(...allValues) * 0.995;
  const maxVal = Math.max(...allValues) * 1.005;
  const range = maxVal - minVal || 1;

  const scaleX = (i: number) => PX + (i / Math.max(data.portfolio.length - 1, 1)) * chartW;
  const scaleY = (v: number) => PY + chartH - ((v - minVal) / range) * chartH;

  const portfolioPoints = data.portfolio.map((p, i) => `${scaleX(i)},${scaleY(p.value)}`).join(' ');
  const benchmarkPoints = data.benchmark.map((p, i) => `${scaleX(i)},${scaleY(p.value)}`).join(' ');

  // Area fill polygon (portfolio line + bottom edge)
  const areaPoints = portfolioPoints +
    ` ${scaleX(data.portfolio.length - 1)},${PY + chartH}` +
    ` ${scaleX(0)},${PY + chartH}`;

  // Y-axis labels
  const yLabels = [minVal, minVal + range * 0.5, maxVal].map(v => ({
    y: scaleY(v),
    label: formatUsd(Math.round(v)),
  }));

  // X-axis labels (first, mid, last dates)
  const pts = data.portfolio;
  const xLabels = pts.length > 2 ? [
    { x: scaleX(0), label: pts[0].date.slice(5) },
    { x: scaleX(Math.floor(pts.length / 2)), label: pts[Math.floor(pts.length / 2)].date.slice(5) },
    { x: scaleX(pts.length - 1), label: pts[pts.length - 1].date.slice(5) },
  ] : [];

  const ranges: TimeRange[] = ['1W', '1M', '3M', 'YTD'];

  const hoverPoint = hoverIdx !== null && hoverIdx < pts.length ? pts[hoverIdx] : null;
  const hoverBench = hoverIdx !== null && hoverIdx < data.benchmark.length ? data.benchmark[hoverIdx] : null;

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 section-enter hover-glow-border">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">show_chart</span>
          <h3 className="text-xs font-bold text-[var(--color-heading)] uppercase tracking-wider">Performance</h3>
        </div>
        <div className="flex gap-1 bg-[var(--color-surface-inset)] rounded-lg p-0.5">
          {ranges.map(r => (
            <button key={r} onClick={() => onTimeRangeChange(r)}
              className={`text-[10px] px-2.5 py-1 rounded-md font-bold transition-all duration-200 btn-press ${
                r === timeRange
                  ? 'bg-[var(--color-primary)] text-white shadow-[var(--shadow-primary)]'
                  : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-raised)]'
              }`}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto"
          onMouseMove={(e) => {
            const rect = (e.target as SVGSVGElement).closest('svg')!.getBoundingClientRect();
            const xRatio = (e.clientX - rect.left) / rect.width;
            const idx = Math.round(xRatio * (pts.length - 1));
            setHoverIdx(Math.max(0, Math.min(idx, pts.length - 1)));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.15" />
              <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {yLabels.map((yl, i) => (
            <line key={i} x1={PX} y1={yl.y} x2={W - PX} y2={yl.y}
              stroke="var(--color-border)" strokeWidth="0.5" strokeDasharray="4 4" />
          ))}

          {/* Area fill */}
          <polygon points={areaPoints} fill="url(#areaGrad)" />

          {/* Benchmark line (dashed) */}
          <polyline points={benchmarkPoints}
            fill="none" stroke="var(--color-text-faint)" strokeWidth="1.5" strokeDasharray="4 3" />

          {/* Portfolio line */}
          <polyline points={portfolioPoints}
            fill="none" stroke="var(--color-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ strokeDasharray: '2000', strokeDashoffset: '2000', animation: 'sparkline-draw 1s ease-out 200ms forwards' }} />

          {/* Y-axis labels */}
          {yLabels.map((yl, i) => (
            <text key={i} x={PX - 4} y={yl.y + 3} textAnchor="end"
              fill="var(--color-text-faint)" fontSize="8" fontFamily="Inter, sans-serif">
              {yl.label}
            </text>
          ))}

          {/* X-axis labels */}
          {xLabels.map((xl, i) => (
            <text key={i} x={xl.x} y={H - 4} textAnchor="middle"
              fill="var(--color-text-faint)" fontSize="8" fontFamily="Inter, sans-serif">
              {xl.label}
            </text>
          ))}

          {/* Hover crosshair */}
          {hoverIdx !== null && hoverPoint && (
            <>
              <line x1={scaleX(hoverIdx)} y1={PY} x2={scaleX(hoverIdx)} y2={PY + chartH}
                stroke="var(--color-border-muted)" strokeWidth="1" strokeDasharray="2 2" />
              <circle cx={scaleX(hoverIdx)} cy={scaleY(hoverPoint.value)} r="4"
                fill="var(--color-primary)" stroke="var(--color-surface)" strokeWidth="2" />
              {hoverBench && (
                <circle cx={scaleX(hoverIdx)} cy={scaleY(hoverBench.value)} r="3"
                  fill="var(--color-text-faint)" stroke="var(--color-surface)" strokeWidth="1.5" />
              )}
              {/* Tooltip */}
              <rect x={scaleX(hoverIdx) - 52} y={PY - 2} width="104" height="30" rx="4"
                fill="var(--color-surface-overlay)" stroke="var(--color-border)" strokeWidth="0.5" />
              <text x={scaleX(hoverIdx)} y={PY + 9} textAnchor="middle"
                fill="var(--color-heading)" fontSize="9" fontWeight="700" fontFamily="Inter, sans-serif">
                {formatUsd(hoverPoint.value)}
              </text>
              <text x={scaleX(hoverIdx)} y={PY + 20} textAnchor="middle"
                fill="var(--color-text-faint)" fontSize="7.5" fontFamily="Inter, sans-serif">
                {hoverPoint.date}
              </text>
            </>
          )}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 mt-2 justify-center">
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-[var(--color-primary)] rounded" />
          <span className="text-[10px] text-[var(--color-text-muted)]">Portfolio</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 border-t border-dashed border-[var(--color-text-faint)]" />
          <span className="text-[10px] text-[var(--color-text-muted)]">S&P 500</span>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Module 5: Holdings Table (Sortable)
// ═══════════════════════════════════════════════════════════════

type SortableField = 'symbol' | 'shares' | 'avgCost' | 'price' | 'value' | 'weight' | 'pnl' | 'sector';

interface AddFormProps {
  symbol: string; setSymbol?: (v: string) => void;
  assetType: string; setAssetType?: (v: string) => void;
  quantity: string; setQuantity?: (v: string) => void;
  costBasis: string; setCostBasis?: (v: string) => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  assetTypes: string[];
}

function DashboardHoldingsTable({
  positions, totalValue, sortField, sortDir, onSort,
  onRemovePosition, showAddForm, onToggleAddForm, addFormProps,
}: {
  positions: NormalizedPosition[];
  totalValue: number;
  sortField: string;
  sortDir: 'asc' | 'desc';
  onSort: (field: SortableField) => void;
  onRemovePosition?: (positionId: string, symbol: string) => void;
  showAddForm?: boolean;
  onToggleAddForm?: () => void;
  addFormProps?: AddFormProps;
}) {
  const rows = useMemo(() => {
    const mapped = positions.map(p => {
      const qty = Number(p.quantity);
      const cost = Number(p.costBasis);
      const price = Number(p.currentPrice ?? 0);
      const value = Number(p.marketValue ?? 0) || qty * price;
      const pnl = Number(p.unrealizedPnl ?? 0);
      const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
      const weight = totalValue > 0 ? (value / totalValue) * 100 : 0;
      const { sector } = getSectorInfo(p.symbol);
      return {
        id: p.id,
        symbol: p.symbol,
        shares: qty,
        avgCost: qty > 0 ? cost / qty : 0,
        price,
        value,
        weight,
        pnl,
        pnlPct,
        sector,
      };
    });

    mapped.sort((a, b) => {
      const key = sortField as keyof typeof a;
      const aVal = a[key];
      const bVal = b[key];
      if (typeof aVal === 'string' && typeof bVal === 'string') {
        return sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      return sortDir === 'asc' ? (aVal as number) - (bVal as number) : (bVal as number) - (aVal as number);
    });

    return mapped;
  }, [positions, totalValue, sortField, sortDir]);

  const columns: { key: SortableField; label: string; align: string; hideMobile?: boolean }[] = [
    { key: 'symbol', label: 'Symbol', align: 'text-left' },
    { key: 'shares', label: 'Shares', align: 'text-right' },
    { key: 'avgCost', label: 'Avg Cost', align: 'text-right', hideMobile: true },
    { key: 'price', label: 'Price', align: 'text-right' },
    { key: 'value', label: 'Value', align: 'text-right' },
    { key: 'weight', label: 'Weight', align: 'text-right' },
    { key: 'pnl', label: 'P&L', align: 'text-right' },
    { key: 'sector', label: 'Sector', align: 'text-left', hideMobile: true },
  ];

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] overflow-hidden section-enter hover-glow-border">
      <div className="flex items-center gap-2 px-5 py-3 border-b border-[var(--color-border)]">
        <span className="material-symbols-outlined text-sm text-[var(--color-accent)]">list_alt</span>
        <h3 className="text-xs font-bold text-[var(--color-heading)] uppercase tracking-wider">Holdings</h3>
        <span className="text-[10px] text-[var(--color-text-faint)] ml-auto mr-2">{rows.length} positions</span>
        {onToggleAddForm && (
          <button onClick={onToggleAddForm}
            className="flex items-center gap-1 text-[10px] text-[var(--color-primary)] font-bold hover:underline btn-press transition-colors group">
            <span className="material-symbols-outlined text-xs group-hover:rotate-90 transition-transform duration-200">add</span>Add
          </button>
        )}
      </div>

      {/* Inline Add Position Form */}
      {showAddForm && addFormProps && (
        <div className="px-5 py-2.5 border-b border-[var(--color-border)] bg-[var(--color-surface-inset)]" style={{ animation: 'fade-up 200ms ease-out both' }}>
          <div className="flex items-end gap-2 flex-wrap">
            <div className="w-20">
              <label className="block text-[9px] text-[var(--color-text-faint)] mb-0.5">Symbol</label>
              <input type="text" value={addFormProps.symbol} onChange={e => addFormProps.setSymbol?.(e.target.value)}
                placeholder="AAPL" className="w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none" />
            </div>
            <div className="w-20">
              <label className="block text-[9px] text-[var(--color-text-faint)] mb-0.5">Type</label>
              <select value={addFormProps.assetType} onChange={e => addFormProps.setAssetType?.(e.target.value)}
                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-text)] focus:outline-none">
                {addFormProps.assetTypes.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="w-16">
              <label className="block text-[9px] text-[var(--color-text-faint)] mb-0.5">Qty</label>
              <input type="text" value={addFormProps.quantity} onChange={e => addFormProps.setQuantity?.(e.target.value)}
                placeholder="100" className="w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none" />
            </div>
            <div className="w-20">
              <label className="block text-[9px] text-[var(--color-text-faint)] mb-0.5">Cost</label>
              <input type="text" value={addFormProps.costBasis} onChange={e => addFormProps.setCostBasis?.(e.target.value)}
                placeholder="17500" className="w-full rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none" />
            </div>
            <button onClick={addFormProps.onSubmit}
              disabled={!addFormProps.symbol.trim() || !addFormProps.quantity || !addFormProps.costBasis}
              className="rounded bg-[var(--color-primary)] px-2.5 py-1 text-[10px] font-bold text-white hover:opacity-90 disabled:opacity-40 btn-press btn-glow transition-all">Buy</button>
            <button onClick={addFormProps.onCancel}
              className="text-[var(--color-text-faint)] hover:text-[var(--color-text-muted)]">
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
              {columns.map(col => (
                <th key={col.key}
                  className={`px-4 py-2.5 font-bold cursor-pointer select-none hover:text-[var(--color-text-muted)] transition-colors ${col.align} ${col.hideMobile ? 'hidden sm:table-cell' : ''}`}
                  onClick={() => onSort(col.key)}
                >
                  <span className="inline-flex items-center gap-0.5">
                    {col.label}
                    {sortField === col.key && (
                      <span className="material-symbols-outlined text-[10px] text-[var(--color-primary)]">
                        {sortDir === 'asc' ? 'arrow_upward' : 'arrow_downward'}
                      </span>
                    )}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.symbol} className="border-b border-[var(--color-border)] last:border-0 row-hover">
                <td className="px-4 py-2.5 font-bold text-[var(--color-heading)]">{r.symbol}</td>
                <td className="px-4 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">{r.shares}</td>
                <td className="px-4 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums hidden sm:table-cell">{formatUsd(r.avgCost)}</td>
                <td className="px-4 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">{formatUsd(r.price)}</td>
                <td className="px-4 py-2.5 text-right font-medium text-[var(--color-heading)] tabular-nums">{formatUsd(r.value)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  <span className="bg-[var(--color-surface-inset)] px-1.5 py-0.5 rounded text-[10px] font-bold text-[var(--color-heading)]">
                    {r.weight.toFixed(1)}%
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  <span style={{ color: r.pnl >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }} className="font-medium">
                    {r.pnl >= 0 ? '+' : ''}{formatUsd(r.pnl)}
                  </span>
                  <span className="text-[10px] text-[var(--color-text-faint)] ml-1">
                    ({r.pnlPct >= 0 ? '+' : ''}{r.pnlPct.toFixed(1)}%)
                  </span>
                </td>
                <td className="px-4 py-2.5 text-[var(--color-text-muted)] hidden sm:table-cell">{r.sector}</td>
                {onRemovePosition && (
                  <td className="px-2 py-2.5 text-right">
                    <button onClick={() => onRemovePosition(r.id, r.symbol)}
                      className="text-[var(--color-text-faint)] hover:text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 rounded p-1 transition-all btn-press" title="Sell">
                      <span className="material-symbols-outlined text-sm">sell</span>
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Module 6: AI Summary Panel
// ═══════════════════════════════════════════════════════════════

function AISummaryPanel({ summary }: { summary: AISummaryData }) {
  const sentimentDot: Record<string, string> = {
    positive: 'var(--color-accent)',
    neutral: 'var(--color-text-muted)',
    warning: 'var(--color-warning)',
  };

  const priorityStyle: Record<string, string> = {
    high: 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]',
    medium: 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]',
    low: 'bg-[var(--color-accent)]/10 text-[var(--color-accent)]',
  };

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] border-l-4 border-l-[var(--color-primary)] overflow-hidden section-enter">
      <div className="p-5">
        {/* Header */}
        <div className="flex items-center gap-2 mb-3">
          <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">auto_awesome</span>
          <h3 className="text-xs font-bold text-[var(--color-heading)] uppercase tracking-wider">AI Portfolio Analysis</h3>
          <span className="text-[9px] text-[var(--color-text-faint)] ml-auto">
            {new Date(summary.generatedAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          </span>
        </div>

        {/* Headline */}
        <p className="text-sm font-medium text-[var(--color-heading)] leading-relaxed mb-4">
          {summary.headline}
        </p>

        {/* Key Observations */}
        <div className="mb-4">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Key Observations</p>
          <div className="space-y-2 stagger-fast">
            {summary.observations.map((obs, i) => (
              <div key={i} className="flex items-start gap-2 fade-up">
                <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0" style={{ backgroundColor: sentimentDot[obs.sentiment] }} />
                <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">{obs.text}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Recommendations */}
        <div className="mb-4">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Recommendations</p>
          <div className="space-y-2 stagger-fast">
            {summary.recommendations.map((rec, i) => (
              <div key={i} className="flex items-start gap-2 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)] fade-up hover:border-[var(--color-border-hover)] transition-colors">
                <div className="flex-1">
                  <p className="text-xs text-[var(--color-text)] leading-relaxed">{rec.text}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${priorityStyle[rec.priority]}`}>
                    {rec.priority}
                  </span>
                  <span className="text-[9px] text-[var(--color-accent)] font-bold bg-[var(--color-accent)]/10 px-1.5 py-0.5 rounded-full">
                    {Math.round(rec.confidence * 100)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Next Actions */}
        <div>
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Next Steps</p>
          <ul className="space-y-1">
            {summary.nextActions.map((action, i) => (
              <li key={i} className="flex items-center gap-2 text-xs text-[var(--color-text-muted)]">
                <span className="material-symbols-outlined text-[var(--color-primary)] text-xs">chevron_right</span>
                {action}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default withErrorBoundary(PortfolioDashboardInner, 'PortfolioDashboard');
