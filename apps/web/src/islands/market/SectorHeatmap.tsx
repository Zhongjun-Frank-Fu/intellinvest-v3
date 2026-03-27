import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;
async function fetchSectorsApi(): Promise<SectorData[] | null> {
  try {
    const res = await fetch(`${API()}/sectors`);
    if (!res.ok) return null;
    const json = await res.json();
    const raw = json.data?.sectors ?? null;
    if (!raw) return null;
    return raw.map((s: any) => ({
      sector: s.sector,
      change_pct: s.change_pct ?? s.changePct ?? '0',
    }));
  } catch { return null; }
}

interface SectorData {
  sector: string;
  change_pct: string;
}

interface Props {
  /** @deprecated No longer used — API data only */
  demo?: boolean;
}

function pctToColor(pct: number): string {
  if (pct >= 2) return 'var(--color-accent)';
  if (pct >= 0.5) return '#10b981cc';
  if (pct > -0.5) return 'var(--color-text-muted)';
  if (pct > -2) return '#ef4444cc';
  return 'var(--color-danger)';
}

function pctToBg(pct: number): string {
  const abs = Math.min(Math.abs(pct), 4);
  const intensity = Math.round((abs / 4) * 18 + 4);
  const base = pct >= 0 ? '16,185,129' : '239,68,68';
  return `rgba(${base},${intensity / 100})`;
}

// Short display names for narrow tiles
const SHORT_NAMES: Record<string, string> = {
  'Consumer Discretionary': 'Cons. Disc.',
  'Communication Services': 'Comm. Svcs',
  'Consumer Staples': 'Cons. Stpl.',
  'Real Estate': 'Real Est.',
};

export default function SectorHeatmap(_props: Props) {
  const [sectors, setSectors] = useState<SectorData[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSectors = async () => {
    const data = await fetchSectorsApi();
    if (data && data.length > 0) setSectors(data);
    else setSectors([]);
  };

  useEffect(() => {
    fetchSectors().finally(() => setLoading(false));

    // Refresh every 5 minutes
    const interval = setInterval(fetchSectors, 300_000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8 text-[var(--color-text-muted)]">
        <span className="material-symbols-outlined text-sm animate-spin mr-2">progress_activity</span>
        Loading sectors...
      </div>
    );
  }

  // Sort by absolute change — biggest movers first
  const sorted = [...sectors].sort((a, b) => Math.abs(parseFloat(b.change_pct)) - Math.abs(parseFloat(a.change_pct)));

  // Split into large (top 4) and small (rest) for varied layout
  const large = sorted.slice(0, 4);
  const small = sorted.slice(4);

  return (
    <div className="flex flex-col gap-3">

      {/* Large tiles — top 4 movers */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 stagger-fast">
        {large.map((s, i) => {
          const pct = parseFloat(s.change_pct);
          const isPos = pct >= 0;
          const color = pctToColor(pct);
          const bg = pctToBg(pct);
          const displayName = SHORT_NAMES[s.sector] ?? s.sector;

          return (
            <div
              key={s.sector}
              className="group relative rounded-xl p-4 flex flex-col justify-between overflow-hidden transition-all duration-300 hover:scale-[1.03] fade-up cursor-pointer no-underline"
              onClick={() => window.location.href = `/market/sectors/detail?sector=${encodeURIComponent(s.sector)}`}
              style={{
                background: bg,
                border: `1px solid ${bg}`,
                minHeight: '88px',
                animationDelay: `${i * 50}ms`,
              }}
            >
              {/* Subtle gradient overlay on hover */}
              <div
                className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                style={{ background: `linear-gradient(135deg, transparent 50%, ${pctToBg(pct * 1.5)})` }}
              />

              <span className="relative text-xs font-medium text-[var(--color-heading)] leading-tight">{displayName}</span>
              <div className="relative flex items-center gap-1 mt-2">
                <span className="material-symbols-outlined text-base" style={{ color }}>
                  {isPos ? 'trending_up' : 'trending_down'}
                </span>
                <span className="text-lg font-bold" style={{ color }}>
                  {isPos ? '+' : ''}{pct.toFixed(2)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Small tiles — remaining sectors */}
      {small.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-7 gap-1.5 stagger-fast">
          {small.map((s, i) => {
            const pct = parseFloat(s.change_pct);
            const isPos = pct >= 0;
            const color = pctToColor(pct);
            const bg = pctToBg(pct);
            const displayName = SHORT_NAMES[s.sector] ?? s.sector;

            return (
              <div
                key={s.sector}
                className="rounded-lg px-2.5 py-2 flex flex-col items-center justify-center text-center transition-all duration-200 hover:scale-[1.04] fade-up cursor-pointer"
                onClick={() => window.location.href = `/market/sectors/detail?sector=${encodeURIComponent(s.sector)}`}
                style={{ background: bg, border: `1px solid ${bg}`, animationDelay: `${(i + 4) * 40}ms` }}
              >
                <span className="text-[9px] font-medium text-[var(--color-text-muted)] mb-0.5 line-clamp-1 leading-tight">{displayName}</span>
                <span className="text-[11px] font-bold flex items-center gap-0.5" style={{ color }}>
                  <span className="material-symbols-outlined" style={{ fontSize: '12px' }}>
                    {isPos ? 'arrow_drop_up' : 'arrow_drop_down'}
                  </span>
                  {isPos ? '+' : ''}{pct.toFixed(2)}%
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
