import { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface EquityPoint { date: string; value: number; benchmark_value?: number }
interface MonthlyReturn { month: string; return_pct: number }
interface Drawdown { start: string; end?: string; depth_pct: number; recovery_days?: number }
interface Trade { date: string; ticker: string; action: string; price: number; quantity?: number; pnl?: number; pnl_pct?: number }

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
const fmtUsd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const clr = (v: number) => v >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

type TabId = 'overview' | 'curve' | 'monthly' | 'trades';

/** Render an SVG equity curve with optional benchmark overlay */
function EquityCurve({ points, benchmark }: { points: EquityPoint[]; benchmark?: string }) {
  if (points.length < 2) return <p className="text-xs text-[var(--color-text-muted)]">Not enough data for equity curve.</p>;

  const W = 480, H = 160, PX = 32, PY = 16;
  const values = points.map(p => p.value);
  const benchValues = points.map(p => p.benchmark_value).filter((v): v is number => v != null);
  const allVals = [...values, ...benchValues];
  const minV = Math.min(...allVals), maxV = Math.max(...allVals);
  const rangeV = maxV - minV || 1;

  const toX = (i: number) => PX + (i / (points.length - 1)) * (W - 2 * PX);
  const toY = (v: number) => PY + (1 - (v - minV) / rangeV) * (H - 2 * PY);

  const strategyPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.value).toFixed(1)}`).join(' ');
  const benchPath = benchValues.length === points.length
    ? points.map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.benchmark_value!).toFixed(1)}`).join(' ')
    : null;

  // Fill area under strategy
  const areaPath = `${strategyPath} L${toX(points.length - 1).toFixed(1)},${(H - PY).toFixed(1)} L${PX},${(H - PY).toFixed(1)} Z`;

  // Y-axis labels
  const yTicks = [minV, minV + rangeV * 0.5, maxV];

  return (
    <div className="mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" style={{ maxHeight: 180 }}>
        {/* Grid lines */}
        {yTicks.map((v, i) => (
          <g key={i}>
            <line x1={PX} y1={toY(v)} x2={W - PX} y2={toY(v)} stroke="var(--color-border)" strokeWidth="0.5" strokeDasharray="3,3" />
            <text x={PX - 4} y={toY(v) + 3} textAnchor="end" fontSize="8" fill="var(--color-text-faint)">{fmtUsd(v)}</text>
          </g>
        ))}
        {/* X-axis labels */}
        {[0, Math.floor(points.length / 2), points.length - 1].map(i => (
          <text key={i} x={toX(i)} y={H - 2} textAnchor="middle" fontSize="8" fill="var(--color-text-faint)">{points[i]!.date}</text>
        ))}
        {/* Area fill */}
        <path d={areaPath} fill="var(--color-primary)" opacity="0.08" />
        {/* Benchmark line */}
        {benchPath && <path d={benchPath} fill="none" stroke="var(--color-text-muted)" strokeWidth="1.2" strokeDasharray="4,3" opacity="0.6" />}
        {/* Strategy line */}
        <path d={strategyPath} fill="none" stroke="var(--color-primary)" strokeWidth="1.8" />
        {/* Start/end dots */}
        <circle cx={toX(0)} cy={toY(values[0]!)} r="3" fill="var(--color-primary)" />
        <circle cx={toX(points.length - 1)} cy={toY(values[values.length - 1]!)} r="3" fill="var(--color-primary)" />
      </svg>
      {benchmark && (
        <div className="flex items-center gap-4 mt-1.5 ml-8">
          <div className="flex items-center gap-1.5">
            <div className="w-4 h-0.5 bg-[var(--color-primary)] rounded" />
            <span className="text-[9px] text-[var(--color-text-faint)]">Strategy</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-4 h-0.5 bg-[var(--color-text-muted)] rounded" style={{ backgroundImage: 'repeating-linear-gradient(90deg, var(--color-text-muted) 0 3px, transparent 3px 6px)' }} />
            <span className="text-[9px] text-[var(--color-text-faint)]">{benchmark}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Monthly returns heatmap grid */
function MonthlyHeatmap({ returns }: { returns: MonthlyReturn[] }) {
  if (returns.length === 0) return <p className="text-xs text-[var(--color-text-muted)]">No monthly data available.</p>;

  const maxAbs = Math.max(...returns.map(r => Math.abs(r.return_pct)), 1);

  return (
    <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 mt-3">
      {returns.map((r, i) => {
        const intensity = Math.min(Math.abs(r.return_pct) / maxAbs, 1) * 0.35;
        const bg = r.return_pct >= 0
          ? `rgba(16,185,129,${intensity})`
          : `rgba(239,68,68,${intensity})`;
        return (
          <div key={i} className="rounded-md p-2 text-center border border-[var(--color-border)]/30" style={{ background: bg }}>
            <p className="text-[9px] text-[var(--color-text-faint)] font-bold uppercase">{r.month}</p>
            <p className="text-xs font-bold tabular-nums" style={{ color: clr(r.return_pct) }}>{fmtPct(r.return_pct)}</p>
          </div>
        );
      })}
    </div>
  );
}

export function BacktestResultCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  // Field name normalization — AI may use variant names
  const f = (primary: string, ...alts: string[]) => {
    if (data[primary] != null) return data[primary];
    for (const alt of alts) if (data[alt] != null) return data[alt];
    return undefined;
  };

  // Extract data with fallback field names
  const period = (f('period', 'timeframe', 'duration') as string) ?? null;
  const strategyName = (f('strategy_name', 'strategy', 'name') as string) ?? null;
  const initialCapital = safeNum(f('initial_capital', 'start_capital', 'starting_capital'));
  const finalCapital = safeNum(f('final_capital', 'end_capital', 'ending_capital'));
  const benchmark = f('benchmark', 'benchmark_ticker') as string | undefined;
  const benchmarkReturn = safeNum(f('benchmark_return', 'benchmark_total_return'));
  const rawEquity = f('equity_curve', 'equity', 'curve');
  const equityCurve = Array.isArray(rawEquity) ? rawEquity as EquityPoint[] : [];
  const rawMonthly = f('monthly_returns', 'monthly', 'returns_by_month');
  const monthlyReturns = Array.isArray(rawMonthly) ? rawMonthly as MonthlyReturn[] : [];
  const rawDrawdowns = f('drawdowns', 'drawdown_periods');
  const drawdowns = Array.isArray(rawDrawdowns) ? rawDrawdowns as Drawdown[] : [];
  const summary = (f('summary', 'description', 'analysis') as string) ?? null;

  // Normalize trades: AI may use entry_date/exit_date/entry_price/exit_price format
  const rawTradesSource = f('trades', 'trade_list') ?? [];
  const rawTrades = (Array.isArray(rawTradesSource) ? rawTradesSource : []) as Array<Record<string, unknown>>;
  const trades: Trade[] = rawTrades.map(t => ({
    date: (t.date ?? t.entry_date ?? t.trade_date ?? '') as string,
    ticker: (t.ticker ?? t.symbol ?? data.ticker ?? data.symbol ?? '') as string,
    action: (t.action ?? (t.entry_price != null && t.exit_price != null ? 'buy' : '') ?? '') as string,
    price: safeNum(t.price ?? t.entry_price) ?? 0,
    quantity: safeNum(t.quantity) ?? undefined,
    pnl: safeNum(t.pnl) ?? undefined,
    pnl_pct: safeNum(t.pnl_pct ?? t.return_pct) ?? undefined,
  }));

  // Normalize metrics with fallback names
  const totalReturn = safeNum(f('total_return', 'return', 'total_pnl_pct'));
  const annualReturn = safeNum(f('annual_return', 'annualized_return', 'cagr', 'annual_pct'));
  const maxDrawdown = safeNum(f('max_drawdown', 'drawdown', 'worst_drawdown'));
  const sharpeRatio = safeNum(f('sharpe_ratio', 'sharpe'));
  const sortinoRatio = safeNum(f('sortino_ratio', 'sortino'));
  const calmarRatio = safeNum(f('calmar_ratio', 'calmar'));
  const winRate = safeNum(f('win_rate', 'winning_trades', 'win_pct'));
  const profitFactor = safeNum(f('profit_factor'));
  const totalTrades = safeNum(f('total_trades', 'num_trades', 'trade_count') ?? (rawTrades.length > 0 ? rawTrades.length : undefined));
  const avgTradeReturn = safeNum(f('avg_trade_return', 'avg_return', 'average_trade'));

  // Core metrics — only show what exists
  const coreMetrics = [
    totalReturn != null && { label: 'Total Return', value: fmtPct(Number(totalReturn)), color: clr(Number(totalReturn)), size: 'lg' },
    annualReturn != null && { label: 'Annual Return', value: fmtPct(Number(annualReturn)), color: 'var(--color-primary)', size: 'lg' },
    maxDrawdown != null && { label: 'Max Drawdown', value: fmtPct(Number(maxDrawdown)), color: 'var(--color-danger)', size: 'lg' },
    sharpeRatio != null && { label: 'Sharpe', value: sharpeRatio.toFixed(2), color: 'var(--color-primary)' },
    sortinoRatio != null && { label: 'Sortino', value: sortinoRatio.toFixed(2), color: 'var(--color-primary)' },
    calmarRatio != null && { label: 'Calmar', value: calmarRatio.toFixed(2), color: 'var(--color-primary)' },
    winRate != null && { label: 'Win Rate', value: fmtPct(Number(winRate)), color: 'var(--color-accent)' },
    profitFactor != null && { label: 'Profit Factor', value: profitFactor.toFixed(2), color: 'var(--color-heading)' },
    totalTrades != null && { label: 'Trades', value: String(totalTrades), color: 'var(--color-text-muted)' },
    avgTradeReturn != null && { label: 'Avg Trade', value: fmtPct(Number(avgTradeReturn)), color: clr(Number(avgTradeReturn)) },
    data.max_consecutive_wins != null && { label: 'Max Win Streak', value: String(data.max_consecutive_wins), color: 'var(--color-accent)' },
    data.max_consecutive_losses != null && { label: 'Max Loss Streak', value: String(data.max_consecutive_losses), color: 'var(--color-danger)' },
  ].filter(Boolean) as Array<{ label: string; value: string; color: string; size?: string }>;

  const tabs: Array<{ id: TabId; label: string; icon: string; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: 'analytics' },
    ...(equityCurve.length >= 2 ? [{ id: 'curve' as TabId, label: 'Equity Curve', icon: 'show_chart' }] : []),
    ...(monthlyReturns.length > 0 ? [{ id: 'monthly' as TabId, label: 'Monthly', icon: 'calendar_month' }] : []),
    ...(trades.length > 0 ? [{ id: 'trades' as TabId, label: 'Trades', icon: 'receipt_long', count: trades.length }] : []),
  ];

  const actions = (
    <>
      <CardAction icon="tune" label="Adjust parameters" variant="primary" onClick={() => sendMessage('Adjust backtest parameters')} />
      <CardAction icon="rocket_launch" label="Deploy strategy" onClick={() => sendMessage('Deploy this backtested strategy')} />
    </>
  );

  const subtitleText = subtitle ?? ([
    strategyName,
    period,
    initialCapital != null ? `${fmtUsd(initialCapital)} initial` : null,
  ].filter(Boolean).join(' · ') || undefined);

  return (
    <CardShell icon="query_stats" title={title} subtitle={subtitleText} accentColor="primary" actions={actions}>
      {/* Tab bar */}
      {tabs.length > 1 && (
        <div className="flex gap-1 mb-4 border-b border-[var(--color-border)]">
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1 px-3 py-1.5 text-[10px] uppercase font-bold tracking-wider border-b-2 transition-colors ${
                activeTab === t.id
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--color-text-faint)] hover:text-[var(--color-text-muted)]'
              }`}
            >
              <span className="material-symbols-outlined" style={{ fontSize: 14 }}>{t.icon}</span>
              {t.label}
              {t.count != null && <span className="text-[8px] bg-[var(--color-surface-inset)] px-1 rounded">{t.count}</span>}
            </button>
          ))}
        </div>
      )}

      {/* Overview tab */}
      {activeTab === 'overview' && (
        <>
          {/* Capital summary */}
          {initialCapital != null && finalCapital != null && (
            <div className="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
              <div className="flex-1 text-center">
                <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Initial</p>
                <p className="text-sm font-bold text-[var(--color-heading)]">{fmtUsd(initialCapital)}</p>
              </div>
              <span className="material-symbols-outlined text-sm text-[var(--color-text-faint)]">arrow_forward</span>
              <div className="flex-1 text-center">
                <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Final</p>
                <p className="text-sm font-bold" style={{ color: clr(finalCapital - initialCapital) }}>{fmtUsd(finalCapital)}</p>
              </div>
              {benchmark != null && benchmarkReturn != null && (
                <>
                  <div className="w-px h-8 bg-[var(--color-border)]" />
                  <div className="flex-1 text-center">
                    <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">{benchmark}</p>
                    <p className="text-sm font-bold" style={{ color: clr(benchmarkReturn) }}>{fmtPct(benchmarkReturn)}</p>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Metrics grid */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            {coreMetrics.map((m) => (
              <div key={m.label} className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
                <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-0.5">{m.label}</p>
                <p className={`font-bold tabular-nums ${m.size === 'lg' ? 'text-sm' : 'text-xs'}`} style={{ color: m.color }}>{m.value}</p>
              </div>
            ))}
          </div>

          {/* Alpha / Beta row */}
          {(safeNum(data.alpha) != null || safeNum(data.beta) != null) && (
            <div className="flex gap-3 mb-4">
              {safeNum(data.alpha) != null && (
                <div className="flex-1 rounded-lg p-2.5 text-center border" style={{
                  borderColor: (safeNum(data.alpha) ?? 0) >= 0 ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)',
                  background: (safeNum(data.alpha) ?? 0) >= 0 ? 'rgba(16,185,129,0.05)' : 'rgba(239,68,68,0.05)',
                }}>
                  <p className="text-[9px] uppercase font-bold" style={{ color: clr(safeNum(data.alpha) ?? 0) }}>Alpha</p>
                  <p className="text-sm font-bold" style={{ color: clr(safeNum(data.alpha) ?? 0) }}>{fmtPct(safeNum(data.alpha) ?? 0)}</p>
                </div>
              )}
              {safeNum(data.beta) != null && (
                <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
                  <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Beta</p>
                  <p className="text-sm font-bold text-[var(--color-heading)]">{(safeNum(data.beta) ?? 0).toFixed(2)}</p>
                </div>
              )}
            </div>
          )}

          {/* Top drawdowns */}
          {drawdowns.length > 0 && (
            <div className="mb-4">
              <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Worst Drawdowns</p>
              <div className="space-y-1.5">
                {drawdowns.slice(0, 3).map((dd, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className="flex-1">
                      <div className="h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-[var(--color-danger)]" style={{ width: `${Math.min(Math.abs(dd.depth_pct), 100)}%`, opacity: 0.7 - i * 0.15 }} />
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-[var(--color-danger)] tabular-nums w-14 text-right">{fmtPct(dd.depth_pct)}</span>
                    <span className="text-[9px] text-[var(--color-text-faint)] w-20 text-right">{dd.start}{dd.end ? ` → ${dd.end}` : ''}</span>
                    {dd.recovery_days != null && <span className="text-[9px] text-[var(--color-text-faint)]">{dd.recovery_days}d</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {summary && <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">{summary}</p>}
        </>
      )}

      {/* Equity Curve tab */}
      {activeTab === 'curve' && <EquityCurve points={equityCurve} benchmark={benchmark} />}

      {/* Monthly Returns tab */}
      {activeTab === 'monthly' && <MonthlyHeatmap returns={monthlyReturns} />}

      {/* Trades tab */}
      {activeTab === 'trades' && (
        <div className="overflow-x-auto -mx-1 mt-1">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
                <th className="px-2 py-1.5 text-left font-bold">Date</th>
                <th className="px-2 py-1.5 text-left font-bold">Ticker</th>
                <th className="px-2 py-1.5 text-center font-bold">Action</th>
                <th className="px-2 py-1.5 text-right font-bold">Price</th>
                {trades.some(t => t.quantity != null) && <th className="px-2 py-1.5 text-right font-bold">Qty</th>}
                {trades.some(t => t.pnl != null) && <th className="px-2 py-1.5 text-right font-bold">P&L</th>}
              </tr>
            </thead>
            <tbody>
              {trades.slice(0, 20).map((t, i) => (
                <tr key={i} className="border-b border-[var(--color-border)]/30">
                  <td className="px-2 py-1.5 text-[var(--color-text-muted)] tabular-nums">{t.date}</td>
                  <td className="px-2 py-1.5 font-bold text-[var(--color-heading)]">{t.ticker}</td>
                  <td className="px-2 py-1.5 text-center">
                    <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      t.action === 'buy' ? 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]' : 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'
                    }`}>{t.action}</span>
                  </td>
                  <td className="px-2 py-1.5 text-right text-[var(--color-heading)] tabular-nums">${Number(t.price).toFixed(2)}</td>
                  {trades.some(tr => tr.quantity != null) && <td className="px-2 py-1.5 text-right text-[var(--color-text-muted)] tabular-nums">{t.quantity ?? '—'}</td>}
                  {trades.some(tr => tr.pnl != null) && (
                    <td className="px-2 py-1.5 text-right font-medium tabular-nums" style={{ color: clr(Number(t.pnl ?? 0)) }}>
                      {t.pnl != null ? `$${Number(t.pnl).toFixed(0)}` : '—'}
                      {t.pnl_pct != null && <span className="text-[9px] ml-0.5 opacity-70">({fmtPct(t.pnl_pct)})</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {trades.length > 20 && <p className="text-[10px] text-[var(--color-text-faint)] mt-2 text-center">Showing 20 of {trades.length} trades</p>}
        </div>
      )}
    </CardShell>
  );
}
