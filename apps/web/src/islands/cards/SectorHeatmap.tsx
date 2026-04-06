import { useMemo } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface SectorItem {
  name: string;
  ticker?: string;
  change_pct: number;
  volume?: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

/** Mini breadth gauge — shows ratio of advancing vs declining sectors */
function BreadthGauge({ advancing, declining, total }: { advancing: number; declining: number; total: number }) {
  const r = 20, cx = 24, cy = 24, stroke = 5;
  const circ = 2 * Math.PI * r;
  const advLen = total > 0 ? (advancing / total) * circ : 0;
  const decLen = total > 0 ? (declining / total) * circ : 0;

  return (
    <svg width="48" height="48" viewBox="0 0 48 48">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-surface-inset)" strokeWidth={stroke} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-accent)" strokeWidth={stroke}
        strokeDasharray={`${advLen} ${circ - advLen}`} strokeDashoffset={circ * 0.25} opacity="0.7"
        style={{ transition: 'all 0.4s ease-out' }} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-danger)" strokeWidth={stroke}
        strokeDasharray={`${decLen} ${circ - decLen}`} strokeDashoffset={circ * 0.25 - advLen} opacity="0.7"
        style={{ transition: 'all 0.4s ease-out' }} />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill="var(--color-heading)">{total}</text>
    </svg>
  );
}

export function SectorHeatmap({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const sectors = Array.isArray(data.sectors) ? data.sectors as SectorItem[] : [];

  // Sort sectors by performance (best first)
  const sorted = useMemo(
    () => [...sectors].sort((a, b) => b.change_pct - a.change_pct),
    [sectors],
  );

  const advancing = sorted.filter(s => s.change_pct > 0).length;
  const declining = sorted.filter(s => s.change_pct < 0).length;
  const maxAbs = useMemo(() => Math.max(...sorted.map(s => Math.abs(s.change_pct)), 0.1), [sorted]);

  const bestSector = sorted[0];
  const worstSector = sorted[sorted.length - 1];

  const actions = (
    <>
      <CardAction icon="star" label="Best stocks" variant="primary" onClick={() => sendMessage('Show the best stocks in the top performing sector')} />
      <CardAction icon="category" label="Sector ETFs" onClick={() => sendMessage('Compare sector ETFs for the best performing sectors')} />
      <CardAction icon="autorenew" label="Rotation strategy" onClick={() => sendMessage('Build a sector rotation strategy')} />
    </>
  );

  return (
    <CardShell icon="grid_view" title={title} subtitle={subtitle} accentColor="primary" actions={actions}>
      {/* Summary Header */}
      {sorted.length > 0 && (
        <div className="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/50">
          <BreadthGauge advancing={advancing} declining={declining} total={sorted.length} />
          <div className="flex-1 grid grid-cols-3 gap-2">
            <div className="text-center">
              <p className="text-sm font-bold text-[var(--color-accent)]">{advancing}</p>
              <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Advancing</p>
            </div>
            <div className="text-center">
              <p className="text-sm font-bold text-[var(--color-text-muted)]">{sorted.length - advancing - declining}</p>
              <p className="text-[8px] text-[var(--color-text-muted)] uppercase font-bold">Flat</p>
            </div>
            <div className="text-center">
              <p className="text-sm font-bold text-[var(--color-danger)]">{declining}</p>
              <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Declining</p>
            </div>
          </div>
        </div>
      )}

      {/* Best / Worst highlight */}
      {bestSector && worstSector && sorted.length >= 2 && (
        <div className="flex gap-2 mb-4">
          <div className="flex-1 bg-[var(--color-accent)]/8 rounded-lg p-2.5 border border-[var(--color-accent)]/15 text-center">
            <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Best</p>
            <p className="text-[10px] font-bold text-[var(--color-heading)] mt-0.5">{bestSector.name}</p>
            <p className="text-xs font-bold text-[var(--color-accent)] tabular-nums">+{bestSector.change_pct.toFixed(2)}%</p>
          </div>
          <div className="flex-1 bg-[var(--color-danger)]/8 rounded-lg p-2.5 border border-[var(--color-danger)]/15 text-center">
            <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Worst</p>
            <p className="text-[10px] font-bold text-[var(--color-heading)] mt-0.5">{worstSector.name}</p>
            <p className="text-xs font-bold text-[var(--color-danger)] tabular-nums">{worstSector.change_pct.toFixed(2)}%</p>
          </div>
        </div>
      )}

      {/* Sector Performance Bars (sorted, ranked) */}
      <div className="space-y-1.5">
        {sorted.map((s, i) => {
          const intensity = Math.min(Math.abs(s.change_pct) / maxAbs, 1) * 0.25;
          const isPositive = s.change_pct >= 0;
          const color = isPositive ? 'var(--color-accent)' : 'var(--color-danger)';
          const barPct = (Math.abs(s.change_pct) / maxAbs) * 100;

          return (
            <div key={s.name} className="rounded-lg p-2.5 border border-[var(--color-border)]/30 transition-colors hover:border-[var(--color-border)]/60"
              style={{ backgroundColor: isPositive ? `rgba(16,185,129,${intensity})` : `rgba(239,68,68,${intensity})` }}>
              <div className="flex items-center gap-3">
                {/* Rank badge */}
                <span className="text-[10px] font-bold w-4 text-center tabular-nums" style={{ color }}>{i + 1}</span>
                {/* Name + ticker */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-[var(--color-heading)] truncate">{s.name}</span>
                    {s.ticker && <span className="text-[9px] text-[var(--color-primary)] font-bold bg-[var(--color-primary)]/10 px-1 py-0.5 rounded shrink-0">{s.ticker}</span>}
                  </div>
                  {/* Performance bar */}
                  <div className="flex items-center gap-2 mt-1">
                    <div className="flex-1 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-500" style={{
                        width: `${barPct}%`,
                        backgroundColor: color,
                        opacity: 0.65,
                      }} />
                    </div>
                  </div>
                </div>
                {/* Change value */}
                <span className="text-xs font-bold tabular-nums shrink-0" style={{ color }}>
                  {isPositive ? '+' : ''}{s.change_pct.toFixed(2)}%
                </span>
              </div>
              {s.volume && <p className="text-[8px] text-[var(--color-text-faint)] ml-7 mt-0.5">Vol: {s.volume}</p>}
            </div>
          );
        })}
      </div>

      {sorted.length === 0 && (
        <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No sector data available.</p>
      )}
    </CardShell>
  );
}
