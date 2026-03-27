interface RenkoBrick {
  price: number;
  direction: string;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function RenkoChart({ data, title, subtitle }: Props) {
  const bricks = (data.bricks ?? []) as RenkoBrick[];
  const brickSize = (data.brick_size as number) ?? 1;
  const ticker = data.ticker as string | undefined;

  if (bricks.length === 0) return null;

  const viewWidth = 400;
  const viewHeight = 200;
  const padding = { top: 10, right: 10, bottom: 20, left: 10 };
  const chartW = viewWidth - padding.left - padding.right;
  const chartH = viewHeight - padding.top - padding.bottom;

  const prices = bricks.map(b => b.price);
  const minPrice = Math.min(...prices) - brickSize;
  const maxPrice = Math.max(...prices) + brickSize;
  const priceRange = maxPrice - minPrice || 1;

  const brickW = Math.max(8, (chartW / bricks.length) * 0.8);
  const gap = chartW / bricks.length;

  const priceToY = (p: number) => padding.top + chartH - ((p - minPrice) / priceRange) * chartH;
  const brickH = (brickSize / priceRange) * chartH;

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
        {bricks.map((b, i) => {
          const x = padding.left + i * gap + (gap - brickW) / 2;
          const isUp = b.direction === 'up';
          const y = priceToY(b.price) - (isUp ? brickH : 0);

          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={brickW}
              height={Math.max(brickH, 2)}
              fill={isUp ? 'var(--color-accent)' : 'var(--color-danger)'}
              fillOpacity={0.7}
              stroke={isUp ? 'var(--color-accent)' : 'var(--color-danger)'}
              strokeWidth={0.5}
              rx={1}
            />
          );
        })}
      </svg>
    </div>
  );
}
