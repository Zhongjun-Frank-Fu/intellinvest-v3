import { useState, useEffect } from 'react';

import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;
async function fetchMoversApi(type: string): Promise<Mover[] | null> {
  try {
    const res = await fetch(`${API()}/movers?type=${type}`);
    if (!res.ok) return null;
    const json = await res.json();
    const raw = json.data?.movers ?? null;
    if (!raw) return null;
    // Normalize camelCase API response to snake_case component format
    return raw.map((m: any) => ({
      symbol: m.symbol,
      name: m.name,
      price: m.price,
      change_pct: m.change_pct ?? m.changePct ?? '0',
      volume: m.volume,
      mover_type: m.mover_type ?? m.moverType ?? type,
    }));
  } catch { return null; }
}

interface Mover {
  symbol: string;
  name: string;
  price: string;
  change_pct: string;
  volume?: number;
  mover_type: 'gainer' | 'loser';
}

interface Props {
  /** @deprecated No longer used — API data only */
  demo?: boolean;
}

function formatVolume(v?: number): string {
  if (!v) return '—';
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return String(v);
}

export default function MarketMovers(_props: Props) {
  const [tab, setTab] = useState<'gainer' | 'loser'>('gainer');
  const [gainers, setGainers] = useState<Mover[]>([]);
  const [losers, setLosers] = useState<Mover[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchMovers = async () => {
    const [g, l] = await Promise.all([fetchMoversApi('gainer'), fetchMoversApi('loser')]);
    if (g) setGainers(g as Mover[]);
    if (l) setLosers(l as Mover[]);
  };

  useEffect(() => {
    fetchMovers().finally(() => setLoading(false));

    // Refresh every 5 minutes
    const interval = setInterval(fetchMovers, 300_000);
    return () => clearInterval(interval);
  }, []);

  const active = tab === 'gainer' ? gainers : losers;
  const isGainer = tab === 'gainer';
  const accentColor = isGainer ? 'var(--color-accent)' : 'var(--color-danger)';

  // Find max change for relative bar widths
  const maxPct = Math.max(...active.map((m) => Math.abs(parseFloat(m.change_pct))), 1);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-end">
        <div className="flex rounded-lg border border-[var(--color-border)] overflow-hidden">
          <button
            onClick={() => setTab('gainer')}
            className={`text-[10px] font-bold px-4 py-1.5 transition-all duration-200 ${
              tab === 'gainer'
                ? 'bg-[var(--color-accent)] text-white shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)]'
            }`}
          >
            Gainers
          </button>
          <button
            onClick={() => setTab('loser')}
            className={`text-[10px] font-bold px-4 py-1.5 transition-all duration-200 ${
              tab === 'loser'
                ? 'bg-[var(--color-danger)] text-white shadow-[0_0_12px_rgba(239,68,68,0.3)]'
                : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)]'
            }`}
          >
            Losers
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8 text-[var(--color-text-muted)]">
          <span className="material-symbols-outlined text-sm animate-spin mr-2">progress_activity</span>
          Loading movers...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 stagger-fast" key={tab}>
          {active.map((m, i) => {
            const pct = Math.abs(parseFloat(m.change_pct));
            const barWidth = Math.round((pct / maxPct) * 100);
            const rank = i + 1;

            return (
              <a
                key={m.symbol}
                data-astro-reload
                href={`/market/stock?symbol=${m.symbol}`}
                className="group relative rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden card-lift fade-up no-underline block"
                style={{ animationDelay: `${i * 60}ms` }}
              >
                {/* Subtle gradient background based on rank */}
                <div
                  className="absolute inset-0 opacity-[0.04] transition-opacity duration-300 group-hover:opacity-[0.08]"
                  style={{ background: `linear-gradient(135deg, ${accentColor}, transparent 70%)` }}
                />

                {/* Rank badge */}
                <div
                  className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center text-[8px] font-bold"
                  style={{
                    color: accentColor,
                    background: `color-mix(in srgb, ${accentColor} 12%, transparent)`,
                  }}
                >
                  #{rank}
                </div>

                <div className="relative p-4 flex flex-col gap-2.5">
                  {/* Symbol + Change */}
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] flex items-center justify-center font-bold text-[10px] text-[var(--color-heading)] group-hover:border-[var(--color-border-hover)] transition-colors">
                      {m.symbol.slice(0, 4)}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-xs font-bold text-[var(--color-heading)] truncate">{m.name}</span>
                      <span className="text-[10px] text-[var(--color-text-muted)]">${m.price}</span>
                    </div>
                  </div>

                  {/* Change bar */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--color-surface-inset)] overflow-hidden">
                      <div
                        className="h-full rounded-full progress-bar"
                        style={{
                          width: `${barWidth}%`,
                          background: accentColor,
                        }}
                      />
                    </div>
                    <span className="text-xs font-bold flex items-center whitespace-nowrap" style={{ color: accentColor }}>
                      <span className="material-symbols-outlined text-sm">{isGainer ? 'arrow_drop_up' : 'arrow_drop_down'}</span>
                      {isGainer ? '+' : ''}{m.change_pct}%
                    </span>
                  </div>

                  {/* Volume */}
                  <div className="flex items-center justify-between text-[9px] text-[var(--color-text-muted)]">
                    <span>Vol: {formatVolume(m.volume)}</span>
                    <span className="opacity-0 group-hover:opacity-100 text-[var(--color-primary)] font-bold transition-opacity duration-200">
                      View Details →
                    </span>
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
