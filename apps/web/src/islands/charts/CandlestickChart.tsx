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

export function CandlestickChart({ data, title, subtitle }: Props) {
  const candles = (data.candles ?? []) as Candle[];
  const patterns = (data.patterns ?? []) as string[];
  const ticker = data.ticker as string | undefined;

  if (candles.length === 0) return null;

  const allPrices = candles.flatMap(c => [c.high, c.low]);
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice || 1;

  const viewWidth = 400;
  const viewHeight = 200;
  const padding = { top: 10, right: 10, bottom: 30, left: 10 };
  const chartW = viewWidth - padding.left - padding.right;
  const chartH = viewHeight - padding.top - padding.bottom;
  const candleWidth = Math.max(4, (chartW / candles.length) * 0.6);
  const gap = chartW / candles.length;

  const priceToY = (p: number) => padding.top + chartH - ((p - minPrice) / priceRange) * chartH;

  return (
    <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--color-heading)]">{title}</h3>
          {subtitle && <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{subtitle}</p>}
        </div>
        {ticker && <span className="text-xs font-bold text-[var(--color-primary)]">{ticker}</span>}
      </div>

      <svg viewBox={`0 0 ${viewWidth} ${viewHeight}`} className="w-full" style={{ maxHeight: '240px' }}>
        {/* Candles */}
        {candles.map((c, i) => {
          const x = padding.left + i * gap + gap / 2;
          const isUp = c.close >= c.open;
          const color = isUp ? 'var(--color-accent)' : 'var(--color-danger)';
          const bodyTop = priceToY(Math.max(c.open, c.close));
          const bodyBottom = priceToY(Math.min(c.open, c.close));
          const bodyH = Math.max(1, bodyBottom - bodyTop);

          return (
            <g key={i}>
              {/* Wick */}
              <line x1={x} y1={priceToY(c.high)} x2={x} y2={priceToY(c.low)} stroke={color} strokeWidth={1} />
              {/* Body */}
              <rect
                x={x - candleWidth / 2}
                y={bodyTop}
                width={candleWidth}
                height={bodyH}
                fill={isUp ? color : color}
                fillOpacity={isUp ? 0.3 : 0.7}
                stroke={color}
                strokeWidth={0.5}
              />
            </g>
          );
        })}

        {/* Volume bars */}
        {candles.some(c => c.volume != null) && (() => {
          const maxVol = Math.max(...candles.map(c => c.volume ?? 0));
          const volH = 25;
          return candles.map((c, i) => {
            if (c.volume == null) return null;
            const x = padding.left + i * gap + gap / 2;
            const h = (c.volume / (maxVol || 1)) * volH;
            const isUp = c.close >= c.open;
            return (
              <rect
                key={`vol-${i}`}
                x={x - candleWidth / 2}
                y={viewHeight - padding.bottom + 5}
                width={candleWidth}
                height={h}
                fill={isUp ? 'var(--color-accent)' : 'var(--color-danger)'}
                fillOpacity={0.3}
              />
            );
          });
        })()}

        {/* Date labels */}
        {candles.map((c, i) => {
          if (!c.date || (candles.length > 6 && i % 2 !== 0)) return null;
          const x = padding.left + i * gap + gap / 2;
          return (
            <text key={`lbl-${i}`} x={x} y={viewHeight - 2} textAnchor="middle" fontSize={8} fill="var(--color-text-faint)">
              {c.date}
            </text>
          );
        })}
      </svg>

      {patterns.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {patterns.map((p, i) => (
            <span key={i} className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-primary)]/15 text-[var(--color-primary)]">{p}</span>
          ))}
        </div>
      )}
    </div>
  );
}
