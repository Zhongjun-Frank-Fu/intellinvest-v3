import { CardShell } from '../cards/CardShell.js';
import { CardAction } from '../cards/CardAction.js';
import { useCardActions } from '../cards/useCardActions.js';

interface HACandle {
  date?: string;
  ha_open: number;
  ha_high: number;
  ha_low: number;
  ha_close: number;
  /** Fallback: backend may send standard names without ha_ prefix */
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const fmtPrice = (v: number) => {
  if (v == null || Number.isNaN(v)) return '—';
  return v >= 1000 ? v.toFixed(0) : v >= 100 ? v.toFixed(1) : v.toFixed(2);
};
const fmtPct = (v: number) => {
  if (v == null || Number.isNaN(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
};

/** Normalize candle fields — backend may send `open/high/low/close` instead of `ha_open/ha_high/ha_low/ha_close`. */
function normalizeHACandle(c: HACandle): HACandle {
  return {
    ...c,
    ha_open: c.ha_open ?? c.open ?? 0,
    ha_high: c.ha_high ?? c.high ?? 0,
    ha_low: c.ha_low ?? c.low ?? 0,
    ha_close: c.ha_close ?? c.close ?? 0,
  };
}

export function HeikinAshiChart({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const candles = ((data.candles ?? []) as HACandle[]).map(normalizeHACandle);
  const ticker = data.ticker as string | undefined;
  const summary = data.summary as string | undefined;
  const analysis = data.analysis as string | undefined;
  const signal = data.signal as string | undefined;
  const signalType = data.signal_type as 'bullish' | 'bearish' | 'neutral' | undefined;

  if (candles.length === 0) return null;

  const last = candles[candles.length - 1]!;
  const first = candles[0]!;
  const allPrices = candles.flatMap(c => [c.ha_high, c.ha_low]);
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice || 1;
  const changePct = ((last.ha_close - first.ha_open) / first.ha_open) * 100;
  const lastUp = last.ha_close >= last.ha_open;
  const hasVolume = candles.some(c => c.volume != null);

  // Trend strength: count consecutive same-direction candles from end
  let trendStreak = 1;
  const lastDir = lastUp;
  for (let i = candles.length - 2; i >= 0; i--) {
    if ((candles[i]!.ha_close >= candles[i]!.ha_open) === lastDir) trendStreak++;
    else break;
  }
  const trendLabel = lastUp ? 'Bullish' : 'Bearish';
  const trendColor = lastUp ? 'var(--color-accent)' : 'var(--color-danger)';

  // HA-specific: doji detection (small body) and shadow analysis
  const upCandles = candles.filter(c => c.ha_close >= c.ha_open).length;
  const dojiCount = candles.filter(c => Math.abs(c.ha_close - c.ha_open) / (c.ha_high - c.ha_low || 1) < 0.1).length;
  const avgUpperShadow = candles.reduce((s, c) => s + (c.ha_high - Math.max(c.ha_open, c.ha_close)), 0) / candles.length;
  const avgLowerShadow = candles.reduce((s, c) => s + (Math.min(c.ha_open, c.ha_close) - c.ha_low), 0) / candles.length;
  const trendStrength = trendStreak >= 5 ? 'Strong' : trendStreak >= 3 ? 'Moderate' : 'Weak';

  const W = 480, H = 220, VOL_H = hasVolume ? 35 : 0;
  const pad = { top: 12, right: 52, bottom: 32, left: 8 };
  const chartW = W - pad.left - pad.right;
  const chartH = H - pad.top - pad.bottom - VOL_H;
  const candleW = Math.max(3, (chartW / candles.length) * 0.55);
  const gap = chartW / candles.length;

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
    <CardShell icon="waterfall_chart" title={title} subtitle={subtitle} accentColor="primary" headerRight={headerRight} actions={
      <>
        <CardAction icon="candlestick_chart" label="Switch to candlestick" onClick={() => sendMessage(`Show candlestick chart for ${ticker ?? 'this stock'}`)} />
        <CardAction icon="analytics" label="Trend analysis" onClick={() => sendMessage(`Analyze the Heikin-Ashi trend for ${ticker ?? 'this stock'}`)} />
      </>
    }>
      {/* Trend Strength Badge + Stats */}
      <div className="flex items-center gap-3 mb-3">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg" style={{
          backgroundColor: `color-mix(in srgb, ${trendColor} 10%, transparent)`,
          border: `1px solid color-mix(in srgb, ${trendColor} 20%, transparent)`,
        }}>
          <span className="material-symbols-outlined text-sm" style={{ color: trendColor }}>
            {lastUp ? 'trending_up' : 'trending_down'}
          </span>
          <span className="text-[10px] font-bold" style={{ color: trendColor }}>{trendLabel}</span>
          <span className="text-[9px] text-[var(--color-text-faint)]">×{trendStreak}</span>
        </div>
        <div className="flex gap-2 ml-auto">
          {[
            { label: 'H', value: fmtPrice(last.ha_high), color: 'var(--color-accent)' },
            { label: 'L', value: fmtPrice(last.ha_low), color: 'var(--color-danger)' },
            { label: 'C', value: fmtPrice(last.ha_close), color: trendColor },
          ].map(s => (
            <div key={s.label} className="flex items-center gap-1">
              <span className="text-[9px] text-[var(--color-text-faint)] font-bold">{s.label}</span>
              <span className="text-[10px] font-bold tabular-nums" style={{ color: s.color }}>{s.value}</span>
            </div>
          ))}
        </div>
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

        {/* HA Candles with trend-based opacity gradient */}
        {candles.map((c, i) => {
          const x = pad.left + i * gap + gap / 2;
          const up = c.ha_close >= c.ha_open;
          const color = up ? 'var(--color-accent)' : 'var(--color-danger)';
          const bodyTop = pY(Math.max(c.ha_open, c.ha_close));
          const bodyBot = pY(Math.min(c.ha_open, c.ha_close));
          const bodyH = Math.max(1, bodyBot - bodyTop);

          // Calculate consecutive same-direction streak up to this candle for opacity gradient
          let streak = 1;
          for (let j = i - 1; j >= 0; j--) {
            if ((candles[j]!.ha_close >= candles[j]!.ha_open) === up) streak++;
            else break;
          }
          const opacity = Math.min(0.3 + streak * 0.12, 0.85);

          return (
            <g key={i}>
              <line x1={x} y1={pY(c.ha_high)} x2={x} y2={pY(c.ha_low)} stroke={color} strokeWidth={0.8} opacity={opacity * 0.8} />
              <rect x={x - candleW / 2} y={bodyTop} width={candleW} height={bodyH}
                fill={color} fillOpacity={opacity} stroke={color} strokeWidth={0.5} rx="0.5" />
            </g>
          );
        })}

        {/* Current price line */}
        <line x1={pad.left} y1={pY(last.ha_close)} x2={W - pad.right} y2={pY(last.ha_close)}
          stroke={trendColor} strokeWidth="0.7" strokeDasharray="2,2" opacity="0.7" />
        <rect x={W - pad.right} y={pY(last.ha_close) - 7} width="48" height="14" rx="3"
          fill={trendColor} opacity="0.85" />
        <text x={W - pad.right + 24} y={pY(last.ha_close) + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="white">
          {fmtPrice(last.ha_close)}
        </text>

        {/* Volume bars */}
        {hasVolume && (() => {
          const maxVol = Math.max(...candles.map(c => c.volume ?? 0));
          const volBase = H - pad.bottom;
          return candles.map((c, i) => {
            if (c.volume == null) return null;
            const x = pad.left + i * gap + gap / 2;
            const h = (c.volume / (maxVol || 1)) * VOL_H;
            const up = c.ha_close >= c.ha_open;
            return (
              <rect key={`v${i}`} x={x - candleW / 2} y={volBase - h} width={candleW} height={h}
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

      {/* HA Stats */}
      <div className="grid grid-cols-4 gap-2 mt-3">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Strength</p>
          <p className="text-xs font-bold" style={{ color: trendColor }}>{trendStrength}</p>
        </div>
        <div className="bg-[var(--color-accent)]/8 rounded-lg p-2 text-center border border-[var(--color-accent)]/15">
          <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Up</p>
          <p className="text-xs font-bold text-[var(--color-accent)]">{upCandles}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Doji</p>
          <p className="text-xs font-bold text-[var(--color-warning)]">{dojiCount}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Streak</p>
          <p className="text-xs font-bold tabular-nums" style={{ color: trendColor }}>x{trendStreak}</p>
        </div>
      </div>

      {/* Shadow Analysis */}
      <div className="mt-2 flex gap-3 text-[9px]">
        <div className="flex items-center gap-1">
          <span className="text-[var(--color-text-faint)]">Avg Upper Shadow:</span>
          <span className="font-bold text-[var(--color-heading)] tabular-nums">{fmtPrice(avgUpperShadow)}</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[var(--color-text-faint)]">Avg Lower Shadow:</span>
          <span className="font-bold text-[var(--color-heading)] tabular-nums">{fmtPrice(avgLowerShadow)}</span>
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
                <span className="material-symbols-outlined text-xs text-[var(--color-primary)]">waterfall_chart</span>
                <span className="text-[9px] text-[var(--color-primary)] uppercase font-bold">Heikin-Ashi Trend Analysis</span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">{analysis}</p>
            </div>
          )}
        </div>
      )}
    </CardShell>
  );
}
