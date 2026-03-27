import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface ReportItem {
  id: string;
  report_type: string;
  type_label: string;
  period: string;
  overall_score: number | null;
  status: string;
  created_at: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const TYPE_ICONS: Record<string, string> = {
  daily: 'today', weekly: 'date_range', monthly: 'calendar_month', strategy_review: 'strategy',
};

export function ReportListCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const reports = (data.reports ?? []) as ReportItem[];

  const actions = (
    <>
      <CardAction icon="add_circle" label="Generate report" variant="primary" onClick={() => sendMessage('Generate a weekly investment report')} />
      <CardAction icon="folder" label="All reports" onClick={() => navigate('/reports')} />
    </>
  );

  return (
    <CardShell icon="summarize" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      <div className="space-y-2">
        {reports.map((r) => {
          const icon = TYPE_ICONS[r.report_type] ?? 'description';
          const scoreColor = (r.overall_score ?? 0) >= 70 ? 'var(--color-accent)' : (r.overall_score ?? 0) >= 40 ? 'var(--color-warning)' : 'var(--color-danger)';

          return (
            <div key={r.id} className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">{icon}</span>
                  <div>
                    <p className="text-xs font-bold text-[var(--color-heading)]">{r.type_label}</p>
                    <p className="text-[10px] text-[var(--color-text-muted)]">{r.period}</p>
                  </div>
                </div>
                {r.overall_score != null && (
                  <div className="text-center">
                    <p className="text-sm font-bold" style={{ color: scoreColor }}>{r.overall_score}</p>
                    <p className="text-[10px] text-[var(--color-text-faint)]">Score</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {reports.length === 0 && (
          <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No reports yet.</p>
        )}
      </div>
    </CardShell>
  );
}
