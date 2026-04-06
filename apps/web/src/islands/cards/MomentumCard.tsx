import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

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

const SIGNAL_LABEL: Record<string, { text: string; color: string; rank: number }> = {
  strong_buy: { text: 'Strong Buy', color: 'var(--color-accent)', rank: 2 },
  buy: { text: 'Buy', color: 'var(--color-accent)', rank: 1 },
  neutral: { text: 'Neutral', color: 'var(--color-text-muted)', rank: 0 },
  hold: { text: 'Hold', color: 'var(--color-warning)', rank: 0 },
  sell: { text: 'Sell', color: 'var(--color-danger)', rank: -1 },
  strong_sell: { text: 'Strong Sell', color: 'var(--color-danger)', rank: -2 },
};

/** RSI mini bar gauge */
function RsiBar({ value }: { value: number }) {
  const color = value > 70 ? 'var(--color-danger)' : value < 30 ? 'var(--color-accent)' : 'var(--color-text-muted)';
  return (
    <div className="flex items-center gap-1">
      <div className="w-10 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${value}%`, backgroundColor: color, opacity: 0.7 }} />
      </div>
      <span className="text-[10px] font-bold tabular-nums" style={{ color }}>{value.toFixed(0)}</span>
    </div>
  );
}

export function MomentumCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const rawSignals = (Array.isArray(data.signals) ? data.signals : []) as Array<Record<string, unknown>>;
  const signals: MomentumSignal[] = rawSignals.map(s => ({
    ticker: String(s.ticker ?? ''),
    name: s.name as string | undefined,
    price: safeNum(s.price) ?? undefined,
    change_pct: safeNum(s.change_pct) ?? undefined,
    rsi: safeNum(s.rsi) ?? undefined,
    signal: String(s.signal ?? 'neutral'),
    volume_trend: s.volume_trend as string | undefined,
  }));
  const breadth = safeNum(data.market_breadth);
  const summary = data.summary as string | undefined;

  // Count signals for distribution
  const dist = signals.reduce((acc, s) => {
    const key = s.signal.toLowerCase();
    if (key.includes('buy')) acc.buy++;
    else if (key.includes('sell')) acc.sell++;
    else acc.neutral++;
    return acc;
  }, { buy: 0, neutral: 0, sell: 0 });
  const total = dist.buy + dist.neutral + dist.sell;

  return (
    <CardShell icon="speed" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        <CardAction icon="search" label="Analyze top pick" variant="primary" onClick={() => sendMessage('Analyze the top momentum stock in detail')} />
        <CardAction icon="trending_up" label="Momentum strategy" onClick={() => sendMessage('Create a momentum-based trading strategy')} />
        <CardAction icon="pin_drop" label="Entry points" onClick={() => sendMessage('Show optimal entry points for momentum stocks')} />
      </>
    }>
      {/* Market Breadth Gauge */}
      {breadth != null && (
        <div className="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
          <div className="flex items-center justify-between mb-1.5">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">insights</span>
              <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Market Breadth</p>
            </div>
            <p className="text-sm font-bold text-[var(--color-heading)] tabular-nums">{breadth.toFixed(0)}%</p>
          </div>
          <div className="h-2.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500" style={{
              width: `${breadth}%`,
              background: breadth > 60 ? 'var(--color-accent)' : breadth > 40 ? 'var(--color-warning)' : 'var(--color-danger)',
              opacity: 0.7,
            }} />
          </div>
          <div className="flex justify-between text-[8px] text-[var(--color-text-faint)] mt-0.5">
            <span>Declining</span>
            <span>Advancing</span>
          </div>
        </div>
      )}

      {/* Signal Distribution Bar */}
      {total > 0 && (
        <div className="mb-4">
          <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Signal Distribution</p>
          <div className="flex h-3 rounded-full overflow-hidden">
            {dist.buy > 0 && <div className="h-full bg-[var(--color-accent)]" style={{ width: `${(dist.buy / total) * 100}%`, opacity: 0.7 }} />}
            {dist.neutral > 0 && <div className="h-full bg-[var(--color-warning)]" style={{ width: `${(dist.neutral / total) * 100}%`, opacity: 0.5 }} />}
            {dist.sell > 0 && <div className="h-full bg-[var(--color-danger)]" style={{ width: `${(dist.sell / total) * 100}%`, opacity: 0.7 }} />}
          </div>
          <div className="flex justify-between mt-1 text-[9px]">
            <span className="text-[var(--color-accent)] font-bold">{dist.buy} Buy</span>
            <span className="text-[var(--color-warning)] font-bold">{dist.neutral} Neutral</span>
            <span className="text-[var(--color-danger)] font-bold">{dist.sell} Sell</span>
          </div>
        </div>
      )}

      {/* Signals Table */}
      {signals.length > 0 && (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[9px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
                <th className="px-2 py-2 text-left font-bold">Ticker</th>
                <th className="px-2 py-2 text-right font-bold">Price</th>
                <th className="px-2 py-2 text-right font-bold">Change</th>
                <th className="px-2 py-2 text-right font-bold">RSI</th>
                <th className="px-2 py-2 text-center font-bold">Signal</th>
              </tr>
            </thead>
            <tbody>
              {signals.map((s) => {
                const label = SIGNAL_LABEL[s.signal] ?? SIGNAL_LABEL.neutral;
                return (
                  <tr key={s.ticker} className="border-b border-[var(--color-border)]/30 hover:bg-[var(--color-surface-inset)]/30 transition-colors">
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[var(--color-heading)]">{s.ticker}</span>
                        {s.volume_trend === 'high' && (
                          <span className="material-symbols-outlined text-[10px] text-[var(--color-accent)]" title="High volume">local_fire_department</span>
                        )}
                      </div>
                      {s.name && <span className="text-[9px] text-[var(--color-text-faint)] block">{s.name}</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right text-[var(--color-heading)] font-medium tabular-nums">
                      {s.price != null ? `$${s.price.toFixed(2)}` : '—'}
                    </td>
                    <td className={`px-2 py-2.5 text-right font-semibold tabular-nums ${(s.change_pct ?? 0) >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                      {s.change_pct != null ? `${s.change_pct >= 0 ? '+' : ''}${s.change_pct.toFixed(1)}%` : '—'}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {s.rsi != null ? <RsiBar value={s.rsi} /> : <span className="text-[var(--color-text-faint)]">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{
                        color: label.color,
                        backgroundColor: `color-mix(in srgb, ${label.color} 12%, transparent)`,
                      }}>
                        {label.text}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {summary && <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>}
    </CardShell>
  );
}
