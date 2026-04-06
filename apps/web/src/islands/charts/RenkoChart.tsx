import { CardShell } from '../cards/CardShell.js';
import { CardAction } from '../cards/CardAction.js';
import { useCardActions } from '../cards/useCardActions.js';

interface RenkoBrick {
  price: number;
  direction: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const fmtPrice = (v: number) => v >= 1000 ? v.toFixed(0) : v >= 100 ? v.toFixed(1) : v.toFixed(2);

export function RenkoChart({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const bricks = (data.bricks ?? []) as RenkoBrick[];
  const brickSize = (data.brick_size as number) ?? 1;
  const ticker = data.ticker as string | undefined;
  const summary = data.summary as string | undefined;
  const analysis = data.analysis as string | undefined;
  const signal = data.signal as string | undefined;
  const signalType = data.signal_type as 'bullish' | 'bearish' | 'neutral' | undefined;

  if (bricks.length === 0) return null;

  // Stats
  const upBricks = bricks.filter(b => b.direction === 'up').length;
  const downBricks = bricks.length - upBricks;
  const lastBrick = bricks[bricks.length - 1]!;
  const firstBrick = bricks[0]!;
  const lastDir = lastBrick.direction === 'up';
  const trendColor = lastDir ? 'var(--color-accent)' : 'var(--color-danger)';

  // Current streak
  let streak = 1;
  for (let i = bricks.length - 2; i >= 0; i--) {
    if (bricks[i]!.direction === lastBrick.direction) streak++;
    else break;
  }

  // Longest streak
  let maxStreak = 1, curStreak = 1;
  for (let i = 1; i < bricks.length; i++) {
    if (bricks[i]!.direction === bricks[i - 1]!.direction) { curStreak++; maxStreak = Math.max(maxStreak, curStreak); }
    else curStreak = 1;
  }

  // Reversal count
  let reversals = 0;
  for (let i = 1; i < bricks.length; i++) {
    if (bricks[i]!.direction !== bricks[i - 1]!.direction) reversals++;
  }
  const changePct = ((lastBrick.price - firstBrick.price) / firstBrick.price * 100);
  const trendBias = upBricks > downBricks ? 'Bullish bias' : upBricks < downBricks ? 'Bearish bias' : 'Neutral';

  const prices = bricks.map(b => b.price);
  const minPrice = Math.min(...prices) - brickSize;
  const maxPrice = Math.max(...prices) + brickSize;
  const priceRange = maxPrice - minPrice || 1;

  const W = 480, H = 200;
  const pad = { top: 12, right: 52, bottom: 24, left: 8 };
  const chartW = W - pad.left - pad.right;
  const chartH = H - pad.top - pad.bottom;
  const brickW = Math.max(6, (chartW / bricks.length) * 0.75);
  const gap = chartW / bricks.length;
  const brickH = (brickSize / priceRange) * chartH;

  const pY = (p: number) => pad.top + chartH - ((p - minPrice) / priceRange) * chartH;
  const yTicks = Array.from({ length: 5 }, (_, i) => minPrice + (priceRange * i) / 4);

  const headerRight = ticker ? (
    <span className="text-xs font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-2 py-0.5 rounded">{ticker}</span>
  ) : undefined;

  return (
    <CardShell icon="view_comfy_alt" title={title} subtitle={subtitle} accentColor="primary" headerRight={headerRight} actions={
      <>
        <CardAction icon="candlestick_chart" label="Switch to candlestick" onClick={() => sendMessage(`Show candlestick chart for ${ticker ?? 'this stock'}`)} />
        <CardAction icon="analytics" label="Trend analysis" onClick={() => sendMessage(`Analyze the Renko trend for ${ticker ?? 'this stock'}`)} />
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
          <span className="text-[10px] font-bold" style={{ color: trendColor }}>{lastDir ? 'Bullish' : 'Bearish'}</span>
          <span className="text-[9px] text-[var(--color-text-faint)]">×{streak}</span>
        </div>
        <div className="flex gap-2 ml-auto text-[10px]">
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm bg-[var(--color-accent)]" />
            <span className="font-bold text-[var(--color-accent)]">{upBricks}</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm bg-[var(--color-danger)]" />
            <span className="font-bold text-[var(--color-danger)]">{downBricks}</span>
          </div>
        </div>
      </div>

      {/* Brick Distribution Bar */}
      <div className="flex h-2 rounded-full overflow-hidden mb-3">
        <div className="h-full bg-[var(--color-accent)]" style={{ width: `${(upBricks / bricks.length) * 100}%`, opacity: 0.7 }} />
        <div className="h-full bg-[var(--color-danger)]" style={{ width: `${(downBricks / bricks.length) * 100}%`, opacity: 0.7 }} />
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-4 gap-2 mb-3">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Bricks</p>
          <p className="text-xs font-bold text-[var(--color-heading)]">{bricks.length}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Size</p>
          <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{fmtPrice(brickSize)}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Streak</p>
          <p className="text-xs font-bold tabular-nums" style={{ color: trendColor }}>{streak}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Max Run</p>
          <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{maxStreak}</p>
        </div>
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

        {/* Bricks with streak-based opacity */}
        {bricks.map((b, i) => {
          const x = pad.left + i * gap + (gap - brickW) / 2;
          const isUp = b.direction === 'up';
          const y = pY(b.price) - (isUp ? brickH : 0);
          const color = isUp ? 'var(--color-accent)' : 'var(--color-danger)';

          // Streak opacity: consecutive same-dir bricks get darker
          let localStreak = 1;
          for (let j = i - 1; j >= 0; j--) {
            if (bricks[j]!.direction === b.direction) localStreak++;
            else break;
          }
          const opacity = Math.min(0.35 + localStreak * 0.1, 0.85);

          return (
            <rect key={i} x={x} y={y} width={brickW} height={Math.max(brickH, 2)}
              fill={color} fillOpacity={opacity} stroke={color} strokeWidth={0.5} rx="1" />
          );
        })}

        {/* Current price label */}
        <rect x={W - pad.right} y={pY(lastBrick.price) - 7} width="48" height="14" rx="3"
          fill={trendColor} opacity="0.85" />
        <text x={W - pad.right + 24} y={pY(lastBrick.price) + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="white">
          {fmtPrice(lastBrick.price)}
        </text>
      </svg>

      {/* Extended Stats */}
      <div className="grid grid-cols-3 gap-2 mt-3">
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Reversals</p>
          <p className="text-xs font-bold text-[var(--color-warning)] tabular-nums">{reversals}</p>
        </div>
        <div className="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center border border-[var(--color-border)]/30">
          <p className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold">Change</p>
          <p className={`text-xs font-bold tabular-nums ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
            {changePct >= 0 ? '+' : ''}{changePct.toFixed(1)}%
          </p>
        </div>
        <div className="rounded-lg p-2 text-center border" style={{
          backgroundColor: `color-mix(in srgb, ${trendColor} 8%, transparent)`,
          borderColor: `color-mix(in srgb, ${trendColor} 15%, transparent)`,
        }}>
          <p className="text-[8px] uppercase font-bold" style={{ color: trendColor }}>Bias</p>
          <p className="text-xs font-bold" style={{ color: trendColor }}>{trendBias}</p>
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
                <span className="material-symbols-outlined text-xs text-[var(--color-primary)]">view_comfy_alt</span>
                <span className="text-[9px] text-[var(--color-primary)] uppercase font-bold">Renko Trend Analysis</span>
              </div>
              <p className="text-[10px] text-[var(--color-text-muted)] leading-relaxed">{analysis}</p>
            </div>
          )}
        </div>
      )}
    </CardShell>
  );
}
