import { useState, useEffect } from 'react';
import { api, ApiError } from '../lib/api-client';
import { GOAL_STATUS_CONFIG, STRATEGY_STATUS_CONFIG } from '../lib/status-config';

// ─── Types ───────────────────────────────────────────────

interface GoalData {
  id: string;
  title: string;
  description?: string | null;
  targetAmount?: string | null;
  targetDate?: string | null;
  priority?: number | null;
  status: string;
  createdAt: string;
  updatedAt?: string;
}

interface StrategyItem {
  id: string;
  name: string;
  status: string;
  currentVersion?: number;
}

interface GoalDetailProps {
  /** Pass a known goalId, or "" to read from URL query param ?id=xxx */
  goalId: string;
  demo?: boolean;
}

// ─── Helpers ─────────────────────────────────────────────

/** Read goalId synchronously — avoids race-condition with useEffect */
function resolveGoalId(prop: string): string {
  if (prop) return prop;
  if (typeof window !== 'undefined') {
    return new URLSearchParams(window.location.search).get('id') ?? '';
  }
  return '';
}

/** Normalize API response (camelCase from Drizzle or snake_case from contract) */
function normalizeGoal(raw: Record<string, unknown>): GoalData {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? ''),
    description: (raw.description as string | null) ?? null,
    targetAmount: String(raw.targetAmount ?? raw.target_amount ?? '') || null,
    targetDate: String(raw.targetDate ?? raw.target_date ?? '') || null,
    priority: typeof raw.priority === 'number' ? raw.priority : null,
    status: String(raw.status ?? 'active'),
    createdAt: String(raw.createdAt ?? raw.created_at ?? ''),
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? '') || undefined,
  };
}

function normalizeStrategy(raw: Record<string, unknown>): StrategyItem {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Untitled Strategy'),
    status: String(raw.status ?? 'draft'),
    currentVersion: typeof raw.currentVersion === 'number'
      ? raw.currentVersion
      : typeof raw.current_version === 'number'
        ? raw.current_version
        : undefined,
  };
}

function toast(msg: string, type: 'success' | 'error' | 'info' = 'success') {
  (window as any).showToast?.(msg, type);
}

// ─── Constants ───────────────────────────────────────────

const STATUS_CONFIG = GOAL_STATUS_CONFIG;

const PRIORITY_META: Record<number, { label: string; icon: string; color: string }> = {
  1: { label: 'Highest', icon: 'keyboard_double_arrow_up', color: 'var(--color-danger)' },
  2: { label: 'High', icon: 'keyboard_arrow_up', color: 'var(--color-warning)' },
  3: { label: 'Medium', icon: 'drag_handle', color: 'var(--color-text-muted)' },
  4: { label: 'Low', icon: 'keyboard_arrow_down', color: 'var(--color-primary)' },
  5: { label: 'Lowest', icon: 'keyboard_double_arrow_down', color: 'var(--color-primary-light)' },
};

const STRATEGY_STATUS: Record<string, { label: string; color: string }> = Object.fromEntries(
  Object.entries(STRATEGY_STATUS_CONFIG).map(([k, v]) => [k, { label: v.label, color: v.color }]),
) as Record<string, { label: string; color: string }>;

const ADVICE_CHIPS = [
  { label: 'Is this on track?', question: 'feasibility', icon: 'trending_up' },
  { label: 'Suggest adjustments', question: 'adjustment', icon: 'tune' },
  { label: 'Risk assessment', question: 'risk', icon: 'shield' },
  { label: 'General review', question: 'general', icon: 'rate_review' },
];

// ─── Demo Data ───────────────────────────────────────────

/** Demo goals — mirrors MOCK_GOALS in GoalManager so detail links work */
const DEMO_GOALS: Record<string, GoalData> = {
  'goal-001': {
    id: 'goal-001',
    title: 'Retirement Fund',
    description: 'Build a diversified retirement portfolio for long-term growth targeting $500K by 2045. Focus on low-cost index funds with automatic rebalancing.',
    targetAmount: '500000',
    targetDate: '2045-01-01',
    priority: 1,
    status: 'active',
    createdAt: '2026-01-20T09:00:00Z',
  },
  'goal-002': {
    id: 'goal-002',
    title: 'Emergency Fund',
    description: '6 months of living expenses in liquid, low-risk assets. Provides financial security and peace of mind during unexpected situations.',
    targetAmount: '30000',
    targetDate: '2026-12-31',
    priority: 2,
    status: 'active',
    createdAt: '2026-02-01T10:00:00Z',
  },
};

const DEMO_STRATEGIES_MAP: Record<string, StrategyItem[]> = {
  'goal-001': [
    { id: 'strat-001', name: 'Conservative Growth', status: 'active', currentVersion: 2 },
    { id: 'strat-002', name: 'Balanced Retirement', status: 'draft', currentVersion: 1 },
  ],
  'goal-002': [],
};

// ─── Main Component ──────────────────────────────────────

export default function GoalDetail({ goalId: goalIdProp, demo = false }: GoalDetailProps) {
  // ★ Sync resolution — no race condition
  const [id] = useState(() => resolveGoalId(goalIdProp));

  const [goal, setGoal] = useState<GoalData | null>(null);
  const [strategies, setStrategies] = useState<StrategyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Inline edit
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: '', description: '', target_amount: '', target_date: '', priority: 3 });
  const [saving, setSaving] = useState(false);

  // AI enhance
  const [enhancing, setEnhancing] = useState(false);

  // ─── Fetch ────────────────────────────────────────────
  useEffect(() => {
    if (demo) {
      // Look up by ID, fallback to first demo goal
      const demoGoal = DEMO_GOALS[id] ?? Object.values(DEMO_GOALS)[0]!;
      const demoStrats = DEMO_STRATEGIES_MAP[demoGoal.id] ?? [];
      setGoal(demoGoal);
      setStrategies(demoStrats);
      setLoading(false);
      updateBreadcrumb(demoGoal.title);
      return;
    }

    if (!id) {
      setLoading(false);
      setError('No goal ID found. Please navigate from the Goals page.');
      return;
    }

    fetchGoal(id);
  }, [id, demo]);

  async function fetchGoal(goalId: string) {
    setLoading(true);
    setError(null);
    try {
      // Use the simple GET /goals/:id endpoint — reliable, returns goal + strategies
      const data = await api.goals.get(goalId);
      const g = normalizeGoal(data.goal as unknown as Record<string, unknown>);
      const strats = (data.strategies as unknown as Record<string, unknown>[]).map(normalizeStrategy);
      setGoal(g);
      setStrategies(strats);
      updateBreadcrumb(g.title);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Please log in to view goal details.');
      } else if (err instanceof ApiError && err.status === 404) {
        setError('Goal not found. It may have been deleted.');
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to load goal. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  function updateBreadcrumb(title: string) {
    const el = document.getElementById('goal-breadcrumb-title');
    if (el) el.textContent = title;
    document.title = `${title} — IntelliInvest`;
  }

  // ─── Actions ──────────────────────────────────────────

  async function handleEnhance() {
    if (demo) { toast('AI enhancement is available in live mode', 'info'); return; }
    if (!goal) return;
    setEnhancing(true);
    try {
      const data = await api.goals.enhance(id);
      if (data.enhanced) {
        const g = normalizeGoal(data.goal as unknown as Record<string, unknown>);
        setGoal(g);
        toast('Description enhanced by AI!');
      } else {
        toast('Description is already detailed', 'info');
      }
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Enhancement failed', 'error');
    } finally {
      setEnhancing(false);
    }
  }

  function startEdit() {
    if (!goal) return;
    setEditForm({
      title: goal.title,
      description: goal.description ?? '',
      target_amount: goal.targetAmount ?? '',
      target_date: goal.targetDate ?? '',
      priority: goal.priority ?? 3,
    });
    setEditing(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!goal || !editForm.title.trim()) return;
    setSaving(true);

    if (demo) {
      setGoal({
        ...goal,
        title: editForm.title,
        description: editForm.description || null,
        targetAmount: editForm.target_amount || null,
        targetDate: editForm.target_date || null,
        priority: editForm.priority,
      });
      updateBreadcrumb(editForm.title);
      setEditing(false);
      setSaving(false);
      toast('Goal updated!');
      return;
    }

    try {
      const payload: Record<string, unknown> = { title: editForm.title, priority: editForm.priority };
      if (editForm.description !== undefined) payload.description = editForm.description;
      if (editForm.target_amount) payload.target_amount = editForm.target_amount;
      if (editForm.target_date) payload.target_date = editForm.target_date;
      await api.goals.update(id, payload as any);
      toast('Goal updated!');
      setEditing(false);
      await fetchGoal(id);
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to update', 'error');
    } finally {
      setSaving(false);
    }
  }

  function navigateToChat(intent: string, question?: string) {
    const params = new URLSearchParams({ intent, from: 'goals', goal_id: id });
    if (goal) params.set('goal', goal.title);
    if (question) params.set('question', question);
    window.location.href = `/chat?${params.toString()}`;
  }

  // ─── Computed ─────────────────────────────────────────

  const statusCfg = goal ? (STATUS_CONFIG[goal.status] ?? STATUS_CONFIG.active) : STATUS_CONFIG.active;
  const priorityMeta = goal?.priority ? PRIORITY_META[goal.priority] ?? PRIORITY_META[3] : null;
  const amount = goal?.targetAmount ? Number(goal.targetAmount) : null;
  const formattedAmount = amount ? `$${amount.toLocaleString()}` : null;
  const dateStr = goal?.targetDate
    ? new Date(goal.targetDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : null;
  const daysRemaining = goal?.targetDate
    ? Math.max(0, Math.ceil((new Date(goal.targetDate + 'T00:00:00').getTime() - Date.now()) / 86_400_000))
    : null;
  const descIsShort = !goal?.description || goal.description.length < 60;

  // ─── Loading State ────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-5 stagger">
        <div className="h-8 w-24 skeleton rounded-lg" />
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 skeleton rounded-xl flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-6 w-48 skeleton rounded" />
              <div className="h-4 w-full skeleton rounded" />
              <div className="h-4 w-2/3 skeleton rounded" />
            </div>
          </div>
          <div className="flex gap-4 mt-5 pt-4 border-t border-[var(--color-border)]">
            <div className="h-4 w-24 skeleton rounded" />
            <div className="h-4 w-28 skeleton rounded" />
            <div className="h-4 w-20 skeleton rounded" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => <div key={i} className="h-20 skeleton rounded-xl" />)}
        </div>
        <div className="h-40 skeleton rounded-xl" />
      </div>
    );
  }

  // ─── Error State ──────────────────────────────────────

  if (error || !goal) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center fade-up">
        <div className="w-16 h-16 rounded-2xl bg-[var(--color-danger)]/10 flex items-center justify-center mb-5">
          <span className="material-symbols-outlined text-3xl text-[var(--color-danger)]">
            {error?.includes('log in') ? 'lock' : error?.includes('not found') ? 'search_off' : 'error'}
          </span>
        </div>
        <h2 className="text-lg font-bold text-[var(--color-heading)] mb-2">
          {error?.includes('log in') ? 'Authentication Required' : error?.includes('not found') ? 'Goal Not Found' : 'Something Went Wrong'}
        </h2>
        <p className="text-sm text-[var(--color-text-muted)] max-w-md mb-6">{error ?? 'Goal not found'}</p>
        <div className="flex items-center gap-3">
          <a
            href="/goals"
            className="px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press no-underline flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-lg">arrow_back</span>
            Back to Goals
          </a>
          {!error?.includes('log in') && !error?.includes('not found') && (
            <button
              onClick={() => fetchGoal(id)}
              className="px-4 py-2.5 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-lg">refresh</span>
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Main Detail View
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  return (
    <div className="space-y-5 fade-up">

      {/* ═══ Top Action Bar ═══ */}
      <div className="flex items-center justify-between">
        <a
          href="/goals"
          className="flex items-center gap-1.5 text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors no-underline btn-press"
        >
          <span className="material-symbols-outlined text-lg">arrow_back</span>
          All Goals
        </a>
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigateToChat('goal-setting', 'refine')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-warning)] hover:border-[var(--color-warning)]/30 transition-colors btn-press"
          >
            <span className="material-symbols-outlined text-sm">auto_fix_high</span>
            Refine
          </button>
          <button
            onClick={() => navigateToChat('generate-strategy')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)]/30 transition-colors btn-press"
          >
            <span className="material-symbols-outlined text-sm">strategy</span>
            Generate Strategy
          </button>
          <button
            onClick={() => navigateToChat('goal-advise')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 transition-colors btn-press"
          >
            <span className="material-symbols-outlined text-sm">auto_awesome</span>
            Ask AI
          </button>
          <button
            onClick={startEdit}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press"
          >
            <span className="material-symbols-outlined text-sm">edit</span>
            Edit
          </button>
        </div>
      </div>

      {/* ═══ Edit Form (inline) ═══ */}
      {editing && (
        <form onSubmit={handleSaveEdit} className="rounded-xl border border-[var(--color-primary)]/30 bg-[var(--color-surface)] p-6 space-y-4 fade-up">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-bold text-[var(--color-heading)] flex items-center gap-2">
              <span className="material-symbols-outlined text-base text-[var(--color-primary)]">edit</span>
              Edit Goal
            </h3>
            <button type="button" onClick={() => setEditing(false)} className="text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors">
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-1.5">Title *</label>
            <input
              type="text"
              value={editForm.title}
              onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm text-[var(--color-text)] focus:outline-none focus:border-[var(--color-primary)]"
              placeholder="Goal title"
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-1.5">Description</label>
            <textarea
              value={editForm.description}
              onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
              rows={3}
              className="w-full px-3 py-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm text-[var(--color-text)] focus:outline-none focus:border-[var(--color-primary)] resize-none"
              placeholder="What is this goal about?"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-1.5">Target Amount</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-muted)]">$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={editForm.target_amount}
                  onChange={(e) => setEditForm((f) => ({ ...f, target_amount: e.target.value.replace(/[^0-9.]/g, '') }))}
                  className="w-full pl-7 pr-3 py-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm text-[var(--color-text)] focus:outline-none focus:border-[var(--color-primary)]"
                  placeholder="500,000"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-1.5">Target Date</label>
              <input
                type="date"
                value={editForm.target_date}
                onChange={(e) => setEditForm((f) => ({ ...f, target_date: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm text-[var(--color-text)] focus:outline-none focus:border-[var(--color-primary)]"
              />
            </div>
          </div>

          {/* Priority selector */}
          <div>
            <label className="block text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-1.5">Priority</label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((p) => {
                const meta = PRIORITY_META[p]!;
                const active = editForm.priority === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setEditForm((f) => ({ ...f, priority: p }))}
                    className={`flex-1 flex flex-col items-center gap-0.5 py-2 rounded-lg border text-xs transition-colors btn-press ${
                      active
                        ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)]'
                        : 'border-[var(--color-border)] text-[var(--color-text-muted)] hover:border-[var(--color-border-hover)]'
                    }`}
                  >
                    <span className="material-symbols-outlined text-sm" style={{ color: active ? 'var(--color-primary)' : meta.color }}>{meta.icon}</span>
                    <span className="text-[10px] font-medium">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={saving || !editForm.title.trim()}
              className="px-5 py-2 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press disabled:opacity-50 flex items-center gap-1.5"
            >
              {saving && <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>}
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-4 py-2 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* ═══ Goal Header Card ═══ */}
      {!editing && (
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="flex items-start gap-4">
            {/* Icon */}
            <div
              className="w-14 h-14 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{ background: `${statusCfg.color}15` }}
            >
              <span className="material-symbols-outlined text-2xl" style={{ color: statusCfg.color }}>flag</span>
            </div>

            {/* Title + Description */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1.5">
                <h1 className="text-xl font-bold text-[var(--color-heading)]">{goal.title}</h1>
                <span
                  className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase"
                  style={{ color: statusCfg.color, background: `${statusCfg.color}15` }}
                >
                  {statusCfg.label}
                </span>
                {priorityMeta && (
                  <span className="flex items-center gap-0.5 text-[10px] text-[var(--color-text-muted)]">
                    <span className="material-symbols-outlined text-xs" style={{ color: priorityMeta.color }}>{priorityMeta.icon}</span>
                    {priorityMeta.label}
                  </span>
                )}
              </div>

              {goal.description ? (
                <p className="text-sm text-[var(--color-text-muted)] leading-relaxed">{goal.description}</p>
              ) : (
                <p className="text-sm text-[var(--color-text-muted)] italic">No description yet</p>
              )}

              {/* AI Enhance hint */}
              {descIsShort && (
                <button
                  onClick={handleEnhance}
                  disabled={enhancing}
                  className="mt-2 flex items-center gap-1 text-xs text-[var(--color-primary)] hover:underline btn-press disabled:opacity-50"
                >
                  {enhancing ? (
                    <span className="material-symbols-outlined text-xs btn-loading">progress_activity</span>
                  ) : (
                    <span className="material-symbols-outlined text-xs">auto_awesome</span>
                  )}
                  {enhancing ? 'Enhancing...' : 'Enhance description with AI'}
                </button>
              )}
            </div>
          </div>

          {/* Key metrics row */}
          <div className="flex items-center gap-5 mt-4 pt-3 border-t border-[var(--color-border)] text-xs text-[var(--color-text-muted)]">
            {formattedAmount && (
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm">payments</span>
                <span className="text-[var(--color-heading)] font-semibold">{formattedAmount}</span> target
              </span>
            )}
            {dateStr && (
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm">calendar_today</span>
                by {dateStr}
              </span>
            )}
            {daysRemaining !== null && goal.status === 'active' && (
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-sm">timer</span>
                <span className={daysRemaining < 90 ? 'text-[var(--color-warning)] font-semibold' : ''}>
                  {daysRemaining.toLocaleString()} days left
                </span>
              </span>
            )}
            <span className="flex items-center gap-1.5 ml-auto">
              <span className="material-symbols-outlined text-sm">schedule</span>
              Created {new Date(goal.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </span>
          </div>
        </div>
      )}

      {/* ═══ Stats Summary ═══ */}
      <div className="grid grid-cols-3 gap-3">
        <StatCard
          icon="trending_up"
          label="Strategies"
          value={strategies.length}
          color="var(--color-primary)"
        />
        <StatCard
          icon="checklist"
          label="Status"
          value={statusCfg.label}
          color={statusCfg.color}
        />
        <StatCard
          icon="flag"
          label="Priority"
          value={priorityMeta?.label ?? 'Not set'}
          color={priorityMeta?.color ?? 'var(--color-text-muted)'}
        />
      </div>

      {/* ═══ Progress (if target amount is set) ═══ */}
      {amount && (
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm">show_chart</span>
              Progress
            </h3>
            <span className="text-[10px] text-[var(--color-text-muted)] italic flex items-center gap-1">
              <span className="material-symbols-outlined text-[10px]">info</span>
              Connect portfolio for real tracking
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--color-surface-inset)] overflow-hidden">
            <div className="h-full rounded-full bg-[var(--color-primary)]/25 transition-all duration-500" style={{ width: '0%' }} />
          </div>
          <div className="flex items-center justify-between mt-2 text-xs text-[var(--color-text-muted)]">
            <span>$0</span>
            <span className="font-medium text-[var(--color-heading)]">{formattedAmount}</span>
          </div>
        </div>
      )}

      {/* ═══ Linked Strategies ═══ */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
            <span className="material-symbols-outlined text-sm">trending_up</span>
            Linked Strategies ({strategies.length})
          </h3>
          <button
            onClick={() => navigateToChat('generate-strategy')}
            className="flex items-center gap-1 text-xs text-[var(--color-primary)] hover:underline btn-press font-medium"
          >
            <span className="material-symbols-outlined text-sm">add</span>
            Generate with AI
          </button>
        </div>

        {strategies.length === 0 ? (
          <div className="text-center py-8">
            <div className="w-12 h-12 rounded-xl bg-[var(--color-primary)]/10 flex items-center justify-center mx-auto mb-3">
              <span className="material-symbols-outlined text-xl text-[var(--color-primary)]">trending_up</span>
            </div>
            <p className="text-sm font-medium text-[var(--color-heading)] mb-1">No strategies yet</p>
            <p className="text-xs text-[var(--color-text-muted)] max-w-xs mx-auto mb-4">
              Create an investment strategy to start working toward this goal.
            </p>
            <button
              onClick={() => navigateToChat('generate-strategy')}
              className="px-4 py-2 rounded-lg bg-[var(--color-primary)] text-white text-xs font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-glow flex items-center gap-1.5 mx-auto"
            >
              <span className="material-symbols-outlined text-sm">auto_awesome</span>
              Generate Strategy with AI
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {strategies.map((s) => {
              const sCfg = STRATEGY_STATUS[s.status] ?? STRATEGY_STATUS.draft;
              return (
                <a
                  key={s.id}
                  href={`/strategies/detail?id=${s.id}`}
                  className="flex items-center gap-3 p-3.5 rounded-lg border border-[var(--color-border)] hover:border-[var(--color-border-hover)] transition-colors no-underline card-interactive group"
                >
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${sCfg.color}15` }}>
                    <span className="material-symbols-outlined text-base" style={{ color: sCfg.color }}>trending_up</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium text-[var(--color-heading)] block group-hover:text-[var(--color-primary)] transition-colors">{s.name}</span>
                    <span className="text-[10px] text-[var(--color-text-muted)]">
                      {s.currentVersion ? `v${s.currentVersion}` : 'Draft'}
                    </span>
                  </div>
                  <span
                    className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase"
                    style={{ color: sCfg.color, background: `${sCfg.color}15` }}
                  >
                    {sCfg.label}
                  </span>
                  <span className="material-symbols-outlined text-sm text-[var(--color-text-muted)] opacity-0 group-hover:opacity-100 transition-opacity">
                    chevron_right
                  </span>
                </a>
              );
            })}
          </div>
        )}
      </div>

      {/* ═══ Quick Actions ═══ */}
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => navigateToChat('generate-strategy')}
          className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left card-interactive group"
        >
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-[var(--color-primary)]/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-base text-[var(--color-primary)]">auto_awesome</span>
            </div>
            <span className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-primary)] transition-colors">Generate Strategy</span>
          </div>
          <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
            Create an AI-powered investment strategy tailored to this goal
          </p>
        </button>

        <button
          onClick={() => navigateToChat('goal-advise')}
          className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-left card-interactive group"
        >
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-[var(--color-accent)]/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-base text-[var(--color-accent)]">psychology</span>
            </div>
            <span className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-accent)] transition-colors">Get Advice</span>
          </div>
          <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
            Ask the AI advisor for personalized insights about this goal
          </p>
        </button>
      </div>

      {/* ═══ AI Advisor ═══ */}
      <div className="rounded-xl border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 p-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="material-symbols-outlined text-lg text-[var(--color-primary)]">auto_awesome</span>
          <h3 className="text-sm font-semibold text-[var(--color-heading)]">AI Advisor</h3>
        </div>
        <p className="text-xs text-[var(--color-text-muted)] mb-3">
          Get personalized advice about "<span className="font-medium text-[var(--color-heading)]">{goal.title}</span>" from your AI investment advisor.
        </p>
        <div className="flex flex-wrap gap-2">
          {ADVICE_CHIPS.map((chip) => (
            <button
              key={chip.question}
              onClick={() => navigateToChat('goal-advise', chip.question)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 bg-[var(--color-surface)] transition-colors btn-press"
            >
              <span className="material-symbols-outlined text-sm">{chip.icon}</span>
              {chip.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Stat Card
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

function StatCard({ icon, label, value, color }: { icon: string; label: string; value: string | number; color: string }) {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="flex items-center gap-2 mb-1.5">
        <span className="material-symbols-outlined text-sm" style={{ color }}>{icon}</span>
        <span className="text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">{label}</span>
      </div>
      <span className="text-lg font-bold text-[var(--color-heading)]">{value}</span>
    </div>
  );
}
