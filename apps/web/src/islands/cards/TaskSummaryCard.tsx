import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface CategoryStats {
  total: number;
  completed: number;
  completion_pct: number;
}

interface Overall {
  total: number;
  completed: number;
  skipped: number;
  pending: number;
  completion_pct: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const PERIOD_LABELS: Record<string, string> = {
  today: 'Today',
  this_week: 'This Week',
  this_month: 'This Month',
};

export function TaskSummaryCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const period = data.period as string | null;
  const dateRange = data.date_range as string | null;
  const overall = (data.overall ?? { total: 0, completed: 0, skipped: 0, pending: 0, completion_pct: 0 }) as Overall;
  const byCategory = (data.by_category ?? {}) as Record<string, CategoryStats>;
  const byActionType = (data.by_action_type ?? {}) as Record<string, number>;

  const pct = overall.completion_pct;
  const skippedPct = overall.total > 0 ? Math.round((overall.skipped / overall.total) * 100) : 0;

  const headerRight = period ? (
    <span className="text-[10px] font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-2 py-0.5 rounded-full uppercase">
      {PERIOD_LABELS[period] ?? period}
    </span>
  ) : undefined;

  const actions = (
    <>
      <CardAction icon="checklist" label="View tasks" variant="primary" onClick={() => navigate('/tasks')} />
      <CardAction icon="add_task" label="Generate tasks" onClick={() => sendMessage('Generate new tasks')} />
    </>
  );

  const STAT_ITEMS = [
    { label: 'Total', value: overall.total, color: 'var(--color-heading)' },
    { label: 'Done', value: overall.completed, color: 'var(--color-accent)' },
    { label: 'Skipped', value: overall.skipped, color: 'var(--color-warning)' },
    { label: 'Pending', value: overall.pending, color: 'var(--color-text-muted)' },
  ];

  const CATEGORY_COLORS: Record<string, string> = {
    must: 'var(--color-danger)',
    should: 'var(--color-warning)',
    optional: 'var(--color-text-muted)',
  };

  return (
    <CardShell icon="assessment" title={title} subtitle={subtitle} accentColor="primary" headerRight={headerRight} actions={actions}>
      {dateRange && <p className="text-[10px] text-[var(--color-text-faint)] mb-3">{dateRange}</p>}

      {/* Stat grid */}
      <div className="grid grid-cols-4 gap-2 mb-4">
        {STAT_ITEMS.map((s) => (
          <div key={s.label} className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
            <p className="text-lg font-bold" style={{ color: s.color }}>{s.value}</p>
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Segmented progress bar */}
      <div className="mb-4">
        <div className="flex justify-between text-[10px] mb-1">
          <span className="text-[var(--color-text-muted)]">Completion</span>
          <span className="font-bold text-[var(--color-accent)]">{pct}%</span>
        </div>
        <div className="h-2 bg-[var(--color-surface-inset)] rounded-full overflow-hidden flex">
          {pct > 0 && (
            <div className="h-full bg-[var(--color-accent)] transition-all" style={{ width: `${pct}%` }} />
          )}
          {skippedPct > 0 && (
            <div className="h-full bg-[var(--color-warning)] transition-all" style={{ width: `${skippedPct}%` }} />
          )}
        </div>
      </div>

      {/* By category */}
      {Object.keys(byCategory).length > 0 && (
        <div className="mb-3">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">By Category</p>
          <div className="space-y-1.5">
            {(['must', 'should', 'optional'] as const).map((cat) => {
              const cs = byCategory[cat];
              if (!cs || cs.total === 0) return null;
              const catColor = CATEGORY_COLORS[cat] ?? 'var(--color-text-muted)';
              return (
                <div key={cat} className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: catColor }} />
                  <span className="text-xs capitalize font-bold text-[var(--color-heading)] w-16">{cat}</span>
                  <div className="flex-1 h-1 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${cs.completion_pct}%`, backgroundColor: catColor }} />
                  </div>
                  <span className="text-[10px] text-[var(--color-text-muted)] w-12 text-right">{cs.completed}/{cs.total}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* By action type */}
      {Object.keys(byActionType).length > 0 && (
        <div>
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">By Action</p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(byActionType).map(([type, count]) => (
              <span key={type} className="text-[10px] bg-[var(--color-surface-inset)] text-[var(--color-heading)] px-2 py-0.5 rounded-full font-medium capitalize">
                {type} <span className="font-bold text-[var(--color-primary)]">{count}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {overall.total === 0 && (
        <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No task data for this period.</p>
      )}
    </CardShell>
  );
}
