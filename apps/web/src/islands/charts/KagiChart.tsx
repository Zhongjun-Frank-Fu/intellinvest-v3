interface KagiLine {
  price: number;
  direction: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function KagiChart({ data, title, subtitle }: Props) {
  const lines = (data.lines ?? []) as KagiLine[];
  const reversals = (data.reversals ?? []) as Array<{ index: number; type: string }>;
  const ticker = data.ticker as string | undefined;

  if (lines.length === 0) return null;

  const prices = lines.map(l => l.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const priceRange = maxPrice - minPrice || 1;

  const viewWidth = 400;
  const viewHeight = 200;
  const padding = { top: 10, right: 10, bottom: 20, left: 10 };
  const chartW = viewWidth - padding.left - padding.right;
  const chartH = viewHeight - padding.top - padding.bottom;
  const step = chartW / (lines.length - 1 || 1);

  const priceToY = (p: number) => padding.top + chartH - ((p - minPrice) / priceRange) * chartH;

  // Build path segments
  const pathSegments: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const x = padding.left + i * step;
    const y = priceToY(lines[i].price);
    if (i === 0) {
      pathSegments.push(`M ${x} ${y}`);
    } else {
      const prevX = padding.left + (i - 1) * step;
      // Kagi: vertical then horizontal
      pathSegments.push(`L ${prevX} ${y}`);
      pathSegments.push(`L ${x} ${y}`);
    }
  }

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
        {/* Draw segments with different thickness for yang/yin */}
        {lines.map((l, i) => {
          if (i === 0) return null;
          const prevX = padding.left + (i - 1) * step;
          const currX = padding.left + i * step;
          const prevY = priceToY(lines[i - 1].price);
          const currY = priceToY(l.price);
          const isYang = l.direction === 'yang';
          const color = isYang ? 'var(--color-accent)' : 'var(--color-danger)';
          const strokeW = isYang ? 3 : 1.5;

          return (
            <g key={i}>
              {/* Vertical segment */}
              <line x1={prevX} y1={prevY} x2={prevX} y2={currY} stroke={color} strokeWidth={strokeW} />
              {/* Horizontal segment */}
              <line x1={prevX} y1={currY} x2={currX} y2={currY} stroke={color} strokeWidth={strokeW} />
            </g>
          );
        })}

        {/* Reversal markers */}
        {reversals.map((r, i) => {
          if (r.index >= lines.length) return null;
          const x = padding.left + r.index * step;
          const y = priceToY(lines[r.index].price);
          return (
            <text key={i} x={x} y={y - 8} textAnchor="middle" fontSize={10} fill="var(--color-primary)" fontWeight="bold">
              {r.type === 'shoulder' ? 'S' : 'W'}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
