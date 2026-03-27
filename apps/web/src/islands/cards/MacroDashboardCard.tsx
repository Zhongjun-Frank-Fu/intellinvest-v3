import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface Indicator {
  name: string;
  value: string | number;
  trend?: string;
  change?: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function MacroDashboardCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const indicators = (data.indicators ?? []) as Indicator[];
  const summary = data.summary as string | null;

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

  const getTrendStyle = (trend?: string) => {
    const t = (trend ?? '').toLowerCase();
    if (t === 'up' || t === 'positive') return { color: 'var(--color-accent)', icon: 'trending_up' };
    if (t === 'down' || t === 'negative') return { color: 'var(--color-danger)', icon: 'trending_down' };
    return { color: 'var(--color-warning)', icon: 'trending_flat' };
  };

  const actions = (
    <CardAction icon="analytics" label="Deep analysis" onClick={() => sendMessage('Give me a detailed macro analysis')} />
  );

  return (
    <CardShell icon="public" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4">{summary}</p>}

      <div className="grid grid-cols-2 gap-2">
        {indicators.map((ind, i) => {
          const ts = getTrendStyle(ind.trend);
          return (
            <div key={i} className="bg-[var(--color-surface-inset)] rounded-lg p-3">
              <div className="flex justify-between items-start mb-1">
                <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">{ind.name}</p>
                <span className="material-symbols-outlined text-sm" style={{ color: ts.color }}>{ts.icon}</span>
              </div>
              <p className="text-sm font-bold text-[var(--color-heading)]">{String(ind.value)}</p>
              {ind.change != null && (
                <p className="text-[10px] font-bold" style={{ color: ts.color }}>{fmtPct(ind.change)}</p>
              )}
            </div>
          );
        })}
        {indicators.length === 0 && (
          <p className="col-span-2 text-xs text-[var(--color-text-muted)] text-center py-4">No macro data available.</p>
        )}
      </div>
    </CardShell>
  );
}
