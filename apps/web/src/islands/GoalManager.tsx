import { useState, useEffect, useRef } from 'react';
import { withErrorBoundary } from './ErrorBoundary';
import { api, ApiError } from '../lib/api-client';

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
  updatedAt?: string;
}

/** Normalize API response (camelCase) or mock data (snake_case) into Goal */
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
    updatedAt: String(raw.updatedAt ?? raw.updated_at ?? '') || undefined,
  };
}

interface GoalFormData {
  title: string;
  description: string;
  target_amount: string;
  target_date: string;
  priority: number;
}

type ViewMode = 'list' | 'create' | 'edit';

interface GoalManagerProps {
  // All data flows through API (Data Architecture v0.2)
}

// ─── Constants ───────────────────────────────────────────

const EMPTY_FORM: GoalFormData = { title: '', description: '', target_amount: '', target_date: '', priority: 3 };

const PRIORITY_OPTIONS = [
  { value: 1, label: 'Highest', icon: 'keyboard_double_arrow_up', color: 'var(--color-danger)' },
  { value: 2, label: 'High', icon: 'keyboard_arrow_up', color: 'var(--color-warning)' },
  { value: 3, label: 'Medium', icon: 'drag_handle', color: 'var(--color-text-muted)' },
  { value: 4, label: 'Low', icon: 'keyboard_arrow_down', color: 'var(--color-primary)' },
  { value: 5, label: 'Lowest', icon: 'keyboard_double_arrow_down', color: 'var(--color-primary-light)' },
];

const PRIORITY_LABELS: Record<number, string> = { 1: 'Highest', 2: 'High', 3: 'Medium', 4: 'Low', 5: 'Lowest' };

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  active: { label: 'Active', color: 'var(--color-accent)', icon: 'play_circle' },
  achieved: { label: 'Achieved', color: 'var(--color-primary)', icon: 'check_circle' },
  abandoned: { label: 'Abandoned', color: 'var(--color-text-muted)', icon: 'cancel' },
};

const QUICK_TEMPLATES = [
  { title: 'Retirement Fund', description: 'Build a diversified retirement portfolio for long-term growth', icon: 'elderly' },
  { title: 'Emergency Fund', description: '6 months of living expenses in liquid assets', icon: 'savings' },
  { title: 'Education Fund', description: 'Save for education expenses', icon: 'school' },
  { title: 'Buy a Home', description: 'Save for a down payment on a house', icon: 'home' },
];

const MOCK_GOALS: Goal[] = [
  { id: 'goal-001', title: 'Retirement Fund', description: 'Build a diversified retirement portfolio for long-term growth', targetAmount: '500000', targetDate: '2045-01-01', priority: 1, status: 'active', createdAt: '2026-01-20T09:00:00Z' },
  { id: 'goal-002', title: 'Emergency Fund', description: '6 months of living expenses in liquid assets', targetAmount: '30000', targetDate: '2026-12-31', priority: 2, status: 'active', createdAt: '2026-02-01T10:00:00Z' },
];

// ─── Toast helper ────────────────────────────────────────

function toast(msg: string, type: 'success' | 'error' | 'info' = 'success') {
  (window as any).showToast?.(msg, type);
}

// ─── Main Component ──────────────────────────────────────

function GoalManagerInner(_props: GoalManagerProps) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>('list');
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    fetchGoals();
  }, []);

  async function fetchGoals() {
    setLoading(true);
    setError(null);
    try {
      const result = await api.goals.list(1, 50);
      setGoals((result.items as Record<string, unknown>[]).map(normalizeGoal));
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : String(err);
      // On auth error, show empty state instead of error banner
      if (msg.includes('401') || msg.includes('Unauthorized')) {
        setGoals([]);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  // ─── CRUD handlers ────────────────────────────────────

  async function handleCreate(form: GoalFormData) {
    try {
      const payload: Record<string, unknown> = { title: form.title };
      if (form.description) payload.description = form.description;
      if (form.target_amount) payload.target_amount = form.target_amount;
      if (form.target_date) payload.target_date = form.target_date;
      if (form.priority !== 3) payload.priority = form.priority;
      await api.goals.create(payload as any);
      toast('Goal created!');
      setMode('list');
      await fetchGoals();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to create goal', 'error');
      throw err;
    }
  }

  async function handleUpdate(id: string, form: GoalFormData) {
    try {
      const payload: Record<string, unknown> = {};
      if (form.title) payload.title = form.title;
      if (form.description !== undefined) payload.description = form.description;
      if (form.target_amount) payload.target_amount = form.target_amount;
      if (form.target_date) payload.target_date = form.target_date;
      payload.priority = form.priority;
      await api.goals.update(id, payload as any);
      toast('Goal updated!');
      setMode('list');
      setEditingGoal(null);
      await fetchGoals();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to update goal', 'error');
      throw err;
    }
  }

  async function handleStatusChange(id: string, status: 'active' | 'achieved' | 'abandoned') {
    setActionLoading(id);
    try {
      await api.goals.update(id, { status });
      toast(`Goal marked as ${status}`);
      await fetchGoals();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to update goal', 'error');
    } finally {
      setActionLoading(null);
    }
  }

  async function handleDelete(id: string) {
    setActionLoading(id);
    try {
      await api.goals.delete(id);
      toast('Goal deleted');
      setDeleteConfirm(null);
      await fetchGoals();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Failed to delete goal', 'error');
    } finally {
      setActionLoading(null);
    }
  }

  function startEdit(goal: Goal) {
    setEditingGoal(goal);
    setMode('edit');
  }

  function navigateToChat(intent: string, goalTitle?: string, goalId?: string) {
    const params = new URLSearchParams({ intent, from: 'goals' });
    if (goalTitle) params.set('goal', goalTitle);
    if (goalId) params.set('goal_id', goalId);
    window.location.href = `/chat?${params.toString()}`;
  }

  // ─── Loading ───────────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-4 stagger max-w-7xl mx-auto" data-goal-manager>
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-32 skeleton rounded-xl" />
        ))}
      </div>
    );
  }

  // ─── Error ─────────────────────────────────────────────

  if (error) {
    return (
      <div className="rounded-xl border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-6 text-center max-w-7xl mx-auto" data-goal-manager>
        <span className="material-symbols-outlined text-3xl text-[var(--color-danger)]">error</span>
        <p className="text-sm text-[var(--color-danger)] mt-2">{error}</p>
        <button onClick={fetchGoals} className="mt-3 px-4 py-2 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press">
          Retry
        </button>
      </div>
    );
  }

  // ─── Create / Edit Form ────────────────────────────────

  if (mode === 'create' || mode === 'edit') {
    return (
      <div data-goal-manager>
        <GoalForm
          mode={mode}
          initialData={
            editingGoal
              ? {
                  title: editingGoal.title,
                  description: editingGoal.description ?? '',
                  target_amount: editingGoal.targetAmount ?? '',
                  target_date: editingGoal.targetDate ?? '',
                  priority: editingGoal.priority ?? 3,
                }
              : EMPTY_FORM
          }
          onSubmit={(form) => (mode === 'edit' && editingGoal ? handleUpdate(editingGoal.id, form) : handleCreate(form))}
          onCancel={() => {
            setMode('list');
            setEditingGoal(null);
          }}
          onChatAssist={() => {
            if (mode === 'edit' && editingGoal) {
              navigateToChat('goal-update', editingGoal.title, editingGoal.id);
            } else {
              navigateToChat('set-goal');
            }
          }}
        />
      </div>
    );
  }

  // ─── Empty State ───────────────────────────────────────

  if (goals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[40vh] text-center" data-goal-manager>
        <div className="w-16 h-16 rounded-2xl bg-[var(--color-accent)]/10 flex items-center justify-center mb-5 float-subtle">
          <span className="material-symbols-outlined text-4xl text-[var(--color-accent)]">flag</span>
        </div>
        <h2 className="text-xl font-bold text-[var(--color-heading)] mb-2">No investment goals yet</h2>
        <p className="text-sm text-[var(--color-text-muted)] max-w-md mb-6 leading-relaxed">
          Set clear targets for your investments — retirement, education, a new home — and track your progress toward each one.
        </p>

        {/* Primary: Direct creation */}
        <button
          onClick={() => setMode('create')}
          className="px-5 py-2.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors shadow-sm btn-press btn-glow flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-lg">add_circle</span>
          Create New Goal
        </button>

        {/* Secondary: Chat-assisted */}
        <button
          onClick={() => navigateToChat('set-goal')}
          className="mt-3 px-4 py-2 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-sm">auto_awesome</span>
          Or create with AI in Chat
        </button>

        {/* Quick templates */}
        <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
          {QUICK_TEMPLATES.map((tpl) => (
            <button
              key={tpl.title}
              onClick={() => {
                setEditingGoal(null);
                setMode('create');
                // Small delay to let form mount, then we'll pass via initialData instead
                // For simplicity, we use URL params approach
              }}
              className="px-3 py-1.5 rounded-full border border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] transition-colors btn-press flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-xs">{tpl.icon}</span>
              {tpl.title}
            </button>
          ))}
        </div>

        <p className="text-[10px] text-[var(--color-text-muted)] mt-6 max-w-sm">
          <span className="material-symbols-outlined text-[10px] align-middle">lightbulb</span>
          {' '}You can also tell the AI: "Help me set a retirement fund goal, target $500K by 2045"
        </p>
      </div>
    );
  }

  // ─── Goal List ─────────────────────────────────────────

  const activeGoals = goals.filter((g) => g.status === 'active');
  const completedGoals = goals.filter((g) => g.status !== 'active');

  return (
    <div className="space-y-6 max-w-7xl mx-auto" data-goal-manager>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-heading)]">Investment Goals</h1>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            {activeGoals.length} active · {completedGoals.length} completed
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => navigateToChat('set-goal')}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press"
            title="Create with AI assistance"
          >
            <span className="material-symbols-outlined text-sm">auto_awesome</span>
            AI Create
          </button>
          <button
            onClick={() => setMode('create')}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-glow btn-icon-hover"
          >
            <span className="material-symbols-outlined text-lg">add</span>
            New Goal
          </button>
        </div>
      </div>

      {/* Active Goals */}
      <div className="space-y-3 stagger">
        {activeGoals.map((goal) => (
          <GoalCard
            key={goal.id}
            goal={goal}
            onEdit={() => startEdit(goal)}
            onStatusChange={handleStatusChange}
            onDelete={() => setDeleteConfirm(goal.id)}
            onNavigateChat={navigateToChat}
            isDeleting={deleteConfirm === goal.id}
            onDeleteConfirm={() => handleDelete(goal.id)}
            onDeleteCancel={() => setDeleteConfirm(null)}
            actionLoading={actionLoading === goal.id}
          />
        ))}
      </div>

      {/* Completed / Abandoned Goals */}
      {completedGoals.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider mb-3">
            Completed & Archived
          </h3>
          <div className="space-y-2">
            {completedGoals.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                compact
                onEdit={() => startEdit(goal)}
                onStatusChange={handleStatusChange}
                onDelete={() => setDeleteConfirm(goal.id)}
                onNavigateChat={navigateToChat}
                isDeleting={deleteConfirm === goal.id}
                onDeleteConfirm={() => handleDelete(goal.id)}
                onDeleteCancel={() => setDeleteConfirm(null)}
                actionLoading={actionLoading === goal.id}
              />
            ))}
          </div>
        </div>
      )}

      {/* AI Insight banner */}
      {activeGoals.length > 0 && (
        <div className="rounded-xl border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 p-4 flex items-start gap-3">
          <span className="material-symbols-outlined text-lg text-[var(--color-primary)] mt-0.5">auto_awesome</span>
          <div>
            <p className="text-sm font-semibold text-[var(--color-heading)]">AI Insight</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              Want personalized strategy suggestions based on your goals?{' '}
              <button
                onClick={() => navigateToChat('generate-strategy', activeGoals[0].title, activeGoals[0].id)}
                className="text-[var(--color-primary)] font-medium hover:underline"
              >
                Generate strategies with AI
              </button>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Goal Form — inline create / edit
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface GoalFormProps {
  mode: 'create' | 'edit';
  initialData: GoalFormData;
  onSubmit: (data: GoalFormData) => Promise<void>;
  onCancel: () => void;
  onChatAssist: () => void;
}

function GoalForm({ mode, initialData, onSubmit, onCancel, onChatAssist }: GoalFormProps) {
  const [form, setForm] = useState<GoalFormData>(initialData);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!form.title.trim()) errs.title = 'Title is required';
    if (form.target_amount && (isNaN(Number(form.target_amount)) || Number(form.target_amount) <= 0)) {
      errs.target_amount = 'Must be a positive number';
    }
    if (form.target_date && !/^\d{4}-\d{2}-\d{2}$/.test(form.target_date)) {
      errs.target_date = 'Must be YYYY-MM-DD format';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      await onSubmit(form);
    } catch {
      // Error handled by parent via toast
    } finally {
      setSaving(false);
    }
  }

  function applyTemplate(tpl: typeof QUICK_TEMPLATES[number]) {
    setForm((prev) => ({ ...prev, title: tpl.title, description: tpl.description }));
  }

  const isCreate = mode === 'create';

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl mx-auto fade-up">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="w-9 h-9 rounded-lg border border-[var(--color-border)] flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press"
          >
            <span className="material-symbols-outlined text-lg">arrow_back</span>
          </button>
          <div>
            <h2 className="text-lg font-bold text-[var(--color-heading)]">
              {isCreate ? 'Create New Goal' : 'Edit Goal'}
            </h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              {isCreate ? 'Define what you\'re investing toward' : 'Update your goal details'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onChatAssist}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)]/30 transition-colors btn-press"
          title="Get AI help filling in this form"
        >
          <span className="material-symbols-outlined text-sm">auto_awesome</span>
          AI Assist
        </button>
      </div>

      {/* Quick Templates (create only) */}
      {isCreate && (
        <div className="mb-5">
          <p className="text-[10px] uppercase tracking-wider text-[var(--color-text-muted)] font-semibold mb-2">Quick Start</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.title}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className={`px-3 py-1.5 rounded-lg border text-xs transition-colors btn-press flex items-center gap-1.5 ${
                  form.title === tpl.title
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)]'
                    : 'border-[var(--color-border)] text-[var(--color-text-muted)] hover:border-[var(--color-border-hover)] hover:text-[var(--color-heading)]'
                }`}
              >
                <span className="material-symbols-outlined text-sm">{tpl.icon}</span>
                {tpl.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Form Fields */}
      <div className="space-y-4">
        {/* Title */}
        <div>
          <label className="block text-xs font-semibold text-[var(--color-heading)] mb-1.5">
            Goal Title <span className="text-[var(--color-danger)]">*</span>
          </label>
          <input
            ref={titleRef}
            type="text"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="e.g., Retirement Fund, Emergency Savings"
            className={`w-full px-3 py-2.5 rounded-lg border bg-[var(--color-surface)] text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)]/50 transition-colors focus:outline-none focus:border-[var(--color-primary)] ${
              errors.title ? 'border-[var(--color-danger)]' : 'border-[var(--color-border)]'
            }`}
          />
          {errors.title && <p className="text-[10px] text-[var(--color-danger)] mt-1">{errors.title}</p>}
        </div>

        {/* Description */}
        <div>
          <label className="block text-xs font-semibold text-[var(--color-heading)] mb-1.5">Description</label>
          <textarea
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="Describe your goal — what you want to achieve and why"
            rows={3}
            className="w-full px-3 py-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)]/50 transition-colors focus:outline-none focus:border-[var(--color-primary)] resize-none"
          />
        </div>

        {/* Target Amount + Target Date (side by side) */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--color-heading)] mb-1.5">Target Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--color-text-muted)]">$</span>
              <input
                type="text"
                inputMode="decimal"
                value={form.target_amount}
                onChange={(e) => setForm((f) => ({ ...f, target_amount: e.target.value.replace(/[^0-9.]/g, '') }))}
                placeholder="500,000"
                className={`w-full pl-7 pr-3 py-2.5 rounded-lg border bg-[var(--color-surface)] text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)]/50 transition-colors focus:outline-none focus:border-[var(--color-primary)] ${
                  errors.target_amount ? 'border-[var(--color-danger)]' : 'border-[var(--color-border)]'
                }`}
              />
            </div>
            {errors.target_amount && <p className="text-[10px] text-[var(--color-danger)] mt-1">{errors.target_amount}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--color-heading)] mb-1.5">Target Date</label>
            <input
              type="date"
              value={form.target_date}
              onChange={(e) => setForm((f) => ({ ...f, target_date: e.target.value }))}
              className={`w-full px-3 py-2.5 rounded-lg border bg-[var(--color-surface)] text-sm text-[var(--color-text)] transition-colors focus:outline-none focus:border-[var(--color-primary)] ${
                errors.target_date ? 'border-[var(--color-danger)]' : 'border-[var(--color-border)]'
              }`}
            />
            {errors.target_date && <p className="text-[10px] text-[var(--color-danger)] mt-1">{errors.target_date}</p>}
          </div>
        </div>

        {/* Priority */}
        <div>
          <label className="block text-xs font-semibold text-[var(--color-heading)] mb-1.5">Priority</label>
          <div className="flex gap-2">
            {PRIORITY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setForm((f) => ({ ...f, priority: opt.value }))}
                className={`flex-1 flex flex-col items-center gap-0.5 py-2 rounded-lg border text-xs transition-colors btn-press ${
                  form.priority === opt.value
                    ? 'border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)]'
                    : 'border-[var(--color-border)] text-[var(--color-text-muted)] hover:border-[var(--color-border-hover)]'
                }`}
              >
                <span className="material-symbols-outlined text-sm" style={{ color: form.priority === opt.value ? 'var(--color-primary)' : opt.color }}>
                  {opt.icon}
                </span>
                <span className="text-[10px] font-medium">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Submit area */}
      <div className="flex items-center justify-between mt-8 pt-5 border-t border-[var(--color-border)]">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg border border-[var(--color-border)] text-sm text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !form.title.trim()}
          className="px-6 py-2.5 rounded-lg bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-glow disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {saving ? (
            <>
              <span className="material-symbols-outlined text-lg btn-loading">progress_activity</span>
              Saving...
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-lg">{isCreate ? 'check_circle' : 'save'}</span>
              {isCreate ? 'Create Goal' : 'Save Changes'}
            </>
          )}
        </button>
      </div>
    </form>
  );
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Goal Card — list item with inline actions
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

interface GoalCardProps {
  goal: Goal;
  compact?: boolean;
  onEdit: () => void;
  onStatusChange: (id: string, status: 'active' | 'achieved' | 'abandoned') => void;
  onDelete: () => void;
  onNavigateChat: (intent: string, goalTitle?: string, goalId?: string) => void;
  isDeleting: boolean;
  onDeleteConfirm: () => void;
  onDeleteCancel: () => void;
  actionLoading: boolean;
}

function GoalCard({
  goal,
  compact = false,
  onEdit,
  onStatusChange,
  onDelete,
  onNavigateChat,
  isDeleting,
  onDeleteConfirm,
  onDeleteCancel,
  actionLoading,
}: GoalCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const statusCfg = STATUS_CONFIG[goal.status] ?? STATUS_CONFIG.active;
  const amount = goal.targetAmount ? Number(goal.targetAmount) : null;
  const formattedAmount = amount ? `$${amount.toLocaleString()}` : null;
  const dateStr = goal.targetDate
    ? new Date(goal.targetDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
    : null;

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  // ─── Delete confirmation overlay ───
  if (isDeleting) {
    return (
      <div className="rounded-xl border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-5 fade-up">
        <div className="flex items-start gap-3">
          <span className="material-symbols-outlined text-xl text-[var(--color-danger)]">warning</span>
          <div className="flex-1">
            <p className="text-sm font-semibold text-[var(--color-heading)]">Delete "{goal.title}"?</p>
            <p className="text-xs text-[var(--color-text-muted)] mt-1">
              This action cannot be undone. Goals with linked strategies cannot be deleted.
            </p>
            <div className="flex items-center gap-2 mt-3">
              <button
                onClick={onDeleteConfirm}
                disabled={actionLoading}
                className="px-3 py-1.5 rounded-lg bg-[var(--color-danger)] text-white text-xs font-medium hover:bg-[var(--color-danger)]/80 transition-colors btn-press disabled:opacity-50 flex items-center gap-1"
              >
                {actionLoading ? (
                  <span className="material-symbols-outlined text-sm btn-loading">progress_activity</span>
                ) : (
                  <span className="material-symbols-outlined text-sm">delete</span>
                )}
                Delete
              </button>
              <button
                onClick={onDeleteCancel}
                className="px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors btn-press"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ─── Compact card (completed/abandoned) ───
  if (compact) {
    return (
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-3 flex items-center gap-3 opacity-70 group hover:opacity-100 transition-opacity">
        <span className="material-symbols-outlined text-base" style={{ color: statusCfg.color }}>
          {statusCfg.icon}
        </span>
        <div className="flex-1 min-w-0">
          <span className="text-sm text-[var(--color-text-muted)] line-through">{goal.title}</span>
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ color: statusCfg.color, background: `${statusCfg.color}15` }}>
          {statusCfg.label}
        </span>
        {/* Reactivate / Delete */}
        <div className="hidden group-hover:flex items-center gap-1">
          {goal.status !== 'active' && (
            <button
              onClick={() => onStatusChange(goal.id, 'active')}
              disabled={actionLoading}
              className="p-1 rounded text-[var(--color-text-muted)] hover:text-[var(--color-accent)] transition-colors"
              title="Reactivate"
            >
              <span className="material-symbols-outlined text-sm">replay</span>
            </button>
          )}
          <button
            onClick={onEdit}
            className="p-1 rounded text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors"
            title="Edit"
          >
            <span className="material-symbols-outlined text-sm">edit</span>
          </button>
          <button
            onClick={onDelete}
            className="p-1 rounded text-[var(--color-text-muted)] hover:text-[var(--color-danger)] transition-colors"
            title="Delete"
          >
            <span className="material-symbols-outlined text-sm">delete</span>
          </button>
        </div>
      </div>
    );
  }

  // ─── Full card (active goals) ───
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 card-interactive fade-up">
      {/* Header row */}
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: `${statusCfg.color}15` }}
          >
            <span className="material-symbols-outlined text-xl" style={{ color: statusCfg.color }}>flag</span>
          </div>
          <div className="min-w-0">
            <a href={`/goals/detail?id=${goal.id}`} className="text-sm font-bold text-[var(--color-heading)] hover:text-[var(--color-primary)] transition-colors">
              {goal.title}
            </a>
            {goal.description && (
              <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5 line-clamp-2 leading-relaxed">{goal.description}</p>
            )}
          </div>
        </div>

        {/* Status badge + overflow menu */}
        <div className="flex items-center gap-1.5 flex-shrink-0 ml-3">
          {goal.priority && (
            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--color-surface-inset)] text-[var(--color-text-muted)] font-bold">
              P{goal.priority}
            </span>
          )}
          <span
            className="text-[9px] px-2 py-0.5 rounded-full font-bold uppercase"
            style={{ color: statusCfg.color, background: `${statusCfg.color}15` }}
          >
            {statusCfg.label}
          </span>

          {/* Overflow menu */}
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:bg-[var(--color-surface-inset)] transition-colors"
            >
              <span className="material-symbols-outlined text-lg">more_vert</span>
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-full mt-1 w-48 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] shadow-lg py-1.5 z-50 dropdown-enter">
                <button
                  onClick={() => { onEdit(); setMenuOpen(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] transition-colors"
                >
                  <span className="material-symbols-outlined text-sm">edit</span>
                  Edit Goal
                </button>
                <button
                  onClick={() => { onNavigateChat('goal-update', goal.title, goal.id); setMenuOpen(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] transition-colors"
                >
                  <span className="material-symbols-outlined text-sm">auto_awesome</span>
                  Refine with AI
                </button>
                <div className="h-px bg-[var(--color-border)] my-1" />
                {goal.status === 'active' && (
                  <>
                    <button
                      onClick={() => { onStatusChange(goal.id, 'achieved'); setMenuOpen(false); }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--color-accent)] hover:bg-[var(--color-surface-inset)] transition-colors"
                    >
                      <span className="material-symbols-outlined text-sm">check_circle</span>
                      Mark as Achieved
                    </button>
                    <button
                      onClick={() => { onStatusChange(goal.id, 'abandoned'); setMenuOpen(false); }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] transition-colors"
                    >
                      <span className="material-symbols-outlined text-sm">cancel</span>
                      Abandon Goal
                    </button>
                  </>
                )}
                {goal.status !== 'active' && (
                  <button
                    onClick={() => { onStatusChange(goal.id, 'active'); setMenuOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--color-accent)] hover:bg-[var(--color-surface-inset)] transition-colors"
                  >
                    <span className="material-symbols-outlined text-sm">replay</span>
                    Reactivate
                  </button>
                )}
                <div className="h-px bg-[var(--color-border)] my-1" />
                <button
                  onClick={() => { onDelete(); setMenuOpen(false); }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--color-danger)] hover:bg-[var(--color-surface-inset)] transition-colors"
                >
                  <span className="material-symbols-outlined text-sm">delete</span>
                  Delete Goal
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Metrics row */}
      <div className="flex items-center gap-4 mt-3 text-[11px] text-[var(--color-text-muted)]">
        {formattedAmount && (
          <span className="flex items-center gap-1">
            <span className="material-symbols-outlined text-xs">payments</span>
            {formattedAmount} target
          </span>
        )}
        {dateStr && (
          <span className="flex items-center gap-1">
            <span className="material-symbols-outlined text-xs">calendar_today</span>
            by {dateStr}
          </span>
        )}
        <span className="flex items-center gap-1">
          <span className="material-symbols-outlined text-xs">schedule</span>
          {new Date(goal.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
        </span>
      </div>

      {/* Progress bar (placeholder) */}
      {amount && (
        <div className="mt-3">
          <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] mb-1">
            <span>Progress</span>
            <span className="font-medium text-[var(--color-heading)]">{formattedAmount}</span>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--color-surface-inset)] overflow-hidden">
            <div className="h-full rounded-full bg-[var(--color-primary)]/30" style={{ width: '0%' }} />
          </div>
          <p className="text-[9px] text-[var(--color-text-muted)] mt-1 italic">
            Progress tracking available after portfolio connection
          </p>
        </div>
      )}

      {/* Primary actions */}
      <div className="flex items-center gap-2 mt-4 pt-3 border-t border-[var(--color-border)]">
        <button
          onClick={() => onNavigateChat('generate-strategy', goal.title, goal.id)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--color-primary)] text-white text-xs font-medium btn-press hover:bg-[var(--color-primary-dark)] transition-colors"
        >
          <span className="material-symbols-outlined text-sm">auto_awesome</span>
          Generate Strategy
        </button>
        <a
          href={`/goals/detail?id=${goal.id}`}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press"
        >
          <span className="material-symbols-outlined text-sm">open_in_new</span>
          Details
        </a>
        <button
          onClick={onEdit}
          className="px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-xs font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] transition-colors btn-press"
        >
          Edit
        </button>
      </div>
    </div>
  );
}

export default withErrorBoundary(GoalManagerInner, 'GoalManager');
