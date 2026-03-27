import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;

interface News { id: string; title: string; summary: string; sourceName: string; sourceUrl: string; publishedAt: string; symbols: string[]; sentiment: string }

function normalize(n: any): News {
  return { id: n.id, title: n.title, summary: n.summary ?? '', sourceName: n.sourceName ?? n.source_name ?? '', sourceUrl: n.sourceUrl ?? n.source_url ?? '', publishedAt: n.publishedAt ?? n.published_at ?? '', symbols: n.symbols ?? [], sentiment: n.sentiment ?? 'neutral' };
}

function timeAgo(d: string) { const m = Math.round((Date.now() - new Date(d).getTime()) / 60000); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; }

type Filter = 'all' | 'positive' | 'neutral' | 'negative';
const sentColors: Record<string, string> = { positive: 'var(--color-accent)', neutral: 'var(--color-warning)', negative: 'var(--color-danger)' };
const sentLabels: Record<string, string> = { positive: 'Bullish', neutral: 'Neutral', negative: 'Bearish' };

function Skeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-3">
          <div className="flex justify-between"><div className="flex gap-2"><div className="h-4 w-12 skeleton rounded" /><div className="h-4 w-12 skeleton rounded" /></div><div className="h-4 w-16 skeleton rounded-full" /></div>
          <div className="h-4 w-full skeleton rounded" />
          <div className="h-4 w-3/4 skeleton rounded" />
          <div className="h-3 w-full skeleton rounded" />
          <div className="h-3 w-2/3 skeleton rounded" />
          <div className="pt-3 border-t border-[var(--color-border)] flex justify-between"><div className="h-3 w-24 skeleton rounded" /><div className="h-3 w-20 skeleton rounded" /></div>
        </div>
      ))}
    </div>
  );
}

export default function NewsDetail() {
  const [news, setNews] = useState<News[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  const fetchNews = async (p: number) => {
    setLoading(true);
    try {
      const res = await fetch(`${API()}/news?page=${p}&page_size=${pageSize}`);
      if (res.ok) {
        const json = await res.json();
        setNews((json.data?.news ?? []).map(normalize));
        setTotal(json.meta?.pagination?.total ?? 0);
      } else {
        setNews([]);
        setTotal(0);
      }
    } catch {
      setNews([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchNews(page); }, [page]);

  const filtered = filter === 'all' ? news : news.filter(n => n.sentiment === filter);
  const sentCounts = { positive: 0, neutral: 0, negative: 0 };
  for (const n of news) { const s = n.sentiment as keyof typeof sentCounts; if (s in sentCounts) sentCounts[s]++; }
  const sentTotal = news.length || 1;
  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="flex flex-col gap-6 mt-4">
      <h1 className="text-2xl font-extrabold text-[var(--color-heading)] flex items-center gap-2">
        <span className="material-symbols-outlined text-[var(--color-primary)]">newspaper</span>Breaking News
      </h1>

      {/* Sentiment bar */}
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-3">Sentiment Distribution</h3>
        <div className="flex h-2.5 rounded-full overflow-hidden gap-0.5">
          <div className="rounded-l-full bg-[var(--color-accent)] transition-all" style={{ width: `${(sentCounts.positive / sentTotal) * 100}%` }} />
          <div className="bg-[var(--color-warning)] transition-all" style={{ width: `${(sentCounts.neutral / sentTotal) * 100}%` }} />
          <div className="rounded-r-full bg-[var(--color-danger)] transition-all" style={{ width: `${(sentCounts.negative / sentTotal) * 100}%` }} />
        </div>
        <div className="flex justify-between mt-2 text-[10px]">
          <span className="text-[var(--color-accent)] font-bold">Bullish {Math.round((sentCounts.positive / sentTotal) * 100)}%</span>
          <span className="text-[var(--color-warning)] font-bold">Neutral {Math.round((sentCounts.neutral / sentTotal) * 100)}%</span>
          <span className="text-[var(--color-danger)] font-bold">Bearish {Math.round((sentCounts.negative / sentTotal) * 100)}%</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2">
        {(['all', 'positive', 'neutral', 'negative'] as Filter[]).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-all ${filter === f ? 'bg-[var(--color-primary)] text-white' : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)]'}`}>
            {f === 'all' ? `All (${news.length})` : `${sentLabels[f]} (${sentCounts[f]})`}
          </button>
        ))}
      </div>

      {/* Articles */}
      {loading ? <Skeleton /> : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((n) => {
            const sc = sentColors[n.sentiment] ?? 'var(--color-text-muted)';
            return (
              <div key={n.id} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 transition-all hover:border-[var(--color-border-hover)]">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    {n.symbols.map(s => (
                      <a key={s} data-astro-reload href={`/market/stock?symbol=${s}`} className="text-[10px] font-bold bg-[var(--color-surface-inset)] border border-[var(--color-border)] px-2 py-0.5 rounded no-underline text-[var(--color-heading)] hover:border-[var(--color-primary)] transition-colors">{s}</a>
                    ))}
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1" style={{ color: sc, background: `color-mix(in srgb, ${sc} 12%, transparent)` }}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: sc }} />
                    {sentLabels[n.sentiment] ?? n.sentiment}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[var(--color-heading)] mb-2 line-clamp-2 leading-snug">{n.title}</h3>
                <p className="text-xs text-[var(--color-text-muted)] line-clamp-3 leading-relaxed mb-3">{n.summary}</p>
                <div className="flex items-center justify-between text-[10px] text-[var(--color-text-muted)] pt-3 border-t border-[var(--color-border)]">
                  <span>{timeAgo(n.publishedAt)} &middot; {n.sourceName}</span>
                  <a data-astro-reload href={`/chat?intent=analyze-news&from=market&ticker=${n.symbols[0] ?? ''}&source=system`} className="text-[var(--color-primary)] font-bold no-underline">Analyze with AI →</a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
            className="text-xs px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] disabled:opacity-30 transition-colors">Prev</button>
          <span className="text-xs text-[var(--color-text-muted)]">Page {page} of {totalPages}</span>
          <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
            className="text-xs px-3 py-1.5 rounded-lg border border-[var(--color-border)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] disabled:opacity-30 transition-colors">Next</button>
        </div>
      )}

      <a data-astro-reload href="/chat?intent=market-news-summary&from=market&source=system"
        className="flex items-center justify-center gap-2 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)]/5 hover:bg-[var(--color-primary)]/10 transition-colors p-4 no-underline btn-press">
        <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
        <span className="text-sm font-bold text-[var(--color-primary)]">Get AI News Summary</span>
        <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">arrow_forward</span>
      </a>
    </div>
  );
}
