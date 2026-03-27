import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface TradeRow {
  ticker: string;
  action: string;
  shares: number;
  estimated_value?: number;
  reason?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function RebalanceCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const trades = (data.trades ?? []) as TradeRow[];
  const taxImpact = data.tax_impact as string | undefined;
  const totalCost = data.total_cost as number | undefined;
  const summary = data.summary as string | undefined;

  return (
    <CardShell icon="balance" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        <CardAction icon="swap_horiz" label="Execute trades" variant="primary" onClick={() => sendMessage('Execute the recommended rebalancing trades')} />
        <CardAction icon="alt_route" label="Alternatives" onClick={() => sendMessage('Show alternative rebalancing approaches')} />
        <CardAction icon="receipt_long" label="Tax impact" onClick={() => sendMessage('What are the tax implications of this rebalance?')} />
      </>
    }>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">{summary}</p>}

      {trades.length > 0 && (
        <div className="overflow-x-auto mb-4">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
                <th className="px-3 py-2 text-left font-bold">Action</th>
                <th className="px-3 py-2 text-left font-bold">Ticker</th>
                <th className="px-3 py-2 text-right font-bold">Shares</th>
                <th className="px-3 py-2 text-right font-bold">Est. Value</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t, i) => (
                <tr key={i} className="card-row border-b border-[var(--color-border)] last:border-0">
                  <td className="px-3 py-2.5">
                    <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${t.action.toLowerCase() === 'buy' ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]' : 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'}`}>
                      {t.action}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-bold text-[var(--color-heading)]">{t.ticker}</td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">{t.shares}</td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-heading)] font-medium tabular-nums">
                    {t.estimated_value != null ? `$${t.estimated_value.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex gap-3 text-xs">
        {totalCost != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]">
            <span className="text-[var(--color-text-faint)]">Est. Cost: </span>
            <span className="font-bold text-[var(--color-heading)]">${totalCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
          </div>
        )}
        {taxImpact && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]">
            <span className="text-[var(--color-text-faint)]">Tax Impact: </span>
            <span className="font-bold text-[var(--color-heading)]">{taxImpact}</span>
          </div>
        )}
      </div>
    </CardShell>
  );
}
