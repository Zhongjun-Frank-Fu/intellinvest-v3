import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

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

const RISK_STYLE: Record<string, { color: string; icon: string; level: number }> = {
  conservative: { color: 'var(--color-accent)', icon: 'shield', level: 25 },
  moderate: { color: 'var(--color-primary)', icon: 'tune', level: 50 },
  aggressive: { color: 'var(--color-warning)', icon: 'local_fire_department', level: 75 },
  'very aggressive': { color: 'var(--color-danger)', icon: 'bolt', level: 95 },
};

const STRATEGY_TYPE_LABELS: Record<string, string> = {
  sma_crossover: 'SMA Crossover', macd: 'MACD', rsi: 'RSI', bollinger: 'Bollinger',
  momentum: 'Momentum', mean_reversion: 'Mean Reversion', dual_thrust: 'Dual Thrust', turtle: 'Turtle',
};

const ALLOC_COLORS = [
  'var(--color-primary)', 'var(--color-accent)', 'var(--color-warning)',
  'var(--color-danger)', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316',
];

/** SVG Donut chart for allocation visualization */
function AllocationDonut({ allocations }: { allocations: AllocationItem[] }) {
  if (allocations.length === 0) return null;
  const r = 42, cx = 55, cy = 55, stroke = 16;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex items-center gap-4">
      <svg width="110" height="110" viewBox="0 0 110 110">
        {/* Background circle */}
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} />
        {/* Segments */}
        {allocations.map((a, i) => {
          const pct = Math.max(a.weight, 0.5);
          const len = (pct / 100) * circ;
          const seg = (
            <circle
              key={i}
              cx={cx} cy={cy} r={r}
              fill="none"
              stroke={ALLOC_COLORS[i % ALLOC_COLORS.length]}
              strokeWidth={stroke}
              strokeDasharray={`${len} ${circ - len}`}
              strokeDashoffset={-offset}
              strokeLinecap="butt"
              opacity="0.75"
              style={{ transition: 'stroke-dasharray 0.6s ease-out, stroke-dashoffset 0.6s ease-out' }}
            />
          );
          offset += len;
          return seg;
        })}
        {/* Center label */}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize="16" fontWeight="800" fill="var(--color-heading)">
          {allocations.length}
        </text>
        <text x={cx} y={cy + 10} textAnchor="middle" fontSize="8" fontWeight="600" fill="var(--color-text-faint)">
          ASSETS
        </text>
      </svg>
      {/* Legend */}
      <div className="flex-1 space-y-1.5">
        {allocations.map((a, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: ALLOC_COLORS[i % ALLOC_COLORS.length] }} />
            <span className="text-[10px] text-[var(--color-text-muted)] flex-1 truncate">{a.category}</span>
            <span className="text-[10px] font-bold text-[var(--color-heading)] tabular-nums">{a.weight.toFixed(0)}%</span>
            {a.change != null && a.change !== 0 && (
              <span className={`text-[9px] font-bold tabular-nums ${a.change > 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                {a.change > 0 ? '+' : ''}{a.change}%
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Risk level semicircular gauge */
function RiskGauge({ level, label }: { level: string; label: string }) {
  const config = RISK_STYLE[level.toLowerCase()] ?? RISK_STYLE.moderate;
  const r = 35, cx = 40, cy = 38, strokeW = 7;
  const circ = Math.PI * r;
  const fill = (config.level / 100) * circ;

  return (
    <div className="flex flex-col items-center">
      <svg width="80" height="48" viewBox="0 0 80 48">
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="var(--color-surface-inset)" strokeWidth={strokeW} strokeLinecap="round" />
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke={config.color} strokeWidth={strokeW} strokeLinecap="round"
          strokeDasharray={`${fill} ${circ}`}
          style={{ transition: 'stroke-dasharray 0.6s ease-out' }} />
        <text x={cx} y={cy - 6} textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--color-heading)">
          {label}
        </text>
      </svg>
      <div className="flex items-center gap-1 -mt-1">
        <span className="material-symbols-outlined text-xs" style={{ color: config.color }}>{config.icon}</span>
        <span className="text-[9px] font-bold uppercase" style={{ color: config.color }}>{level}</span>
      </div>
    </div>
  );
}

export function StrategyCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const allocations = Array.isArray(data.allocations) ? data.allocations as AllocationItem[] : [];
  const riskLevel = data.risk_level as string | undefined;
  const expectedReturn = safeNum(data.expected_return);
  const maxDrawdown = safeNum(data.max_drawdown);
  const sharpeRatio = safeNum(data.sharpe_ratio);
  const rebalanceFreq = data.rebalance_frequency as string | undefined;
  const summary = data.summary as string | undefined;
  const backtestConfig = data.backtest_config as Record<string, unknown> | undefined;
  const strategyType = backtestConfig?.strategy_type as string | undefined;
  const primaryTicker = backtestConfig?.primary_ticker as string | undefined;
  const userArchetype = data.user_archetype as string | undefined;

  // Collect all tickers from allocations
  const allTickers = allocations.flatMap(a => a.tickers ?? []);

  return (
    <CardShell icon="psychology" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        <CardAction icon="play_arrow" label="Activate" variant="primary" onClick={() => sendMessage('Activate this strategy')} />
        <CardAction icon="task_alt" label="Generate tasks" onClick={() => sendMessage('Generate daily tasks for this strategy')} />
        <CardAction icon="tune" label="Refine" onClick={() => sendMessage('Refine this strategy for better risk-adjusted returns')} />
      </>
    }>
      {/* Strategy Type + Ticker Badges */}
      {(strategyType || primaryTicker || userArchetype) && (
        <div className="flex items-center gap-2 flex-wrap mb-4">
          {strategyType && (
            <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] flex items-center gap-1">
              <span className="material-symbols-outlined text-[10px]">insights</span>
              {STRATEGY_TYPE_LABELS[strategyType] ?? strategyType}
            </span>
          )}
          {primaryTicker && (
            <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-[var(--color-surface-inset)] text-[var(--color-heading)] border border-[var(--color-border)]/50">
              {primaryTicker}
            </span>
          )}
          {userArchetype && (
            <span className="text-[9px] px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)] border border-[var(--color-accent)]/20">
              {userArchetype}
            </span>
          )}
          {allTickers.length > 0 && !primaryTicker && (
            <span className="text-[9px] font-mono text-[var(--color-text-muted)]">
              {allTickers.slice(0, 5).join(' · ')}
              {allTickers.length > 5 && ` +${allTickers.length - 5}`}
            </span>
          )}
        </div>
      )}

      {/* Hero Metrics Row */}
      <div className="flex items-center gap-3 mb-5">
        {riskLevel && <RiskGauge level={riskLevel} label={riskLevel.charAt(0).toUpperCase()} />}

        <div className="flex-1 grid grid-cols-2 gap-2">
          {expectedReturn != null && (
            <div className="bg-[var(--color-accent)]/8 rounded-lg p-2.5 text-center border border-[var(--color-accent)]/15">
              <p className="text-[9px] text-[var(--color-accent)] uppercase font-bold">Expected</p>
              <p className="text-lg font-extrabold text-[var(--color-accent)] tabular-nums">{expectedReturn.toFixed(1)}%</p>
              <p className="text-[8px] text-[var(--color-text-faint)]">Annual Return</p>
            </div>
          )}
          {maxDrawdown != null && (
            <div className="bg-[var(--color-danger)]/8 rounded-lg p-2.5 text-center border border-[var(--color-danger)]/15">
              <p className="text-[9px] text-[var(--color-danger)] uppercase font-bold">Max DD</p>
              <p className="text-lg font-extrabold text-[var(--color-danger)] tabular-nums">{maxDrawdown.toFixed(1)}%</p>
              <p className="text-[8px] text-[var(--color-text-faint)]">Drawdown</p>
            </div>
          )}
        </div>
      </div>

      {/* Secondary Metrics */}
      {(sharpeRatio != null || rebalanceFreq) && (
        <div className="flex gap-2 mb-5">
          {sharpeRatio != null && (
            <div className={`flex-1 rounded-lg p-2.5 text-center border ${sharpeRatio >= 1 ? 'bg-[var(--color-accent)]/8 border-[var(--color-accent)]/15' : 'bg-[var(--color-surface-inset)] border-[var(--color-border)]/50'}`}>
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Sharpe</p>
              <p className={`text-sm font-bold tabular-nums ${sharpeRatio >= 1 ? 'text-[var(--color-accent)]' : 'text-[var(--color-heading)]'}`}>{sharpeRatio.toFixed(2)}</p>
            </div>
          )}
          {rebalanceFreq && (
            <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Rebalance</p>
              <p className="text-sm font-bold text-[var(--color-heading)] capitalize">{rebalanceFreq}</p>
            </div>
          )}
        </div>
      )}

      {/* Allocation Donut */}
      {allocations.length > 0 && (
        <div className="bg-[var(--color-surface-inset)] rounded-xl p-4 border border-[var(--color-border)]/50">
          <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-3">Asset Allocation</p>
          <AllocationDonut allocations={allocations} />
        </div>
      )}

      {summary && <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>}
    </CardShell>
  );
}
