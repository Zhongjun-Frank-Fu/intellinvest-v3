/**
 * TaskManager — Full-featured task management island (FEAT-15b).
 *
 * Features:
 *   - Three color-coded tabs: Current (green), Upcoming (yellow), Completed (red)
 *   - Task detail view with strategy/tactic backlinks (state-based navigation)
 *   - Filter: by action type, strategy + Group by strategy
 *   - Done/Skip with exit animation
 *   - Demo mode with rich mock data
 */

import { useState, useEffect, useMemo, useCallback } from 'react';
import { withErrorBoundary } from './ErrorBoundary';
import { api } from '../lib/api-client';
// TODO: All task data fetched from API — mock-data dependency removed

// ─── Types ──────────────────────────────────────────────

interface TaskItem {
  id: string;
  title: string;
  description?: string | null;
  action_type: string;
  target_asset?: string | null;
  target_quantity?: string | null;
  due_date?: string | null;
  status: string;
  tactic_id?: string | null;
  tactic_title?: string | null;
  strategy_name?: string | null;
  strategy_id?: string | null;
  scheduled_date?: string;
  category?: string;
}

interface TaskManagerProps {
  demo?: boolean;
  /** Show strategy selector dropdown + progress card (used in /tasks/manage) */
  showStrategySelector?: boolean;
}

type ActiveTab = 'current' | 'upcoming' | 'completed';
type GroupBy = 'none' | 'strategy';

// ─── Action Type Config ─────────────────────────────────

const ACTION_ICONS: Record<string, string> = {
  buy: 'shopping_cart', sell: 'sell', hold: 'back_hand',
  rebalance: 'balance', monitor: 'monitoring', research: 'search', alert: 'notifications',
};

const ACTION_COLORS: Record<string, string> = {
  buy: 'var(--color-accent)', sell: 'var(--color-danger)', hold: 'var(--color-text-muted)',
  rebalance: 'var(--color-warning)', monitor: 'var(--color-primary)',
  research: 'var(--color-purple)', alert: 'var(--color-warning)',
};

// ─── Tab Config ─────────────────────────────────────────

const TAB_CONFIG: Record<ActiveTab, { icon: string; label: string; color: string }> = {
  current:   { icon: 'radio_button_checked', label: 'Current',   color: 'var(--color-accent)' },
  upcoming:  { icon: 'schedule',             label: 'Upcoming',  color: 'var(--color-secondary)' },
  completed: { icon: 'library_books',         label: 'Library',   color: 'var(--color-text-muted)' },
};

// ─── Demo Data ──────────────────────────────────────────

const DEMO_STRATEGY_MAP: Record<string, { name: string; id: string }> = {
  'tactic-001': { name: 'Growth & Dividend Blend', id: 'strat-001' },
  'tactic-002': { name: 'Growth & Dividend Blend', id: 'strat-001' },
  'tactic-003': { name: 'Growth & Dividend Blend', id: 'strat-001' },
  'tactic-004': { name: 'Conservative Income', id: 'strat-002' },
  'tactic-005': { name: 'Conservative Income', id: 'strat-002' },
};

const DEMO_TACTIC_MAP: Record<string, string> = {
  'tactic-001': 'Monthly DCA into US equities',
  'tactic-002': 'Quarterly bond rebalance',
  'tactic-003': 'Weekly risk monitoring',
  'tactic-004': 'Dividend reinvestment',
  'tactic-005': 'Emerging market research',
};

function buildDemoTasks(): TaskItem[] {
  const today = new Date().toISOString().slice(0, 10);
  return [
    { id: 'task-001', title: 'Review AAPL Q1 earnings report', description: 'Apple reports Q1 earnings today. Review results and assess impact on portfolio allocation.', action_type: 'research', target_asset: 'AAPL', due_date: today, status: 'pending', tactic_id: 'tact-001', strategy_name: DEMO_STRATEGY_MAP['tact-001'], strategy_id: 'strat-001', category: 'must' },
    { id: 'task-002', title: 'Rebalance bond allocation to 25%', description: 'Current bond allocation is at 22%. Increase to target of 25% by purchasing BND.', action_type: 'rebalance', target_asset: 'BND', target_quantity: '45', due_date: today, status: 'pending', tactic_id: 'tact-002', strategy_name: DEMO_STRATEGY_MAP['tact-002'], strategy_id: 'strat-001', category: 'should' },
    { id: 'task-003', title: 'Set stop-loss for NVDA position', description: 'Set trailing stop-loss at 8% below current price to protect gains.', action_type: 'monitor', target_asset: 'NVDA', due_date: today, status: 'pending', tactic_id: 'tact-003', strategy_name: DEMO_STRATEGY_MAP['tact-003'], strategy_id: 'strat-002', category: 'should' },
    { id: 'task-004', title: 'Buy VTI shares (monthly DCA)', description: 'Execute monthly dollar-cost averaging purchase of VTI index fund.', action_type: 'buy', target_asset: 'VTI', target_quantity: '2', due_date: today, status: 'completed', tactic_id: 'tact-004', strategy_name: DEMO_STRATEGY_MAP['tact-004'], strategy_id: 'strat-001', category: 'must' },
    { id: 'task-005', title: 'Check Fed interest rate decision impact', description: 'Federal Reserve announces rate decision today. Assess impact on portfolio.', action_type: 'research', due_date: today, status: 'skipped', tactic_id: 'tact-005', strategy_name: DEMO_STRATEGY_MAP['tact-005'], strategy_id: 'strat-002', category: 'optional' },
  ];
}

function buildDemoUpcoming(): TaskItem[] {
  const offset = (d: number) => { const dt = new Date(); dt.setDate(dt.getDate() + d); return dt.toISOString().slice(0, 10); };
  return [
    { id: 'up-001', title: 'Monthly DCA — VTI Purchase', action_type: 'buy', target_asset: 'VTI', target_quantity: '3', scheduled_date: offset(1), due_date: offset(1), status: 'pending', strategy_name: 'Growth & Dividend Blend', strategy_id: 'strat-001', category: 'must' },
    { id: 'up-002', title: 'Review dividend reinvestment plan', action_type: 'research', scheduled_date: offset(2), due_date: offset(2), status: 'pending', strategy_name: 'Growth & Dividend Blend', strategy_id: 'strat-001', category: 'should' },
    { id: 'up-003', title: 'Rebalance international allocation', action_type: 'rebalance', target_asset: 'VXUS', scheduled_date: offset(3), due_date: offset(3), status: 'pending', strategy_name: 'Conservative Income', strategy_id: 'strat-002', category: 'should' },
    { id: 'up-004', title: 'Check MSFT earnings report', action_type: 'research', target_asset: 'MSFT', scheduled_date: offset(4), due_date: offset(4), status: 'pending', strategy_name: 'Growth & Dividend Blend', strategy_id: 'strat-001', category: 'optional' },
    { id: 'up-005', title: 'Review stop-loss levels for tech', action_type: 'monitor', scheduled_date: offset(5), due_date: offset(5), status: 'pending', strategy_name: 'Conservative Income', strategy_id: 'strat-002', category: 'should' },
    { id: 'up-006', title: 'Evaluate new ETF for portfolio', action_type: 'research', target_asset: 'SCHD', scheduled_date: offset(6), due_date: offset(6), status: 'pending', category: 'optional' },
    { id: 'up-007', title: 'Sell underperforming position', action_type: 'sell', target_asset: 'ARKK', target_quantity: '10', scheduled_date: offset(7), due_date: offset(7), status: 'pending', strategy_name: 'Growth & Dividend Blend', strategy_id: 'strat-001', category: 'should' },
    { id: 'up-008', title: 'Set price alert for AMZN dip', action_type: 'alert', target_asset: 'AMZN', scheduled_date: offset(8), due_date: offset(8), status: 'pending', category: 'optional' },
  ];
}

// ─── Week Grouping Helpers ──────────────────────────────

const ITEMS_INITIALLY_VISIBLE = 5;

/** Get ISO week start date (Monday) */
function getWeekStart(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

/** Human-readable week label */
function getWeekLabel(dateStr: string): string {
  const ws = new Date(dateStr + 'T00:00:00Z');
  const day = ws.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  ws.setUTCDate(ws.getUTCDate() + diff);
  const we = new Date(ws);
  we.setUTCDate(we.getUTCDate() + 6);

  const today = new Date();
  const todayWs = getWeekStart(today.toISOString().slice(0, 10));
  if (todayWs === ws.toISOString().slice(0, 10)) return 'This Week';

  const nextWeekStart = new Date(today);
  nextWeekStart.setUTCDate(nextWeekStart.getUTCDate() + (7 - (nextWeekStart.getUTCDay() || 7) + 1));
  if (getWeekStart(nextWeekStart.toISOString().slice(0, 10)) === ws.toISOString().slice(0, 10)) return 'Next Week';

  const lastWeekStart = new Date(today);
  lastWeekStart.setUTCDate(lastWeekStart.getUTCDate() - (today.getUTCDay() || 7) - 6);
  if (getWeekStart(lastWeekStart.toISOString().slice(0, 10)) === ws.toISOString().slice(0, 10)) return 'Last Week';

  const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(ws)} – ${fmt(we)}`;
}

/** Group tasks by week, sorted by date */
function groupByWeek(items: TaskItem[]): Map<string, TaskItem[]> {
  const groups = new Map<string, TaskItem[]>();
  const sorted = [...items].sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));
  for (const t of sorted) {
    const key = t.due_date ? getWeekStart(t.due_date) : 'no-date';
    const list = groups.get(key) ?? [];
    list.push(t);
    groups.set(key, list);
  }
  return groups;
}

// ─── Toast ──────────────────────────────────────────────

function showToast(msg: string, type: 'success' | 'info' = 'success') {
  const el = document.createElement('div');
  el.className = `fixed bottom-6 right-6 z-[9999] px-4 py-3 rounded-lg text-sm font-medium shadow-lg text-white ${type === 'success' ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-primary)]'}`;
  el.style.cssText = 'transform:translateY(12px);opacity:0;transition:transform 300ms cubic-bezier(0.22,0.61,0.36,1),opacity 300ms ease';
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translateY(0)'; el.style.opacity = '1'; });
  setTimeout(() => { el.style.transform = 'translateY(12px)'; el.style.opacity = '0'; }, 2500);
  setTimeout(() => el.remove(), 2800);
}

// ─── Main Component ─────────────────────────────────────

/** @deprecated demo prop — will be removed once API integration is complete */
function TaskManagerInner({ demo = false, showStrategySelector = false }: TaskManagerProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [upcoming, setUpcoming] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exiting, setExiting] = useState<Set<string>>(new Set());

  // View (list vs detail)
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [viewKey, setViewKey] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // Section collapse — Current open by default, others collapsed
  const [sectionOpen, setSectionOpen] = useState<Record<ActiveTab, boolean>>({
    current: true, upcoming: false, completed: false,
  });

  // Per-section filters
  const [sectionFilters, setSectionFilters] = useState<Record<ActiveTab, { type: string; strategy: string; group: GroupBy }>>({
    current:   { type: 'all', strategy: 'all', group: 'none' },
    upcoming:  { type: 'all', strategy: 'all', group: 'none' },
    completed: { type: 'all', strategy: 'all', group: 'none' },
  });

  // Week collapse
  const [collapsedWeeks, setCollapsedWeeks] = useState<Set<string>>(new Set());

  // Refine task (Sprint 3)
  const [refineOpen, setRefineOpen] = useState(false);
  const [refineText, setRefineText] = useState('');
  const [refining, setRefining] = useState(false);

  // Tactics section (Sprint 4)
  interface TacticItem { id: string; title: string; actionType: string; targetAsset?: string | null; frequency?: string | null; status: string; }
  const [tactics, setTactics] = useState<TacticItem[]>([]);
  const [tacticsOpen, setTacticsOpen] = useState(false);
  const [tacticsLoading, setTacticsLoading] = useState(false);

  // Strategy selector (manage page)
  const [strategyList, setStrategyList] = useState<Array<{ id: string; name: string; status: string; currentVersion: number }>>([]);
  const [selectedStrategy, setSelectedStrategy] = useState<string>('all');

  // Load strategies if selector is shown
  useEffect(() => {
    if (!showStrategySelector) return;
    (async () => {
      try {
        const res = await api.strategies.list(1, 50);
        const items = ((res as any).items ?? []).map((s: any) => ({
          id: s.id, name: s.name, status: s.status, currentVersion: s.currentVersion ?? 1,
        }));
        setStrategyList(items);
      } catch { /* ignore — strategies not available */ }
    })();
  }, [showStrategySelector]);

  // Load tactics when a specific strategy is selected
  useEffect(() => {
    if (!showStrategySelector || selectedStrategy === 'all') {
      setTactics([]);
      setTacticsOpen(false);
      return;
    }
    setTacticsLoading(true);
    (async () => {
      try {
        const res = await api.strategies.tactics(selectedStrategy);
        setTactics(((res as any).tactics ?? []) as TacticItem[]);
      } catch { setTactics([]); }
      finally { setTacticsLoading(false); }
    })();
  }, [showStrategySelector, selectedStrategy]);

  const toggleSection = useCallback((section: ActiveTab) => {
    setSectionOpen(prev => ({ ...prev, [section]: !prev[section] }));
  }, []);

  const updateFilter = useCallback((section: ActiveTab, key: string, value: string) => {
    setSectionFilters(prev => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
  }, []);

  const toggleWeek = useCallback((weekKey: string) => {
    setCollapsedWeeks(prev => {
      const s = new Set(prev);
      s.has(weekKey) ? s.delete(weekKey) : s.add(weekKey);
      return s;
    });
  }, []);

  // ─── Navigation helpers ───────────────────────────────
  const goDetail = useCallback((taskId: string) => {
    setSelectedTaskId(taskId);
    setView('detail');
  }, []);

  const goList = useCallback(() => {
    setView('list');
    setViewKey(k => k + 1);
    setSelectedTaskId(null);
  }, []);

  // ─── Data Load with auto-retry + graceful degradation ──
  // Pattern: try → auto-retry once → fall back to empty state (never block the user)
  const [apiOffline, setApiOffline] = useState(false);

  const mapRow = useCallback((r: Record<string, unknown>): TaskItem => {
    const t = (r as Record<string, unknown>).task as Record<string, unknown> | undefined;
    return {
      id: String(r.id ?? ''),
      title: String(t?.title ?? r.title ?? ''),
      description: (t?.description ?? r.description ?? null) as string | null,
      action_type: String(t?.actionType ?? r.action_type ?? 'monitor'),
      target_asset: (t?.targetAsset ?? r.target_asset ?? null) as string | null,
      target_quantity: (t?.targetQuantity ?? r.target_quantity ?? null) as string | null,
      due_date: (t?.dueDate ?? r.due_date ?? r.scheduledDate ?? null) as string | null,
      status: String(r.status ?? 'pending'),
      tactic_id: (t?.tacticId ?? r.tactic_id ?? null) as string | null,
      tactic_title: (r.tactic_title ?? null) as string | null,
      strategy_name: (r.strategy_name ?? null) as string | null,
      strategy_id: (r.strategy_id ?? null) as string | null,
      scheduled_date: (r.scheduledDate ?? r.scheduled_date) as string | undefined,
      category: (r.category) as string | undefined,
    };
  }, []);

  const fetchApi = useCallback(async (): Promise<boolean> => {
    try {
      const [dailyResult, upcomingResult] = await Promise.all([
        api.tasks.daily(1, 100),
        api.tasks.upcoming(7),
      ]);
      setTasks(dailyResult.items.map(r => mapRow(r as unknown as Record<string, unknown>)));
      const upTasks = (upcomingResult as Record<string, unknown>).tasks as unknown[] ?? [];
      setUpcoming(upTasks.map(r => mapRow(r as Record<string, unknown>)));
      setApiOffline(false);
      setError(null);
      return true;
    } catch (err) {
      console.error('[TaskManager] API fetch failed:', err);
      return false;
    }
  }, [mapRow]);

  const loadFromApi = useCallback(async () => {
    setLoading(true);
    setError(null);

    // Attempt 1
    if (await fetchApi()) { setLoading(false); return; }

    // Attempt 2 — auto-retry after 2s
    await new Promise(r => setTimeout(r, 2000));
    if (await fetchApi()) { setLoading(false); return; }

    // Both failed → graceful degradation: show empty state, not error
    setApiOffline(true);
    setTasks([]);
    setUpcoming([]);
    setLoading(false);

    // Background recovery: poll every 30s until API comes back
    const poll = setInterval(async () => {
      if (await fetchApi()) {
        clearInterval(poll);
      }
    }, 30_000);
    // Cleanup on unmount
    return () => clearInterval(poll);
  }, [fetchApi]);

  useEffect(() => {
    // Always try API first — if it succeeds, show real data.
    // If API fails (not logged in, server down), fall back to empty state.
    // The `demo` prop is only used as a hint; API result takes priority.
    loadFromApi();
  }, [loadFromApi]);

  // Portfolio feedback — tracks completed tasks that impact portfolio (simplified)
  const [portfolioFeedback] = useState<Record<string, { asset: string; qty: string; type: string; time: string }>>({});

  // ─── Actions ──────────────────────────────────────────
  const animateAndUpdate = useCallback(async (taskId: string, newStatus: string) => {
    setExiting(prev => new Set(prev).add(taskId));

    // Call API if not in demo mode
    if (!demo) {
      try {
        if (newStatus === 'completed') {
          await api.tasks.complete(taskId);
        } else if (newStatus === 'skipped') {
          await api.tasks.skip(taskId);
        }
      } catch (err) {
        console.error(`[TaskManager] Failed to ${newStatus} task:`, err);
        setExiting(prev => { const s = new Set(prev); s.delete(taskId); return s; });
        showToast(`Failed to ${newStatus} task`, 'info');
        return;
      }
    }

    setTimeout(() => {
      setExiting(prev => { const s = new Set(prev); s.delete(taskId); return s; });
      const taskTitle = tasks.find(t => t.id === taskId)?.title ?? upcoming.find(t => t.id === taskId)?.title ?? '';
      const shortTitle = taskTitle.length > 30 ? taskTitle.slice(0, 30) + '…' : taskTitle;
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status: newStatus } : t));
      showToast(
        newStatus === 'completed' ? `✓ ${shortTitle || 'Task'} completed` : `⏭ ${shortTitle || 'Task'} skipped`,
        newStatus === 'completed' ? 'success' : 'info',
      );
      if (view === 'detail') setTimeout(() => goList(), 200);
    }, 350);
  }, [view, goList, demo]);

  const handleComplete = useCallback((taskId: string) => animateAndUpdate(taskId, 'completed'), [animateAndUpdate]);
  const handleSkip = useCallback((taskId: string) => animateAndUpdate(taskId, 'skipped'), [animateAndUpdate]);

  // ─── Derived Data ─────────────────────────────────────
  const allTasks = useMemo(() => [...tasks, ...upcoming], [tasks, upcoming]);

  const allStrategies = useMemo(() => {
    const names = new Set<string>();
    for (const t of allTasks) { if (t.strategy_name) names.add(t.strategy_name); }
    return Array.from(names).sort();
  }, [allTasks]);

  const actionTypes = useMemo(() => {
    const types = new Set<string>();
    for (const t of allTasks) types.add(t.action_type);
    return Array.from(types).sort();
  }, [allTasks]);

  // Per-section filtered items
  const applySection = useCallback((items: TaskItem[], section: ActiveTab) => {
    const f = sectionFilters[section];
    return items.filter(t => {
      if (f.type !== 'all' && t.action_type !== f.type) return false;
      if (f.strategy !== 'all' && t.strategy_name !== f.strategy) return false;
      return true;
    });
  }, [sectionFilters]);

  // Global strategy filter (manage page)
  const filteredTasks = useMemo(() =>
    selectedStrategy === 'all' ? tasks : tasks.filter(t => t.strategy_id === selectedStrategy),
  [tasks, selectedStrategy]);
  const filteredUpcoming = useMemo(() =>
    selectedStrategy === 'all' ? upcoming : upcoming.filter(t => t.strategy_id === selectedStrategy),
  [upcoming, selectedStrategy]);

  const rawCurrent = useMemo(() => filteredTasks.filter(t => t.status === 'pending' || t.status === 'active'), [filteredTasks]);
  const rawCompleted = useMemo(() => filteredTasks.filter(t => t.status === 'completed' || t.status === 'skipped'), [filteredTasks]);

  const currentTasks = useMemo(() => applySection(rawCurrent, 'current'), [rawCurrent, applySection]);
  const upcomingTasks = useMemo(() => applySection(filteredUpcoming, 'upcoming'), [filteredUpcoming, applySection]);
  const completedTasks = useMemo(() => applySection(rawCompleted, 'completed'), [rawCompleted, applySection]);

  // Unfiltered counts (for section headers)
  const rawCounts: Record<ActiveTab, number> = {
    current: rawCurrent.length,
    upcoming: filteredUpcoming.length,
    completed: rawCompleted.length,
  };

  const progress = tasks.length > 0
    ? Math.round(tasks.filter(t => t.status === 'completed' || t.status === 'skipped').length / tasks.length * 100)
    : 0;

  // Group by strategy (for a given section)
  const groupItemsByStrategy = useCallback((items: TaskItem[], section: ActiveTab) => {
    if (sectionFilters[section].group !== 'strategy') return null;
    const groups = new Map<string, TaskItem[]>();
    for (const t of items) {
      const key = t.strategy_name ?? 'Unlinked';
      const list = groups.get(key) ?? [];
      list.push(t);
      groups.set(key, list);
    }
    return groups;
  }, [sectionFilters]);

  // Selected task for detail view
  const selectedTask = useMemo(() => allTasks.find(t => t.id === selectedTaskId) ?? null, [allTasks, selectedTaskId]);

  // Must declare all hooks before any early return (Rules of Hooks)
  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of rawCurrent) {
      counts[t.action_type] = (counts[t.action_type] ?? 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [rawCurrent]);

  // ─── Loading / Error ──────────────────────────────────
  if (loading) {
    return (
      <div className="space-y-3 stagger">
        {[1, 2, 3].map(i => (
          <div key={i} className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-4 fade-up overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.03] to-transparent" style={{ animation: 'shimmer-slide 1.5s ease-in-out infinite' }} />
            <div className="flex items-center gap-3">
              <div className="w-7 h-7 rounded-md bg-[var(--color-surface-inset)] skeleton" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-40 rounded bg-[var(--color-surface-inset)] skeleton" />
                <div className="h-2 w-56 rounded bg-[var(--color-surface-inset)] skeleton" style={{ animationDelay: '75ms' }} />
              </div>
              <div className="flex gap-1">
                <div className="h-6 w-12 rounded-md bg-[var(--color-surface-inset)] skeleton" />
                <div className="h-6 w-10 rounded-md bg-[var(--color-surface-inset)] skeleton" style={{ animationDelay: '50ms' }} />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // Note: error state no longer blocks rendering — apiOffline shows a subtle banner instead

  // ─── Helper: render task list (flat or grouped by strategy) ──
  const renderTaskList = (items: TaskItem[], section: ActiveTab, isCompleted: boolean) => {
    const grouped = groupItemsByStrategy(items, section);
    if (grouped) {
      return (
        <div className="space-y-3">
          {Array.from(grouped.entries()).map(([stratName, stratItems]) => (
            <div key={stratName}>
              <div className="flex items-center gap-2 mb-1.5 pl-1">
                <span className="material-symbols-outlined text-[10px] text-[var(--color-primary)]">trending_up</span>
                <span className="text-[9px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">{stratName}</span>
                <span className="text-[9px] text-[var(--color-text-faint)]">{stratItems.length}</span>
              </div>
              <div className="space-y-1.5">
                {stratItems.map(task => (
                  <TaskCard key={task.id} task={task} exiting={exiting} isCompleted={isCompleted}
                    onDetail={goDetail} onComplete={handleComplete} onSkip={handleSkip} />
                ))}
              </div>
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="divide-y divide-[var(--color-border)]/50">
        {items.map(task => (
          <TaskCard key={task.id} task={task} exiting={exiting} isCompleted={isCompleted}
            onDetail={goDetail} onComplete={handleComplete} onSkip={handleSkip} />
        ))}
      </div>
    );
  };

  // ─── Helper: render week-grouped content ──
  const renderWeekGrouped = (items: TaskItem[], section: ActiveTab, isCompleted: boolean) => {
    const weeks = groupByWeek(items);
    return (
      <div className="space-y-2 mt-2">
        {Array.from(weeks.entries()).map(([weekKey, weekItems]) => {
          const wCollapsed = collapsedWeeks.has(`${section}-${weekKey}`);
          const label = weekKey === 'no-date' ? 'Unscheduled' : getWeekLabel(weekKey);
          return (
            <div key={weekKey}>
              <button onClick={() => toggleWeek(`${section}-${weekKey}`)}
                className="flex items-center gap-1.5 w-full py-1.5 px-1 -mx-1 rounded-md text-left btn-press group hover:bg-[var(--color-surface-inset)]/50 transition-colors duration-150">
                <span className={`material-symbols-outlined text-xs text-[var(--color-text-faint)] transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${wCollapsed ? '' : 'rotate-90'}`}>chevron_right</span>
                <span className="text-[9px] font-medium text-[var(--color-text-faint)] uppercase tracking-wider group-hover:text-[var(--color-text-muted)] transition-colors">{label}</span>
                <span className="text-[9px] text-[var(--color-text-faint)] tabular-nums">{weekItems.length}</span>
                <span className="flex-1 h-px bg-[var(--color-border)]/50 ml-1" />
              </button>
              <div className={`card-expandable ${wCollapsed ? '' : 'is-open'}`}>
                <div className="card-expandable-inner">
                  <div className="pt-1">
                    {renderTaskList(weekItems, section, isCompleted)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ─── Helper: icon-only filter bar for a section ──
  const renderSectionFilters = (section: ActiveTab) => {
    const f = sectionFilters[section];
    const hasFilter = f.type !== 'all' || f.strategy !== 'all';
    return (
      <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
        {/* Type filter — icon with dropdown */}
        <div className="relative">
          <select value={f.type} onChange={e => updateFilter(section, 'type', e.target.value)}
            className="appearance-none w-7 h-7 rounded-md border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-transparent cursor-pointer focus:border-[var(--color-primary)] focus:outline-none transition-colors"
            title="Filter by type">
            <option value="all">All</option>
            {actionTypes.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <span className={`material-symbols-outlined text-sm absolute inset-0 flex items-center justify-center pointer-events-none ${f.type !== 'all' ? 'text-[var(--color-primary)]' : 'text-[var(--color-text-faint)]'}`}>
            filter_list
          </span>
        </div>
        {/* Strategy filter — icon with dropdown */}
        {allStrategies.length > 0 && (
          <div className="relative">
            <select value={f.strategy} onChange={e => updateFilter(section, 'strategy', e.target.value)}
              className="appearance-none w-7 h-7 rounded-md border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-transparent cursor-pointer focus:border-[var(--color-primary)] focus:outline-none transition-colors"
              title="Filter by strategy">
              <option value="all">All</option>
              {allStrategies.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <span className={`material-symbols-outlined text-sm absolute inset-0 flex items-center justify-center pointer-events-none ${f.strategy !== 'all' ? 'text-[var(--color-primary)]' : 'text-[var(--color-text-faint)]'}`}>
              trending_up
            </span>
          </div>
        )}
        {/* Group toggle — icon button */}
        <button onClick={() => updateFilter(section, 'group', f.group === 'none' ? 'strategy' : 'none')}
          className={`w-7 h-7 rounded-md flex items-center justify-center transition-all btn-press ${f.group === 'strategy' ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/20' : 'text-[var(--color-text-faint)] border border-[var(--color-border)] bg-[var(--color-surface-inset)]'}`}
          title="Group by strategy">
          <span className="material-symbols-outlined text-sm">folder</span>
        </button>
        {/* Active filter indicator */}
        {hasFilter && (
          <button onClick={() => { updateFilter(section, 'type', 'all'); updateFilter(section, 'strategy', 'all'); }}
            className="w-5 h-5 rounded-full bg-[var(--color-danger)]/10 text-[var(--color-danger)] flex items-center justify-center btn-press" title="Clear filters">
            <span className="material-symbols-outlined text-xs">close</span>
          </button>
        )}
      </div>
    );
  };

  // ─── Dashboard: next task suggestion ──
  const nextTask = currentTasks[0] ?? null;

  // ─── Section data map ──
  const sectionData: Record<ActiveTab, { items: TaskItem[]; useWeeks: boolean; isCompleted: boolean }> = {
    current:   { items: currentTasks,   useWeeks: false, isCompleted: false },
    upcoming:  { items: upcomingTasks,   useWeeks: true,  isCompleted: false },
    completed: { items: completedTasks,  useWeeks: true,  isCompleted: true },
  };

  // ─── Single root — detail or list ────────────────────
  const detailTask = view === 'detail' ? selectedTask : null;

  return (
    <div className="space-y-4">
      {/* ─── Detail View (shown when view=detail) ─── */}
      {view === 'detail' && (
        <div className="space-y-4" style={{ animation: 'fade-up 300ms ease-out both' }}>
          <div className="flex items-center gap-2">
            <button onClick={goList} className="text-[var(--color-text-muted)] hover:text-[var(--color-text)] btn-press rounded-lg p-1 group">
              <span className="material-symbols-outlined text-lg group-hover:-translate-x-0.5 transition-transform">arrow_back</span>
            </button>
            <span className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold tracking-wider">Task Detail</span>
            {detailTask && (detailTask.status === 'pending' || detailTask.status === 'active') && (
              <div className="flex gap-1.5 ml-auto">
                <button onClick={() => handleComplete(detailTask.id)} className="rounded-lg bg-[var(--color-accent)] px-4 py-2 text-xs font-bold text-white btn-press">Done</button>
                <button onClick={() => handleSkip(detailTask.id)} className="rounded-lg border border-[var(--color-border)] px-4 py-2 text-xs text-[var(--color-text-muted)] btn-press">Skip</button>
              </div>
            )}
          </div>
          {detailTask ? (
            <>
              <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `color-mix(in srgb, ${ACTION_COLORS[detailTask.action_type] ?? 'gray'} 12%, transparent)` }}>
                    <span className="material-symbols-outlined text-xl" style={{ color: ACTION_COLORS[detailTask.action_type] }}>{ACTION_ICONS[detailTask.action_type] ?? 'task'}</span>
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-[var(--color-heading)]">{detailTask.title}</h2>
                    <span className="text-[10px] text-[var(--color-text-faint)]">{detailTask.action_type}{detailTask.target_asset ? ` · ${detailTask.target_asset}` : ''}</span>
                  </div>
                </div>
                {detailTask.description && <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">{detailTask.description}</p>}
                <div className="flex flex-wrap gap-2 mt-3">
                  {detailTask.target_asset && (
                    <span className="inline-flex items-center gap-1 text-[10px] bg-[var(--color-surface-inset)] px-2 py-1 rounded-md border border-[var(--color-border)] text-[var(--color-heading)]">
                      <span className="material-symbols-outlined text-xs">token</span>{detailTask.target_asset}{detailTask.target_quantity ? ` · qty: ${detailTask.target_quantity}` : ''}
                    </span>
                  )}
                  {detailTask.due_date && (
                    <span className="inline-flex items-center gap-1 text-[10px] bg-[var(--color-surface-inset)] px-2 py-1 rounded-md border border-[var(--color-border)] text-[var(--color-text-muted)]">
                      <span className="material-symbols-outlined text-xs">calendar_today</span>{detailTask.due_date}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[10px] bg-[var(--color-surface-inset)] px-2 py-1 rounded-md border border-[var(--color-border)] text-[var(--color-heading)] capitalize">{detailTask.status}</span>
                </div>
              </div>
              {detailTask.strategy_name && (
                <a href={`/strategies?id=${detailTask.strategy_id}`} className="flex items-center gap-3 bg-[var(--color-primary)]/5 rounded-xl border border-[var(--color-primary)]/20 p-4 no-underline hover:bg-[var(--color-primary)]/10 transition-all group">
                  <span className="material-symbols-outlined text-[var(--color-primary)]">trending_up</span>
                  <div className="flex-1">
                    <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Linked Strategy</p>
                    <p className="text-sm font-semibold text-[var(--color-heading)]">{detailTask.strategy_name}</p>
                  </div>
                  <span className="material-symbols-outlined text-[var(--color-primary)] opacity-0 group-hover:opacity-100">arrow_forward</span>
                </a>
              )}
              {/* Linked Tactic */}
              {detailTask.tactic_title && (
                <div className="flex items-center gap-2.5 px-4 py-3 bg-[var(--color-surface-inset)] rounded-xl border border-[var(--color-border)]">
                  <span className="material-symbols-outlined text-base text-[var(--color-text-muted)]">checklist</span>
                  <div>
                    <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Tactic</p>
                    <p className="text-sm font-medium text-[var(--color-heading)]">{detailTask.tactic_title}</p>
                  </div>
                </div>
              )}
              {/* Refine Task */}
              {detailTask.tactic_id && detailTask.strategy_id && (
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
                  <button
                    onClick={() => { setRefineOpen(!refineOpen); setRefineText(''); }}
                    className="flex items-center justify-between w-full px-4 py-3 hover:bg-[var(--color-surface-inset)]/50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="material-symbols-outlined text-base text-[var(--color-warning)]">edit_note</span>
                      <span className="text-sm font-medium text-[var(--color-heading)]">Refine Task</span>
                    </div>
                    <span className={`material-symbols-outlined text-sm text-[var(--color-text-faint)] transition-transform duration-200 ${refineOpen ? 'rotate-180' : ''}`}>expand_more</span>
                  </button>
                  {refineOpen && (
                    <div className="px-4 pb-4 border-t border-[var(--color-border)]/30" style={{ animation: 'fade-up 200ms ease-out both' }}>
                      <p className="text-[10px] text-[var(--color-text-muted)] mt-3 mb-2">Describe what you want to change about this task's tactic:</p>
                      <textarea
                        value={refineText}
                        onChange={(e) => setRefineText(e.target.value)}
                        placeholder="e.g. Increase frequency to weekly, add stop-loss monitoring..."
                        className="w-full h-20 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-2 text-sm text-[var(--color-heading)] placeholder:text-[var(--color-text-faint)] resize-none focus:border-[var(--color-primary)] focus:outline-none transition-colors"
                      />
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          onClick={async () => {
                            if (!refineText.trim() || !detailTask.strategy_id || !detailTask.tactic_id) return;
                            setRefining(true);
                            try {
                              await api.strategies.refineTactic(detailTask.strategy_id, detailTask.tactic_id, refineText);
                              showToast('✓ Tactic refined — tasks will regenerate', 'success');
                              setRefineOpen(false);
                              setRefineText('');
                              // Reload tasks after refinement
                              setTimeout(() => loadFromApi(), 1000);
                            } catch (err) {
                              showToast(err instanceof Error ? err.message : 'Refinement failed', 'info');
                            } finally {
                              setRefining(false);
                            }
                          }}
                          disabled={refining || !refineText.trim()}
                          className="flex items-center gap-1.5 rounded-lg bg-[var(--color-warning)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-warning)]/90 disabled:opacity-40 transition-all active:scale-[0.98]"
                        >
                          {refining ? (
                            <><span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>Refining...</>
                          ) : (
                            <><span className="material-symbols-outlined text-sm">auto_awesome</span>Refine with AI</>
                          )}
                        </button>
                        <button onClick={() => setRefineOpen(false)} className="text-xs text-[var(--color-text-muted)] hover:underline">Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {/* Action Row: Chat + Regenerate */}
              <div className="grid grid-cols-2 gap-2">
                <a href={`/chat?intent=discuss-task&task_id=${detailTask.id}&from=tasks&source=system`} className="flex items-center justify-center gap-2 p-3 rounded-xl border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5 hover:bg-[var(--color-primary)]/10 transition-colors no-underline group">
                  <span className="material-symbols-outlined text-base text-[var(--color-primary)]">chat</span>
                  <span className="text-xs font-semibold text-[var(--color-heading)]">Discuss with AI</span>
                </a>
                {detailTask.strategy_id && (
                  <a href={`/tasks/regenerate?strategy_id=${detailTask.strategy_id}`} className="flex items-center justify-center gap-2 p-3 rounded-xl border border-[var(--color-accent)]/30 bg-[var(--color-accent)]/5 hover:bg-[var(--color-accent)]/10 transition-colors no-underline group">
                    <span className="material-symbols-outlined text-base text-[var(--color-accent)]">refresh</span>
                    <span className="text-xs font-semibold text-[var(--color-heading)]">Regenerate</span>
                  </a>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-[var(--color-text-faint)] py-4 text-center">Task not found</p>
          )}
        </div>
      )}

      {/* ─── List View (hidden when detail is open) ─── */}
      {view !== 'detail' && (<>

      {/* Subtle offline banner — non-blocking, auto-recovers */}
      {apiOffline && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--color-warning)]/5 border border-[var(--color-warning)]/20 text-xs">
          <span className="material-symbols-outlined text-sm text-[var(--color-warning)]">cloud_off</span>
          <span className="text-[var(--color-text-muted)]">API offline — showing empty state. Will auto-reconnect.</span>
          <button onClick={loadFromApi} className="ml-auto text-[var(--color-primary)] font-medium hover:underline btn-press">Retry now</button>
        </div>
      )}
      {/* ─── Dashboard Strip — fixed height, width responds to viewport only ─── */}
      <div className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-4 section-enter hover-glow-border h-[76px]">
        <div className="flex items-center gap-5 h-full">
          {/* Progress gauge */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative w-12 h-12">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="20" fill="none" stroke="var(--color-border-hover)" strokeWidth="3" />
                <circle cx="24" cy="24" r="20" fill="none" stroke="var(--color-accent)" strokeWidth="3" strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 20}`} strokeDashoffset={`${2 * Math.PI * 20 * (1 - progress / 100)}`}
                  className="gauge-animate" />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[var(--color-heading)]">{progress}%</span>
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--color-heading)]">{rawCurrent.length} pending</p>
              <p className="text-[10px] text-[var(--color-text-faint)]">{rawCompleted.length} completed</p>
            </div>
          </div>

          {/* Divider */}
          <div className="w-px h-8 bg-[var(--color-border)]" />

          {/* Next task */}
          {nextTask ? (
            <div className="flex-1 min-w-0 cursor-pointer group" onClick={() => goDetail(nextTask.id)}>
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-0.5">Next Up</p>
              <p className="text-xs font-medium text-[var(--color-heading)] truncate group-hover:text-[var(--color-primary)] transition-colors">{nextTask.title}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="material-symbols-outlined text-xs" style={{ color: ACTION_COLORS[nextTask.action_type] }}>{ACTION_ICONS[nextTask.action_type]}</span>
                <span className="text-[10px] text-[var(--color-text-faint)]">{nextTask.action_type}{nextTask.target_asset ? ` · ${nextTask.target_asset}` : ''}</span>
              </div>
            </div>
          ) : (
            <div className="flex-1">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-0.5">Next Up</p>
              <p className="text-xs text-[var(--color-accent)] font-medium flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">check</span>All clear!
              </p>
            </div>
          )}

          {/* Divider */}
          <div className="w-px h-8 bg-[var(--color-border)]" />

          {/* Type distribution — fixed width, max 3 visible + overflow */}
          <div className="w-[140px] shrink-0">
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-1">Today's Mix</p>
            {typeCounts.length > 0 ? (
              <div className="flex items-center gap-1.5 overflow-hidden">
                {typeCounts.slice(0, 3).map(([type, count]) => (
                  <div key={type} className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--color-surface-inset)] shrink-0" title={`${type}: ${count}`}>
                    <span className="material-symbols-outlined text-sm" style={{ color: ACTION_COLORS[type] ?? 'var(--color-text-muted)' }}>
                      {ACTION_ICONS[type] ?? 'task'}
                    </span>
                    <span className="text-[10px] font-bold text-[var(--color-heading)]">{count}</span>
                  </div>
                ))}
                {typeCounts.length > 3 && (
                  <span className="text-[10px] text-[var(--color-text-faint)] shrink-0" title={typeCounts.slice(3).map(([t, c]) => `${t}: ${c}`).join(', ')}>+{typeCounts.length - 3}</span>
                )}
              </div>
            ) : (
              <p className="text-[10px] text-[var(--color-text-faint)]">No tasks</p>
            )}
          </div>
        </div>
      </div>

      {/* Strategy Selector (manage page — below dashboard strip) */}
      {showStrategySelector && strategyList.length > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-4 h-11">
          <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">trending_up</span>
          <select
            value={selectedStrategy}
            onChange={(e) => setSelectedStrategy(e.target.value)}
            className="flex-1 bg-transparent text-sm font-medium text-[var(--color-heading)] outline-none cursor-pointer appearance-none"
          >
            <option value="all">All Strategies</option>
            {strategyList.map(s => (
              <option key={s.id} value={s.id}>{s.name} (v{s.currentVersion})</option>
            ))}
          </select>
          {selectedStrategy !== 'all' && (
            <a href={`/tasks/regenerate?strategy_id=${selectedStrategy}`}
              className="text-[10px] text-[var(--color-primary)] hover:underline no-underline shrink-0">
              Regenerate →
            </a>
          )}
        </div>
      )}

      {/* ─── Three inline collapsible sections (no card wrapper) ─── */}
      {(['current', 'upcoming', 'completed'] as ActiveTab[]).map(section => {
        const cfg = TAB_CONFIG[section];
        const isOpen = sectionOpen[section];
        const { items, useWeeks, isCompleted } = sectionData[section];

        return (
          <div key={section} className="section-enter">
            {/* Section header — borderless */}
            <div className="flex items-center gap-2.5 px-1 h-10">
              <div className="flex items-center gap-2.5 cursor-pointer select-none hover:opacity-80 transition-opacity" onClick={() => toggleSection(section)}>
                <span className={`material-symbols-outlined text-base text-[var(--color-text-faint)] transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)] ${isOpen ? 'rotate-90' : ''}`}>chevron_right</span>
                <span className="w-2 h-2 rounded-full shrink-0 transition-transform duration-200" style={{ backgroundColor: cfg.color, transform: isOpen ? 'scale(1.3)' : 'scale(1)' }} />
                <span className="text-sm font-semibold text-[var(--color-heading)]">{cfg.label}</span>
                <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]">{rawCounts[section]}</span>
              </div>
              {/* Inline filters */}
              {isOpen && <div className="ml-auto" style={{ animation: 'fade-up 200ms ease-out both' }}>{renderSectionFilters(section)}</div>}
            </div>

            {/* Collapsible body — no border-top, no card bg */}
            <div className={`card-expandable ${isOpen ? 'is-open' : ''}`}>
              <div className="card-expandable-inner">
                <div className="px-1 pb-2">
                  {items.length === 0 ? (
                    <div className="flex flex-col items-center py-6 gap-1.5">
                      <span className="material-symbols-outlined text-2xl text-[var(--color-text-faint)]/50">
                        {section === 'current' ? 'task_alt' : section === 'upcoming' ? 'event_available' : 'inventory_2'}
                      </span>
                      <p className="text-xs text-[var(--color-text-faint)]">
                        {section === 'current' ? 'All caught up!' : section === 'upcoming' ? 'Nothing scheduled.' : 'No completed tasks yet.'}
                      </p>
                      {section === 'current' && allStrategies.length > 0 && (
                        <a href={`/tasks/regenerate?strategy_id=`} className="mt-2 text-[10px] text-[var(--color-primary)] hover:underline no-underline flex items-center gap-1">
                          <span className="material-symbols-outlined text-sm">refresh</span>
                          Regenerate from strategy
                        </a>
                      )}
                    </div>
                  ) : useWeeks ? (
                    renderWeekGrouped(items, section, isCompleted)
                  ) : (
                    <div className="pt-1">{renderTaskList(items, section, isCompleted)}</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* ─── Tactics Section (Sprint 4 — when strategy selected) ─── */}
      {showStrategySelector && selectedStrategy !== 'all' && (
        <div className="section-enter">
          <div className="flex items-center gap-2.5 px-1 h-10 cursor-pointer select-none hover:opacity-80 transition-opacity"
            onClick={() => setTacticsOpen(!tacticsOpen)}>
            <span className={`material-symbols-outlined text-base text-[var(--color-text-faint)] transition-transform duration-300 ${tacticsOpen ? 'rotate-90' : ''}`}>chevron_right</span>
            <span className="w-2 h-2 rounded-full bg-[var(--color-warning)] shrink-0" />
            <span className="text-sm font-semibold text-[var(--color-heading)]">Tactics</span>
            <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]">{tactics.length}</span>
            <a href={`/tasks/regenerate?strategy_id=${selectedStrategy}`} onClick={e => e.stopPropagation()}
              className="ml-auto text-[10px] text-[var(--color-primary)] hover:underline no-underline">Regenerate All →</a>
          </div>
          {tacticsOpen && (
            <div className="px-1 pb-2" style={{ animation: 'fade-up 200ms ease-out both' }}>
              {tacticsLoading ? (
                <div className="py-4 text-center"><span className="material-symbols-outlined text-lg text-[var(--color-text-faint)] animate-spin">progress_activity</span></div>
              ) : tactics.length === 0 ? (
                <p className="text-xs text-[var(--color-text-faint)] py-4 text-center">No tactics found.</p>
              ) : (
                <div className="space-y-1 pt-2">
                  {tactics.map(tactic => {
                    const color = ACTION_COLORS[tactic.actionType] ?? 'var(--color-text-muted)';
                    const icon = ACTION_ICONS[tactic.actionType] ?? 'task';
                    // Count tasks for this tactic
                    const tacticTaskCount = [...tasks, ...upcoming].filter(t => t.tactic_id === tactic.id).length;
                    return (
                      <div key={tactic.id} className="flex items-center gap-3 px-3 h-14 rounded-lg hover:bg-[var(--color-surface-inset)]/50 transition-colors">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)` }}>
                          <span className="material-symbols-outlined text-base" style={{ color }}>{icon}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-[var(--color-heading)] truncate">{tactic.title}</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] text-[var(--color-text-faint)] capitalize">{tactic.actionType}</span>
                            {tactic.targetAsset && (
                              <><span className="text-[8px] text-[var(--color-border)]">·</span>
                              <span className="text-[10px] font-medium" style={{ color }}>{tactic.targetAsset}</span></>
                            )}
                            {tactic.frequency && (
                              <><span className="text-[8px] text-[var(--color-border)]">·</span>
                              <span className="text-[10px] text-[var(--color-text-faint)]">{tactic.frequency}</span></>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0 mr-1">
                          <p className="text-xs font-bold tabular-nums text-[var(--color-heading)]">{tacticTaskCount}</p>
                          <p className="text-[9px] text-[var(--color-text-faint)]">tasks</p>
                        </div>
                        <button
                          onClick={async () => {
                            try {
                              const res = await api.strategies.generateTasksForTactic(selectedStrategy, tactic.id);
                              showToast(`✓ ${(res as any).tasks_generated ?? 0} task(s) generated for ${tactic.title}`, 'success');
                              setTimeout(() => loadFromApi(), 800);
                            } catch { showToast('Generation failed', 'info'); }
                          }}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10 transition-colors shrink-0"
                          title="Regenerate tasks for this tactic"
                        >
                          <span className="material-symbols-outlined text-base">refresh</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      </>)}
    </div>
  );
}

// ─── Task Card Sub-component ────────────────────────────

function TaskCard({
  task, exiting, isCompleted, onDetail, onComplete, onSkip,
}: {
  task: TaskItem;
  exiting: Set<string>;
  isCompleted: boolean;
  onDetail: (id: string) => void;
  onComplete: (id: string) => void;
  onSkip: (id: string) => void;
}) {
  const isExiting = exiting.has(task.id);

  const iconColor = isCompleted ? 'var(--color-accent)' : (ACTION_COLORS[task.action_type] ?? 'var(--color-text-muted)');

  return (
    <div
      className={`rounded-lg cursor-pointer group transition-colors duration-150 ${isCompleted ? 'opacity-40' : 'hover:bg-[var(--color-surface-inset)]/50'}`}
      aria-hidden={isExiting || undefined}
      onClick={(e) => { e.stopPropagation(); onDetail(task.id); }}
      style={{
        transition: 'opacity 300ms ease, transform 300ms ease, height 300ms ease 100ms, background-color 150ms ease',
        height: isExiting ? 0 : 56,
        ...(isExiting ? { opacity: 0, transform: 'translateX(20px) scale(0.98)', padding: 0, marginBottom: 0, overflow: 'hidden' } : {}),
      }}
    >
      <div className="flex items-center gap-3 px-3 h-14">
        {/* Icon with tinted bg + hover scale */}
        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 icon-lift-hover"
          style={{ backgroundColor: `color-mix(in srgb, ${iconColor} 10%, transparent)` }}>
          <span className="material-symbols-outlined text-base" style={{ color: iconColor }}>
            {isCompleted ? 'check_circle' : (ACTION_ICONS[task.action_type] ?? 'task')}
          </span>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-medium truncate ${isCompleted ? 'line-through text-[var(--color-text-muted)]' : 'text-[var(--color-heading)] group-hover:text-[var(--color-primary)] transition-colors'}`}>{task.title}</p>
          <div className="flex items-center gap-1 mt-1">
            <span className="text-[10px] text-[var(--color-text-faint)]">{task.action_type}</span>
            {task.strategy_name && <>
              <span className="text-[var(--color-border-muted)] text-[8px]">·</span>
              <a href={`/strategies?id=${task.strategy_id}`} onClick={e => e.stopPropagation()}
                className="text-[10px] text-[var(--color-primary)]/70 no-underline hover:text-[var(--color-primary)] hover:underline truncate max-w-[160px] transition-colors">
                {task.strategy_name}
              </a>
            </>}
            {task.target_asset && <>
              <span className="text-[var(--color-border-muted)] text-[8px]">·</span>
              <span className="text-[10px] text-[var(--color-text-faint)]">{task.target_asset}</span>
            </>}
            {task.due_date && !isCompleted && <>
              <span className="text-[var(--color-border-muted)] text-[8px]">·</span>
              <span className="text-[10px] text-[var(--color-text-faint)]">{task.due_date}</span>
            </>}
            {task.category && !isCompleted && <>
              <span className="text-[var(--color-border-muted)] text-[8px]">·</span>
              <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                task.category === 'must' ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]' :
                task.category === 'should' ? 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]' :
                'bg-[var(--color-text-muted)]/10 text-[var(--color-text-muted)]'
              }`}>{task.category}</span>
            </>}
          </div>
        </div>

        {/* Icon-only actions */}
        {!isCompleted && (
          <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity duration-150" onClick={e => e.stopPropagation()}>
            <button onClick={() => onComplete(task.id)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-accent)] hover:bg-[var(--color-accent)]/15 active:scale-90 transition-all duration-150"
              aria-label={`Complete "${task.title}"`} title="Done">
              <span className="material-symbols-outlined text-xl">check_circle</span>
            </button>
            <button onClick={() => onSkip(task.id)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--color-text-faint)] hover:text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] active:scale-90 transition-all duration-150"
              aria-label={`Skip "${task.title}"`} title="Skip">
              <span className="material-symbols-outlined text-xl">skip_next</span>
            </button>
          </div>
        )}

        {/* Detail arrow */}
        <span className="material-symbols-outlined text-sm shrink-0 text-[var(--color-text-faint)] opacity-0 group-hover:opacity-60 transition-opacity">chevron_right</span>
      </div>
    </div>
  );
}

export default withErrorBoundary(TaskManagerInner, 'TaskManager');
