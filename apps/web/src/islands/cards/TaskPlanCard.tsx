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

const PRIORITY_STYLE: Record<string, { color: string; label: string }> = {
  high: { color: 'var(--color-danger)', label: 'High' },
  medium: { color: 'var(--color-warning)', label: 'Med' },
  low: { color: 'var(--color-accent)', label: 'Low' },
};

export function TaskPlanCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const tasks = (data.tasks ?? []) as TaskItem[];
  const date = data.date as string | undefined;

  const dateBadge = date ? (
    <span className="text-xs text-[var(--color-text-muted)]">{date}</span>
  ) : undefined;

  const actions = (
    <>
      <CardAction icon="play_arrow" label="Start top task" variant="primary" onClick={() => sendMessage('Help me execute the highest priority task')} />
      <CardAction icon="list" label="View all tasks" onClick={() => navigate('/tasks')} />
    </>
  );

  return (
    <CardShell icon="task_alt" title={title} subtitle={subtitle} accentColor="accent" headerRight={dateBadge} actions={actions}>
      <div className="space-y-2">
        {tasks.map((t, i) => {
          const p = PRIORITY_STYLE[t.priority ?? 'medium'] ?? PRIORITY_STYLE.medium;
          return (
            <div key={t.id ?? i} className="card-row bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: p.color }} />
                  <span className="text-xs font-bold text-[var(--color-heading)]">{t.title}</span>
                </div>
                <span className="card-tag text-[10px] font-bold uppercase px-1.5 py-0.5 rounded" style={{ color: p.color, backgroundColor: `color-mix(in srgb, ${p.color} 15%, transparent)` }}>
                  {p.label}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]">
                <span className="capitalize">{t.type}</span>
                {t.ticker && <span className="font-bold text-[var(--color-primary)]">{t.ticker}</span>}
                {t.action && <span>{t.action}</span>}
                {t.quantity != null && <span>x{t.quantity}</span>}
              </div>
              {t.rationale && <p className="text-[10px] text-[var(--color-text-faint)] mt-1">{t.rationale}</p>}
            </div>
          );
        })}
      </div>
    </CardShell>
  );
}
