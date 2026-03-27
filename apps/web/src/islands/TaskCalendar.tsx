import { useState, useMemo } from 'react';

interface TaskCalendarProps {
  demo?: boolean;
}

interface CalendarTask {
  id: string;
  title: string;
  action_type: string;
  status: string;
  target_asset?: string | null;
}

interface CalendarDay {
  date: Date;
  label: string;
  isToday: boolean;
  isPast: boolean;
  tasks: CalendarTask[];
}

// ─── Icons & Colors (shared with TaskManager) ─────────
const ACTION_ICONS: Record<string, string> = {
  buy: 'shopping_cart', sell: 'sell', hold: 'front_hand',
  rebalance: 'balance', monitor: 'monitoring', research: 'search', alert: 'notifications',
};
const ACTION_COLORS: Record<string, string> = {
  buy: 'var(--color-accent)', sell: 'var(--color-danger)', hold: 'var(--color-text-muted)',
  rebalance: 'var(--color-warning)', monitor: 'var(--color-secondary)',
  research: 'var(--color-primary)', alert: 'var(--color-warning)',
};
const STATUS_DOT: Record<string, string> = {
  completed: 'var(--color-accent)',
  pending: 'var(--color-warning)',
  skipped: 'var(--color-text-muted)',
  active: 'var(--color-primary)',
  overdue: 'var(--color-danger)',
};

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ─── Demo data import (same source as TaskManager) ────
// Sprint B: replace with API fetch from /v3/tasks/daily?range=week
function buildDemoTasks(): CalendarTask[] {
  // Import from mock-data at build time is Astro-side only.
  // For the island, we replicate the SAME 5 mock tasks + 8 upcoming tasks
  // that TaskManager.tsx uses (its buildDemoTasks function).
  // This ensures Calendar and List views show identical data.
  return [
    { id: 'task-001', title: 'Review AAPL Q1 earnings report', action_type: 'research', status: 'pending', target_asset: 'AAPL' },
    { id: 'task-002', title: 'Rebalance bond allocation to 25%', action_type: 'rebalance', status: 'pending', target_asset: 'BND' },
    { id: 'task-003', title: 'Set stop-loss for NVDA position', action_type: 'monitor', status: 'pending', target_asset: 'NVDA' },
    { id: 'task-004', title: 'Buy VTI shares (monthly DCA)', action_type: 'buy', status: 'completed', target_asset: 'VTI' },
    { id: 'task-005', title: 'Check Fed interest rate decision impact', action_type: 'research', status: 'skipped' },
  ];
}

function buildDemoUpcoming(): CalendarTask[] {
  return [
    { id: 'up-001', title: 'Monthly DCA — VTI Purchase', action_type: 'buy', status: 'pending', target_asset: 'VTI' },
    { id: 'up-002', title: 'Quarterly dividend reinvestment review', action_type: 'research', status: 'pending' },
    { id: 'up-003', title: 'Rebalance tech sector allocation', action_type: 'rebalance', status: 'pending', target_asset: 'QQQ' },
    { id: 'up-004', title: 'Review MSFT earnings release', action_type: 'research', status: 'pending', target_asset: 'MSFT' },
    { id: 'up-005', title: 'Monitor TSLA support level', action_type: 'monitor', status: 'pending', target_asset: 'TSLA' },
    { id: 'up-006', title: 'Sell covered calls on AAPL', action_type: 'sell', status: 'pending', target_asset: 'AAPL' },
    { id: 'up-007', title: 'Update watchlist for Q2', action_type: 'research', status: 'pending' },
    { id: 'up-008', title: 'Check bond ladder maturity', action_type: 'monitor', status: 'pending', target_asset: 'BND' },
  ];
}

function generateWeek(allTasks: CalendarTask[], upcomingTasks: CalendarTask[]): CalendarDay[] {
  const today = new Date();
  const dayOfWeek = today.getDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(today);
  monday.setDate(today.getDate() + mondayOffset);

  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    const isToday = date.toDateString() === today.toDateString();
    const isPast = date < today && !isToday;
    const isWeekend = i >= 5;

    // Distribute tasks across weekdays deterministically
    let tasks: CalendarTask[] = [];
    if (!isWeekend) {
      if (isToday) {
        // Today shows the current tasks (from mockTasks)
        tasks = allTasks;
      } else if (!isPast) {
        // Future days show upcoming tasks distributed by day index
        const dayIndex = i - (today.getDay() === 0 ? 6 : today.getDay() - 1);
        if (dayIndex > 0 && dayIndex <= upcomingTasks.length) {
          // Distribute 2-3 upcoming tasks per future day
          const start = Math.min((dayIndex - 1) * 2, upcomingTasks.length);
          const end = Math.min(start + 3, upcomingTasks.length);
          tasks = upcomingTasks.slice(start, end);
        }
      } else {
        // Past days show completed versions of first few tasks
        const pastCount = Math.min(i + 1, 3);
        tasks = allTasks.slice(0, pastCount).map(t => ({
          ...t,
          id: `past-${i}-${t.id}`,
          status: 'completed',
        }));
      }
    }

    return { date, label: DAY_LABELS[i], isToday, isPast, tasks };
  });
}

export default function TaskCalendar({ demo = false }: TaskCalendarProps) {
  // demo=true (new user) → empty; demo=false (returning user) → also empty until API wired
  const allTasks = useMemo(() => [] as CalendarTask[], []);
  const upcomingTasks = useMemo(() => [] as CalendarTask[], []);
  const week = useMemo(() => generateWeek(allTasks, upcomingTasks), [allTasks, upcomingTasks]);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const selected = selectedDay !== null ? week[selectedDay] : null;

  return (
    <div className="space-y-3">
      {/* Week grid */}
      <div className="grid grid-cols-7 gap-2" role="grid" aria-label="Weekly task calendar">
        {week.map((day, i) => {
          const hasTask = day.tasks.length > 0;
          const isSelected = selectedDay === i;
          return (
            <button
              key={day.date.toISOString()}
              type="button"
              onClick={() => setSelectedDay(isSelected ? null : i)}
              aria-label={`${day.label}, ${day.tasks.length} tasks`}
              aria-pressed={isSelected}
              className={[
                'w-full aspect-square rounded-xl flex flex-col items-center justify-center gap-1.5 transition-all duration-200',
                day.isToday
                  ? 'border-2 border-[var(--color-primary)] bg-[var(--color-primary)]/10'
                  : day.isPast
                    ? 'border border-[var(--color-border)] bg-[var(--color-surface-inset)] opacity-60'
                    : 'border border-[var(--color-border)] bg-[var(--color-surface-inset)] hover:border-[var(--color-border-hover)]',
                isSelected && 'ring-2 ring-[var(--color-primary)]/50 scale-[1.02]',
              ].filter(Boolean).join(' ')}
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                {day.label}
              </span>
              {hasTask ? (
                <span className={`text-lg font-bold ${day.isToday ? 'text-[var(--color-primary)]' : 'text-[var(--color-heading)]'}`}>
                  {day.tasks.length}
                </span>
              ) : (
                <span className="text-lg text-[var(--color-text-muted)]">&ndash;</span>
              )}
              {hasTask && (
                <div className="flex gap-0.5">
                  {day.tasks.slice(0, 5).map((t) => (
                    <span
                      key={t.id}
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: STATUS_DOT[t.status] ?? 'var(--color-text-muted)' }}
                    />
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Day detail panel */}
      {selected && (
        <div
          className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden"
          style={{ animation: 'fade-up 200ms ease-out both' }}
        >
          <div className="px-4 py-3 border-b border-[var(--color-border)]/50 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
              {selected.date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
            </p>
            <span className="text-[10px] text-[var(--color-text-muted)]">
              {selected.tasks.length} task{selected.tasks.length !== 1 ? 's' : ''}
            </span>
          </div>
          <div className="p-3">
            {selected.tasks.length === 0 ? (
              <p className="text-sm text-[var(--color-text-muted)] py-2 text-center">No tasks scheduled.</p>
            ) : (
              <div className="space-y-1">
                {selected.tasks.map((task) => {
                  const color = ACTION_COLORS[task.action_type] ?? 'var(--color-text-muted)';
                  const isDone = task.status === 'completed' || task.status === 'skipped';
                  return (
                    <div
                      key={task.id}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${isDone ? 'opacity-50' : 'hover:bg-[var(--color-surface-inset)]'}`}
                    >
                      <div
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }}
                      >
                        <span className="material-symbols-outlined text-sm" style={{ color }}>
                          {isDone ? 'check_circle' : (ACTION_ICONS[task.action_type] ?? 'task')}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm truncate ${isDone ? 'line-through text-[var(--color-text-muted)]' : 'text-[var(--color-heading)]'}`}>
                          {task.title}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] text-[var(--color-text-muted)] capitalize">{task.action_type}</span>
                          {task.target_asset && (
                            <>
                              <span className="text-[8px] text-[var(--color-border)]">·</span>
                              <span className="text-[10px] font-medium" style={{ color }}>{task.target_asset}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span
                        className="text-[10px] font-medium capitalize px-2 py-0.5 rounded-full"
                        style={{
                          color: STATUS_DOT[task.status] ?? 'var(--color-text-muted)',
                          backgroundColor: `color-mix(in srgb, ${STATUS_DOT[task.status] ?? 'gray'} 10%, transparent)`,
                        }}
                      >
                        {task.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
