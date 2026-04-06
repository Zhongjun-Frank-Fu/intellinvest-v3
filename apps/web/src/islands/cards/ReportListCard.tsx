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

const TYPE_COLORS: Record<string, string> = {
  daily: 'var(--color-primary)',
  weekly: 'var(--color-accent)',
  monthly: '#8b5cf6',
  strategy_review: 'var(--color-warning)',
};

/** Mini score ring */
function ScoreRing({ score }: { score: number }) {
  const r = 14, cx = 18, cy = 18, stroke = 3;
  const circ = 2 * Math.PI * r;
  const fill = (score / 100) * circ;
  const color = score >= 70 ? 'var(--color-accent)' : score >= 40 ? 'var(--color-warning)' : 'var(--color-danger)';

  return (
    <svg width="36" height="36" viewBox="0 0 36 36" className="shrink-0">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-surface)" strokeWidth={stroke} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={`${fill} ${circ - fill}`} strokeDashoffset={circ * 0.25} strokeLinecap="round"
        style={{ transition: 'stroke-dasharray 0.5s ease-out' }} />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="10" fontWeight="800" fill={color}>{score}</text>
    </svg>
  );
}

function timeAgo(dateStr?: string): string {
  if (!dateStr) return '';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function ReportListCard({ data, title, subtitle }: Props) {
  const { sendMessage, navigate } = useCardActions();
  const reports = Array.isArray(data.reports) ? data.reports as ReportItem[] : [];

  // Score statistics
  const scores = reports.map(r => r.overall_score).filter((s): s is number => s != null);
  const avgScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  const actions = (
    <>
      <CardAction icon="add_circle" label="Generate report" variant="primary" onClick={() => sendMessage('Generate a weekly investment report')} />
      <CardAction icon="folder" label="All reports" onClick={() => navigate('/reports')} />
    </>
  );

  return (
    <CardShell icon="summarize" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {/* Summary Header */}
      {reports.length > 0 && (
        <div className="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
          <div className="text-center min-w-[48px]">
            <p className="text-xl font-extrabold text-[var(--color-heading)]">{reports.length}</p>
            <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Reports</p>
          </div>
          {avgScore != null && (
            <>
              <div className="w-px h-8 bg-[var(--color-border)]" />
              <div className="flex-1">
                <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-1">Avg Score</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-500" style={{
                      width: `${avgScore}%`,
                      backgroundColor: avgScore >= 70 ? 'var(--color-accent)' : avgScore >= 40 ? 'var(--color-warning)' : 'var(--color-danger)',
                      opacity: 0.65,
                    }} />
                  </div>
                  <span className="text-xs font-bold tabular-nums" style={{
                    color: avgScore >= 70 ? 'var(--color-accent)' : avgScore >= 40 ? 'var(--color-warning)' : 'var(--color-danger)',
                  }}>{avgScore}</span>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Report Cards */}
      <div className="space-y-2">
        {reports.map((r) => {
          const icon = TYPE_ICONS[r.report_type] ?? 'description';
          const typeColor = TYPE_COLORS[r.report_type] ?? 'var(--color-primary)';
          const ago = timeAgo(r.created_at);

          return (
            <div key={r.id} className="bg-[var(--color-surface-inset)] rounded-lg p-3 border-l-3 border border-[var(--color-border)]/30 hover:border-[var(--color-border)]/60 transition-colors"
              style={{ borderLeftColor: typeColor }}>
              <div className="flex items-center gap-3">
                {/* Type icon */}
                <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{
                  backgroundColor: `color-mix(in srgb, ${typeColor} 12%, transparent)`,
                }}>
                  <span className="material-symbols-outlined text-base" style={{ color: typeColor }}>{icon}</span>
                </div>
                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-bold text-[var(--color-heading)]">{r.type_label}</p>
                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded" style={{
                      color: typeColor,
                      backgroundColor: `color-mix(in srgb, ${typeColor} 10%, transparent)`,
                    }}>{r.report_type.replace('_', ' ')}</span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px] text-[var(--color-text-muted)]">{r.period}</span>
                    {ago && <span className="text-[9px] text-[var(--color-text-faint)]">{ago}</span>}
                    {r.status === 'completed' && (
                      <span className="flex items-center gap-0.5 text-[8px] text-[var(--color-accent)]">
                        <span className="material-symbols-outlined" style={{ fontSize: 10 }}>check_circle</span>
                      </span>
                    )}
                  </div>
                </div>
                {/* Score ring */}
                {r.overall_score != null && <ScoreRing score={r.overall_score} />}
              </div>
            </div>
          );
        })}
        {reports.length === 0 && (
          <div className="text-center py-6">
            <span className="material-symbols-outlined text-2xl text-[var(--color-text-faint)] mb-2 block">description</span>
            <p className="text-xs text-[var(--color-text-muted)]">No reports yet.</p>
            <p className="text-[10px] text-[var(--color-text-faint)] mt-0.5">Generate your first report to track performance.</p>
          </div>
        )}
      </div>
    </CardShell>
  );
}
