interface HACandle {
  date?: string;
  ha_open: number;
  ha_high: number;
  ha_low: number;
  ha_close: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function HeikinAshiChart({ data, title, subtitle }: Props) {
  const candles = (data.candles ?? []) as HACandle[];
  const ticker = data.ticker as string | undefined;

  if (candles.length === 0) return null;

  const allPrices = candles.flatMap(c => [c.ha_high, c.ha_low]);
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice || 1;

  const viewWidth = 400;
  const viewHeight = 200;
  const padding = { top: 10, right: 10, bottom: 20, left: 10 };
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
        {candles.map((c, i) => {
          const x = padding.left + i * gap + gap / 2;
          const isUp = c.ha_close >= c.ha_open;
          const color = isUp ? 'var(--color-accent)' : 'var(--color-danger)';
          const bodyTop = priceToY(Math.max(c.ha_open, c.ha_close));
          const bodyBottom = priceToY(Math.min(c.ha_open, c.ha_close));
          const bodyH = Math.max(1, bodyBottom - bodyTop);

          return (
            <g key={i}>
              <line x1={x} y1={priceToY(c.ha_high)} x2={x} y2={priceToY(c.ha_low)} stroke={color} strokeWidth={1} />
              <rect
                x={x - candleWidth / 2}
                y={bodyTop}
                width={candleWidth}
                height={bodyH}
                fill={color}
                fillOpacity={isUp ? 0.4 : 0.7}
                stroke={color}
                strokeWidth={0.5}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
