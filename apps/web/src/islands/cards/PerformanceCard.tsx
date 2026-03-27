import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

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

export function PerformanceCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const totalReturn = data.total_return as number | undefined;
  const periodPnl = data.period_pnl as number | undefined;
  const benchmarkReturn = data.benchmark_return as number | undefined;
  const alpha = data.alpha as number | undefined;
  const attribution = (data.attribution ?? []) as AttributionItem[];
  const period = data.period as string | undefined;

  const maxContrib = Math.max(...attribution.map(a => Math.abs(a.contribution_pct)), 1);

  return (
    <CardShell icon="trending_up" title={title} subtitle={subtitle} accentColor="accent" actions={
      <>
        <CardAction icon="summarize" label="Full report" variant="primary" onClick={() => sendMessage('Generate a comprehensive performance report')} />
        <CardAction icon="compare_arrows" label="Compare benchmark" onClick={() => sendMessage('Compare my performance with S&P 500 benchmark')} />
        <CardAction icon="auto_fix_high" label="Optimize" onClick={() => sendMessage('Suggest optimizations for better performance')} />
      </>
    }>
      {/* Key Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {totalReturn != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Total Return</p>
            <p className={`text-sm font-bold mt-1 ${totalReturn >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
              {totalReturn >= 0 ? '+' : ''}{totalReturn.toFixed(2)}%
            </p>
          </div>
        )}
        {periodPnl != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">P&L {period ?? ''}</p>
            <p className={`text-sm font-bold mt-1 ${periodPnl >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
              ${Math.abs(periodPnl).toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          </div>
        )}
        {benchmarkReturn != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Benchmark</p>
            <p className="text-sm font-bold text-[var(--color-heading)] mt-1">{benchmarkReturn >= 0 ? '+' : ''}{benchmarkReturn.toFixed(2)}%</p>
          </div>
        )}
        {alpha != null && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Alpha</p>
            <p className={`text-sm font-bold mt-1 ${alpha >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
              {alpha >= 0 ? '+' : ''}{alpha.toFixed(2)}%
            </p>
          </div>
        )}
      </div>

      {/* Attribution Waterfall */}
      {attribution.length > 0 && (
        <div>
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-3">Return Attribution</p>
          <div className="space-y-2">
            {attribution.map((a) => {
              const isPositive = a.contribution_pct >= 0;
              const barWidth = (Math.abs(a.contribution_pct) / maxContrib) * 100;
              return (
                <div key={a.source} className="card-row flex items-center gap-3">
                  <span className="text-xs text-[var(--color-text-muted)] w-28 shrink-0 truncate">{a.source}</span>
                  <div className="card-gauge flex-1 h-4 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: isPositive ? 'var(--color-accent)' : 'var(--color-danger)',
                        opacity: 0.7,
                      }}
                    />
                  </div>
                  <span className={`text-xs font-bold w-14 text-right ${isPositive ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                    {isPositive ? '+' : ''}{a.contribution_pct.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </CardShell>
  );
}
