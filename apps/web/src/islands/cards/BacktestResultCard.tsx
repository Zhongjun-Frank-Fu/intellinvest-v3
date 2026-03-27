import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function BacktestResultCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  const period = data.period as string | null;
  const summary = data.summary as string | null;

  const metrics = [
    { label: 'Total Return', key: 'total_return', fmt: fmtPct, colorKey: (v: number) => v >= 0 ? 'accent' : 'danger' },
    { label: 'Annual Return', key: 'annual_return', fmt: fmtPct, colorKey: () => 'primary' },
    { label: 'Max Drawdown', key: 'max_drawdown', fmt: fmtPct, colorKey: () => 'danger' },
    { label: 'Sharpe Ratio', key: 'sharpe_ratio', fmt: (v: number) => v.toFixed(2), colorKey: () => 'primary' },
    { label: 'Win Rate', key: 'win_rate', fmt: fmtPct, colorKey: () => 'accent' },
    { label: 'Total Trades', key: 'total_trades', fmt: (v: number) => String(v), colorKey: () => 'text-muted' },
  ].filter(m => data[m.key] != null);

  const actions = (
    <CardAction icon="tune" label="Adjust parameters" onClick={() => sendMessage('Adjust backtest parameters')} />
  );

  return (
    <CardShell icon="query_stats" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {period && <p className="text-xs text-[var(--color-text-muted)] mb-3">Period: {period}</p>}

      <div className="grid grid-cols-3 gap-2 mb-4">
        {metrics.map((m) => {
          const val = Number(data[m.key]);
          const color = m.colorKey(val);
          return (
            <div key={m.key} className="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center">
              <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-1">{m.label}</p>
              <p className={`text-sm font-bold text-[var(--color-${color})]`}>{m.fmt(val)}</p>
            </div>
          );
        })}
      </div>

      {summary && <p className="text-xs text-[var(--color-text-muted)]">{summary}</p>}
    </CardShell>
  );
}
