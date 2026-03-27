import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;

interface Mover { symbol: string; name: string; price: string; changePct: string; volume: number; moverType: string }

function normalize(m: any): Mover {
  return { symbol: m.symbol, name: m.name, price: m.price, changePct: m.changePct ?? m.change_pct ?? '0', volume: m.volume ?? 0, moverType: m.moverType ?? m.mover_type ?? 'gainer' };
}

function fmtVol(v: number) { return v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : String(v); }

type Tab = 'gainer' | 'loser';
type Sort = 'change' | 'volume' | 'price';

function Skeleton() {
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
      <div className="px-5 py-3 border-b border-[var(--color-border)] flex gap-4">
        {[40, 120, 80, 80, 80].map((w, i) => <div key={i} className="h-3 skeleton rounded" style={{ width: w }} />)}
      </div>
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="px-5 py-4 border-b border-[var(--color-border)] flex items-center gap-4">
          <div className="w-5 h-3 skeleton rounded" />
          <div className="w-9 h-9 skeleton rounded-lg" />
          <div className="flex-1 space-y-1.5"><div className="h-3 w-24 skeleton rounded" /><div className="h-2.5 w-16 skeleton rounded" /></div>
          <div className="h-3 w-16 skeleton rounded ml-auto" />
          <div className="h-3 w-14 skeleton rounded" />
          <div className="h-3 w-14 skeleton rounded" />
        </div>
      ))}
    </div>
  );
}

export default function MoversDetail() {
  const [tab, setTab] = useState<Tab>('gainer');
  const [sort, setSort] = useState<Sort>('change');
  const [gainers, setGainers] = useState<Mover[]>([]);
  const [losers, setLosers] = useState<Mover[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch(`${API()}/movers?type=gainer`).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`${API()}/movers?type=loser`).then(r => r.ok ? r.json() : null).catch(() => null),
    ]).then(([g, l]) => {
      const gData = g?.data?.movers?.map(normalize) ?? [];
      const lData = l?.data?.movers?.map(normalize) ?? [];
      setGainers(gData);
      setLosers(lData);
    }).finally(() => setLoading(false));
  }, []);

  const data = tab === 'gainer' ? gainers : losers;
  const sorted = [...data].sort((a, b) => {
    if (sort === 'change') return Math.abs(parseFloat(b.changePct)) - Math.abs(parseFloat(a.changePct));
    if (sort === 'volume') return b.volume - a.volume;
    return parseFloat(b.price) - parseFloat(a.price);
  });
  const isGainer = tab === 'gainer';
  const accent = isGainer ? 'var(--color-accent)' : 'var(--color-danger)';

  return (
    <div className="flex flex-col gap-6 mt-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold text-[var(--color-heading)] flex items-center gap-2">
          <span className="material-symbols-outlined text-[var(--color-primary)]">swap_vert</span>Market Movers
        </h1>
        <div className="flex items-center gap-3">
          <div className="flex rounded-lg border border-[var(--color-border)] overflow-hidden">
            {(['gainer', 'loser'] as Tab[]).map(t => (
              <button key={t} onClick={() => setTab(t)}
                className={`text-xs font-bold px-4 py-2 transition-all ${tab === t ? (t === 'gainer' ? 'bg-[var(--color-accent)] text-white' : 'bg-[var(--color-danger)] text-white') : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)]'}`}>
                {t === 'gainer' ? 'Gainers' : 'Losers'}
              </button>
            ))}
          </div>
          <select value={sort} onChange={e => setSort(e.target.value as Sort)}
            className="text-xs rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] px-3 py-2 focus:border-[var(--color-primary)] focus:outline-none">
            <option value="change">% Change</option>
            <option value="volume">Volume</option>
            <option value="price">Price</option>
          </select>
        </div>
      </div>

      {loading ? <Skeleton /> : (
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden">
          <div className="grid grid-cols-[40px_1fr_100px_100px_100px] gap-2 px-5 py-3 border-b border-[var(--color-border)] text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)]">
            <span>#</span><span>Symbol</span><span className="text-right">Price</span><span className="text-right">Change</span><span className="text-right">Volume</span>
          </div>
          <div className="divide-y divide-[var(--color-border)]">
            {sorted.map((m, i) => {
              const pct = parseFloat(m.changePct);
              return (
                <a key={m.symbol} data-astro-reload href={`/market/stock?symbol=${m.symbol}`}
                  className="grid grid-cols-[40px_1fr_100px_100px_100px] gap-2 px-5 py-3.5 items-center no-underline transition-colors hover:bg-[var(--color-surface-inset)]">
                  <span className="text-xs text-[var(--color-text-muted)] font-bold">{i + 1}</span>
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] flex items-center justify-center font-bold text-[9px] text-[var(--color-heading)]">{m.symbol.slice(0, 4)}</div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--color-heading)] truncate">{m.name}</p>
                      <p className="text-[10px] text-[var(--color-text-muted)]">{m.symbol}</p>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[var(--color-heading)] text-right tabular-nums">${m.price}</span>
                  <span className="text-xs font-bold text-right tabular-nums" style={{ color: accent }}>{isGainer ? '+' : ''}{pct.toFixed(2)}%</span>
                  <span className="text-xs text-[var(--color-text-muted)] text-right tabular-nums">{fmtVol(m.volume)}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      <a data-astro-reload href="/chat?intent=analyze-movers&from=market&source=system"
        className="flex items-center justify-center gap-2 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)]/5 hover:bg-[var(--color-primary)]/10 transition-colors p-4 no-underline btn-press">
        <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
        <span className="text-sm font-bold text-[var(--color-primary)]">Analyze Market Movers with AI</span>
        <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">arrow_forward</span>
      </a>
    </div>
  );
}
