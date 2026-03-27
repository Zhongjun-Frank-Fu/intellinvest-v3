import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface ComplianceItem {
  rule: string;
  status: string;
  detail?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const STATUS_STYLE: Record<string, { icon: string; color: string }> = {
  pass: { icon: 'check_circle', color: 'var(--color-accent)' },
  fail: { icon: 'cancel', color: 'var(--color-danger)' },
  warning: { icon: 'warning', color: 'var(--color-warning)' },
};

export function ComplianceCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const items = (data.items ?? []) as ComplianceItem[];
  const passCount = items.filter(i => i.status === 'pass').length;
  const failCount = items.filter(i => i.status === 'fail').length;

  const actions = (
    <>
      <CardAction icon="build" label="Fix issues" variant="primary" onClick={() => sendMessage('Help me fix the flagged compliance issues')} />
      <CardAction icon="verified_user" label="Full audit" onClick={() => sendMessage('Run a comprehensive compliance audit')} />
      <CardAction icon="download" label="Export report" onClick={() => sendMessage('Generate a compliance report')} />
    </>
  );

  return (
    <CardShell icon="verified_user" title={title} subtitle={subtitle} accentColor="accent" actions={actions}>
      <div className="flex gap-3 mb-4">
        <div className="card-stat flex-1 bg-[var(--color-accent)]/10 rounded-lg p-2 text-center border border-[var(--color-accent)]/20">
          <p className="text-lg font-bold text-[var(--color-accent)]">{passCount}</p>
          <p className="text-[10px] text-[var(--color-accent)] uppercase font-bold">Passed</p>
        </div>
        <div className="card-stat flex-1 bg-[var(--color-danger)]/10 rounded-lg p-2 text-center border border-[var(--color-danger)]/20">
          <p className="text-lg font-bold text-[var(--color-danger)]">{failCount}</p>
          <p className="text-[10px] text-[var(--color-danger)] uppercase font-bold">Failed</p>
        </div>
      </div>

      <div className="space-y-1.5">
        {items.map((item, i) => {
          const s = STATUS_STYLE[item.status] ?? STATUS_STYLE.warning;
          return (
            <div key={i} className="card-row flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]">
              <span className="material-symbols-outlined text-sm" style={{ color: s.color }}>{s.icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-[var(--color-heading)] font-medium">{item.rule}</p>
                {item.detail && <p className="text-[10px] text-[var(--color-text-faint)] truncate">{item.detail}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </CardShell>
  );
}
