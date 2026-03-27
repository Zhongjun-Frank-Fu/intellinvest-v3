import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface AllocationItem {
  category: string;
  weight: number;
  change?: number;
  tickers?: string[];
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function StrategyCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const allocations = (data.allocations ?? []) as AllocationItem[];
  const riskLevel = data.risk_level as string | undefined;
  const expectedReturn = data.expected_return as number | undefined;
  const maxDrawdown = data.max_drawdown as number | undefined;
  const sharpeRatio = data.sharpe_ratio as number | undefined;

  const returnBadge = expectedReturn != null ? (
    <p className="text-[var(--color-accent)] text-xl font-bold">{expectedReturn.toFixed(1)}% <span className="text-xs">APY</span></p>
  ) : undefined;

  return (
    <CardShell icon="psychology" title={title} subtitle={subtitle} accentColor="primary" headerRight={returnBadge} actions={
      <>
        <CardAction icon="play_arrow" label="Activate" variant="primary" onClick={() => sendMessage('Activate this strategy')} />
        <CardAction icon="task_alt" label="Generate tasks" onClick={() => sendMessage('Generate daily tasks for this strategy')} />
        <CardAction icon="tune" label="Refine" onClick={() => sendMessage('Refine this strategy for better risk-adjusted returns')} />
      </>
    }>
      {/* Metrics */}
      <div className="grid grid-cols-3 gap-4 mb-4">
        {riskLevel && (
          <div className="card-stat space-y-1">
            <p className="text-[var(--color-text-faint)] text-[10px] uppercase font-bold">Risk</p>
            <p className="text-[var(--color-heading)] font-bold text-sm capitalize">{riskLevel}</p>
          </div>
        )}
        {maxDrawdown != null && (
          <div className="card-stat space-y-1">
            <p className="text-[var(--color-text-faint)] text-[10px] uppercase font-bold">Max Drawdown</p>
            <p className="text-[var(--color-heading)] font-bold text-sm">{maxDrawdown.toFixed(1)}%</p>
          </div>
        )}
        {sharpeRatio != null && (
          <div className="card-stat space-y-1">
            <p className="text-[var(--color-text-faint)] text-[10px] uppercase font-bold">Sharpe Ratio</p>
            <p className="text-[var(--color-heading)] font-bold text-sm">{sharpeRatio.toFixed(2)}</p>
          </div>
        )}
      </div>

      {/* Allocations */}
      {allocations.length > 0 && (
        <div className="bg-[var(--color-surface-inset)] rounded-xl p-4 border border-[var(--color-border)]">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-3">Key Allocation Changes</p>
          <div className="space-y-2.5">
            {allocations.map((a) => (
              <div key={a.category} className="card-row flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`material-symbols-outlined text-sm ${(a.change ?? 0) >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                    {(a.change ?? 0) >= 0 ? 'trending_up' : 'trending_down'}
                  </span>
                  <span className="text-xs text-[var(--color-heading)] font-medium">
                    {a.category}{a.tickers?.length ? ` (${a.tickers.join(', ')})` : ''}
                  </span>
                </div>
                {a.change != null && (
                  <span className={`text-xs font-bold ${a.change >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                    {a.change >= 0 ? '+' : ''}{a.change}%
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </CardShell>
  );
}
