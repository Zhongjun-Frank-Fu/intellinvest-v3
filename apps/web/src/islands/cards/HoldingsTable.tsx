import React, { useMemo } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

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

/** Mini allocation donut SVG */
function AllocationDonut({ slices }: { slices: Array<{ weight: number; color: string }> }) {
  const r = 20, cx = 24, cy = 24, stroke = 5;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const COLORS = ['var(--color-primary)', 'var(--color-accent)', 'var(--color-warning)', 'var(--color-danger)', '#8b5cf6', '#f59e0b', '#06b6d4', '#ec4899'];

  return (
    <svg width="48" height="48" viewBox="0 0 48 48">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} />
      {slices.map((s, i) => {
        const len = (s.weight / 100) * circ;
        const el = (
          <circle key={i} cx={cx} cy={cy} r={r} fill="none"
            stroke={s.color || COLORS[i % COLORS.length]!}
            strokeWidth={stroke}
            strokeDasharray={`${len} ${circ - len}`}
            strokeDashoffset={-offset}
            opacity="0.75"
            style={{ transition: 'all 0.4s ease-out' }} />
        );
        offset += len;
        return el;
      })}
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--color-heading)">{slices.length}</text>
    </svg>
  );
}

const HOLDING_COLORS = ['var(--color-primary)', 'var(--color-accent)', 'var(--color-warning)', '#8b5cf6', '#06b6d4', '#ec4899', '#f59e0b', 'var(--color-danger)'];

function HoldingsTableInner({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const rows = (Array.isArray(data.rows) ? data.rows : []) as HoldingRow[];

  const totalValue = useMemo(
    () => safeNum(data.total_value) ?? rows.reduce((sum, r) => sum + (r.value ?? r.price * (r.shares ?? 0)), 0),
    [data.total_value, rows],
  );

  const dailyChange = safeNum(data.daily_change);
  const dailyChangePct = safeNum(data.daily_change_pct);

  const computedRows = useMemo(
    () => rows.map((row) => {
      const val = safeNum(row.value) ?? ((safeNum(row.price) ?? 0) * (safeNum(row.shares) ?? 0));
      return { ...row, computedValue: val };
    }),
    [rows],
  );

  const maxWeight = useMemo(
    () => Math.max(...computedRows.map(r => r.weight ?? 0), 1),
    [computedRows],
  );

  const maxPnl = useMemo(
    () => Math.max(...computedRows.map(r => Math.abs(r.pnl_pct ?? 0)), 1),
    [computedRows],
  );

  const allocationSlices = useMemo(
    () => computedRows.filter(r => r.weight != null && r.weight > 0).map((r, i) => ({
      weight: r.weight!,
      color: HOLDING_COLORS[i % HOLDING_COLORS.length]!,
    })),
    [computedRows],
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
      {/* Allocation Summary */}
      {allocationSlices.length > 0 && (
        <div className="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
          <AllocationDonut slices={allocationSlices} />
          <div className="flex-1 min-w-0">
            <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-1.5">Allocation</p>
            <div className="flex h-2.5 rounded-full overflow-hidden">
              {allocationSlices.map((s, i) => (
                <div key={i} className="h-full transition-all duration-300" style={{
                  width: `${s.weight}%`,
                  backgroundColor: s.color,
                  opacity: 0.7,
                }} />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5">
              {computedRows.slice(0, 5).map((r, i) => (
                <div key={r.ticker} className="flex items-center gap-1">
                  <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: HOLDING_COLORS[i % HOLDING_COLORS.length] }} />
                  <span className="text-[8px] font-bold text-[var(--color-text-faint)]">{r.ticker} {r.weight != null ? `${r.weight.toFixed(0)}%` : ''}</span>
                </div>
              ))}
              {computedRows.length > 5 && (
                <span className="text-[8px] text-[var(--color-text-faint)]">+{computedRows.length - 5} more</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Holdings Cards */}
      <div className="space-y-1.5">
        {computedRows.map((row, i) => {
          const rowColor = HOLDING_COLORS[i % HOLDING_COLORS.length]!;
          return (
            <div key={row.ticker} className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/30 hover:border-[var(--color-border)]/60 transition-colors">
              <div className="flex items-center gap-3">
                {/* Color dot + Ticker */}
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: rowColor }} />
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[var(--color-heading)]">{row.ticker}</span>
                    <span className="text-[10px] text-[var(--color-text-muted)] ml-1.5 truncate">{row.name}</span>
                  </div>
                </div>
                {/* Value */}
                <div className="text-right shrink-0">
                  <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">${row.computedValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                  <p className="text-[10px] text-[var(--color-text-muted)] tabular-nums">
                    {row.shares != null ? `${row.shares} @ $${(safeNum(row.price) ?? 0).toFixed(2)}` : `$${(safeNum(row.price) ?? 0).toFixed(2)}`}
                  </p>
                </div>
              </div>

              {/* P&L bar + Weight bar */}
              <div className="flex items-center gap-3 mt-2">
                {/* P&L mini bar */}
                <div className="flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold w-6">P&L</span>
                    <div className="flex-1 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden relative">
                      {row.pnl_pct != null && (
                        <div className="absolute h-full rounded-full transition-all duration-300" style={{
                          width: `${(Math.abs(row.pnl_pct) / maxPnl) * 100}%`,
                          backgroundColor: row.pnl_pct >= 0 ? 'var(--color-accent)' : 'var(--color-danger)',
                          opacity: 0.65,
                        }} />
                      )}
                    </div>
                    <span className={`text-[10px] font-bold tabular-nums w-12 text-right ${(row.pnl_pct ?? 0) >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                      {row.pnl_pct != null ? `${row.pnl_pct >= 0 ? '+' : ''}${row.pnl_pct.toFixed(1)}%` : '\u2014'}
                    </span>
                  </div>
                </div>
                {/* Weight bar */}
                {row.weight != null && (
                  <div className="flex items-center gap-1.5 w-28 shrink-0">
                    <div className="flex-1 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-300" style={{
                        width: `${(row.weight / maxWeight) * 100}%`,
                        backgroundColor: rowColor,
                        opacity: 0.6,
                      }} />
                    </div>
                    <span className="text-[10px] font-bold text-[var(--color-text-muted)] tabular-nums w-10 text-right">{(safeNum(row.weight) ?? 0).toFixed(1)}%</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </CardShell>
  );
}

export const HoldingsTable = React.memo(HoldingsTableInner);
