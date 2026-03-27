import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;

const SECTOR_STOCKS: Record<string, string[]> = {
  'Technology': ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'META'],
  'Healthcare': ['JNJ', 'UNH', 'PFE', 'ABBV', 'MRK'],
  'Financials': ['JPM', 'BAC', 'WFC', 'GS', 'MS'],
  'Consumer Discretionary': ['AMZN', 'TSLA', 'HD', 'NKE', 'SBUX'],
  'Energy': ['XOM', 'CVX', 'COP', 'SLB', 'EOG'],
  'Industrials': ['CAT', 'HON', 'UPS', 'BA', 'GE'],
  'Real Estate': ['PLD', 'AMT', 'CCI', 'PSA', 'SPG'],
  'Utilities': ['NEE', 'DUK', 'SO', 'D', 'AEP'],
  'Materials': ['LIN', 'APD', 'SHW', 'ECL', 'FCX'],
  'Communication Services': ['GOOGL', 'META', 'DIS', 'NFLX', 'CMCSA'],
  'Consumer Staples': ['PG', 'KO', 'PEP', 'COST', 'WMT'],
};

interface Quote { symbol: string; price: string; change: string; changePct: string }
interface News { id: string; title: string; sourceName: string; publishedAt: string; sentiment: string }

function normalizeQuote(q: any): Quote {
  return { symbol: q.symbol, price: q.price, change: q.change, changePct: q.changePct ?? q.change_pct ?? '0' };
}
function normalizeNews(n: any): News {
  return { id: n.id, title: n.title, sourceName: n.sourceName ?? n.source_name ?? '', publishedAt: n.publishedAt ?? n.published_at ?? '', sentiment: n.sentiment ?? 'neutral' };
}
function timeAgo(d: string) { const m = Math.round((Date.now() - new Date(d).getTime()) / 60000); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; }

function Skeleton() {
  return (
    <div className="flex flex-col gap-6 mt-4">
      <div className="flex justify-between"><div className="space-y-2"><div className="h-7 w-48 skeleton rounded" /><div className="h-3 w-32 skeleton rounded" /></div><div className="h-8 w-20 skeleton rounded" /></div>
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-3"><div className="h-4 w-40 skeleton rounded" /><div className="h-2 w-full skeleton rounded-full" /></div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="flex justify-between py-2"><div className="flex gap-3"><div className="w-8 h-8 skeleton rounded-lg" /><div className="h-3 w-16 skeleton rounded" /></div><div className="h-3 w-20 skeleton rounded" /></div>)}
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="p-2.5 rounded-lg bg-[var(--color-surface-inset)] space-y-1.5"><div className="h-2.5 w-32 skeleton rounded" /><div className="h-3 w-full skeleton rounded" /></div>)}
        </div>
      </div>
    </div>
  );
}

export default function SectorDeepDive() {
  const [sector, setSector] = useState('');
  const [sectorPct, setSectorPct] = useState('0');
  const [stocks, setStocks] = useState<Quote[]>([]);
  const [news, setNews] = useState<News[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const s = params.get('sector') ?? 'Technology';
    setSector(s);

    const symbols = SECTOR_STOCKS[s] ?? SECTOR_STOCKS['Technology']!;

    Promise.all([
      fetch(`${API()}/sectors`).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`${API()}/quotes?symbols=${symbols.join(',')}`).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`${API()}/news?page=1&page_size=5`).then(r => r.ok ? r.json() : null).catch(() => null),
    ]).then(([secRes, qRes, nRes]) => {
      const sectors = secRes?.data?.sectors ?? [];
      const found = sectors.find((x: any) => x.sector === s);
      if (found) setSectorPct(found.changePct ?? found.change_pct ?? '0');
      setStocks((qRes?.data?.quotes ?? []).map(normalizeQuote));
      setNews((nRes?.data?.news ?? []).map(normalizeNews));
    }).finally(() => setLoading(false));
  }, []);

  if (loading) return <Skeleton />;

  const pct = parseFloat(sectorPct);
  const isPos = pct >= 0;
  const color = isPos ? 'var(--color-accent)' : 'var(--color-danger)';

  return (
    <div className="flex flex-col gap-6 mt-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--color-heading)]">{sector}</h1>
          <p className="text-xs text-[var(--color-text-muted)] mt-1">Sector Performance</p>
        </div>
        <div className="text-right">
          <span className="text-2xl font-extrabold tabular-nums" style={{ color }}>{isPos ? '+' : ''}{pct.toFixed(2)}%</span>
          <p className="text-xs text-[var(--color-text-muted)]">Today</p>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="flex items-center gap-3 mb-3">
          <span className="material-symbols-outlined" style={{ color }}>{isPos ? 'trending_up' : 'trending_down'}</span>
          <span className="text-sm font-bold text-[var(--color-heading)]">{isPos ? 'Bullish momentum' : 'Bearish pressure'}</span>
        </div>
        <div className="w-full h-2 rounded-full bg-[var(--color-surface-inset)]">
          <div className="h-full rounded-full progress-bar" style={{ width: `${Math.min(Math.abs(pct) * 20, 100)}%`, background: color }} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4 flex items-center gap-2">
            <span className="material-symbols-outlined text-[var(--color-primary)] text-base">list</span>Top Holdings
          </h3>
          <div className="space-y-2">
            {stocks.length > 0 ? stocks.map(q => {
              const qPos = !q.change.startsWith('-');
              const qColor = qPos ? 'var(--color-accent)' : 'var(--color-danger)';
              return (
                <a key={q.symbol} data-astro-reload href={`/market/stock?symbol=${q.symbol}`}
                  className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-[var(--color-surface-inset)] no-underline transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] flex items-center justify-center font-bold text-[9px] text-[var(--color-heading)]">{q.symbol}</div>
                    <span className="text-xs font-bold text-[var(--color-heading)]">{q.symbol}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-[var(--color-heading)] tabular-nums">${q.price}</span>
                    <span className="text-[10px] font-bold ml-2 tabular-nums" style={{ color: qColor }}>{qPos ? '+' : ''}{q.changePct}%</span>
                  </div>
                </a>
              );
            }) : <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No stock data available</p>}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4 flex items-center gap-2">
            <span className="material-symbols-outlined text-[var(--color-primary)] text-base">newspaper</span>Related News
          </h3>
          {news.length > 0 ? (
            <div className="space-y-3">
              {news.map(n => {
                const sColor = n.sentiment === 'positive' ? 'var(--color-accent)' : n.sentiment === 'negative' ? 'var(--color-danger)' : 'var(--color-text-muted)';
                return (
                  <div key={n.id} className="p-2.5 rounded-lg bg-[var(--color-surface-inset)]">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: sColor }} />
                      <span className="text-[9px] text-[var(--color-text-muted)]">{timeAgo(n.publishedAt)} &middot; {n.sourceName}</span>
                    </div>
                    <p className="text-xs font-medium text-[var(--color-heading)] line-clamp-2">{n.title}</p>
                  </div>
                );
              })}
            </div>
          ) : <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No related news</p>}
        </div>
      </div>

      <a data-astro-reload href={`/chat?intent=sector-analysis&from=market&sector=${encodeURIComponent(sector)}&source=system`}
        className="flex items-center justify-center gap-2 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)]/5 hover:bg-[var(--color-primary)]/10 transition-colors p-4 no-underline btn-press">
        <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
        <span className="text-sm font-bold text-[var(--color-primary)]">Analyze {sector} with AI</span>
        <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">arrow_forward</span>
      </a>
    </div>
  );
}
