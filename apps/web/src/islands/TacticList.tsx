import { useState, useEffect, useCallback } from 'react';
import { api, ApiError } from '../lib/api-client';
import {
  TACTIC_TRANSITIONS,
  TACTIC_ACTION_ICONS as ACTION_ICONS,
  TACTIC_STATUS_CONFIG,
  FREQUENCY_LABELS,
} from '../lib/status-config';

interface Tactic {
  id: string;
  title: string;
  description: string;
  action_type: string;
  target_asset?: string | null;
  frequency: string;
  priority: number;
  status: string;
  task_count?: number;
  task_completed?: number;
  progress?: number;
  _tasksGenerated?: number;
}

const STATUS_COLORS: Record<string, string> = Object.fromEntries(
  Object.entries(TACTIC_STATUS_CONFIG).map(([k, v]) => [k, v.color]),
);

const STATUS_TOGGLE: Record<string, string> = {
  active: 'paused',
  paused: 'active',
};

interface TacticListProps {
  strategyId: string;
  demo?: boolean;
}

const mockTactics: Tactic[] = [
  { id: 't1', title: 'Rebalance Monthly', description: 'Automatically rebalance to target allocations on the 1st of each month.', action_type: 'rebalance', frequency: 'monthly', priority: 1, status: 'active', target_asset: null },
  { id: 't2', title: 'Max Drawdown 15%', description: 'Pause strategy if portfolio drawdown exceeds 15% from peak.', action_type: 'monitor', frequency: 'daily', priority: 2, status: 'active', target_asset: null },
  { id: 't3', title: 'Growth Tilt', description: 'Overweight growth sectors when market momentum is positive.', action_type: 'buy', frequency: 'quarterly', priority: 3, status: 'active', target_asset: 'VGT' },
  { id: 't4', title: 'Dividend Reinvest', description: 'Automatically reinvest all dividend income into the strategy.', action_type: 'buy', frequency: 'monthly', priority: 4, status: 'active', target_asset: null },
  { id: 't5', title: 'Research Emerging Markets', description: 'Research emerging market opportunities for potential allocation increase.', action_type: 'research', frequency: 'quarterly', priority: 5, status: 'active', target_asset: 'VWO' },
];

export default function TacticList({ strategyId, demo = false }: TacticListProps) {
  const [tactics, setTactics] = useState<Tactic[]>([]);
  const [loading, setLoading] = useState(!demo);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const markBusy = useCallback((id: string, busy: boolean) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      busy ? next.add(id) : next.delete(id);
      return next;
    });
  }, []);

  useEffect(() => {
    if (demo) {
      setTactics(mockTactics);
      setLoading(false);
    } else {
      loadTactics();
    }
  }, [strategyId]);

  async function loadTactics() {
    setLoading(true);
    setError(null);
    try {
      const result = await api.strategies.tactics(strategyId);
      setTactics(result.tactics as unknown as Tactic[]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load tactics');
    } finally {
      setLoading(false);
    }
  }

  // ─── Action handlers ──────────────────────────────────────────────────

  async function handleToggleStatus(tactic: Tactic) {
    const nextStatus = STATUS_TOGGLE[tactic.status];
    if (!nextStatus || demo) return;

    markBusy(tactic.id, true);
    try {
      const result = await api.strategies.updateTactic(strategyId, tactic.id, { status: nextStatus });
      setTactics((prev) =>
        prev.map((t) => (t.id === tactic.id ? { ...t, ...result.tactic, action_type: result.tactic.action_type ?? t.action_type } : t)),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update status');
    } finally {
      markBusy(tactic.id, false);
    }
  }

  async function handleComplete(tactic: Tactic) {
    if (!TACTIC_TRANSITIONS[tactic.status]?.includes('completed') || demo) return;

    markBusy(tactic.id, true);
    try {
      const result = await api.strategies.updateTactic(strategyId, tactic.id, { status: 'completed' });
      setTactics((prev) =>
        prev.map((t) => (t.id === tactic.id ? { ...t, ...result.tactic, action_type: result.tactic.action_type ?? t.action_type } : t)),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to complete tactic');
    } finally {
      markBusy(tactic.id, false);
    }
  }

  async function handleDelete(tactic: Tactic) {
    if (demo) return;

    markBusy(tactic.id, true);
    try {
      await api.strategies.deleteTactic(strategyId, tactic.id);
      setTactics((prev) => prev.filter((t) => t.id !== tactic.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete tactic');
      markBusy(tactic.id, false);
    }
  }

  async function handleRegenerateTasks(tactic: Tactic) {
    if (demo) return;

    markBusy(tactic.id, true);
    try {
      const result = await api.strategies.regenerateTacticTasks(strategyId, tactic.id);
      // Show feedback in-place
      setTactics((prev) =>
        prev.map((t) =>
          t.id === tactic.id
            ? { ...t, _tasksGenerated: result.tasks_generated, task_count: result.tasks_generated, task_completed: 0, progress: 0 }
            : t,
        ),
      );
      // Clear _tasksGenerated badge after 3s
      setTimeout(() => {
        setTactics((prev) =>
          prev.map((t) =>
            t.id === tactic.id ? { ...t, _tasksGenerated: undefined } : t,
          ),
        );
      }, 3000);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to regenerate tasks');
    } finally {
      markBusy(tactic.id, false);
    }
  }

  // ─── Render ───────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-lg bg-[var(--color-surface-inset)]" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-3 text-sm text-[var(--color-danger)]">
        {error}
        <button onClick={() => { setError(null); loadTactics(); }} className="ml-2 underline">Retry</button>
      </div>
    );
  }

  if (tactics.length === 0) {
    return (
      <div className="rounded-lg border-2 border-dashed border-[var(--color-border)] p-8 text-center">
        <span className="material-symbols-outlined text-3xl text-[var(--color-text-muted)]">rule</span>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">No tactics defined yet for this strategy.</p>
      </div>
    );
  }

  const isTerminal = (status: string) => status === 'completed' || status === 'cancelled';

  return (
    <div className="space-y-3">
      {tactics.map((tactic) => {
        const busy = busyIds.has(tactic.id);
        const expanded = expandedId === tactic.id;
        const terminal = isTerminal(tactic.status);
        const tasksGenerated = tactic._tasksGenerated;

        return (
          <div
            key={tactic.id}
            className={`rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] transition-all ${terminal ? 'opacity-60' : ''} ${busy ? 'pointer-events-none' : ''}`}
          >
            {/* Main row */}
            <div
              className="flex items-start gap-3 p-3 cursor-pointer"
              onClick={() => setExpandedId(expanded ? null : tactic.id)}
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary)]/10">
                <span className="material-symbols-outlined text-lg text-[var(--color-primary)]">
                  {ACTION_ICONS[tactic.action_type] ?? 'task'}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium text-[var(--color-heading)]">{tactic.title}</p>
                  {tactic.target_asset && (
                    <span className="rounded bg-[var(--color-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-primary)] border border-[var(--color-border)]">
                      {tactic.target_asset}
                    </span>
                  )}
                  {tasksGenerated !== undefined && (
                    <span className="rounded bg-[var(--color-accent)]/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-accent)]">
                      {tasksGenerated} tasks generated
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--color-text-muted)]">
                  {tactic.description}
                </p>
                <div className="mt-1.5 flex items-center gap-3 text-[10px] text-[var(--color-text-muted)]">
                  <span className="flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-[10px]">schedule</span>
                    {FREQUENCY_LABELS[tactic.frequency] ?? tactic.frequency}
                  </span>
                  <span className="flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-[10px]">priority_high</span>
                    P{tactic.priority}
                  </span>
                  <span className="flex items-center gap-0.5" style={{ color: STATUS_COLORS[tactic.status] }}>
                    <span className="material-symbols-outlined text-[10px]">circle</span>
                    {tactic.status}
                  </span>
                  {tactic.task_count !== undefined && tactic.task_count > 0 && (
                    <span className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-[10px]">checklist</span>
                      {tactic.task_completed ?? 0}/{tactic.task_count}
                      <span className="inline-block w-12 h-1 rounded-full bg-[var(--color-border)] overflow-hidden">
                        <span
                          className="block h-full rounded-full bg-[var(--color-accent)] transition-all"
                          style={{ width: `${tactic.progress ?? 0}%` }}
                        />
                      </span>
                    </span>
                  )}
                </div>
              </div>
              {/* Status icon + expand indicator */}
              <div className="flex items-center gap-1 shrink-0 mt-0.5">
                {busy && (
                  <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[var(--color-primary)]/30 border-t-[var(--color-primary)]" />
                )}
                <span className="material-symbols-outlined text-sm text-[var(--color-text-muted)] transition-transform" style={{ transform: expanded ? 'rotate(180deg)' : '' }}>
                  expand_more
                </span>
              </div>
            </div>

            {/* Expanded action bar */}
            {expanded && (
              <div className="flex items-center gap-2 px-3 pb-3 pt-0 border-t border-[var(--color-border)] mt-0">
                <div className="flex items-center gap-1.5 pt-2">
                  {/* Toggle active/paused */}
                  {STATUS_TOGGLE[tactic.status] && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleToggleStatus(tactic); }}
                      disabled={busy}
                      className="flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-1 text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-text-muted)] transition-colors"
                    >
                      <span className="material-symbols-outlined text-xs">
                        {tactic.status === 'active' ? 'pause' : 'play_arrow'}
                      </span>
                      {tactic.status === 'active' ? 'Pause' : 'Resume'}
                    </button>
                  )}

                  {/* Complete */}
                  {TACTIC_TRANSITIONS[tactic.status]?.includes('completed') && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleComplete(tactic); }}
                      disabled={busy}
                      className="flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-1 text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)] transition-colors"
                    >
                      <span className="material-symbols-outlined text-xs">done</span>
                      Complete
                    </button>
                  )}

                  {/* Regenerate tasks */}
                  {!terminal && (
                    <button
                      onClick={(e) => { e.stopPropagation(); handleRegenerateTasks(tactic); }}
                      disabled={busy}
                      className="flex items-center gap-1 rounded-md border border-[var(--color-border)] px-2 py-1 text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-primary)] hover:border-[var(--color-primary)] transition-colors"
                    >
                      <span className="material-symbols-outlined text-xs">auto_awesome</span>
                      Regenerate Tasks
                    </button>
                  )}

                  {/* Spacer */}
                  <div className="flex-1" />

                  {/* Delete */}
                  <button
                    onClick={(e) => { e.stopPropagation(); handleDelete(tactic); }}
                    disabled={busy}
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[var(--color-danger)]/70 hover:text-[var(--color-danger)] hover:bg-[var(--color-danger)]/5 transition-colors"
                  >
                    <span className="material-symbols-outlined text-xs">delete</span>
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
