import { useState } from 'react';

interface Strategy {
  id: string;
  name: string;
  author: string;
  avatar: string;
  returnYtd: string;
  risk: 'low' | 'moderate' | 'high';
  rating: number;
  reviews: number;
  followers: number;
  tags: string[];
  description: string;
}

const strategies: Strategy[] = [
  { id: 's1', name: 'Growth Alpha', author: 'InvestorPro', avatar: 'IP', returnYtd: '+18.2%', risk: 'high', rating: 4.5, reviews: 23, followers: 1240, tags: ['tech', 'growth'], description: 'Concentrated tech position targeting growth momentum.' },
  { id: 's2', name: 'Dividend King', author: 'YieldHunter', avatar: 'YH', returnYtd: '+7.8%', risk: 'low', rating: 4.8, reviews: 67, followers: 3200, tags: ['dividend', 'income'], description: 'High-yield dividend stocks and REITs for consistent income.' },
  { id: 's3', name: 'Balanced Core', author: 'SteadyEddie', avatar: 'SE', returnYtd: '+12.1%', risk: 'moderate', rating: 4.2, reviews: 45, followers: 890, tags: ['balanced', 'etf'], description: 'Core ETF portfolio with quarterly rebalancing.' },
];

const filters = ['All', 'Growth', 'Income', 'Balanced'] as const;

const riskColors: Record<string, string> = {
  low: 'var(--color-accent)',
  moderate: 'var(--color-warning)',
  high: 'var(--color-danger)',
};

interface StrategyGalleryProps {
  demo?: boolean;
}

export default function StrategyGallery({ demo = false }: StrategyGalleryProps) {
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<string>('All');

  const filtered = strategies.filter((s) => {
    const matchSearch = s.name.toLowerCase().includes(search.toLowerCase()) || s.author.toLowerCase().includes(search.toLowerCase());
    const matchFilter = activeFilter === 'All' || s.tags.some((t) => t.toLowerCase().includes(activeFilter.toLowerCase()));
    return matchSearch && matchFilter;
  });

  function renderStars(rating: number) {
    return Array.from({ length: 5 }, (_, i) => (
      <span key={i} className="material-symbols-outlined" style={{ fontSize: '14px', color: i < Math.round(rating) ? 'var(--color-warning)' : 'var(--color-text-muted)' }}>
        star
      </span>
    ));
  }

  return (
    <div className="space-y-4">
      <div className="relative">
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" style={{ fontSize: '18px' }}>search</span>
        <input
          type="text"
          placeholder="Search strategies..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] py-2 pl-10 pr-3 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-primary)] focus:outline-none"
        />
      </div>

      <div className="flex gap-2">
        {filters.map((f) => (
          <button
            key={f}
            onClick={() => setActiveFilter(f)}
            className="rounded-full px-3 py-1 text-xs font-medium transition-colors"
            style={{
              backgroundColor: activeFilter === f ? 'var(--color-primary)' : 'var(--color-surface-alt)',
              color: activeFilter === f ? '#fff' : 'var(--color-text-muted)',
            }}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.map((s) => (
          <div key={s.id} className="cursor-pointer rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 transition-colors hover:border-[var(--color-border-hover)]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)]/15 text-xs font-bold text-[var(--color-primary)]">
                {s.avatar}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-sm font-semibold text-[var(--color-heading)]">{s.name}</h3>
                  <span className="shrink-0 text-sm font-semibold" style={{ color: s.returnYtd.startsWith('+') ? 'var(--color-accent)' : 'var(--color-danger)' }}>{s.returnYtd}</span>
                </div>
                <p className="text-xs text-[var(--color-text-muted)]">by {s.author}</p>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">{s.description}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-medium text-white" style={{ backgroundColor: riskColors[s.risk] }}>{s.risk}</span>
                  <span className="flex items-center gap-0.5">{renderStars(s.rating)}</span>
                  <span className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
                    <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>group</span>
                    {s.followers.toLocaleString()}
                  </span>
                  {s.tags.map((t) => (
                    <span key={t} className="rounded bg-[var(--color-surface-alt)] px-1.5 py-0.5 text-[10px] text-[var(--color-text-muted)]">{t}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <p className="py-8 text-center text-sm text-[var(--color-text-muted)]">No strategies found.</p>
        )}
      </div>
    </div>
  );
}
