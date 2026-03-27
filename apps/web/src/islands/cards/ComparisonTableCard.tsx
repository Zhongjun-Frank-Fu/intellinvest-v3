import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface Stock {
  ticker?: string;
  symbol?: string;
  price?: number;
  change_pct?: number;
  pe_ratio?: number;
  ps_ratio?: number;
  market_cap?: string;
  revenue_growth?: number;
  dividend_yield?: number;
  rsi?: number;
  signal?: string;
  [key: string]: unknown;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const METRIC_LABELS: Record<string, string> = {
  price: 'Price', change_pct: 'Change', pe_ratio: 'P/E', ps_ratio: 'P/S',
  market_cap: 'Mkt Cap', revenue_growth: 'Rev Growth', dividend_yield: 'Div Yield', rsi: 'RSI', signal: 'Signal',
};

const METRIC_ORDER = ['price', 'change_pct', 'pe_ratio', 'ps_ratio', 'market_cap', 'revenue_growth', 'dividend_yield', 'rsi', 'signal'];

export function ComparisonTableCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const stocks = (data.stocks ?? []) as Stock[];
  const summary = data.summary as string | null;

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  const fmtUsd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Only show metrics that at least one stock has
  const activeMetrics = METRIC_ORDER.filter(m => stocks.some(s => s[m] != null));

  const actions = (
    <CardAction icon="add" label="Add stock" onClick={() => sendMessage('Compare another stock')} />
  );

  if (stocks.length === 0) {
    return (
      <CardShell icon="compare_arrows" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
        <p className="text-xs text-[var(--color-text-muted)]">{summary ?? 'No comparison data available.'}</p>
      </CardShell>
    );
  }

  const formatCell = (metric: string, value: unknown) => {
    if (value == null) return { text: '—', className: 'text-[var(--color-text-faint)]' };
    if (metric === 'price') return { text: fmtUsd(Number(value)), className: 'font-medium text-[var(--color-heading)]' };
    if (metric === 'change_pct') {
      const v = Number(value);
      return { text: fmtPct(v), className: `font-medium ${v >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}` };
    }
    if (metric === 'signal') {
      const s = String(value).toLowerCase();
      const cls = s === 'buy' ? 'bg-[var(--color-accent)]/20 text-[var(--color-accent)]'
        : s === 'sell' ? 'bg-[var(--color-danger)]/20 text-[var(--color-danger)]'
        : 'bg-[var(--color-warning)]/20 text-[var(--color-warning)]';
      return { text: String(value), className: cls, isTag: true };
    }
    if (typeof value === 'number') return { text: value.toFixed(2), className: 'text-[var(--color-heading)]' };
    return { text: String(value), className: 'text-[var(--color-heading)]' };
  };

  return (
    <CardShell icon="compare_arrows" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4">{summary}</p>}

      <div className="overflow-x-auto -mx-1">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
              <th className="px-2 py-2 text-left">Metric</th>
              {stocks.map((s, i) => (
                <th key={i} className="px-2 py-2 text-right font-bold text-[var(--color-heading)]">
                  {s.ticker ?? s.symbol ?? ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeMetrics.map((metric) => (
              <tr key={metric} className="border-b border-[var(--color-border)]/50">
                <td className="px-2 py-1.5 text-[10px] uppercase font-bold text-[var(--color-text-faint)]">
                  {METRIC_LABELS[metric] ?? metric}
                </td>
                {stocks.map((s, i) => {
                  const cell = formatCell(metric, s[metric]);
                  return (
                    <td key={i} className="px-2 py-1.5 text-right">
                      {cell.isTag ? (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${cell.className}`}>{cell.text}</span>
                      ) : (
                        <span className={cell.className}>{cell.text}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CardShell>
  );
}
