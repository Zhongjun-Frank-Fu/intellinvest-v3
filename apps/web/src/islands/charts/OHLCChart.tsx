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

export function OHLCChart({ data, title, subtitle }: Props) {
  const candles = (data.candles ?? []) as Candle[];
  const ticker = data.ticker as string | undefined;

  if (candles.length === 0) return null;

  const allPrices = candles.flatMap(c => [c.high, c.low]);
  const minPrice = Math.min(...allPrices);
  const maxPrice = Math.max(...allPrices);
  const priceRange = maxPrice - minPrice || 1;

  const viewWidth = 400;
  const viewHeight = 200;
  const padding = { top: 10, right: 10, bottom: 20, left: 10 };
  const chartW = viewWidth - padding.left - padding.right;
  const chartH = viewHeight - padding.top - padding.bottom;
  const gap = chartW / candles.length;
  const tickW = Math.max(3, gap * 0.3);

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
          const isUp = c.close >= c.open;
          const color = isUp ? 'var(--color-accent)' : 'var(--color-danger)';

          return (
            <g key={i}>
              {/* Vertical line: high to low */}
              <line x1={x} y1={priceToY(c.high)} x2={x} y2={priceToY(c.low)} stroke={color} strokeWidth={1.5} />
              {/* Open tick (left) */}
              <line x1={x - tickW} y1={priceToY(c.open)} x2={x} y2={priceToY(c.open)} stroke={color} strokeWidth={1.5} />
              {/* Close tick (right) */}
              <line x1={x} y1={priceToY(c.close)} x2={x + tickW} y2={priceToY(c.close)} stroke={color} strokeWidth={1.5} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
