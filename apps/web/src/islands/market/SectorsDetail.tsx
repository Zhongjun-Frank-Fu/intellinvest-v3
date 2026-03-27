import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;

interface Sector { sector: string; changePct: string }

function normalize(s: any): Sector {
  return { sector: s.sector, changePct: s.changePct ?? s.change_pct ?? '0' };
}

function pctColor(pct: number) { return pct >= 2 ? 'var(--color-accent)' : pct >= 0.5 ? '#10b981cc' : pct > -0.5 ? 'var(--color-text-muted)' : pct > -2 ? '#ef4444cc' : 'var(--color-danger)'; }
function pctBg(pct: number) { const abs = Math.min(Math.abs(pct), 4); const i = Math.round((abs / 4) * 18 + 4); const b = pct >= 0 ? '16,185,129' : '239,68,68'; return `rgba(${b},${i / 100})`; }

type Sort = 'change' | 'name';

function Skeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: 9 }).map((_, i) => (
        <div key={i} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 flex items-center justify-between">
          <div className="flex items-center gap-3"><div className="w-10 h-10 skeleton rounded-lg" /><div className="space-y-1.5"><div className="h-3.5 w-24 skeleton rounded" /><div className="h-2.5 w-16 skeleton rounded" /></div></div>
          <div className="text-right space-y-1.5"><div className="h-5 w-16 skeleton rounded ml-auto" /><div className="h-1.5 w-24 skeleton rounded-full" /></div>
        </div>
      ))}
    </div>
  );
}

export default function SectorsDetail() {
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<Sort>('change');

  useEffect(() => {
    fetch(`${API()}/sectors`).then(r => r.ok ? r.json() : null)
      .then(res => {
        const data = res?.data?.sectors;
        setSectors((data ?? []).map(normalize));
      })
      .catch(() => setSectors([]))
      .finally(() => setLoading(false));
  }, []);

  const sorted = [...sectors].sort((a, b) => {
    if (sort === 'name') return a.sector.localeCompare(b.sector);
    return Math.abs(parseFloat(b.changePct)) - Math.abs(parseFloat(a.changePct));
  });

  return (
    <div className="flex flex-col gap-6 mt-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-[var(--color-heading)] flex items-center gap-2">
          <span className="material-symbols-outlined text-[var(--color-primary)]">grid_view</span>Sector Performance
        </h1>
        <select value={sort} onChange={e => setSort(e.target.value as Sort)}
          className="text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 py-2 focus:border-[var(--color-primary)] focus:outline-none">
          <option value="change">% Change</option>
          <option value="name">Name A-Z</option>
        </select>
      </div>

      {loading ? <Skeleton /> : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sorted.map((s) => {
            const pct = parseFloat(s.changePct);
            const isPos = pct >= 0;
            const color = pctColor(pct);
            return (
              <a key={s.sector} data-astro-reload href={`/market/sectors/detail?sector=${encodeURIComponent(s.sector)}`}
                className="group rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 flex items-center justify-between no-underline transition-all hover:border-[var(--color-border-hover)]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: pctBg(pct) }}>
                    <span className="material-symbols-outlined text-lg" style={{ color }}>{isPos ? 'trending_up' : 'trending_down'}</span>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[var(--color-heading)] group-hover:text-[var(--color-primary)] transition-colors">{s.sector}</p>
                    <p className="text-[10px] text-[var(--color-text-muted)]">View details</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-lg font-bold tabular-nums" style={{ color }}>{isPos ? '+' : ''}{pct.toFixed(2)}%</span>
                  <div className="w-24 h-1.5 rounded-full bg-[var(--color-surface-inset)] mt-1.5">
                    <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(Math.abs(pct) * 15, 100)}%`, background: color }} />
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      )}

      <a data-astro-reload href="/chat?intent=sector-analysis&from=market&source=system"
        className="flex items-center justify-center gap-2 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)]/5 hover:bg-[var(--color-primary)]/10 transition-colors p-4 no-underline btn-press">
        <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
        <span className="text-sm font-bold text-[var(--color-primary)]">Analyze Sectors with AI</span>
        <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">arrow_forward</span>
      </a>
    </div>
  );
}
