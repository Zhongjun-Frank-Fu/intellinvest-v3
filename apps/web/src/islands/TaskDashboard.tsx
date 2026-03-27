import { useState, useEffect, useCallback } from 'react';
import { api } from '../lib/api-client';

// ─── Types ─────────────────────────────────────────────
interface TaskItem {
  id: string;
  title: string;
  action_type: string;
  target_asset?: string | null;
  due_date?: string | null;
  status: string;
  strategy_name?: string | null;
  strategy_id?: string | null;
  category?: string;
}

interface Stats {
  pending: number;
  completed: number;
  skipped: number;
  total: number;
  progress: number;
  byType: Record<string, number>;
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

// ─── Component ─────────────────────────────────────────
export default function TaskDashboard() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<Stats>({ pending: 0, completed: 0, skipped: 0, total: 0, progress: 0, byType: {} });
  const [nextTasks, setNextTasks] = useState<TaskItem[]>([]);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const [statsRes, tasksRes] = await Promise.all([
        api.tasks.stats('today'),
        api.tasks.daily(1, 3),
      ]);

      const s = (statsRes as any)?.stats ?? statsRes;
      const pending = s?.pending ?? 0;
      const completed = s?.completed ?? 0;
      const skipped = s?.skipped ?? 0;
      const total = s?.total ?? 0;
      setStats({
        pending, completed, skipped, total,
        progress: total > 0 ? Math.round(((completed + skipped) / total) * 100) : 0,
        byType: s?.by_type ?? {},
      });

      const items = (tasksRes as any)?.items ?? (tasksRes as any)?.tasks ?? [];
      setNextTasks(items.slice(0, 3).map((r: any) => {
        const t = r.task;
        return {
          id: String(r.id ?? ''),
          title: String(t?.title ?? r.title ?? ''),
          action_type: String(t?.actionType ?? r.action_type ?? 'monitor'),
          target_asset: t?.targetAsset ?? r.target_asset ?? null,
          due_date: t?.dueDate ?? r.due_date ?? null,
          status: String(r.status ?? 'pending'),
          strategy_name: r.strategy_name ?? null,
          strategy_id: r.strategy_id ?? null,
          category: r.category ?? null,
        };
      }));
      setError(false);
    } catch {
      setError(true);
      // Retry once after 2s
      setTimeout(async () => {
        try {
          const tasksRes = await api.tasks.daily(1, 3);
          const items = (tasksRes as any)?.items ?? [];
          if (items.length > 0) setError(false);
        } catch { /* stay in error state */ }
      }, 2000);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ─── Loading ─────────────────────────────────
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-5 h-[76px] overflow-hidden relative">
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.03] to-transparent" style={{ animation: 'shimmer-slide 1.5s ease-in-out infinite' }} />
        </div>
        {[1, 2, 3].map(i => (
          <div key={i} className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-4 h-[72px] overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.03] to-transparent" style={{ animation: 'shimmer-slide 1.5s ease-in-out infinite', animationDelay: `${i * 100}ms` }} />
          </div>
        ))}
      </div>
    );
  }

  const typeCounts = Object.entries(stats.byType).sort((a, b) => b[1] - a[1]);
  const pendingTasks = nextTasks.filter(t => t.status === 'pending');

  return (
    <div className="space-y-4" style={{ animation: 'fade-up 300ms ease-out both' }}>
      {/* ─── Stats Strip ─── */}
      <div className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-4 h-[76px]">
        <div className="flex items-center gap-5 h-full">
          {/* Progress gauge */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="relative w-11 h-11">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="20" fill="none" stroke="var(--color-border-hover)" strokeWidth="3" />
                <circle cx="24" cy="24" r="20" fill="none" stroke="var(--color-accent)" strokeWidth="3" strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 20}`} strokeDashoffset={`${2 * Math.PI * 20 * (1 - stats.progress / 100)}`}
                  className="gauge-animate" />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-[var(--color-heading)]">{stats.progress}%</span>
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--color-heading)]">{stats.pending} pending</p>
              <p className="text-[10px] text-[var(--color-text-faint)]">{stats.completed} done</p>
            </div>
          </div>

          <div className="w-px h-8 bg-[var(--color-border)]" />

          {/* Next task preview */}
          {pendingTasks[0] ? (
            <a href={`/tasks/detail?id=${pendingTasks[0].id}`} className="flex-1 min-w-0 no-underline group">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Next Up</p>
              <p className="text-xs font-medium text-[var(--color-heading)] truncate group-hover:text-[var(--color-primary)] transition-colors">{pendingTasks[0].title}</p>
            </a>
          ) : (
            <div className="flex-1">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Next Up</p>
              <p className="text-xs text-[var(--color-accent)] font-medium">✓ All clear!</p>
            </div>
          )}

          <div className="w-px h-8 bg-[var(--color-border)]" />

          {/* Today's Mix */}
          <div className="w-[130px] shrink-0">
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
                {typeCounts.length > 3 && <span className="text-[10px] text-[var(--color-text-faint)]">+{typeCounts.length - 3}</span>}
              </div>
            ) : (
              <p className="text-[10px] text-[var(--color-text-faint)]">No tasks</p>
            )}
          </div>
        </div>
      </div>

      {/* ─── Next 3 Tasks ─── */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
        <div className="flex items-center justify-between px-4 h-10 border-b border-[var(--color-border)]/30">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[var(--color-accent)]" />
            <span className="text-sm font-semibold text-[var(--color-heading)]">Next Steps</span>
            <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]">{pendingTasks.length}</span>
          </div>
          <a href="/tasks/manage" className="text-[10px] text-[var(--color-primary)] hover:underline no-underline">View all →</a>
        </div>

        {pendingTasks.length === 0 ? (
          <div className="flex flex-col items-center py-8 gap-2">
            <span className="material-symbols-outlined text-3xl text-[var(--color-text-faint)]/40">task_alt</span>
            <p className="text-xs text-[var(--color-text-faint)]">All caught up!</p>
            <a href="/tasks/manage" className="text-[10px] text-[var(--color-primary)] hover:underline no-underline">Go to Task Management →</a>
          </div>
        ) : (
          <div>
            {pendingTasks.map((task, i) => {
              const color = ACTION_COLORS[task.action_type] ?? 'var(--color-text-muted)';
              return (
                <a
                  key={task.id}
                  href={`/tasks/detail?id=${task.id}`}
                  className="flex items-center gap-3 px-4 h-[60px] no-underline hover:bg-[var(--color-surface-inset)]/50 transition-colors group border-b border-[var(--color-border)]/20 last:border-0"
                  style={{ animation: `fade-up 300ms ease-out ${i * 60}ms both` }}
                >
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)` }}>
                    <span className="material-symbols-outlined text-base" style={{ color }}>
                      {ACTION_ICONS[task.action_type] ?? 'task'}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[var(--color-heading)] truncate group-hover:text-[var(--color-primary)] transition-colors">{task.title}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] text-[var(--color-text-faint)] capitalize">{task.action_type}</span>
                      {task.strategy_name && (
                        <>
                          <span className="text-[8px] text-[var(--color-border)]">·</span>
                          <span className="text-[10px] text-[var(--color-primary)]/60 truncate max-w-[140px]">{task.strategy_name}</span>
                        </>
                      )}
                      {task.target_asset && (
                        <>
                          <span className="text-[8px] text-[var(--color-border)]">·</span>
                          <span className="text-[10px] font-medium" style={{ color }}>{task.target_asset}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {task.category && (
                    <span className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0 ${
                      task.category === 'must' ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]' :
                      task.category === 'should' ? 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]' :
                      'bg-[var(--color-text-muted)]/10 text-[var(--color-text-muted)]'
                    }`}>{task.category}</span>
                  )}
                  <span className="material-symbols-outlined text-sm text-[var(--color-text-faint)] opacity-0 group-hover:opacity-60 transition-opacity shrink-0">chevron_right</span>
                </a>
              );
            })}
          </div>
        )}
      </div>

      {/* ─── Entry Points ─── */}
      <div className="grid grid-cols-2 gap-3">
        <a href="/tasks/manage" className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 no-underline hover:border-[var(--color-primary)]/30 hover:bg-[var(--color-primary)]/[0.02] transition-all group">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--color-primary)]/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-base text-[var(--color-primary)]">list_alt</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-primary)] transition-colors">Task Management</p>
              <p className="text-[10px] text-[var(--color-text-muted)]">All tasks · Filters · Strategy view</p>
            </div>
            <span className="material-symbols-outlined text-sm text-[var(--color-text-faint)] group-hover:text-[var(--color-primary)] group-hover:translate-x-0.5 transition-all">arrow_forward</span>
          </div>
        </a>
        <a href="/chat?intent=generate-tasks&from=tasks&source=system" className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 no-underline hover:border-[var(--color-accent)]/30 hover:bg-[var(--color-accent)]/[0.02] transition-all group">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[var(--color-accent)]/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-base text-[var(--color-accent)]">auto_awesome</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[var(--color-heading)] group-hover:text-[var(--color-accent)] transition-colors">AI Task Planner</p>
              <p className="text-[10px] text-[var(--color-text-muted)]">Generate tasks from strategies</p>
            </div>
            <span className="material-symbols-outlined text-sm text-[var(--color-text-faint)] group-hover:text-[var(--color-accent)] group-hover:translate-x-0.5 transition-all">arrow_forward</span>
          </div>
        </a>
      </div>

      {/* Offline banner */}
      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--color-warning)]/5 border border-[var(--color-warning)]/20 text-xs">
          <span className="material-symbols-outlined text-sm text-[var(--color-warning)]">cloud_off</span>
          <span className="text-[var(--color-text-muted)]">Unable to load tasks — will auto-retry.</span>
          <button onClick={load} className="ml-auto text-[var(--color-primary)] font-medium hover:underline">Retry</button>
        </div>
      )}
    </div>
  );
}
