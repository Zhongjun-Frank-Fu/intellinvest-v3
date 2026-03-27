import { useState } from 'react';

interface MarketTickerProps {
  demo?: boolean;
}

interface IndexData {
  name: string;
  value: number;
  change: string;
  positive: boolean;
}

const indices: IndexData[] = [
  { name: 'S&P 500', value: 5234.18, change: '+0.8%', positive: true },
  { name: 'NASDAQ', value: 16742.39, change: '+1.2%', positive: true },
  { name: 'DJI', value: 39512.84, change: '+0.3%', positive: true },
  { name: 'VIX', value: 14.2, change: '-3.1%', positive: true },
  { name: '10Y', value: 4.35, change: '+0.02', positive: false },
];

type Freshness = 'live' | 'delayed' | 'stale';

function getFreshness(demo: boolean): Freshness {
  if (demo) return 'live';
  return 'delayed';
}

function formatValue(value: number): string {
  return value >= 100
    ? value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : value.toFixed(2);
}

const freshnessConfig: Record<Freshness, { label: string; color: string }> = {
  live: { label: 'Live', color: 'var(--color-accent)' },
  delayed: { label: 'Delayed', color: 'var(--color-warning)' },
  stale: { label: 'Stale', color: 'var(--color-danger)' },
};

export default function MarketTicker({ demo = false }: MarketTickerProps) {
  const [freshness] = useState<Freshness>(() => getFreshness(demo));
  const badge = freshnessConfig[freshness];

  return (
    <div
      className="flex gap-3 overflow-x-auto py-2 px-4"
      style={{ scrollbarWidth: 'none' }}
      role="region"
      aria-label="Market indices"
      aria-live="polite"
    >
      {indices.map((idx) => (
        <div
          key={idx.name}
          className="flex items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] px-3 py-1.5 shrink-0"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
            {idx.name}
          </span>
          <span className="text-sm font-bold text-white">
            {formatValue(idx.value)}
          </span>
          <span
            className="text-xs font-medium"
            style={{
              color: idx.positive ? 'var(--color-accent)' : 'var(--color-danger)',
            }}
          >
            {idx.change}
          </span>
        </div>
      ))}

      <div
        className="flex items-center rounded-full px-2 py-0.5 shrink-0"
        style={{ backgroundColor: `color-mix(in srgb, ${badge.color} 15%, transparent)` }}
      >
        <span
          className="mr-1 inline-block h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: badge.color }}
        />
        <span className="text-[9px] font-medium" style={{ color: badge.color }}>
          {badge.label}
        </span>
      </div>
    </div>
  );
}
