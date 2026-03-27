import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface TaskItem {
  daily_task_id: string;
  title: string;
  action_type: string;
  target_asset?: string | null;
  target_quantity?: string | null;
  category: string;
  status: string;
  strategy_name?: string | null;
  rationale?: string | null;
  icon?: string;
}

interface Stats {
  total: number;
  completed: number;
  pending: number;
  skipped: number;
  completion_pct: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const STATUS_STYLE: Record<string, { color: string; label: string; icon: string }> = {
  pending: { color: 'var(--color-warning)', label: 'Pending', icon: 'schedule' },
  completed: { color: 'var(--color-accent)', label: 'Done', icon: 'check_circle' },
  skipped: { color: 'var(--color-text-faint)', label: 'Skipped', icon: 'skip_next' },
};

const CATEGORY_STYLE: Record<string, { color: string; label: string }> = {
  must: { color: 'var(--color-danger)', label: 'Must' },
  should: { color: 'var(--color-warning)', label: 'Should' },
  optional: { color: 'var(--color-text-muted)', label: 'Optional' },
};

const ACTION_ICONS: Record<string, string> = {
  buy: 'shopping_cart', sell: 'sell', hold: 'front_hand',
  rebalance: 'balance', monitor: 'monitoring', research: 'search', alert: 'notifications',
};

export function TaskTodayCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const tasks = (data.tasks ?? []) as TaskItem[];
  const stats = (data.stats ?? { total: 0, completed: 0, pending: 0, skipped: 0, completion_pct: 0 }) as Stats;
  const date = data.date as string | undefined;

  const pct = stats.completion_pct;
  const progressColor = pct >= 80 ? 'var(--color-accent)' : pct >= 40 ? 'var(--color-warning)' : 'var(--color-text-muted)';

  const headerRight = date ? (
    <span className="text-xs text-[var(--color-text-muted)]">{date}</span>
  ) : undefined;

  const actions = (
    <>
      <CardAction icon="play_arrow" label="Start top task" variant="primary" onClick={() => sendMessage('Help me execute the highest priority task')} />
      <CardAction icon="list" label="View all" onClick={() => navigate('/tasks')} />
    </>
  );

  return (
    <CardShell icon="checklist" title={title} subtitle={subtitle} accentColor="accent" headerRight={headerRight} actions={actions}>
      {/* Progress bar */}
      <div className="mb-3">
        <div className="flex justify-between text-[10px] mb-1">
          <span className="text-[var(--color-text-muted)]">{stats.completed}/{stats.total} completed</span>
          <span className="font-bold" style={{ color: progressColor }}>{pct}%</span>
        </div>
        <div className="h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: progressColor }} />
        </div>
      </div>

      {/* Task list */}
      <div className="space-y-2">
        {tasks.map((t, i) => {
          const st = STATUS_STYLE[t.status] ?? STATUS_STYLE.pending;
          const cat = CATEGORY_STYLE[t.category] ?? CATEGORY_STYLE.should;
          const icon = t.icon ?? ACTION_ICONS[t.action_type] ?? 'task_alt';

          return (
            <div key={t.daily_task_id ?? i} className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm" style={{ color: st.color }}>{st.icon}</span>
                  <span className="text-xs font-bold text-[var(--color-heading)]">{t.title}</span>
                </div>
                <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded"
                  style={{ color: cat.color, backgroundColor: `color-mix(in srgb, ${cat.color} 15%, transparent)` }}>
                  {cat.label}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]">
                <span className="material-symbols-outlined" style={{ fontSize: '12px' }}>{icon}</span>
                <span className="capitalize">{t.action_type}</span>
                {t.target_asset && <span className="font-bold text-[var(--color-primary)]">{t.target_asset}</span>}
                {t.target_quantity && <span>x{t.target_quantity}</span>}
              </div>
              {t.rationale && <p className="text-[10px] text-[var(--color-text-faint)] mt-1">{t.rationale}</p>}
            </div>
          );
        })}
        {tasks.length === 0 && (
          <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No tasks for today.</p>
        )}
      </div>
    </CardShell>
  );
}
