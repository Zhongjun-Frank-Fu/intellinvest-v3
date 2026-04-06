import { CardShell } from '../cards/CardShell.js';
import { CardAction } from '../cards/CardAction.js';
import { useCardActions } from '../cards/useCardActions.js';

interface Candle {
  date?: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const fmtPrice = (v: number) => v >= 1000 ? v.toFixed(0) : v >= 100 ? v.toFixed(1) : v.toFixed(2);
const fmtVol = (v: number) => v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : String(v);
const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

export function OHLCChart({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const candles = (data.candles ?? []) as Candle[];
  const ticker = data.ticker as string | undefined;

  if (candles.length === 0) return null;

  const last = candles[candles.length - 1]!;
  const first = candles[0]!;
  const allPrices = candles.flatMap(c => [c.high, c.low]);
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice || 1;
  const changePct = ((last.close - first.open) / first.open) * 100;
  const isUp = last.close >= last.open;
  const hasVolume = candles.some(c => c.volume != null);
  const avgVol = hasVolume ? candles.reduce((s, c) => s + (c.volume ?? 0), 0) / candles.length : 0;
  const summary = data.summary as string | undefined;
  const analysis = data.analysis as string | undefined;
  const signal = data.signal as string | undefined;
  const signalType = data.signal_type as 'bullish' | 'bearish' | 'neutral' | undefined;

  // Period stats
  const upCandles = candles.filter(c => c.close >= c.open).length;
  const downCandles = candles.length - upCandles;
  const rangeSpread = ((maxPrice - minPrice) / minPrice * 100);
  const avgRange = candles.reduce((s, c) => s + (c.high - c.low), 0) / candles.length;

  const W = 480, H = 220, VOL_H = hasVolume ? 35 : 0;
  const pad = { top: 12, right: 52, bottom: 32, left: 8 };
  const chartW = W - pad.left - pad.right;
  const chartH = H - pad.top - pad.bottom - VOL_H;
  const gap = chartW / candles.length;
  const tickW = Math.max(3, gap * 0.3);

  const pY = (p: number) => pad.top + chartH - ((p - minPrice) / priceRange) * chartH;

  const yTicks = Array.from({ length: 5 }, (_, i) => minPrice + (priceRange * i) / 4);
  const labelStep = Math.max(1, Math.floor(candles.length / 5));

  const headerRight = ticker ? (
    <div className="flex items-center gap-2">
      <span className={`text-xs font-bold tabular-nums ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
        {fmtPct(changePct)}
      </span>
      <span className="text-xs font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-2 py-0.5 rounded">{ticker}</span>
    </div>
  ) : undefined;

  return (
    <CardShell icon="show_chart" title={title} subtitle={subtitle} accentColor="primary" headerRight={headerRight} actions={
      <>
        <CardAction icon="candlestick_chart" label="Switch to candlestick" onClick={() => sendMessage(`Show candlestick chart for ${ticker ?? 'this stock'}`)} />
        <CardAction icon="analytics" label="Technical analysis" onClick={() => sendMessage(`Technical analysis for ${ticker ?? 'this stock'}`)} />
      </>
    }>
      {/* OHLC Stats Bar */}
      <div className="flex gap-2 mb-3 flex-wrap">
        {[
          { label: 'O', value: fmtPrice(last.open), color: 'var(--color-text-muted)' },
          { label: 'H', value: fmtPrice(last.high), color: 'var(--color-accent)' },
          { label: 'L', value: fmtPrice(last.low), color: 'var(--color-danger)' },
          { label: 'C', value: fmtPrice(last.close), color: isUp ? 'var(--color-accent)' : 'var(--color-danger)' },
        ].map(s => (
          <div key={s.label} className="flex items-center gap-1">
            <span className="text-[9px] text-[var(--color-text-faint)] font-bold">{s.label}</span>
            <span className="text-[11px] font-bold tabular-nums" style={{ color: s.color }}>{s.value}</span>
          </div>
        ))}
        {avgVol > 0 && (
          <div className="flex items-center gap-1 ml-auto">
            <span className="text-[9px] text-[var(--color-text-faint)] font-bold">Vol</span>
            <span className="text-[11px] font-bold text-[var(--color-text-muted)] tabular-nums">{fmtVol(avgVol)}</span>
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 260 }}>
        {/* Grid + Y-axis */}
        {yTicks.map((v, i) => (
          <g key={i}>
            <line x1={pad.left} y1={pY(v)} x2={W - pad.right} y2={pY(v)}
              stroke="var(--color-border)" strokeWidth="0.5" strokeDasharray="3,3" opacity="0.5" />
            <text x={W - pad.right + 4} y={pY(v) + 3} fontSize="8" fill="var(--color-text-faint)" fontWeight="600">{fmtPrice(v)}</text>
          </g>
        ))}

        {/* OHLC bars */}
        {candles.map((c, i) => {
          const x = pad.left + i * gap + gap / 2;
          const up = c.close >= c.open;
          const color = up ? 'var(--color-accent)' : 'var(--color-danger)';

          return (
            <g key={i}>
              <line x1={x} y1={pY(c.high)} x2={x} y2={pY(c.low)} stroke={color} strokeWidth={1.2} opacity="0.8" />
              <line x1={x - tickW} y1={pY(c.open)} x2={x} y2={pY(c.open)} stroke={color} strokeWidth={1.5} />
              <line x1={x} y1={pY(c.close)} x2={x + tickW} y2={pY(c.close)} stroke={color} strokeWidth={1.5} />
            </g>
          );
        })}

        {/* Current price line */}
        <line x1={pad.left} y1={pY(last.close)} x2={W - pad.right} y2={pY(last.close)}
          stroke={isUp ? 'var(--color-accent)' : 'var(--color-danger)'} strokeWidth="0.7" strokeDasharray="2,2" opacity="0.7" />
        <rect x={W - pad.right} y={pY(last.close) - 7} width="48" height="14" rx="3"
          fill={isUp ? 'var(--color-accent)' : 'var(--color-danger)'} opacity="0.85" />
        <text x={W - pad.right + 24} y={pY(last.close) + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="white">
          {fmtPrice(last.close)}
        </text>

        {/* Volume bars */}
        {hasVolume && (() => {
          const maxVol = Math.max(...candles.map(c => c.volume ?? 0));
          const volBase = H - pad.bottom;
          return candles.map((c, i) => {
            if (c.volume == null) return null;
            const x = pad.left + i * gap + gap / 2;
            const h = (c.volume / (maxVol || 1)) * VOL_H;
            const up = c.close >= c.open;
            const bw = Math.max(2, gap * 0.4);
            return (
              <rect key={`v${i}`} x={x - bw / 2} y={volBase - h} width={bw} height={h}
                fill={up ? 'var(--color-accent)' : 'var(--color-danger)'} fillOpacity={0.25} rx="0.5" />
            );
          });
        })()}

        {/* X-axis date labels */}
        {candles.map((c, i) => {
          if (!c.date || i % labelStep !== 0) return null;
          const x = pad.left + i * gap + gap / 2;
          return <text key={`d${i}`} x={x} y={H - 4} textAnchor="middle" fontSize="7" fill="var(--color-text-faint)">{c.date}</text>;
        })}
      </svg>

      {/* Period Statistics */}
      <div className="grid grid-cols-4 gap-2 mt-3">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Range</p>
          <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{rangeSpread.toFixed(1)}%</p>
        </div>
        <div className="bg-[var(--color-accent)]/8 rounded-lg p-2 text-center border border-[var(--color-accent)]/15">
          <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Up</p>
          <p className="text-xs font-bold text-[var(--color-accent)]">{upCandles}/{candles.length}</p>
        </div>
        <div className="bg-[var(--color-danger)]/8 rounded-lg p-2 text-center border border-[var(--color-danger)]/15">
          <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Down</p>
          <p className="text-xs font-bold text-[var(--color-danger)]">{downCandles}/{candles.length}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Avg Range</p>
          <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{fmtPrice(avgRange)}</p>
        </div>
      </div>

      {/* Signal Badge */}
      {signal && (
        <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg" style={{
          backgroundColor: `color-mix(in srgb, ${signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)'} 8%, transparent)`,
          border: `1px solid color-mix(in srgb, ${signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)'} 20%, transparent)`,
        }}>
          <span className="material-symbols-outlined text-sm" style={{ color: signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)' }}>
            {signalType === 'bullish' ? 'trending_up' : signalType === 'bearish' ? 'trending_down' : 'swap_vert'}
          </span>
          <span className="text-[11px] font-bold" style={{ color: signalType === 'bullish' ? 'var(--color-accent)' : signalType === 'bearish' ? 'var(--color-danger)' : 'var(--color-warning)' }}>
            {signal}
          </span>
        </div>
      )}

      {/* Analysis Text */}
      {(summary || analysis) && (
        <div className="mt-3 pt-3 border-t border-[var(--color-border)]/30 space-y-2">
          {summary && (
            <p className="text-[11px] text-[var(--color-text)] leading-relaxed">{summary}</p>
          )}
          {analysis && (
            <div className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/30">
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="material-symbols-outlined text-xs text-[var(--color-primary)]">insights</span>
                <span className="text-[9px] text-[var(--color-primary)] uppercase font-bold">Price Action Analysis</span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">{analysis}</p>
            </div>
          )}
        </div>
      )}
    </CardShell>
  );
}
