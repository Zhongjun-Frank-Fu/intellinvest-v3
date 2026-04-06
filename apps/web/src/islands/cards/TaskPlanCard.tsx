import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface TaskItem {
  id?: string;
  title: string;
  type: string;
  priority?: string;
  ticker?: string;
  action?: string;
  quantity?: number;
  rationale?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const PRIORITY_STYLE: Record<string, { color: string; label: string; icon: string; rank: number }> = {
  high: { color: 'var(--color-danger)', label: 'High', icon: 'priority_high', rank: 3 },
  medium: { color: 'var(--color-warning)', label: 'Med', icon: 'remove', rank: 2 },
  low: { color: 'var(--color-accent)', label: 'Low', icon: 'expand_more', rank: 1 },
};

const TYPE_ICONS: Record<string, string> = {
  buy: 'shopping_cart', sell: 'sell', hold: 'front_hand',
  rebalance: 'balance', monitor: 'monitoring', research: 'search',
  alert: 'notifications', review: 'rate_review', execute: 'play_arrow',
};

export function TaskPlanCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const tasks = Array.isArray(data.tasks) ? data.tasks as TaskItem[] : [];
  const date = data.date as string | undefined;

  // Priority distribution
  const dist = { high: 0, medium: 0, low: 0 };
  for (const t of tasks) {
    const p = (t.priority ?? 'medium').toLowerCase() as keyof typeof dist;
    if (p in dist) dist[p]++;
  }
  const total = tasks.length;

  const dateBadge = date ? (
    <span className="text-[10px] bg-[var(--color-primary)]/10 text-[var(--color-primary)] font-bold px-2 py-0.5 rounded-full">{date}</span>
  ) : undefined;

  const actions = (
    <>
      <CardAction icon="play_arrow" label="Start top task" variant="primary" onClick={() => sendMessage('Help me execute the highest priority task')} />
      <CardAction icon="list" label="View all tasks" onClick={() => navigate('/tasks')} />
    </>
  );

  return (
    <CardShell icon="task_alt" title={title} subtitle={subtitle} accentColor="accent" headerRight={dateBadge} actions={actions}>
      {/* Stats + Priority Distribution */}
      <div className="flex items-center gap-3 mb-4">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50 text-center min-w-[64px]">
          <p className="text-xl font-extrabold text-[var(--color-heading)]">{total}</p>
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Tasks</p>
        </div>
        <div className="flex-1">
          <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Priority Distribution</p>
          {total > 0 && (
            <div className="flex h-3 rounded-full overflow-hidden mb-1.5">
              {dist.high > 0 && <div className="h-full bg-[var(--color-danger)]" style={{ width: `${(dist.high / total) * 100}%`, opacity: 0.7 }} />}
              {dist.medium > 0 && <div className="h-full bg-[var(--color-warning)]" style={{ width: `${(dist.medium / total) * 100}%`, opacity: 0.6 }} />}
              {dist.low > 0 && <div className="h-full bg-[var(--color-accent)]" style={{ width: `${(dist.low / total) * 100}%`, opacity: 0.6 }} />}
            </div>
          )}
          <div className="flex justify-between text-[9px]">
            <span className="text-[var(--color-danger)] font-bold">{dist.high} High</span>
            <span className="text-[var(--color-warning)] font-bold">{dist.medium} Med</span>
            <span className="text-[var(--color-accent)] font-bold">{dist.low} Low</span>
          </div>
        </div>
      </div>

      {/* Task List with timeline */}
      <div className="space-y-0 relative">
        {/* Timeline line */}
        {tasks.length > 1 && (
          <div className="absolute left-[11px] top-4 bottom-4 w-px bg-[var(--color-border)]" />
        )}
        {tasks.map((t, i) => {
          const p = PRIORITY_STYLE[t.priority ?? 'medium'] ?? PRIORITY_STYLE.medium;
          const typeIcon = TYPE_ICONS[t.type?.toLowerCase()] ?? TYPE_ICONS[t.action?.toLowerCase() ?? ''] ?? 'task_alt';

          return (
            <div key={t.id ?? i} className="flex items-start gap-3 py-2 relative">
              {/* Timeline node */}
              <div className="w-[23px] h-[23px] rounded-full border-2 shrink-0 z-10 flex items-center justify-center" style={{
                borderColor: p.color,
                backgroundColor: 'var(--color-surface)',
              }}>
                <span className="text-[10px] font-bold" style={{ color: p.color }}>{i + 1}</span>
              </div>
              {/* Task content */}
              <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/30">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[var(--color-heading)]">{t.title}</span>
                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded" style={{
                    color: p.color,
                    backgroundColor: `color-mix(in srgb, ${p.color} 12%, transparent)`,
                  }}>{p.label}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]">
                  <span className="material-symbols-outlined" style={{ fontSize: '12px' }}>{typeIcon}</span>
                  <span className="capitalize">{t.type}</span>
                  {t.ticker && <span className="font-bold text-[var(--color-primary)]">{t.ticker}</span>}
                  {t.action && <span className="capitalize">{t.action}</span>}
                  {t.quantity != null && <span className="tabular-nums">x{t.quantity}</span>}
                </div>
                {t.rationale && <p className="text-[10px] text-[var(--color-text-faint)] mt-1.5 leading-relaxed">{t.rationale}</p>}
              </div>
            </div>
          );
        })}
      </div>

      {tasks.length === 0 && (
        <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No tasks planned.</p>
      )}
    </CardShell>
  );
}
