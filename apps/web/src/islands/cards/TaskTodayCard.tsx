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

/** Progress ring SVG */
function ProgressRing({ pct, completed, total }: { pct: number; completed: number; total: number }) {
  const r = 28, cx = 34, cy = 34, stroke = 5;
  const circ = 2 * Math.PI * r;
  const fill = (pct / 100) * circ;
  const color = pct >= 80 ? 'var(--color-accent)' : pct >= 40 ? 'var(--color-warning)' : 'var(--color-text-muted)';

  return (
    <svg width="68" height="68" viewBox="0 0 68 68">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={`${fill} ${circ - fill}`} strokeDashoffset={circ * 0.25} strokeLinecap="round"
        style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
      <text x={cx} y={cy - 2} textAnchor="middle" fontSize="16" fontWeight="800" fill="var(--color-heading)">{pct}%</text>
      <text x={cx} y={cy + 11} textAnchor="middle" fontSize="7" fontWeight="600" fill={color}>{completed}/{total}</text>
    </svg>
  );
}

export function TaskTodayCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const tasks = Array.isArray(data.tasks) ? data.tasks as TaskItem[] : [];
  const stats = (data.stats ?? { total: 0, completed: 0, pending: 0, skipped: 0, completion_pct: 0 }) as Stats;
  const date = data.date as string | undefined;

  const pct = stats.completion_pct;

  // Category distribution
  const catDist = { must: 0, should: 0, optional: 0 };
  for (const t of tasks) {
    const c = t.category as keyof typeof catDist;
    if (c in catDist) catDist[c]++;
  }

  const headerRight = date ? (
    <span className="text-[10px] bg-[var(--color-primary)]/10 text-[var(--color-primary)] font-bold px-2 py-0.5 rounded-full">{date}</span>
  ) : undefined;

  const actions = (
    <>
      <CardAction icon="play_arrow" label="Start top task" variant="primary" onClick={() => sendMessage('Help me execute the highest priority task')} />
      <CardAction icon="list" label="View all" onClick={() => navigate('/tasks')} />
    </>
  );

  return (
    <CardShell icon="checklist" title={title} subtitle={subtitle} accentColor="accent" headerRight={headerRight} actions={actions}>
      {/* Progress Ring + Stats */}
      <div className="flex items-center gap-4 mb-4">
        <ProgressRing pct={pct} completed={stats.completed} total={stats.total} />
        <div className="flex-1 grid grid-cols-3 gap-2">
          <div className="bg-[var(--color-accent)]/8 rounded-lg p-2 text-center border border-[var(--color-accent)]/15">
            <p className="text-sm font-bold text-[var(--color-accent)]">{stats.completed}</p>
            <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Done</p>
          </div>
          <div className="bg-[var(--color-warning)]/8 rounded-lg p-2 text-center border border-[var(--color-warning)]/15">
            <p className="text-sm font-bold text-[var(--color-warning)]">{stats.pending}</p>
            <p className="text-[8px] text-[var(--color-warning)] uppercase font-bold">Pending</p>
          </div>
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/50">
            <p className="text-sm font-bold text-[var(--color-text-muted)]">{stats.skipped}</p>
            <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Skipped</p>
          </div>
        </div>
      </div>

      {/* Category Distribution Bar */}
      {tasks.length > 0 && (
        <div className="mb-4">
          <div className="flex h-2 rounded-full overflow-hidden mb-1.5">
            {catDist.must > 0 && <div className="h-full bg-[var(--color-danger)]" style={{ flex: catDist.must, opacity: 0.7 }} />}
            {catDist.should > 0 && <div className="h-full bg-[var(--color-warning)]" style={{ flex: catDist.should, opacity: 0.6 }} />}
            {catDist.optional > 0 && <div className="h-full bg-[var(--color-text-muted)]" style={{ flex: catDist.optional, opacity: 0.4 }} />}
          </div>
          <div className="flex justify-between text-[8px]">
            <span className="text-[var(--color-danger)] font-bold">{catDist.must} Must</span>
            <span className="text-[var(--color-warning)] font-bold">{catDist.should} Should</span>
            <span className="text-[var(--color-text-muted)] font-bold">{catDist.optional} Optional</span>
          </div>
        </div>
      )}

      {/* Task list */}
      <div className="space-y-1.5">
        {tasks.map((t, i) => {
          const st = STATUS_STYLE[t.status] ?? STATUS_STYLE.pending;
          const cat = CATEGORY_STYLE[t.category] ?? CATEGORY_STYLE.should;
          const icon = t.icon ?? ACTION_ICONS[t.action_type] ?? 'task_alt';
          const isDone = t.status === 'completed';
          const isSkipped = t.status === 'skipped';

          return (
            <div key={t.daily_task_id ?? i} className={`bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/30 ${isDone || isSkipped ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-2 mb-1">
                <span className="material-symbols-outlined text-sm" style={{ color: st.color }}>{st.icon}</span>
                <span className={`text-xs font-bold flex-1 ${isDone ? 'line-through text-[var(--color-text-muted)]' : 'text-[var(--color-heading)]'}`}>{t.title}</span>
                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded"
                  style={{ color: cat.color, backgroundColor: `color-mix(in srgb, ${cat.color} 12%, transparent)` }}>
                  {cat.label}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)] ml-6">
                <span className="material-symbols-outlined" style={{ fontSize: '11px' }}>{icon}</span>
                <span className="capitalize">{t.action_type}</span>
                {t.target_asset && <span className="font-bold text-[var(--color-primary)]">{t.target_asset}</span>}
                {t.target_quantity && <span className="tabular-nums">x{t.target_quantity}</span>}
                {t.strategy_name && (
                  <span className="ml-auto text-[9px] text-[var(--color-text-faint)]">{t.strategy_name}</span>
                )}
              </div>
              {t.rationale && <p className="text-[9px] text-[var(--color-text-faint)] mt-1.5 ml-6 leading-relaxed">{t.rationale}</p>}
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
