import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface TradeRow {
  ticker: string;
  action: string;
  shares: number;
  estimated_value?: number;
  reason?: string;
  current_weight?: number;
  target_weight?: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const fmtUsd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function RebalanceCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const rawTrades = (Array.isArray(data.trades) ? data.trades : []) as Array<Record<string, unknown>>;
  const trades: TradeRow[] = rawTrades.map(t => ({
    ticker: String(t.ticker ?? ''),
    action: String(t.action ?? 'buy'),
    shares: safeNum(t.shares) ?? 0,
    estimated_value: safeNum(t.estimated_value) ?? undefined,
    reason: t.reason as string | undefined,
    current_weight: safeNum(t.current_weight) ?? undefined,
    target_weight: safeNum(t.target_weight) ?? undefined,
  }));
  const taxImpact = data.tax_impact as string | undefined;
  const totalCost = safeNum(data.total_cost);
  const summary = data.summary as string | undefined;
  const driftScore = safeNum(data.drift_score);
  const turnover = safeNum(data.turnover);

  const buys = trades.filter(t => t.action.toLowerCase() === 'buy');
  const sells = trades.filter(t => t.action.toLowerCase() === 'sell');
  const buyTotal = buys.reduce((s, t) => s + (t.estimated_value ?? 0), 0);
  const sellTotal = sells.reduce((s, t) => s + (t.estimated_value ?? 0), 0);

  return (
    <CardShell icon="balance" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        <CardAction icon="swap_horiz" label="Execute trades" variant="primary" onClick={() => sendMessage('Execute the recommended rebalancing trades')} />
        <CardAction icon="alt_route" label="Alternatives" onClick={() => sendMessage('Show alternative rebalancing approaches')} />
        <CardAction icon="receipt_long" label="Tax impact" onClick={() => sendMessage('What are the tax implications of this rebalance?')} />
      </>
    }>
      {summary && <p className="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">{summary}</p>}

      {/* Drift Score + Trade Summary */}
      <div className="flex gap-2 mb-5">
        {driftScore != null && (
          <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Portfolio Drift</p>
              <p className="text-sm font-bold tabular-nums" style={{
                color: driftScore > 10 ? 'var(--color-danger)' : driftScore > 5 ? 'var(--color-warning)' : 'var(--color-accent)',
              }}>{driftScore.toFixed(1)}%</p>
            </div>
            <div className="h-2 bg-[var(--color-surface)] rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all duration-500" style={{
                width: `${Math.min(driftScore * 5, 100)}%`,
                backgroundColor: driftScore > 10 ? 'var(--color-danger)' : driftScore > 5 ? 'var(--color-warning)' : 'var(--color-accent)',
                opacity: 0.7,
              }} />
            </div>
          </div>
        )}
        {turnover != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50 text-center min-w-[80px]">
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Turnover</p>
            <p className="text-sm font-bold text-[var(--color-heading)] tabular-nums">{turnover.toFixed(1)}%</p>
          </div>
        )}
      </div>

      {/* Buy/Sell Distribution */}
      {trades.length > 0 && (
        <div className="mb-5">
          <div className="flex items-center gap-3 mb-3">
            <div className="flex items-center gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full bg-[var(--color-accent)]" />
              <span className="text-[10px] font-bold text-[var(--color-accent)]">{buys.length} Buy</span>
              {buyTotal > 0 && <span className="text-[9px] text-[var(--color-text-faint)]">{fmtUsd(buyTotal)}</span>}
            </div>
            <div className="flex-1 h-2.5 rounded-full overflow-hidden flex">
              {buyTotal > 0 && <div className="h-full bg-[var(--color-accent)]" style={{ flex: buyTotal, opacity: 0.6 }} />}
              {sellTotal > 0 && <div className="h-full bg-[var(--color-danger)]" style={{ flex: sellTotal, opacity: 0.6 }} />}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold text-[var(--color-danger)]">{sells.length} Sell</span>
              {sellTotal > 0 && <span className="text-[9px] text-[var(--color-text-faint)]">{fmtUsd(sellTotal)}</span>}
              <div className="w-2.5 h-2.5 rounded-full bg-[var(--color-danger)]" />
            </div>
          </div>
        </div>
      )}

      {/* Trade Cards */}
      {trades.length > 0 && (
        <div className="space-y-2 mb-4">
          {trades.map((t, i) => {
            const isBuy = t.action.toLowerCase() === 'buy';
            const hasDrift = t.current_weight != null && t.target_weight != null;
            return (
              <div key={i} className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/30">
                <div className="flex items-center gap-3">
                  {/* Action badge */}
                  <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${isBuy ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]' : 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'}`}>
                    {t.action}
                  </span>
                  {/* Ticker + Shares */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--color-heading)]">{t.ticker}</span>
                      <span className="text-[10px] text-[var(--color-text-muted)] tabular-nums">{t.shares} shares</span>
                    </div>
                    {t.reason && <p className="text-[9px] text-[var(--color-text-faint)] mt-0.5 truncate">{t.reason}</p>}
                  </div>
                  {/* Value */}
                  {t.estimated_value != null && (
                    <span className="text-xs font-bold tabular-nums text-[var(--color-heading)]">{fmtUsd(t.estimated_value)}</span>
                  )}
                </div>
                {/* Weight drift bar */}
                {hasDrift && (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[9px] text-[var(--color-text-faint)] w-10 text-right tabular-nums">{(t.current_weight ?? 0).toFixed(1)}%</span>
                    <div className="flex-1 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden relative">
                      <div className="absolute h-full rounded-full bg-[var(--color-text-muted)]" style={{ width: `${t.current_weight}%`, opacity: 0.3 }} />
                      <div className="absolute h-full rounded-full" style={{
                        width: `${t.target_weight}%`,
                        backgroundColor: isBuy ? 'var(--color-accent)' : 'var(--color-danger)',
                        opacity: 0.6,
                      }} />
                    </div>
                    <span className="text-[9px] font-bold tabular-nums" style={{ color: isBuy ? 'var(--color-accent)' : 'var(--color-danger)' }}>
                      {(t.target_weight ?? 0).toFixed(1)}%
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Footer Stats */}
      <div className="flex gap-2">
        {totalCost != null && (
          <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]/50 flex items-center gap-2">
            <span className="material-symbols-outlined text-xs text-[var(--color-text-faint)]">payments</span>
            <span className="text-[10px] text-[var(--color-text-faint)]">Est. Cost</span>
            <span className="text-xs font-bold text-[var(--color-heading)] ml-auto tabular-nums">{fmtUsd(totalCost)}</span>
          </div>
        )}
        {taxImpact && (
          <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]/50 flex items-center gap-2">
            <span className="material-symbols-outlined text-xs text-[var(--color-warning)]">receipt_long</span>
            <span className="text-[10px] text-[var(--color-text-faint)]">Tax</span>
            <span className="text-xs font-bold text-[var(--color-heading)] ml-auto">{taxImpact}</span>
          </div>
        )}
      </div>
    </CardShell>
  );
}
