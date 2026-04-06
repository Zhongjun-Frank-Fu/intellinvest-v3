import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface ComplianceItem {
  rule: string;
  status: string;
  detail?: string;
  severity?: string;
  category?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const STATUS_STYLE: Record<string, { icon: string; color: string; label: string }> = {
  pass: { icon: 'check_circle', color: 'var(--color-accent)', label: 'Pass' },
  fail: { icon: 'cancel', color: 'var(--color-danger)', label: 'Fail' },
  warning: { icon: 'warning', color: 'var(--color-warning)', label: 'Warn' },
};

const SEVERITY_WIDTH: Record<string, number> = {
  critical: 100, high: 75, medium: 50, low: 25,
};

/** Compliance score ring */
function ScoreRing({ pass, total }: { pass: number; total: number }) {
  const pct = total > 0 ? Math.round((pass / total) * 100) : 0;
  const r = 32, cx = 38, cy = 38, stroke = 6;
  const circ = 2 * Math.PI * r;
  const fill = (pct / 100) * circ;
  const color = pct >= 80 ? 'var(--color-accent)' : pct >= 50 ? 'var(--color-warning)' : 'var(--color-danger)';

  return (
    <div className="flex flex-col items-center">
      <svg width="76" height="76" viewBox="0 0 76 76">
        <circle cx={cx} cy={cx} r={r} fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} />
        <circle cx={cx} cy={cx} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={`${fill} ${circ - fill}`} strokeDashoffset={circ * 0.25} strokeLinecap="round"
          style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
        <text x={cx} y={cx - 2} textAnchor="middle" fontSize="20" fontWeight="800" fill="var(--color-heading)">{pct}%</text>
        <text x={cx} y={cx + 12} textAnchor="middle" fontSize="8" fontWeight="600" fill={color}>COMPLIANT</text>
      </svg>
    </div>
  );
}

export function ComplianceCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const items = Array.isArray(data.items) ? data.items as ComplianceItem[] : [];
  const passCount = items.filter(i => i.status === 'pass').length;
  const failCount = items.filter(i => i.status === 'fail').length;
  const warnCount = items.filter(i => i.status === 'warning').length;
  const total = items.length;
  const summary = data.summary as string | undefined;

  const actions = (
    <>
      <CardAction icon="build" label="Fix issues" variant="primary" onClick={() => sendMessage('Help me fix the flagged compliance issues')} />
      <CardAction icon="verified_user" label="Full audit" onClick={() => sendMessage('Run a comprehensive compliance audit')} />
      <CardAction icon="download" label="Export report" onClick={() => sendMessage('Generate a compliance report')} />
    </>
  );

  return (
    <CardShell icon="verified_user" title={title} subtitle={subtitle} accentColor="accent" actions={actions}>
      {/* Score Ring + Stats */}
      <div className="flex items-center gap-4 mb-5">
        <ScoreRing pass={passCount} total={total} />
        <div className="flex-1 grid grid-cols-3 gap-2">
          <div className="bg-[var(--color-accent)]/8 rounded-lg p-2.5 text-center border border-[var(--color-accent)]/15">
            <p className="text-lg font-bold text-[var(--color-accent)]">{passCount}</p>
            <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Passed</p>
          </div>
          <div className="bg-[var(--color-danger)]/8 rounded-lg p-2.5 text-center border border-[var(--color-danger)]/15">
            <p className="text-lg font-bold text-[var(--color-danger)]">{failCount}</p>
            <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Failed</p>
          </div>
          <div className="bg-[var(--color-warning)]/8 rounded-lg p-2.5 text-center border border-[var(--color-warning)]/15">
            <p className="text-lg font-bold text-[var(--color-warning)]">{warnCount}</p>
            <p className="text-[8px] text-[var(--color-warning)] uppercase font-bold">Warnings</p>
          </div>
        </div>
      </div>

      {/* Distribution bar */}
      {total > 0 && (
        <div className="mb-4">
          <div className="flex h-2.5 rounded-full overflow-hidden">
            {passCount > 0 && <div className="h-full bg-[var(--color-accent)]" style={{ width: `${(passCount / total) * 100}%`, opacity: 0.7 }} />}
            {warnCount > 0 && <div className="h-full bg-[var(--color-warning)]" style={{ width: `${(warnCount / total) * 100}%`, opacity: 0.7 }} />}
            {failCount > 0 && <div className="h-full bg-[var(--color-danger)]" style={{ width: `${(failCount / total) * 100}%`, opacity: 0.7 }} />}
          </div>
        </div>
      )}

      {/* Compliance Items — failures first */}
      <div className="space-y-1.5">
        {[...items].sort((a, b) => {
          const order = { fail: 0, warning: 1, pass: 2 };
          return (order[a.status as keyof typeof order] ?? 2) - (order[b.status as keyof typeof order] ?? 2);
        }).map((item, i) => {
          const s = STATUS_STYLE[item.status] ?? STATUS_STYLE.warning;
          const severity = item.severity?.toLowerCase();
          const sevWidth = severity ? SEVERITY_WIDTH[severity] ?? 50 : null;

          return (
            <div key={i} className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]/30">
              <span className="material-symbols-outlined text-sm mt-0.5 shrink-0" style={{ color: s.color }}>{s.icon}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="text-xs text-[var(--color-heading)] font-medium flex-1">{item.rule}</p>
                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded shrink-0" style={{
                    color: s.color,
                    backgroundColor: `color-mix(in srgb, ${s.color} 12%, transparent)`,
                  }}>{s.label}</span>
                </div>
                {item.detail && <p className="text-[10px] text-[var(--color-text-faint)] mt-0.5">{item.detail}</p>}
                {item.status !== 'pass' && sevWidth != null && (
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold w-12">Severity</span>
                    <div className="flex-1 h-1 bg-[var(--color-surface)] rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${sevWidth}%`, backgroundColor: s.color, opacity: 0.6 }} />
                    </div>
                    <span className="text-[8px] font-bold capitalize" style={{ color: s.color }}>{severity}</span>
                  </div>
                )}
                {item.category && (
                  <span className="inline-block text-[8px] text-[var(--color-text-faint)] bg-[var(--color-surface)] px-1.5 py-0.5 rounded mt-1 capitalize">{item.category}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {summary && <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>}
    </CardShell>
  );
}
