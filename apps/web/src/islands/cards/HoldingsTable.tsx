import React, { useMemo } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface HoldingRow {
  ticker: string;
  name: string;
  shares?: number;
  price: number;
  value?: number;
  pnl_pct?: number;
  weight?: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

function HoldingsTableInner({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const rows = (data.rows ?? []) as HoldingRow[];

  const totalValue = useMemo(
    () => (data.total_value as number) ?? rows.reduce((sum, r) => sum + (r.value ?? r.price * (r.shares ?? 0)), 0),
    [data.total_value, rows],
  );

  const dailyChange = data.daily_change as number | undefined;
  const dailyChangePct = data.daily_change_pct as number | undefined;

  const computedRows = useMemo(
    () => rows.map((row) => ({
      ...row,
      computedValue: row.value ?? row.price * (row.shares ?? 0),
    })),
    [rows],
  );

  const totalHeader = (
    <div className="card-stat text-right">
      <p className="text-lg font-bold text-[var(--color-heading)]">${totalValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
      {dailyChange != null && (
        <p className={`text-xs font-medium ${dailyChange >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
          {dailyChange >= 0 ? '+' : ''}{dailyChange.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          {dailyChangePct != null && ` (${dailyChangePct >= 0 ? '+' : ''}${dailyChangePct.toFixed(2)}%)`}
        </p>
      )}
    </div>
  );

  const actions = (
    <>
      <CardAction icon="balance" label="Rebalance" variant="primary" onClick={() => sendMessage('Rebalance my portfolio based on current allocation')} />
      <CardAction icon="shield" label="Risk analysis" onClick={() => sendMessage('Run a risk analysis on my current holdings')} />
      <CardAction icon="add_circle" label="Add position" onClick={() => sendMessage('Help me add a new position to my portfolio')} />
    </>
  );

  return (
    <CardShell icon="account_balance" title={title} subtitle={subtitle} accentColor="primary" headerRight={totalHeader} actions={actions}>
      <div className="overflow-x-auto scroll-fade-right relative -mx-5 -mb-5">
        <table className="w-full text-xs" aria-label="Holdings table">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
              <th className="px-5 py-2.5 text-left font-bold">Asset</th>
              <th className="px-3 py-2.5 text-right font-bold">Shares</th>
              <th className="px-3 py-2.5 text-right font-bold">Price</th>
              <th className="px-3 py-2.5 text-right font-bold">Value</th>
              <th className="px-3 py-2.5 text-right font-bold">P&L</th>
              <th className="px-5 py-2.5 text-right font-bold">Weight</th>
            </tr>
          </thead>
          <tbody>
            {computedRows.map((row) => (
                <tr key={row.ticker} className="card-row border-b border-[var(--color-border)] last:border-0 hover:bg-[var(--color-surface-inset)] transition-colors">
                  <td className="px-5 py-3">
                    <span className="font-bold text-[var(--color-heading)]">{row.ticker}</span>
                    <span className="text-[var(--color-text-muted)] ml-2">{row.name}</span>
                  </td>
                  <td className="px-3 py-3 text-right text-[var(--color-text-muted)] tabular-nums">{row.shares ?? '\u2014'}</td>
                  <td className="px-3 py-3 text-right text-[var(--color-text-muted)] tabular-nums">${row.price.toFixed(2)}</td>
                  <td className="px-3 py-3 text-right font-medium text-[var(--color-heading)] tabular-nums">${row.computedValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                  <td className={`px-3 py-3 text-right font-medium tabular-nums ${(row.pnl_pct ?? 0) >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                    {row.pnl_pct != null ? `${row.pnl_pct >= 0 ? '+' : ''}${row.pnl_pct.toFixed(1)}%` : '\u2014'}
                  </td>
                  <td className="px-5 py-3 text-right text-[var(--color-text-muted)] tabular-nums">{row.weight != null ? `${row.weight.toFixed(1)}%` : '\u2014'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </CardShell>
  );
}

export const HoldingsTable = React.memo(HoldingsTableInner);
