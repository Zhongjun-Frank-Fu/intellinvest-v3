/**
 * PortfolioManager — React island for Paper Trading Portfolio CRUD (FEAT-14 v2)
 *
 * Data strategy: all reads/writes flow through the API (Data Architecture v0.2).
 * The demo/emptyDemo/localStorage paths have been removed.
 *
 * Dual-channel UX: structured CRUD via UI, deep analysis via Chat (intent URLs)
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { api, ApiError } from '../lib/api-client';
import type { Portfolio, Position } from '@intellinvest/contracts';
import PortfolioDashboard from './PortfolioDashboard';
import {
  computeSectorWeights,
  computeRiskMetrics,
  computeAlignmentScore,
  generatePerformanceData,
  formatUsd as fmtUsd,
  type NPos,
} from '../lib/portfolio-dashboard-utils.js';

// ─── Types ───────────────────────────────────────────────

interface NormalizedPortfolio {
  id: string;
  name: string;
  portfolioType: string;
  baseCurrency: string;
  initialCash: string;
  status: string;
  linkedStrategyId: string | null;
  linkedGoalId: string | null;
  createdAt: string;
  updatedAt: string;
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

/** Lightweight strategy reference for linking UI */
interface StrategyRef {
  id: string;
  name: string;
  goalId: string | null;
}

function normalizePortfolio(raw: any): NormalizedPortfolio {
  return {
    id: raw.id,
    name: raw.name,
    portfolioType: raw.portfolioType ?? raw.portfolio_type ?? 'paper',
    baseCurrency: raw.baseCurrency ?? raw.base_currency ?? 'USD',
    initialCash: raw.initialCash ?? raw.initial_cash ?? '100000',
    status: raw.status ?? 'active',
    linkedStrategyId: raw.linkedStrategyId ?? raw.linked_strategy_id ?? null,
    linkedGoalId: raw.linkedGoalId ?? raw.linked_goal_id ?? null,
    createdAt: raw.createdAt ?? raw.created_at ?? '',
    updatedAt: raw.updatedAt ?? raw.updated_at ?? '',
  };
}

function normalizePosition(raw: any): NormalizedPosition {
  return {
    id: raw.id,
    portfolioId: raw.portfolioId ?? raw.portfolio_id,
    symbol: raw.symbol,
    assetType: raw.assetType ?? raw.asset_type ?? 'stock',
    quantity: raw.quantity ?? '0',
    costBasis: raw.costBasis ?? raw.cost_basis ?? '0',
    currentPrice: raw.currentPrice ?? raw.current_price ?? null,
    marketValue: raw.marketValue ?? raw.market_value ?? null,
    unrealizedPnl: raw.unrealizedPnl ?? raw.unrealized_pnl ?? null,
  };
}

// ─── Helpers ─────────────────────────────────────────────

const fmt = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
const uid = () => `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const MAX_PORTFOLIOS = 3;
const ASSET_TYPES = ['stock', 'etf', 'bond', 'crypto'] as const;
const CURRENCIES = ['USD', 'CNY', 'EUR'] as const;

// Demo strategies for offline link-strategy picker
const DEMO_STRATEGIES: StrategyRef[] = [
  { id: 'strat-001', name: 'Growth Strategy', goalId: 'goal-001' },
  { id: 'strat-002', name: 'Income Strategy', goalId: 'goal-002' },
  { id: 'strat-003', name: 'Balanced Strategy', goalId: 'goal-001' },
];

// ─── localStorage Store (single source of truth for offline mode) ──

const LS_KEY_PORTFOLIOS = 'intellinvest:portfolios';
const LS_KEY_POSITIONS = 'intellinvest:positions';

const store = {
  getPortfolios(): NormalizedPortfolio[] {
    try {
      const raw = localStorage.getItem(LS_KEY_PORTFOLIOS);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  },
  getPositions(): NormalizedPosition[] {
    try {
      const raw = localStorage.getItem(LS_KEY_POSITIONS);
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  },
  save(portfolios: NormalizedPortfolio[], positions: NormalizedPosition[]) {
    localStorage.setItem(LS_KEY_PORTFOLIOS, JSON.stringify(portfolios));
    localStorage.setItem(LS_KEY_POSITIONS, JSON.stringify(positions));
  },
  isSeeded(): boolean {
    return localStorage.getItem('intellinvest:demo-seeded') === '2'; // v2: 2 portfolios
  },
  markSeeded() {
    localStorage.setItem('intellinvest:demo-seeded', '2');
  },
};

// ─── Props ──────────────────────────────────────────────

interface PortfolioManagerProps {
  /** @deprecated demo prop removed in Data Architecture v0.2 — all data flows through API */
  demo?: boolean;
  /** @deprecated emptyDemo prop removed in Data Architecture v0.2 — all data flows through API */
  emptyDemo?: boolean;
}

type ViewMode = 'list' | 'create' | 'detail';

// ─── Seed data for demo mode ─────────────────────────────

const seedPortfolios: NormalizedPortfolio[] = [
  {
    id: 'demo-1',
    name: 'Growth Portfolio',
    portfolioType: 'paper',
    baseCurrency: 'USD',
    initialCash: '100000',
    status: 'active',
    linkedStrategyId: 'strat-001',
    linkedGoalId: 'goal-001',
    createdAt: '2026-01-15T00:00:00Z',
    updatedAt: '2026-03-20T00:00:00Z',
  },
  {
    id: 'demo-2',
    name: 'Income & Dividends',
    portfolioType: 'paper',
    baseCurrency: 'USD',
    initialCash: '50000',
    status: 'active',
    linkedStrategyId: null,
    linkedGoalId: null,
    createdAt: '2026-02-10T00:00:00Z',
    updatedAt: '2026-03-18T00:00:00Z',
  },
];

const seedPositions: NormalizedPosition[] = [
  // ── Growth Portfolio (demo-1) ──
  { id: 'dp-1', portfolioId: 'demo-1', symbol: 'CASH', assetType: 'cash', quantity: '45000', costBasis: '45000', currentPrice: null, marketValue: null, unrealizedPnl: null },
  { id: 'dp-2', portfolioId: 'demo-1', symbol: 'AAPL', assetType: 'stock', quantity: '100', costBasis: '17500', currentPrice: '195.50', marketValue: '19550', unrealizedPnl: '2050' },
  { id: 'dp-3', portfolioId: 'demo-1', symbol: 'NVDA', assetType: 'stock', quantity: '50', costBasis: '15000', currentPrice: '340.00', marketValue: '17000', unrealizedPnl: '2000' },
  { id: 'dp-4', portfolioId: 'demo-1', symbol: 'BTC', assetType: 'crypto', quantity: '0.25', costBasis: '12500', currentPrice: '62000', marketValue: '15500', unrealizedPnl: '3000' },
  { id: 'dp-5', portfolioId: 'demo-1', symbol: 'BND', assetType: 'etf', quantity: '150', costBasis: '10000', currentPrice: '68.50', marketValue: '10275', unrealizedPnl: '275' },
  // ── Income & Dividends (demo-2) ──
  { id: 'dp-6', portfolioId: 'demo-2', symbol: 'CASH', assetType: 'cash', quantity: '15000', costBasis: '15000', currentPrice: null, marketValue: null, unrealizedPnl: null },
  { id: 'dp-7', portfolioId: 'demo-2', symbol: 'JNJ', assetType: 'stock', quantity: '80', costBasis: '12000', currentPrice: '158.20', marketValue: '12656', unrealizedPnl: '656' },
  { id: 'dp-8', portfolioId: 'demo-2', symbol: 'VWO', assetType: 'etf', quantity: '200', costBasis: '8500', currentPrice: '44.80', marketValue: '8960', unrealizedPnl: '460' },
  { id: 'dp-9', portfolioId: 'demo-2', symbol: 'BND', assetType: 'etf', quantity: '300', costBasis: '10000', currentPrice: '68.50', marketValue: '20550', unrealizedPnl: '550' },
  { id: 'dp-10', portfolioId: 'demo-2', symbol: 'JPM', assetType: 'stock', quantity: '40', costBasis: '6500', currentPrice: '195.00', marketValue: '7800', unrealizedPnl: '1300' },
];

// ─── Toast helper ────────────────────────────────────────

function showToast(msg: string, type: 'success' | 'error' = 'success') {
  const el = document.createElement('div');
  el.className = `fixed bottom-6 right-6 z-[9999] px-4 py-3 rounded-lg text-sm font-medium shadow-lg text-white ${type === 'success' ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-danger)]'}`;
  el.style.cssText = 'transform:translateY(12px);opacity:0;transition:transform 300ms cubic-bezier(0.22,0.61,0.36,1),opacity 300ms ease';
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translateY(0)'; el.style.opacity = '1'; });
  setTimeout(() => { el.style.transform = 'translateY(12px)'; el.style.opacity = '0'; }, 2500);
  setTimeout(() => el.remove(), 2800);
}

// ─── Main Component ──────────────────────────────────────

import { withErrorBoundary } from './ErrorBoundary';

function PortfolioManagerInner(_props: PortfolioManagerProps) {
  const [portfolios, setPortfolios] = useState<NormalizedPortfolio[]>([]);
  const [positions, setPositions] = useState<NormalizedPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);

  // Create form state
  const [createName, setCreateName] = useState('');
  const [createCash, setCreateCash] = useState('100000');
  const [createCurrency, setCreateCurrency] = useState<string>('USD');
  const [createLinkStrategy, setCreateLinkStrategy] = useState<string>(''); // strategy ID to link on create

  // Add position form state
  const [showAddPosition, setShowAddPosition] = useState(false);
  const [addSymbol, setAddSymbol] = useState('');
  const [addQuantity, setAddQuantity] = useState('');
  const [addCostBasis, setAddCostBasis] = useState('');
  const [addAssetType, setAddAssetType] = useState<string>('stock');

  // Edit cash state
  const [showEditCash, setShowEditCash] = useState(false);
  const [editCashAmount, setEditCashAmount] = useState('');
  const [editCashMode, setEditCashMode] = useState<'deposit' | 'withdraw'>('deposit');

  // Delete confirmation state
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // View transition key — increments on view change to trigger CSS animation
  const [viewKey, setViewKey] = useState(0);

  // Detail view tab: Summary (dashboard) vs Manage (CRUD)
  const [detailTab, setDetailTab] = useState<'summary' | 'manage'>('summary');

  // Link strategy state
  const [showLinkStrategy, setShowLinkStrategy] = useState(false);
  const [availableStrategies, setAvailableStrategies] = useState<StrategyRef[]>([]);

  // Animated view transition helper
  const goView = useCallback((next: ViewMode, id?: string | null) => {
    setViewKey(k => k + 1);
    setView(next);
    if (id !== undefined) setSelectedId(id);
  }, []);

  // ─── Data loading ──────────────────────────────────────

  /** Read portfolios and positions from API */
  const loadPortfolios = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.portfolio.list(1, 10);
      const list = (res.items ?? (res as any).data?.portfolios ?? []).map(normalizePortfolio);
      setPortfolios(list);

      // Load positions for all portfolios
      const allPositions: NormalizedPosition[] = [];
      for (const p of list) {
        try {
          const posRes = await api.portfolio.positions(p.id);
          const pos = ((posRes.data as any)?.positions ?? []).map(normalizePosition);
          allPositions.push(...pos);
        } catch { /* ignore */ }
      }
      setPositions(allPositions);
    } catch (e) {
      // On auth error (401/500 when not logged in), show empty state instead of error
      const msg = e instanceof ApiError ? e.message : String(e);
      if (msg.includes('401') || msg.includes('500') || msg.includes('Unauthorized')) {
        setPortfolios([]);
        setPositions([]);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadPortfolios(); }, [loadPortfolios]);

  // Auto-expand first portfolio card on initial load
  useEffect(() => {
    if (portfolios.length > 0 && expandedCardId === null && view === 'list') {
      setExpandedCardId(portfolios[0].id);
    }
  }, [portfolios.length]);

  // ─── Listen for external "create portfolio" event (from Quick Actions sidebar) ──
  useEffect(() => {
    const handler = () => {
      if (portfolios.length < MAX_PORTFOLIOS) {
        goView('create');
      } else {
        showToast(`Maximum ${MAX_PORTFOLIOS} portfolios reached`, 'error');
      }
    };
    window.addEventListener('portfolio:create', handler);
    return () => window.removeEventListener('portfolio:create', handler);
  }, [portfolios.length]);

  // ─── Listen for external link/unlink events (from StrategyPortfolioLink) ──
  useEffect(() => {
    const handleExternalLink = () => { loadPortfolios(); };
    window.addEventListener('portfolio:linked', handleExternalLink);
    window.addEventListener('portfolio:unlinked', handleExternalLink);
    return () => {
      window.removeEventListener('portfolio:linked', handleExternalLink);
      window.removeEventListener('portfolio:unlinked', handleExternalLink);
    };
  }, [loadPortfolios]);

  // ─── Load available strategies (for link picker) ─────────
  const loadStrategies = useCallback(async () => {
    try {
      const res = await api.request<any>('GET', '/strategies?page=1&page_size=20');
      const list = (res.data?.strategies ?? []).map((s: any) => ({
        id: s.id,
        name: s.name,
        goalId: s.goal_id ?? s.goalId ?? null,
      }));
      setAvailableStrategies(list);
    } catch {
      setAvailableStrategies([]);
    }
  }, []);


  // ─── Portfolio CRUD ────────────────────────────────────

  const handleCreate = async () => {
    if (!createName.trim()) return;

    try {
      const res = await api.portfolio.create({
        name: createName.trim(),
        initial_cash: createCash,
        base_currency: createCurrency,
      });
      const created = (res.data as any)?.portfolio;
      // Link strategy if selected
      if (createLinkStrategy && created?.id) {
        try {
          await api.portfolio.linkStrategy(created.id, createLinkStrategy);
        } catch { /* non-critical */ }
      }
      showToast('Portfolio created');
      setCreateName('');
      setCreateCash('100000');
      setCreateLinkStrategy('');
      await loadPortfolios();
      // Navigate to detail
      if (created?.id) {
        goView('detail', created.id);
      } else {
        goView('list');
      }
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Create failed', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    const portfolio = portfolios.find(p => p.id === id);
    if (!portfolio) return;

    try {
      await api.portfolio.delete(id);
      showToast('Portfolio deleted');
      setDeleteConfirmId(null);
      if (selectedId === id) goView('list', null);
      await loadPortfolios();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Delete failed', 'error');
    }
  };

  const handleAddPosition = async () => {
    if (!selectedId || !addSymbol.trim() || !addQuantity || !addCostBasis) return;

    try {
      await api.portfolio.addPosition(selectedId, {
        symbol: addSymbol.toUpperCase().trim(),
        asset_type: addAssetType,
        quantity: addQuantity,
        cost_basis: addCostBasis,
      });
      showToast(`${addSymbol.toUpperCase()} added`);
      setShowAddPosition(false);
      setAddSymbol('');
      setAddQuantity('');
      setAddCostBasis('');
      await loadPortfolios();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Add position failed', 'error');
    }
  };

  const handleRemovePosition = async (positionId: string, symbol: string) => {
    if (!selectedId) return;

    try {
      await api.portfolio.removePosition(selectedId, positionId);
      showToast(`${symbol} sold`);
      await loadPortfolios();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Remove failed', 'error');
    }
  };

  // ─── Edit Cash ──────────────────────────────────────────

  const handleEditCash = () => {
    if (!selectedId || !editCashAmount) return;
    const amount = Number(editCashAmount);
    if (isNaN(amount) || amount <= 0) { showToast('Enter a valid amount', 'error'); return; }

    const cashPos = positions.find(p => p.portfolioId === selectedId && p.symbol === 'CASH');
    if (!cashPos) return;

    const currentCash = Number(cashPos.quantity);
    if (editCashMode === 'withdraw' && amount > currentCash) {
      showToast('Insufficient cash to withdraw', 'error');
      return;
    }

    const newCash = editCashMode === 'deposit' ? currentCash + amount : currentCash - amount;
    const newInitialCash = editCashMode === 'deposit'
      ? Number(selected?.initialCash ?? 0) + amount
      : Number(selected?.initialCash ?? 0) - amount;

    // Update CASH position + portfolio initial_cash via API
    api.portfolio.updatePosition(selectedId, cashPos.id, { quantity: String(newCash), cost_basis: String(newCash) })
      .then(() => api.portfolio.update(selectedId, { initial_cash: String(newInitialCash) } as any))
      .then(() => loadPortfolios())
      .catch(() => showToast('Failed to update cash', 'error'));

    showToast(`${editCashMode === 'deposit' ? 'Deposited' : 'Withdrew'} ${fmt(amount)}`);
    setShowEditCash(false);
    setEditCashAmount('');
  };

  // ─── Link / Unlink Strategy ──────────────────────────────

  const handleLinkStrategy = async (strategyId: string) => {
    if (!selectedId) return;

    try {
      await api.portfolio.linkStrategy(selectedId, strategyId);
      showToast('Strategy linked');
      setShowLinkStrategy(false);
      await loadPortfolios();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Link failed', 'error');
    }
  };

  const handleUnlinkStrategy = async () => {
    if (!selectedId) return;

    try {
      await api.portfolio.unlinkStrategy(selectedId);
      showToast('Strategy unlinked');
      await loadPortfolios();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Unlink failed', 'error');
    }
  };

  // ─── Computed values ───────────────────────────────────

  const selected = portfolios.find(p => p.id === selectedId) ?? null;
  const selectedPositions = positions.filter(p => p.portfolioId === selectedId);
  const cashPosition = selectedPositions.find(p => p.symbol === 'CASH');
  const holdingPositions = selectedPositions.filter(p => p.symbol !== 'CASH');

  const totalValue = selectedPositions.reduce((sum, p) => {
    if (p.symbol === 'CASH') return sum + Number(p.quantity);
    return sum + (p.marketValue ? Number(p.marketValue) : Number(p.costBasis));
  }, 0);

  const totalCost = Number(selected?.initialCash ?? 0);
  const totalReturn = totalCost > 0 ? ((totalValue - totalCost) / totalCost) * 100 : 0;

  // Holdings summary for Chat intent URLs
  const holdingsSummary = holdingPositions.map(p => `${p.symbol}:${p.quantity}`).join(',');

  // Find linked strategy name
  const linkedStrategyName = selected?.linkedStrategyId
    ? (availableStrategies.find(s => s.id === selected.linkedStrategyId)?.name ?? 'Strategy')
    : null;

  // ─── Loading / Error states ────────────────────────────

  if (loading) {
    return (
      <div className="space-y-4 stagger">
        {[1, 2, 3].map(i => (
          <div key={i} className="h-24 rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] fade-up overflow-hidden relative">
            <div className="absolute inset-0 skeleton" />
            <div className="p-5 flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-surface-inset)]" style={{ animation: 'skeleton-pulse 1.5s ease-in-out infinite' }} />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-32 rounded bg-[var(--color-surface-inset)]" style={{ animation: 'skeleton-pulse 1.5s ease-in-out infinite' }} />
                <div className="h-2.5 w-48 rounded bg-[var(--color-surface-inset)]" style={{ animation: 'skeleton-pulse 1.5s ease-in-out infinite 150ms' }} />
              </div>
              <div className="h-5 w-20 rounded bg-[var(--color-surface-inset)]" style={{ animation: 'skeleton-pulse 1.5s ease-in-out infinite 300ms' }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-6 text-center">
        <span className="material-symbols-outlined text-[var(--color-danger)] text-3xl mb-2">error</span>
        <p className="text-sm text-[var(--color-danger)]">{error}</p>
        <button onClick={() => { setError(null); loadPortfolios(); }}
          className="mt-3 px-4 py-2 rounded-lg bg-[var(--color-primary)] text-white text-xs font-medium hover:opacity-90">
          Retry
        </button>
      </div>
    );
  }

  // ─── Create View ───────────────────────────────────────

  if (view === 'create') {
    // Load strategies for link picker when entering create view
    if (availableStrategies.length === 0) loadStrategies();

    return (
      <div key={viewKey} className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-6 section-enter">
        <div className="flex items-center gap-2 mb-6">
          <button onClick={() => goView('list')} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors btn-press rounded-lg p-1">
            <span className="material-symbols-outlined text-lg">arrow_back</span>
          </button>
          <h2 className="text-base font-semibold text-[var(--color-heading)]">Create Paper Portfolio</h2>
        </div>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--color-text-muted)] mb-1.5">Portfolio Name</label>
            <input type="text" value={createName} onChange={e => setCreateName(e.target.value)}
              placeholder="e.g. Growth Portfolio"
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[var(--shadow-focus)] transition-all duration-200" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--color-text-muted)] mb-1.5">Initial Cash</label>
              <input type="text" value={createCash} onChange={e => setCreateCash(e.target.value)}
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[var(--shadow-focus)] transition-all duration-200" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--color-text-muted)] mb-1.5">Currency</label>
              <select value={createCurrency} onChange={e => setCreateCurrency(e.target.value)}
                className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[var(--shadow-focus)] transition-all duration-200">
                {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          {/* Link Strategy on Create (optional) */}
          <div>
            <label className="block text-xs font-medium text-[var(--color-text-muted)] mb-1.5">
              Link to Strategy <span className="text-[var(--color-text-faint)]">(optional)</span>
            </label>
            <select value={createLinkStrategy} onChange={e => setCreateLinkStrategy(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[var(--shadow-focus)] transition-all duration-200">
              <option value="">No strategy</option>
              {availableStrategies.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <p className="text-[10px] text-[var(--color-text-faint)] mt-1">
              Link a strategy to enable AI-powered portfolio evaluation and task generation.
            </p>
          </div>

          <div className="flex gap-3 pt-2">
            <button onClick={() => goView('list')}
              className="flex-1 rounded-lg border border-[var(--color-border)] px-4 py-2.5 text-sm text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] transition-colors btn-press">
              Cancel
            </button>
            <button onClick={handleCreate} disabled={!createName.trim()}
              className="flex-1 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40 transition-all btn-press btn-glow">
              Create Portfolio
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Detail View ───────────────────────────────────────

  if (view === 'detail' && selected) {
    return (
      <div key={viewKey} className="space-y-4 section-enter">
        {/* Minimal Header: back + name + delete */}
        <div className="flex items-center gap-2">
          <button onClick={() => { goView('list', null); setShowEditCash(false); setShowLinkStrategy(false); setShowAddPosition(false); }}
            className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition-colors btn-press rounded-lg p-1 group">
            <span className="material-symbols-outlined text-lg group-hover:-translate-x-0.5 transition-transform">arrow_back</span>
          </button>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--color-heading)]">{selected.name}</h2>
              <span className="shrink-0 flex items-center gap-0.5 text-[9px] bg-[var(--color-surface-inset)] px-1.5 py-0.5 rounded-full font-bold text-[var(--color-text-muted)]">
                <span className="material-symbols-outlined text-[10px]">{selected.portfolioType === 'paper' ? 'science' : 'account_balance'}</span>
                {selected.portfolioType === 'paper' ? 'Paper' : 'Broker'}
              </span>
            </div>
            <p className="text-xs text-[var(--color-text-muted)]">{selected.baseCurrency}</p>
          </div>
          {deleteConfirmId === selected.id ? (
            <div className="flex items-center gap-2" style={{ animation: 'fade-up 200ms ease-out both' }}>
              <span className="text-[10px] text-[var(--color-danger)]">Delete{selected.linkedStrategyId ? ' & unlink' : ''}?</span>
              <button onClick={() => handleDelete(selected.id)}
                className="rounded-md bg-[var(--color-danger)] px-2.5 py-1 text-[10px] font-medium text-white hover:opacity-90 btn-press transition-opacity">Yes</button>
              <button onClick={() => setDeleteConfirmId(null)}
                className="rounded-md border border-[var(--color-border)] px-2.5 py-1 text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text)] btn-press transition-colors">No</button>
            </div>
          ) : (
            <button onClick={() => setDeleteConfirmId(selected.id)}
              className="text-[var(--color-text-faint)] hover:text-[var(--color-danger)] rounded-lg p-1.5 transition-colors btn-press" title="Delete portfolio">
              <span className="material-symbols-outlined text-lg">delete</span>
            </button>
          )}
        </div>

        {/* Dashboard — single unified view */}
        <PortfolioDashboard
          portfolio={selected}
          positions={selectedPositions}
          linkedStrategyName={linkedStrategyName}
          onEditCash={handleEditCash}
          onAddPosition={handleAddPosition}
          onRemovePosition={handleRemovePosition}
          onLinkStrategy={() => { setShowLinkStrategy(true); loadStrategies(); }}
          onUnlinkStrategy={handleUnlinkStrategy}
          showAddPosition={showAddPosition}
          setShowAddPosition={setShowAddPosition}
          addSymbol={addSymbol} setAddSymbol={setAddSymbol}
          addAssetType={addAssetType} setAddAssetType={setAddAssetType}
          addQuantity={addQuantity} setAddQuantity={setAddQuantity}
          addCostBasis={addCostBasis} setAddCostBasis={setAddCostBasis}
          onSubmitAddPosition={handleAddPosition}
          showEditCash={showEditCash} setShowEditCash={setShowEditCash}
          editCashMode={editCashMode} setEditCashMode={setEditCashMode}
          editCashAmount={editCashAmount} setEditCashAmount={setEditCashAmount}
          onSubmitEditCash={handleEditCash}
          showLinkStrategy={showLinkStrategy} setShowLinkStrategy={setShowLinkStrategy}
          availableStrategies={availableStrategies}
          onSelectStrategy={handleLinkStrategy}
          portfolioId={selectedId ?? ''}
          holdingsSummary={holdingsSummary}
        />
      </div>
    );
  }
  // ─── List View (default) ───────────────────────────────

  return (
    <div key={viewKey} className="space-y-4 page-enter">
      {/* Header + Create Button */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-[var(--color-heading)]">Paper Portfolios</h2>
          <p className="text-xs text-[var(--color-text-muted)]">{portfolios.length} of {MAX_PORTFOLIOS} portfolios</p>
        </div>
        {portfolios.length < MAX_PORTFOLIOS && (
          <button onClick={() => goView('create')}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-medium text-white btn-press btn-glow btn-ripple group">
            <span className="material-symbols-outlined text-sm btn-icon-hover">add</span>
            New Portfolio
          </button>
        )}
      </div>

      {/* Empty State */}
      {portfolios.length === 0 && (
        <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-10 text-center" style={{ animation: 'scale-reveal 400ms cubic-bezier(0.22,0.61,0.36,1) both 100ms' }}>
          <span className="material-symbols-outlined text-4xl text-[var(--color-text-faint)] mb-3">cases</span>
          <h3 className="text-sm font-semibold text-[var(--color-heading)] mb-1">No Portfolios Yet</h3>
          <p className="text-xs text-[var(--color-text-muted)] mb-4 max-w-xs mx-auto">
            Create a paper trading portfolio to practice investing with virtual cash. No real money involved.
          </p>
          <div className="flex items-center justify-center gap-3">
            <button onClick={() => goView('create')}
              className="rounded-lg bg-[var(--color-primary)] px-5 py-2.5 text-xs font-medium text-white hover:opacity-90 btn-press btn-glow transition-all">
              Create Your First Portfolio
            </button>
          </div>
        </div>
      )}

      {/* Portfolio Cards with expandable detail */}
      {portfolios.map(p => {
        const pPositions = positions.filter(pos => pos.portfolioId === p.id);
        const pHoldings = pPositions.filter(pos => pos.symbol !== 'CASH');
        const pCash = pPositions.find(pos => pos.symbol === 'CASH');
        const pTotal = pPositions.reduce((sum, pos) => {
          if (pos.symbol === 'CASH') return sum + Number(pos.quantity);
          return sum + (pos.marketValue ? Number(pos.marketValue) : Number(pos.costBasis));
        }, 0);
        const pReturn = Number(p.initialCash) > 0
          ? ((pTotal - Number(p.initialCash)) / Number(p.initialCash)) * 100
          : 0;
        const isDeleting = deleteConfirmId === p.id;
        const isExpanded = expandedCardId === p.id;
        const stratName = p.linkedStrategyId ? (DEMO_STRATEGIES.find(s => s.id === p.linkedStrategyId)?.name ?? 'Strategy') : null;

        // Computed preview data (only when expanded — but useMemo not available in map, so compute inline)
        const sectorWeights = isExpanded ? computeSectorWeights(pHoldings as NPos[], pTotal) : [];
        const riskMetrics = isExpanded ? computeRiskMetrics(pHoldings as NPos[], pTotal, p.id) : null;
        const alignment = isExpanded ? computeAlignmentScore(p.id, pHoldings as NPos[], !!p.linkedStrategyId) : null;
        const perfData = isExpanded ? generatePerformanceData(p.id, pTotal, '1M') : null;

        return (
          <div key={p.id}
            style={{ animationDelay: `${portfolios.indexOf(p) * 60}ms` }}
            className={`bg-[var(--color-surface)] rounded-xl fade-up ${isExpanded ? 'border-2 border-[var(--color-primary)]/40 is-selected' : 'border border-[var(--color-border)] card-hover-glow'}`}>

            {/* Card Header (always visible — clickable to expand) */}
            <button
              onClick={() => setExpandedCardId(isExpanded ? null : p.id)}
              className="w-full text-left p-5 flex items-center gap-3 group cursor-pointer"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  <h3 className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-primary)] transition-colors truncate">{p.name}</h3>
                  <span className="shrink-0 flex items-center gap-0.5 text-[9px] bg-[var(--color-surface-inset)] px-1.5 py-0.5 rounded-full font-bold text-[var(--color-text-muted)]">
                    <span className="material-symbols-outlined text-[10px]">{p.portfolioType === 'paper' ? 'science' : 'account_balance'}</span>
                    {p.portfolioType === 'paper' ? 'Paper' : 'Broker'}
                  </span>
                  {p.linkedStrategyId ? (
                    <span className="shrink-0 flex items-center gap-0.5 text-[9px] text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-1.5 py-0.5 rounded-full font-bold">
                      <span className="material-symbols-outlined text-[10px]">link</span>{stratName}
                    </span>
                  ) : (
                    <span className="shrink-0 flex items-center gap-0.5 text-[9px] text-[var(--color-warning)] bg-[var(--color-warning)]/10 px-1.5 py-0.5 rounded-full font-bold border border-dashed border-[var(--color-warning)]/30">
                      <span className="material-symbols-outlined text-[10px]">link_off</span>Unlinked
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-[var(--color-text-faint)]">{p.baseCurrency} · {pHoldings.length} positions</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-base font-bold text-[var(--color-heading)] tabular-nums">{fmt(pTotal)}</p>
                <p className="text-[10px] font-medium tabular-nums" style={{ color: pReturn >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                  {pReturn >= 0 ? '+' : ''}{pReturn.toFixed(2)}%
                </p>
              </div>
              <span className={`material-symbols-outlined text-[var(--color-text-faint)] text-lg transition-transform duration-200 shrink-0 ${isExpanded ? 'rotate-180' : ''}`}>
                expand_more
              </span>
            </button>

            {/* Mini allocation bar (always visible) */}
            {pTotal > 0 && pHoldings.length > 0 && (
              <div className="px-5 pb-3 -mt-1">
                <div className="h-1.5 rounded-full overflow-hidden flex bg-[var(--color-surface-inset)]">
                  {pHoldings.map((pos, i) => {
                    const w = ((pos.marketValue ? Number(pos.marketValue) : Number(pos.costBasis)) / pTotal) * 100;
                    const colors = ['var(--color-primary)', 'var(--color-accent)', 'var(--color-warning)', 'var(--color-danger)', 'var(--color-purple)'];
                    return <div key={pos.id} style={{ width: `${w}%`, backgroundColor: colors[i % colors.length] }} className="transition-all duration-500" />;
                  })}
                </div>
              </div>
            )}

            {/* Expandable Detail Preview */}
            <div className={`card-expandable ${isExpanded ? 'is-open' : ''}`}>
              <div className="card-expandable-inner">
                <div className="px-5 pb-5 space-y-3 border-t border-[var(--color-border)] stagger-fast">

                  {/* Performance Sparkline (SVG — prominent) */}
                  {perfData && (
                    <div className="pt-3 fade-up">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">30-Day Performance</span>
                        <span className="text-[10px] font-bold tabular-nums" style={{ color: pReturn >= 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                          {pReturn >= 0 ? '+' : ''}{pReturn.toFixed(2)}%
                        </span>
                      </div>
                      <svg viewBox="0 0 300 100" className="w-full h-20">
                        <defs>
                          <linearGradient id={`grad-${p.id}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.15" />
                            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0" />
                          </linearGradient>
                        </defs>
                        {(() => {
                          const pts = perfData.portfolio;
                          const bpts = perfData.benchmark;
                          if (pts.length < 2) return null;
                          const allVals = [...pts.map(p => p.value), ...bpts.map(p => p.value)];
                          const mn = Math.min(...allVals) * 0.998, mx = Math.max(...allVals) * 1.002, rng = mx - mn || 1;
                          const sx = (i: number) => (i / (pts.length - 1)) * 300;
                          const sy = (v: number) => 92 - ((v - mn) / rng) * 84;
                          const line = pts.map((pt, i) => `${sx(i)},${sy(pt.value)}`).join(' ');
                          const bLine = bpts.map((pt, i) => `${sx(i)},${sy(pt.value)}`).join(' ');
                          const area = line + ` 300,95 0,95`;
                          return <>
                            <polygon points={area} fill={`url(#grad-${p.id})`} />
                            <polyline points={bLine} fill="none" stroke="var(--color-text-faint)" strokeWidth="1" strokeDasharray="3 3" opacity="0.5"
                              style={{ strokeDashoffset: '600', animation: 'sparkline-draw 1s ease-out 200ms forwards' }} />
                            <polyline points={line} fill="none" stroke="var(--color-primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
                              style={{ strokeDasharray: '600', strokeDashoffset: '600', animation: 'sparkline-draw 800ms ease-out 100ms forwards' }} />
                          </>;
                        })()}
                      </svg>
                      <div className="flex items-center gap-3 justify-end -mt-0.5">
                        <span className="flex items-center gap-1 text-[8px] text-[var(--color-text-faint)]"><span className="w-2.5 h-0.5 bg-[var(--color-primary)] rounded" />Portfolio</span>
                        <span className="flex items-center gap-1 text-[8px] text-[var(--color-text-faint)]"><span className="w-2.5 h-0.5 border-t border-dashed border-[var(--color-text-faint)]" />S&P 500</span>
                      </div>
                    </div>
                  )}

                  {/* Compact Metrics Row */}
                  <div className="flex items-center gap-2 flex-wrap fade-up">
                    {/* Alignment — compact pill */}
                    {alignment ? (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold"
                        style={{
                          color: alignment.overall >= 70 ? 'var(--color-accent)' : alignment.overall >= 50 ? 'var(--color-warning)' : 'var(--color-danger)',
                          borderColor: alignment.overall >= 70 ? 'var(--color-accent)' : alignment.overall >= 50 ? 'var(--color-warning)' : 'var(--color-danger)',
                          backgroundColor: `color-mix(in srgb, ${alignment.overall >= 70 ? 'var(--color-accent)' : alignment.overall >= 50 ? 'var(--color-warning)' : 'var(--color-danger)'} 8%, transparent)`,
                        }}>
                        <span className="material-symbols-outlined text-xs">verified</span>
                        Alignment {alignment.overall}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--color-surface-inset)] border border-[var(--color-border)] text-[10px] text-[var(--color-text-muted)]">
                        <span className="material-symbols-outlined text-xs">link_off</span>No strategy
                      </span>
                    )}
                    {/* Concentration pill */}
                    {riskMetrics && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--color-surface-inset)] border border-[var(--color-border)] text-[10px] font-bold" style={{ color: riskMetrics.hhiColor }}>
                        <span className="material-symbols-outlined text-xs">shield</span>{riskMetrics.hhiLabel}
                      </span>
                    )}
                    {/* Cash pill */}
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--color-surface-inset)] border border-[var(--color-border)] text-[10px] font-bold text-[var(--color-heading)]">
                      <span className="material-symbols-outlined text-xs">payments</span>
                      {fmt(Number(pCash?.quantity ?? 0))}
                      <span className="text-[var(--color-text-faint)] font-normal">{pTotal > 0 ? ((Number(pCash?.quantity ?? 0) / pTotal) * 100).toFixed(0) : 0}%</span>
                    </span>
                  </div>

                  {/* Top Holdings */}
                  {pHoldings.length > 0 && (
                    <div className="fade-up">
                      <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold mb-1.5">Top Holdings</p>
                      <div className="flex flex-wrap gap-1.5">
                        {pHoldings.slice(0, 5).map((pos, i) => {
                          const val = Number(pos.marketValue ?? pos.costBasis);
                          const w = pTotal > 0 ? ((val / pTotal) * 100).toFixed(0) : '0';
                          const colors = ['var(--color-primary)', 'var(--color-accent)', 'var(--color-warning)', 'var(--color-danger)', 'var(--color-purple)'];
                          return (
                            <span key={pos.id} className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--color-surface)] border border-[var(--color-border)] text-[10px]">
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: colors[i % colors.length] }} />
                              <span className="font-bold text-[var(--color-heading)]">{pos.symbol}</span>
                              <span className="text-[var(--color-text-faint)]">{w}%</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Sector Exposure Mini Bars */}
                  {sectorWeights.length > 0 && (
                    <div className="fade-up">
                      <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold mb-1.5">Sectors</p>
                      <div className="flex gap-1 h-2 rounded-full overflow-hidden bg-[var(--color-surface-inset)]">
                        {sectorWeights.map(sw => (
                          <div key={sw.sector} style={{ width: `${sw.weight}%`, backgroundColor: sw.color }} className="rounded-full" title={`${sw.sector}: ${sw.weight.toFixed(0)}%`} />
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1">
                        {sectorWeights.map(sw => (
                          <span key={sw.sector} className="flex items-center gap-1 text-[8px] text-[var(--color-text-faint)]">
                            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: sw.color }} />
                            {sw.sector} {sw.weight.toFixed(0)}%
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Action Row */}
                  {isDeleting ? (
                    <div className="flex items-center gap-2 p-2 rounded-lg bg-[var(--color-danger)]/5 border border-[var(--color-danger)]/20 fade-up" style={{ animation: 'fade-up 200ms ease-out both' }}>
                      <span className="text-[10px] text-[var(--color-danger)] flex-1">
                        Delete "{p.name}"{p.linkedStrategyId ? ' and unlink strategy' : ''}?
                      </span>
                      <button onClick={() => handleDelete(p.id)}
                        className="rounded-md bg-[var(--color-danger)] px-3 py-1 text-[10px] font-medium text-white hover:opacity-90 btn-press transition-opacity">Delete</button>
                      <button onClick={() => setDeleteConfirmId(null)}
                        className="rounded-md border border-[var(--color-border)] px-3 py-1 text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-text)] btn-press transition-colors">Cancel</button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 pt-1 fade-up">
                      <button
                        onClick={() => goView('detail', p.id)}
                        className="flex-1 flex items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-medium text-white btn-press btn-glow btn-ripple group">
                        <span className="material-symbols-outlined text-sm icon-lift-hover">open_in_new</span>
                        Open Dashboard
                      </button>
                      <a href={`/chat?intent=portfolio-review&portfolio_id=${p.id}&from=portfolio&source=system`}
                        className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 hover:bg-[var(--color-primary)]/5 no-underline btn-press btn-ripple"
                        title="Discuss with AI">
                        <span className="material-symbols-outlined text-sm icon-lift-hover">chat</span>
                      </a>
                      <button onClick={() => setDeleteConfirmId(p.id)}
                        className="rounded-lg border border-[var(--color-border)] px-3 py-2 text-[var(--color-text-faint)] hover:text-[var(--color-danger)] hover:border-[var(--color-danger)]/30 hover:bg-[var(--color-danger)]/5 btn-press btn-ripple"
                        title="Delete">
                        <span className="material-symbols-outlined text-sm">delete</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* AI Chat CTA */}
      <div className="bg-gradient-to-r from-[var(--color-primary)]/5 to-[var(--color-accent)]/5 rounded-xl border border-[var(--color-primary)]/20 p-4 flex items-center gap-3">
        <span className="material-symbols-outlined text-[var(--color-primary)] text-xl">smart_toy</span>
        <div className="flex-1">
          <p className="text-xs font-medium text-[var(--color-heading)]">Manage via AI Chat</p>
          <p className="text-[10px] text-[var(--color-text-muted)]">Say &quot;create portfolio&quot;, &quot;buy 100 AAPL&quot;, or &quot;optimize my portfolio&quot;</p>
        </div>
        <a href="/chat" className="rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 no-underline">
          Open Chat
        </a>
      </div>
    </div>
  );
}

export default withErrorBoundary(PortfolioManagerInner, 'PortfolioManager');
