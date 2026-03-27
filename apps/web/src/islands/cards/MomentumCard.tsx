import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface MomentumSignal {
  ticker: string;
  name?: string;
  price?: number;
  change_pct?: number;
  rsi?: number;
  signal: string;
  volume_trend?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SIGNAL_LABEL: Record<string, { text: string; color: string }> = {
  strong_buy: { text: 'Strong Buy', color: 'var(--color-accent)' },
  buy: { text: 'Buy', color: 'var(--color-accent)' },
  neutral: { text: 'Neutral', color: 'var(--color-text-muted)' },
  sell: { text: 'Sell', color: 'var(--color-danger)' },
  strong_sell: { text: 'Strong Sell', color: 'var(--color-danger)' },
};

export function MomentumCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const signals = (data.signals ?? []) as MomentumSignal[];
  const breadth = data.market_breadth as number | undefined;

  const actions = (
    <>
      <CardAction icon="search" label="Analyze top pick" variant="primary" onClick={() => sendMessage('Analyze the top momentum stock in detail')} />
      <CardAction icon="trending_up" label="Momentum strategy" onClick={() => sendMessage('Create a momentum-based trading strategy')} />
      <CardAction icon="pin_drop" label="Entry points" onClick={() => sendMessage('Show optimal entry points for momentum stocks')} />
    </>
  );

  return (
    <CardShell icon="speed" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {breadth != null && (
        <div className="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
          <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-1">Market Breadth</p>
          <div className="card-gauge h-2 bg-[var(--color-surface)] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${breadth}%` }} />
          </div>
          <p className="text-xs text-[var(--color-text-muted)] mt-1">{breadth.toFixed(0)}% advancing</p>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
              <th className="px-3 py-2 text-left font-bold">Ticker</th>
              <th className="px-3 py-2 text-right font-bold">Price</th>
              <th className="px-3 py-2 text-right font-bold">Chg%</th>
              <th className="px-3 py-2 text-right font-bold">RSI</th>
              <th className="px-3 py-2 text-center font-bold">Signal</th>
            </tr>
          </thead>
          <tbody>
            {signals.map((s) => {
              const label = SIGNAL_LABEL[s.signal] ?? SIGNAL_LABEL.neutral;
              return (
                <tr key={s.ticker} className="card-row border-b border-[var(--color-border)] last:border-0">
                  <td className="px-3 py-2.5">
                    <span className="font-bold text-[var(--color-heading)]">{s.ticker}</span>
                    {s.name && <span className="text-[var(--color-text-muted)] ml-1 hidden sm:inline">{s.name}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">{s.price != null ? `$${s.price.toFixed(2)}` : '—'}</td>
                  <td className={`px-3 py-2.5 text-right font-medium tabular-nums ${(s.change_pct ?? 0) >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                    {s.change_pct != null ? `${s.change_pct >= 0 ? '+' : ''}${s.change_pct.toFixed(1)}%` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">{s.rsi?.toFixed(0) ?? '—'}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className="card-tag text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ color: label.color, backgroundColor: `color-mix(in srgb, ${label.color} 15%, transparent)` }}>
                      {label.text}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </CardShell>
  );
}
