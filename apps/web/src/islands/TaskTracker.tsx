import { useState, useEffect } from 'react';
import { api, ApiError } from '../lib/api-client';
import type { DailyTask } from '@intellinvest/contracts';

interface TaskTrackerProps {
  showAll?: boolean;
}

export default function TaskTracker({ showAll = false }: TaskTrackerProps) {
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exiting, setExiting] = useState<Set<string>>(new Set());
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    loadTasks();
  }, []);

  async function loadTasks() {
    setLoading(true);
    setError(null);
    try {
      const result = await api.tasks.daily(1, showAll ? 50 : 5);
      setTasks(result.items);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : String(err);
      if (msg.includes('401') || msg.includes('Unauthorized')) {
        setTasks([]);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      const result = await api.tasks.generate();
      if (result.tasks_created > 0) {
        await loadTasks();
      } else {
        setError('No new tasks generated. All frequency windows may be covered.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate tasks');
    } finally {
      setGenerating(false);
    }
  }

  function animateAndUpdate(taskId: string, newStatus: 'completed' | 'skipped') {
    setExiting((prev) => new Set(prev).add(taskId));
    setTimeout(() => {
      setExiting((prev) => { const s = new Set(prev); s.delete(taskId); return s; });
      setTasks((prev) =>
        prev.map((t) => t.id === taskId ? { ...t, status: newStatus } : t),
      );
    }, 350);
  }

  function handleComplete(taskId: string) {
    api.tasks.complete(taskId).then(() => animateAndUpdate(taskId, 'completed'))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to complete task'));
  }

  function handleSkip(taskId: string) {
    api.tasks.skip(taskId).then(() => animateAndUpdate(taskId, 'skipped'))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to skip task'));
  }

  if (loading) {
    return (
      <div className="space-y-3" role="status" aria-label="Loading tasks">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-lg bg-[var(--color-surface-alt)]" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-4 text-sm text-[var(--color-danger)]" role="alert">
        {error}
        <button onClick={loadTasks} className="ml-2 underline">Retry</button>
      </div>
    );
  }

  if (tasks.length === 0) {
    return (
      <div className="py-8 text-center">
        <p className="text-sm text-[var(--color-text-muted)]">
          No tasks for today.
        </p>
        <button
          onClick={handleGenerate}
          disabled={generating}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--color-primary-dark)] disabled:opacity-50"
        >
          {generating ? (
            <>
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              Generating...
            </>
          ) : (
            <>
              <span className="material-symbols-outlined text-base">auto_awesome</span>
              Generate Today's Tasks
            </>
          )}
        </button>
      </div>
    );
  }

  const pending = tasks.filter((t) => t.status === 'pending' || t.status === 'active');
  const completed = tasks.filter((t) => t.status === 'completed' || t.status === 'skipped');
  const progress = tasks.length > 0 ? Math.round((completed.length / tasks.length) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Progress bar + Generate button */}
      <div className="flex items-center gap-3">
        <div
          className="h-2 flex-1 rounded-full bg-[var(--color-surface-alt)]"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Task progress: ${completed.length} of ${tasks.length} completed`}
        >
          <div
            className="h-2 rounded-full bg-[var(--color-accent)]"
            style={{ width: `${progress}%`, transition: 'width 600ms cubic-bezier(0.4, 0, 0.2, 1)' }}
          />
        </div>
        <span className="text-sm text-[var(--color-text-muted)]">
          {completed.length}/{tasks.length}
        </span>
        <button
          onClick={handleGenerate}
          disabled={generating}
          title="Generate more tasks"
          className="rounded-md border border-[var(--color-border)] p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-alt)] hover:text-[var(--color-text)] disabled:opacity-50"
        >
          {generating ? (
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" />
          ) : (
            <span className="material-symbols-outlined text-base">refresh</span>
          )}
        </button>
      </div>

      {/* Pending tasks */}
      <div className="space-y-2">
        {pending.map((task) => (
          <div
            key={task.id}
            data-status="pending"
            className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] p-3"
            aria-hidden={exiting.has(task.id) || undefined}
            tabIndex={exiting.has(task.id) ? -1 : undefined}
            style={{
              transition: 'opacity 300ms ease, transform 300ms ease, max-height 300ms ease 100ms',
              ...(exiting.has(task.id) ? { opacity: 0, transform: 'translateX(20px)', maxHeight: 0, padding: 0, marginBottom: 0, overflow: 'hidden' } : { opacity: 1, transform: 'translateX(0)', maxHeight: '100px' }),
            }}
          >
            <div className="flex-1">
              <p className="text-sm font-medium">{task.title}</p>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                {task.action_type && (
                  <span className="inline-block rounded bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs font-medium text-[var(--color-primary)]">
                    {task.action_type}
                  </span>
                )}
                {(task as any).strategy_version && (
                  <span className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-bold ${(task as any).is_current_version !== false ? 'bg-[var(--color-accent)]/10 text-[var(--color-accent)]' : 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]'}`}>
                    v{(task as any).strategy_version}
                    {(task as any).is_current_version === false && ' (old)'}
                  </span>
                )}
                {(task as any).refresh_reason && (
                  <span className="inline-block rounded bg-[var(--color-text-muted)]/10 px-1.5 py-0.5 text-[9px] text-[var(--color-text-muted)]">
                    Superseded
                  </span>
                )}
              </div>
            </div>
            <div className="flex gap-1">
              <button
                onClick={() => handleComplete(task.id)}
                aria-label={`Mark "${task.title}" as done`}
                className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--color-accent-dark)]"
              >
                Done
              </button>
              <button
                onClick={() => handleSkip(task.id)}
                aria-label={`Skip "${task.title}"`}
                className="rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs font-medium text-[var(--color-text-muted)] hover:bg-[var(--color-surface-alt)]"
              >
                Skip
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Completed tasks */}
      {showAll && completed.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--color-text-muted)]">Completed</p>
          {completed.map((task) => (
            <div
              key={task.id}
              data-status={task.status}
              className="flex items-center gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-alt)] p-3 opacity-60"
              style={{ animation: 'fade-up 300ms ease-out both' }}
            >
              <svg className="h-5 w-5 text-[var(--color-accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <p className="text-sm line-through">{task.title}</p>
              {(task as any).strategy_version && (
                <span className="text-[9px] text-[var(--color-text-muted)] bg-[var(--color-surface-alt)] px-1.5 py-0.5 rounded">
                  v{(task as any).strategy_version}
                </span>
              )}
              <span className="ml-auto text-xs text-[var(--color-text-muted)]">{task.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
