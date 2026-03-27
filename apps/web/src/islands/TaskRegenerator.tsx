import { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api-client';

// ─── Types ─────────────────────────────────────────────
interface Tactic {
  id: string;
  title: string;
  description?: string | null;
  actionType: string;
  targetAsset?: string | null;
  frequency?: string | null;
  status: string;
}

interface TaskRegeneratorProps {
  strategyId?: string;
}

const ACTION_ICONS: Record<string, string> = {
  buy: 'shopping_cart', sell: 'sell', hold: 'front_hand',
  rebalance: 'balance', monitor: 'monitoring', research: 'search', alert: 'notifications',
};
const ACTION_COLORS: Record<string, string> = {
  buy: 'var(--color-accent)', sell: 'var(--color-danger)', hold: 'var(--color-text-muted)',
  rebalance: 'var(--color-warning)', monitor: 'var(--color-secondary)',
  research: 'var(--color-primary)', alert: 'var(--color-warning)',
};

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

// ─── Component ─────────────────────────────────────────
export default function TaskRegenerator({ strategyId: propStrategyId }: TaskRegeneratorProps) {
  // Read strategy_id from URL params (SSG can't pass it via Astro prop)
  const [resolvedId] = useState(() => {
    if (propStrategyId) return propStrategyId;
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('strategy_id') ?? '';
    }
    return '';
  });

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [strategyName, setStrategyName] = useState('');
  const [strategyVersion, setStrategyVersion] = useState(0);
  const [tactics, setTactics] = useState<Tactic[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [taskCounts, setTaskCounts] = useState<Record<string, number>>({});

  const strategyId = resolvedId;

  // ─── Load data ─────────────────────────────────
  useEffect(() => {
    if (!strategyId) {
      setError('No strategy specified');
      setLoading(false);
      return;
    }

    (async () => {
      try {
        // Fetch strategy + tactics in parallel
        const [stratRes, tacticsRes, tasksRes] = await Promise.all([
          api.strategies.get(strategyId),
          api.strategies.tactics(strategyId),
          api.tasks.daily(1, 100),
        ]);

        const strat = (stratRes as any).strategy;
        setStrategyName(strat?.name ?? 'Unknown Strategy');
        setStrategyVersion(strat?.currentVersion ?? 1);

        const tacticsList = ((tacticsRes as any).tactics ?? []) as Tactic[];
        setTactics(tacticsList);

        // Select all tactics by default
        setSelected(new Set(tacticsList.map(t => t.id)));

        // Count existing tasks per tactic
        const tasks = (tasksRes as any).items ?? (tasksRes as any).tasks ?? [];
        const counts: Record<string, number> = {};
        for (const t of tasks) {
          const tacticId = t.task?.tacticId ?? t.tactic_id ?? '';
          if (tacticId) counts[tacticId] = (counts[tacticId] ?? 0) + 1;
        }
        setTaskCounts(counts);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load strategy data');
      } finally {
        setLoading(false);
      }
    })();
  }, [strategyId]);

  // ─── Toggle selection ──────────────────────────
  const toggleTactic = useCallback((id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => setSelected(new Set(tactics.map(t => t.id))), [tactics]);
  const selectNone = useCallback(() => setSelected(new Set()), []);

  // ─── Generate ──────────────────────────────────
  const handleGenerate = useCallback(async (all: boolean) => {
    setGenerating(true);
    try {
      const body: Record<string, unknown> = {
        strategy_id: strategyId,
        trigger: 'post_refinement',
        enable_llm: false,
      };
      if (!all && selected.size > 0) {
        body.tactic_ids = Array.from(selected);
      }

      const res = await api.request<{ total_tasks_created: number }>('/tasks/daily/generate-v2', {
        method: 'POST',
        body: JSON.stringify(body),
      });

      const created = (res as any).total_tasks_created ?? 0;
      showToast(`✓ ${created} task(s) generated`, 'success');

      // Redirect to tasks page after short delay
      setTimeout(() => { window.location.href = '/tasks'; }, 800);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Generation failed';
      showToast(msg, 'info');
    } finally {
      setGenerating(false);
    }
  }, [strategyId, selected]);

  // ─── Loading state ─────────────────────────────
  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map(i => (
          <div key={i} className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-5 overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.03] to-transparent" style={{ animation: 'shimmer-slide 1.5s ease-in-out infinite' }} />
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-surface-inset)] skeleton" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-48 rounded bg-[var(--color-surface-inset)] skeleton" />
                <div className="h-2.5 w-64 rounded bg-[var(--color-surface-inset)] skeleton" style={{ animationDelay: '75ms' }} />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // ─── Error state ───────────────────────────────
  if (error) {
    return (
      <div className="rounded-xl border border-[var(--color-danger)]/20 bg-[var(--color-danger)]/5 p-6 text-center">
        <span className="material-symbols-outlined text-3xl text-[var(--color-danger)] mb-2 block">error</span>
        <p className="text-sm text-[var(--color-heading)] font-medium mb-1">{error}</p>
        <a href="/tasks" className="text-xs text-[var(--color-primary)] hover:underline">← Back to Tasks</a>
      </div>
    );
  }

  const selectedCount = selected.size;
  const totalTactics = tactics.length;

  return (
    <div className="space-y-5" style={{ animation: 'fade-up 300ms ease-out both' }}>
      {/* Strategy header */}
      <div className="rounded-xl bg-gradient-to-r from-[var(--color-primary)]/5 to-transparent border border-[var(--color-primary)]/20 p-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--color-primary)]/10 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-xl text-[var(--color-primary)]">trending_up</span>
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-[var(--color-heading)] truncate">{strategyName}</h2>
            <p className="text-[10px] text-[var(--color-text-muted)]">Version {strategyVersion} · {totalTactics} tactic{totalTactics !== 1 ? 's' : ''}</p>
          </div>
          <a href={`/strategies?id=${strategyId}`} className="text-xs text-[var(--color-primary)] hover:underline no-underline shrink-0">
            View Strategy →
          </a>
        </div>
      </div>

      {/* Selection controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-[var(--color-heading)]">Select Tactics to Generate</h3>
          <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">
            {selectedCount}/{totalTactics}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px]">
          <button onClick={selectAll} className="text-[var(--color-primary)] hover:underline">Select All</button>
          <span className="text-[var(--color-border)]">|</span>
          <button onClick={selectNone} className="text-[var(--color-text-muted)] hover:underline">Clear</button>
        </div>
      </div>

      {/* Tactic list */}
      {tactics.length === 0 ? (
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
          <span className="material-symbols-outlined text-3xl text-[var(--color-text-faint)]/50 mb-2 block">playlist_add</span>
          <p className="text-sm text-[var(--color-text-muted)]">No tactics found for this strategy.</p>
          <a href={`/strategies?id=${strategyId}`} className="text-xs text-[var(--color-primary)] hover:underline mt-2 inline-block">Add tactics →</a>
        </div>
      ) : (
        <div className="space-y-2">
          {tactics.map((tactic) => {
            const isSelected = selected.has(tactic.id);
            const existingCount = taskCounts[tactic.id] ?? 0;
            const color = ACTION_COLORS[tactic.actionType] ?? 'var(--color-text-muted)';
            const icon = ACTION_ICONS[tactic.actionType] ?? 'task';

            return (
              <div
                key={tactic.id}
                onClick={() => toggleTactic(tactic.id)}
                className={`rounded-xl border bg-[var(--color-surface)] p-4 cursor-pointer transition-all duration-200 ${
                  isSelected
                    ? 'border-[var(--color-primary)]/40 bg-[var(--color-primary)]/[0.02] ring-1 ring-[var(--color-primary)]/20'
                    : 'border-[var(--color-border)] hover:border-[var(--color-border-hover)]'
                }`}
              >
                <div className="flex items-center gap-3 h-12">
                  {/* Checkbox */}
                  <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all duration-200 ${
                    isSelected
                      ? 'bg-[var(--color-primary)] border-[var(--color-primary)]'
                      : 'border-[var(--color-border-hover)] bg-transparent'
                  }`}>
                    {isSelected && <span className="material-symbols-outlined text-sm text-white">check</span>}
                  </div>

                  {/* Icon */}
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)` }}>
                    <span className="material-symbols-outlined text-base" style={{ color }}>{icon}</span>
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--color-heading)] truncate">{tactic.title}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] text-[var(--color-text-muted)] capitalize">{tactic.actionType}</span>
                      {tactic.targetAsset && (
                        <>
                          <span className="text-[8px] text-[var(--color-border)]">·</span>
                          <span className="text-[10px] font-medium" style={{ color }}>{tactic.targetAsset}</span>
                        </>
                      )}
                      {tactic.frequency && (
                        <>
                          <span className="text-[8px] text-[var(--color-border)]">·</span>
                          <span className="text-[10px] text-[var(--color-text-muted)]">{tactic.frequency}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Existing task count */}
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold tabular-nums text-[var(--color-heading)]">{existingCount}</p>
                    <p className="text-[9px] text-[var(--color-text-muted)]">task{existingCount !== 1 ? 's' : ''}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Action buttons */}
      {tactics.length > 0 && (
        <div className="flex items-center gap-3 pt-2">
          <button
            onClick={() => handleGenerate(false)}
            disabled={generating || selectedCount === 0}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[var(--color-primary)] px-5 py-3 text-sm font-semibold text-white hover:bg-[var(--color-primary-dark)] disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-[0.98]"
          >
            {generating ? (
              <>
                <span className="material-symbols-outlined text-lg animate-spin">progress_activity</span>
                Generating...
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-lg">auto_awesome</span>
                Generate for {selectedCount} Tactic{selectedCount !== 1 ? 's' : ''}
              </>
            )}
          </button>
          <button
            onClick={() => handleGenerate(true)}
            disabled={generating}
            className="flex items-center gap-2 rounded-xl border border-[var(--color-border)] px-5 py-3 text-sm font-medium text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:border-[var(--color-border-hover)] disabled:opacity-40 transition-all"
          >
            <span className="material-symbols-outlined text-lg">bolt</span>
            All
          </button>
        </div>
      )}
    </div>
  );
}
