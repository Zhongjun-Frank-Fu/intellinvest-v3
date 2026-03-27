import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface HistoryItem {
  date: string;
  amount: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function DividendAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();

  const yieldVal = data.yield != null ? Number(data.yield) : null;
  const payoutRatio = data.payout_ratio != null ? Number(data.payout_ratio) : null;
  const growth5y = data.growth_5y != null ? Number(data.growth_5y) : null;
  const exDate = data.ex_date as string | null;
  const history = (data.history ?? []) as HistoryItem[];
  const summary = data.summary as string | null;

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
  const fmtUsd = (v: number) => `$${v.toFixed(2)}`;

  const actions = (
    <CardAction icon="compare_arrows" label="Compare dividends" onClick={() => sendMessage('Compare dividend stocks')} />
  );

  return (
    <CardShell icon="payments" title={title} subtitle={subtitle} accentColor="accent" actions={actions}>
      {/* Metrics grid */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        {yieldVal != null && (
          <div className="bg-[var(--color-accent)]/10 rounded-lg p-3 text-center">
            <p className="text-[10px] text-[var(--color-accent)] uppercase font-bold">Yield</p>
            <p className="text-sm font-bold text-[var(--color-accent)]">{yieldVal.toFixed(2)}%</p>
          </div>
        )}
        {payoutRatio != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Payout</p>
            <p className="text-sm font-bold text-[var(--color-heading)]">{payoutRatio.toFixed(1)}%</p>
          </div>
        )}
        {growth5y != null && (
          <div className="bg-[var(--color-primary)]/10 rounded-lg p-3 text-center">
            <p className="text-[10px] text-[var(--color-primary)] uppercase font-bold">5Y Growth</p>
            <p className="text-sm font-bold text-[var(--color-primary)]">{fmtPct(growth5y)}</p>
          </div>
        )}
      </div>

      {exDate && (
        <p className="text-xs text-[var(--color-text-muted)] mb-3">
          <span className="font-bold">Ex-Dividend:</span> {exDate}
        </p>
      )}

      {/* History */}
      {history.length > 0 && (
        <div className="mb-3">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Dividend History</p>
          <div className="space-y-1">
            {history.slice(0, 8).map((h, i) => (
              <div key={i} className="flex justify-between py-1 border-b border-[var(--color-border)]/30 last:border-0">
                <span className="text-xs text-[var(--color-text-muted)]">{h.date}</span>
                <span className="text-xs font-medium text-[var(--color-heading)]">{fmtUsd(h.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {summary && <p className="text-xs text-[var(--color-text-muted)]">{summary}</p>}
    </CardShell>
  );
}
