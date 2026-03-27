import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface UpdatedStats {
  total: number;
  completed: number;
  pending: number;
  completion_pct: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function TaskCompletedCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const taskTitle = data.title as string | null;
  const action = (data.action as string) ?? 'completed';
  const note = data.note as string | null;
  const stats = data.updated_stats as UpdatedStats | undefined;

  const isCompleted = action === 'completed';
  const accentColor = isCompleted ? 'accent' : 'warning';
  const icon = isCompleted ? 'check_circle' : 'skip_next';
  const statusLabel = isCompleted ? 'Completed' : 'Skipped';
  const statusColor = isCompleted ? 'var(--color-accent)' : 'var(--color-warning)';

  const pct = stats?.completion_pct ?? 0;
  const progressColor = pct >= 80 ? 'var(--color-accent)' : pct >= 40 ? 'var(--color-warning)' : 'var(--color-text-muted)';

  const actions = (
    <>
      <CardAction icon="checklist" label="Today's tasks" variant="primary" onClick={() => sendMessage('show today tasks')} />
      <CardAction icon="list" label="All tasks" onClick={() => navigate('/tasks')} />
    </>
  );

  return (
    <CardShell icon={icon} title={title} subtitle={subtitle} accentColor={accentColor} actions={actions}>
      {/* Status + task title */}
      <div className="flex items-center gap-3 mb-3 p-3 rounded-lg"
        style={{ backgroundColor: `color-mix(in srgb, ${statusColor} 10%, transparent)`, borderLeft: `3px solid ${statusColor}` }}>
        <span className="material-symbols-outlined text-lg" style={{ color: statusColor }}>{icon}</span>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-[var(--color-heading)] truncate">{taskTitle ?? 'Task'}</p>
          <p className="text-[10px] font-bold uppercase" style={{ color: statusColor }}>{statusLabel}</p>
        </div>
      </div>

      {/* Note */}
      {note && (
        <p className="text-xs text-[var(--color-text-muted)] mb-3 italic">"{note}"</p>
      )}

      {/* Updated progress */}
      {stats && (
        <div>
          <div className="flex justify-between text-[10px] mb-1">
            <span className="text-[var(--color-text-muted)]">{stats.completed}/{stats.total} completed</span>
            <span className="font-bold" style={{ color: progressColor }}>{pct}%</span>
          </div>
          <div className="h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: progressColor }} />
          </div>
        </div>
      )}
    </CardShell>
  );
}
