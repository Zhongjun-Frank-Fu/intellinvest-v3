import { CardShell } from '../cards/CardShell.js';
import { CardAction } from '../cards/CardAction.js';
import { useCardActions } from '../cards/useCardActions.js';

interface KagiLine {
  price: number;
  direction: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const fmtPrice = (v: number) => v >= 1000 ? v.toFixed(0) : v >= 100 ? v.toFixed(1) : v.toFixed(2);

export function KagiChart({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const lines = (data.lines ?? []) as KagiLine[];
  const reversals = (data.reversals ?? []) as Array<{ index: number; type: string }>;
  const ticker = data.ticker as string | undefined;
  const reversalSize = data.reversal_size as number | undefined;
  const summary = data.summary as string | undefined;
  const analysis = data.analysis as string | undefined;
  const signal = data.signal as string | undefined;
  const signalType = data.signal_type as 'bullish' | 'bearish' | 'neutral' | undefined;

  if (lines.length === 0) return null;

  const prices = lines.map(l => l.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const priceRange = maxPrice - minPrice || 1;
  const lastLine = lines[lines.length - 1]!;
  const firstLine = lines[0]!;
  const lastDir = lastLine.direction === 'yang';
  const trendColor = lastDir ? 'var(--color-accent)' : 'var(--color-danger)';
  const changePct = ((lastLine.price - firstLine.price) / firstLine.price) * 100;

  // Count yang/yin segments
  const yangCount = lines.filter(l => l.direction === 'yang').length;
  const yinCount = lines.length - yangCount;

  // Current streak
  let streak = 1;
  for (let i = lines.length - 2; i >= 0; i--) {
    if (lines[i]!.direction === lastLine.direction) streak++;
    else break;
  }

  // Count reversals by type
  const shoulders = reversals.filter(r => r.type === 'shoulder').length;
  const waists = reversals.filter(r => r.type === 'waist').length;

  const W = 480, H = 200;
  const pad = { top: 12, right: 52, bottom: 24, left: 8 };
  const chartW = W - pad.left - pad.right;
  const chartH = H - pad.top - pad.bottom;
  const step = chartW / (lines.length - 1 || 1);

  const pY = (p: number) => pad.top + chartH - ((p - minPrice) / priceRange) * chartH;
  const yTicks = Array.from({ length: 5 }, (_, i) => minPrice + (priceRange * i) / 4);

  const headerRight = ticker ? (
    <div className="flex items-center gap-2">
      <span className={`text-xs font-bold tabular-nums ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
        {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%
      </span>
      <span className="text-xs font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-2 py-0.5 rounded">{ticker}</span>
    </div>
  ) : undefined;

  return (
    <CardShell icon="ssid_chart" title={title} subtitle={subtitle} accentColor="primary" headerRight={headerRight} actions={
      <>
        <CardAction icon="candlestick_chart" label="Switch to candlestick" onClick={() => sendMessage(`Show candlestick chart for ${ticker ?? 'this stock'}`)} />
        <CardAction icon="analytics" label="Trend analysis" onClick={() => sendMessage(`Analyze the Kagi trend for ${ticker ?? 'this stock'}`)} />
      </>
    }>
      {/* Trend Summary */}
      <div className="flex items-center gap-3 mb-3">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg" style={{
          backgroundColor: `color-mix(in srgb, ${trendColor} 10%, transparent)`,
          border: `1px solid color-mix(in srgb, ${trendColor} 20%, transparent)`,
        }}>
          <span className="material-symbols-outlined text-sm" style={{ color: trendColor }}>
            {lastDir ? 'trending_up' : 'trending_down'}
          </span>
          <span className="text-[10px] font-bold" style={{ color: trendColor }}>{lastDir ? 'Yang (Bull)' : 'Yin (Bear)'}</span>
          <span className="text-[9px] text-[var(--color-text-faint)]">×{streak}</span>
        </div>
        <div className="flex gap-2 ml-auto text-[10px]">
          <div className="flex items-center gap-1">
            <div className="w-3 h-1 rounded bg-[var(--color-accent)]" />
            <span className="font-bold text-[var(--color-accent)]">{yangCount}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-3 h-[2px] rounded bg-[var(--color-danger)]" />
            <span className="font-bold text-[var(--color-danger)]">{yinCount}</span>
          </div>
        </div>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-4 gap-2 mb-3">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Lines</p>
          <p className="text-xs font-bold text-[var(--color-heading)]">{lines.length}</p>
        </div>
        {reversalSize != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
            <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Reversal</p>
            <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{fmtPrice(reversalSize)}</p>
          </div>
        )}
        {shoulders > 0 && (
          <div className="bg-[var(--color-accent)]/8 rounded-lg p-2 text-center border border-[var(--color-accent)]/15">
            <p className="text-[8px] text-[var(--color-accent)] uppercase font-bold">Shoulders</p>
            <p className="text-xs font-bold text-[var(--color-accent)]">{shoulders}</p>
          </div>
        )}
        {waists > 0 && (
          <div className="bg-[var(--color-danger)]/8 rounded-lg p-2 text-center border border-[var(--color-danger)]/15">
            <p className="text-[8px] text-[var(--color-danger)] uppercase font-bold">Waists</p>
            <p className="text-xs font-bold text-[var(--color-danger)]">{waists}</p>
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ maxHeight: 240 }}>
        {/* Grid + Y-axis */}
        {yTicks.map((v, i) => (
          <g key={i}>
            <line x1={pad.left} y1={pY(v)} x2={W - pad.right} y2={pY(v)}
              stroke="var(--color-border)" strokeWidth="0.5" strokeDasharray="3,3" opacity="0.5" />
            <text x={W - pad.right + 4} y={pY(v) + 3} fontSize="8" fill="var(--color-text-faint)" fontWeight="600">{fmtPrice(v)}</text>
          </g>
        ))}

        {/* Kagi line segments — yang=thick green, yin=thin red */}
        {lines.map((l, i) => {
          if (i === 0) return null;
          const prevX = pad.left + (i - 1) * step;
          const currX = pad.left + i * step;
          const prevY = pY(lines[i - 1]!.price);
          const currY = pY(l.price);
          const isYang = l.direction === 'yang';
          const color = isYang ? 'var(--color-accent)' : 'var(--color-danger)';
          const strokeW = isYang ? 2.5 : 1.2;

          return (
            <g key={i}>
              <line x1={prevX} y1={prevY} x2={prevX} y2={currY} stroke={color} strokeWidth={strokeW} opacity="0.8" />
              <line x1={prevX} y1={currY} x2={currX} y2={currY} stroke={color} strokeWidth={strokeW} opacity="0.8" />
            </g>
          );
        })}

        {/* Reversal markers */}
        {reversals.map((r, i) => {
          if (r.index >= lines.length) return null;
          const x = pad.left + r.index * step;
          const y = pY(lines[r.index]!.price);
          const isShoulder = r.type === 'shoulder';
          return (
            <g key={`r${i}`}>
              <circle cx={x} cy={y} r="4" fill={isShoulder ? 'var(--color-accent)' : 'var(--color-danger)'} fillOpacity="0.2"
                stroke={isShoulder ? 'var(--color-accent)' : 'var(--color-danger)'} strokeWidth="1" />
              <text x={x} y={y - 8} textAnchor="middle" fontSize="8" fontWeight="700"
                fill={isShoulder ? 'var(--color-accent)' : 'var(--color-danger)'}>
                {isShoulder ? 'S' : 'W'}
              </text>
            </g>
          );
        })}

        {/* Min/Max annotations */}
        {(() => {
          const maxIdx = prices.indexOf(maxPrice);
          const minIdx = prices.indexOf(minPrice);
          return (
            <>
              <text x={pad.left + maxIdx * step} y={pY(maxPrice) - 6} textAnchor="middle"
                fontSize="7" fontWeight="700" fill="var(--color-accent)">{fmtPrice(maxPrice)}</text>
              <text x={pad.left + minIdx * step} y={pY(minPrice) + 12} textAnchor="middle"
                fontSize="7" fontWeight="700" fill="var(--color-danger)">{fmtPrice(minPrice)}</text>
            </>
          );
        })()}

        {/* Current price label */}
        <rect x={W - pad.right} y={pY(lastLine.price) - 7} width="48" height="14" rx="3"
          fill={trendColor} opacity="0.85" />
        <text x={W - pad.right + 24} y={pY(lastLine.price) + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="white">
          {fmtPrice(lastLine.price)}
        </text>
      </svg>

      {/* Legend */}
      <div className="flex items-center gap-4 mt-2 text-[9px] text-[var(--color-text-faint)]">
        <div className="flex items-center gap-1">
          <div className="w-4 h-[3px] bg-[var(--color-accent)] rounded" />
          <span>Yang (thick = bullish)</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-4 h-[1.5px] bg-[var(--color-danger)] rounded" />
          <span>Yin (thin = bearish)</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[var(--color-accent)] font-bold">S</span>
          <span>Shoulder</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[var(--color-danger)] font-bold">W</span>
          <span>Waist</span>
        </div>
      </div>

      {/* Extended Stats */}
      <div className="grid grid-cols-3 gap-2 mt-3">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Price Range</p>
          <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{fmtPrice(minPrice)} — {fmtPrice(maxPrice)}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Change</p>
          <p className={`text-xs font-bold tabular-nums ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
            {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%
          </p>
        </div>
        <div className="rounded-lg p-2 text-center border" style={{
          backgroundColor: `color-mix(in srgb, ${trendColor} 8%, transparent)`,
          borderColor: `color-mix(in srgb, ${trendColor} 15%, transparent)`,
        }}>
          <p className="text-[8px] uppercase font-bold" style={{ color: trendColor }}>Trend</p>
          <p className="text-xs font-bold" style={{ color: trendColor }}>
            {lastDir ? 'Yang' : 'Yin'} x{streak}
          </p>
        </div>
      </div>

      {/* Reversal Pattern Summary */}
      {(shoulders > 0 || waists > 0) && (
        <div className="mt-2 flex gap-3 text-[9px]">
          {shoulders > waists && (
            <div className="flex items-center gap-1">
              <span className="material-symbols-outlined text-xs text-[var(--color-accent)]">arrow_upward</span>
              <span className="text-[var(--color-text-faint)]">Shoulders dominate — bullish reversal bias</span>
            </div>
          )}
          {waists > shoulders && (
            <div className="flex items-center gap-1">
              <span className="material-symbols-outlined text-xs text-[var(--color-danger)]">arrow_downward</span>
              <span className="text-[var(--color-text-faint)]">Waists dominate — bearish reversal bias</span>
            </div>
          )}
          {shoulders === waists && shoulders > 0 && (
            <div className="flex items-center gap-1">
              <span className="material-symbols-outlined text-xs text-[var(--color-warning)]">swap_vert</span>
              <span className="text-[var(--color-text-faint)]">Balanced reversals — indecisive market</span>
            </div>
          )}
        </div>
      )}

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
                <span className="material-symbols-outlined text-xs text-[var(--color-primary)]">ssid_chart</span>
                <span className="text-[9px] text-[var(--color-primary)] uppercase font-bold">Kagi Pattern Analysis</span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">{analysis}</p>
            </div>
          )}
        </div>
      )}
    </CardShell>
  );
}
