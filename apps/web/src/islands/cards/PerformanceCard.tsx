import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface AttributionItem {
  source: string;
  contribution_pct: number;
  direction?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
const clr = (v: number) => v >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

export function PerformanceCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const totalReturn = safeNum(data.total_return);
  const periodPnl = safeNum(data.period_pnl);
  const benchmarkReturn = safeNum(data.benchmark_return);
  const alpha = safeNum(data.alpha);
  const sharpe = safeNum(data.sharpe ?? data.sharpe_ratio);
  const maxDrawdown = safeNum(data.max_drawdown ?? data.maxDrawdown);
  const volatility = safeNum(data.volatility);
  const attribution = Array.isArray(data.attribution) ? data.attribution as AttributionItem[] : [];
  const period = data.period as string | undefined;
  const summary = data.summary as string | undefined;

  const maxContrib = Math.max(...attribution.map(a => Math.abs(a.contribution_pct)), 1);

  return (
    <CardShell icon="trending_up" title={title} subtitle={subtitle} accentColor="accent" actions={
      <>
        <CardAction icon="summarize" label="Full report" variant="primary" onClick={() => sendMessage('Generate a comprehensive performance report')} />
        <CardAction icon="compare_arrows" label="Compare benchmark" onClick={() => sendMessage('Compare my performance with S&P 500 benchmark')} />
        <CardAction icon="auto_fix_high" label="Optimize" onClick={() => sendMessage('Suggest optimizations for better performance')} />
      </>
    }>
      {/* Hero Metric: Total Return */}
      {totalReturn != null && (
        <div className="text-center mb-5">
          <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">{period ? `${period} Return` : 'Total Return'}</p>
          <p className="text-3xl font-extrabold tabular-nums mt-1" style={{ color: clr(totalReturn) }}>{fmtPct(totalReturn)}</p>
          {periodPnl != null && (
            <p className="text-xs font-medium mt-1" style={{ color: clr(periodPnl) }}>
              {periodPnl >= 0 ? '+' : '-'}${Math.abs(periodPnl).toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          )}
        </div>
      )}

      {/* Benchmark vs Portfolio Bar */}
      {totalReturn != null && benchmarkReturn != null && (
        <div className="mb-5 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
          <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-2">vs Benchmark</p>
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-[var(--color-heading)] w-16 shrink-0">Portfolio</span>
              <div className="flex-1 h-3 bg-[var(--color-surface)] rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-500" style={{
                  width: `${Math.max(0, Math.min(totalReturn / Math.max(Math.abs(totalReturn), Math.abs(benchmarkReturn), 0.01) * 50 + 50, 100))}%`,
                  backgroundColor: clr(totalReturn),
                  opacity: 0.7,
                }} />
              </div>
              <span className="text-xs font-bold tabular-nums w-16 text-right" style={{ color: clr(totalReturn) }}>{fmtPct(totalReturn)}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-[var(--color-text-faint)] w-16 shrink-0">S&P 500</span>
              <div className="flex-1 h-3 bg-[var(--color-surface)] rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-500" style={{
                  width: `${Math.max(0, Math.min(benchmarkReturn / Math.max(Math.abs(totalReturn), Math.abs(benchmarkReturn), 0.01) * 50 + 50, 100))}%`,
                  backgroundColor: 'var(--color-text-muted)',
                  opacity: 0.5,
                }} />
              </div>
              <span className="text-xs font-bold tabular-nums w-16 text-right text-[var(--color-text-muted)]">{fmtPct(benchmarkReturn)}</span>
            </div>
          </div>
          {/* Alpha highlight */}
          {alpha != null && (
            <div className={`mt-3 flex items-center justify-center gap-2 rounded-lg px-3 py-2 ${alpha >= 0 ? 'bg-[var(--color-accent)]/10' : 'bg-[var(--color-danger)]/10'}`}>
              <span className="material-symbols-outlined text-sm" style={{ color: clr(alpha) }}>{alpha >= 0 ? 'trending_up' : 'trending_down'}</span>
              <span className="text-xs font-bold" style={{ color: clr(alpha) }}>Alpha: {fmtPct(alpha)}</span>
              <span className="text-[9px] text-[var(--color-text-faint)]">{alpha >= 0 ? 'Outperforming' : 'Underperforming'} benchmark</span>
            </div>
          )}
        </div>
      )}

      {/* Secondary Metrics */}
      {(sharpe != null || maxDrawdown != null || volatility != null) && (
        <div className="grid grid-cols-3 gap-2 mb-5">
          {sharpe != null && (
            <div className={`rounded-lg p-2.5 text-center border ${sharpe >= 1 ? 'bg-[var(--color-accent)]/8 border-[var(--color-accent)]/15' : 'bg-[var(--color-surface-inset)] border-[var(--color-border)]/50'}`}>
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Sharpe</p>
              <p className={`text-sm font-bold mt-0.5 tabular-nums ${sharpe >= 1 ? 'text-[var(--color-accent)]' : 'text-[var(--color-heading)]'}`}>{sharpe.toFixed(2)}</p>
            </div>
          )}
          {maxDrawdown != null && (
            <div className="bg-[var(--color-danger)]/8 rounded-lg p-2.5 text-center border border-[var(--color-danger)]/15">
              <p className="text-[9px] text-[var(--color-danger)] uppercase font-bold">Max DD</p>
              <p className="text-sm font-bold text-[var(--color-danger)] mt-0.5 tabular-nums">{maxDrawdown.toFixed(1)}%</p>
            </div>
          )}
          {volatility != null && (
            <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Volatility</p>
              <p className="text-sm font-bold text-[var(--color-heading)] mt-0.5 tabular-nums">{volatility.toFixed(1)}%</p>
            </div>
          )}
        </div>
      )}

      {/* Attribution Waterfall */}
      {attribution.length > 0 && (
        <div>
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-3">Return Attribution</p>
          <div className="space-y-1.5">
            {attribution.map((a) => {
              const isPositive = a.contribution_pct >= 0;
              const barWidth = (Math.abs(a.contribution_pct) / maxContrib) * 100;
              return (
                <div key={a.source} className="flex items-center gap-3 py-1">
                  <span className="text-xs text-[var(--color-text-muted)] w-24 shrink-0 truncate">{a.source}</span>
                  <div className="flex-1 h-2.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden relative">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: isPositive ? 'var(--color-accent)' : 'var(--color-danger)',
                        opacity: 0.65,
                      }}
                    />
                  </div>
                  <span className={`text-xs font-bold w-14 text-right tabular-nums`} style={{ color: clr(a.contribution_pct) }}>
                    {fmtPct(a.contribution_pct)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {summary && <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>}
    </CardShell>
  );
}
