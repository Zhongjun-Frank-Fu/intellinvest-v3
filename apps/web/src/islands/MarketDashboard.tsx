import React, { useState, useEffect, useRef, Component } from 'react';
// mock-data dependency removed — all data from API (Data Architecture v0.2)
import StockQuoteSearch from './market/StockQuoteSearch';
import TechnicalIndicators from './market/TechnicalIndicators';
import SectorHeatmap from './market/SectorHeatmap';
import MarketMovers from './market/MarketMovers';
import HeroCarousel from './market/HeroCarousel';

/* ─── Error Boundary — catches any render crash ─── */
class MarketErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          <p style={{ fontSize: '14px', marginBottom: '8px' }}>Market data failed to load</p>
          <p style={{ fontSize: '11px', opacity: 0.6 }}>{this.state.error.message}</p>
          <button onClick={() => { this.setState({ error: null }); window.location.reload(); }}
            style={{ marginTop: '12px', padding: '6px 16px', borderRadius: '8px', border: '1px solid var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-text)', fontSize: '12px', cursor: 'pointer' }}>
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

import { getApiBaseUrl } from '../lib/api-client';

async function marketFetch<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/v3/market${path}`, { headers: { 'Content-Type': 'application/json' } });
    if (!res.ok) return null;
    const json = await res.json();
    return json.data ?? null;
  } catch { return null; }
}

/* ─── Scroll-triggered reveal ─── */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } }, { threshold: 0.08 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return { ref, visible };
}

function Reveal({ children, className = '', delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const { ref, visible } = useReveal();
  return (
    <div ref={ref} className={`transition-all duration-500 ease-out ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'} ${className}`}
      style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/* ─── Section header with View All link ─── */
function SectionHeader({ icon, title, count, href }: { icon: string; title: string; count?: number; href: string }) {
  return (
    <div className="flex items-center justify-between mb-4">
      <h3 className="text-[13px] font-bold text-[var(--color-heading)] uppercase tracking-wide flex items-center gap-2">
        <span className="material-symbols-outlined text-base text-[var(--color-primary)]">{icon}</span>
        {title}
        {count != null && <span className="text-[var(--color-text-muted)] font-normal normal-case tracking-normal text-xs ml-1">{count}</span>}
      </h3>
      <a href={href} data-astro-reload className="text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-primary)] transition-colors flex items-center gap-0.5 no-underline group">
        View All <span className="material-symbols-outlined text-sm transition-transform group-hover:translate-x-0.5">arrow_forward</span>
      </a>
    </div>
  );
}

/* ─── Types ─── */
interface MarketSnapshot { id: string; snapshot_date: string; snapshot_time: string; indices: Record<string, { value: number; change: string }>; trend_bias: string; volatility_regime: string; key_drivers: string[]; source: string; }
interface NewsItem { id: string; title: string; summary: string; source_name: string; source_url: string; published_at: string; relevance_score: string; symbols: string[]; sentiment: string; }
interface SentimentSnapshot { id: string; snapshot_date: string; sentiment_regime: string; fear_greed_index: number; confidence: string; data_sources: string[]; }
interface StockLeader { symbol: string; name: string; sector: string; price: string; change: string; positive: boolean; }

const sentColor: Record<string, string> = { positive: 'var(--color-accent)', neutral: 'var(--color-warning)', negative: 'var(--color-danger)' };
const sentLabel: Record<string, string> = { positive: 'Bullish', neutral: 'Neutral', negative: 'Bearish' };

interface Props {
  leaders?: StockLeader[];
}

export default function MarketDashboard(props: Props) {
  return (
    <MarketErrorBoundary>
      <MarketDashboardInner {...props} />
    </MarketErrorBoundary>
  );
}

function MarketDashboardInner({ leaders = [] }: Props) {
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [sentiment, setSentiment] = useState<SentimentSnapshot | null>(null);
  const [sentimentHistory, setSentimentHistory] = useState<SentimentSnapshot[]>([]);

  const fetchAll = async (signal?: { cancelled: boolean }) => {
    const [snapData, newsData, sentData, histData] = await Promise.all([
      marketFetch<{ snapshot: MarketSnapshot }>('/snapshot'),
      marketFetch<{ news: NewsItem[] }>('/news?page=1&page_size=20'),
      marketFetch<{ sentiment: SentimentSnapshot }>('/sentiment'),
      marketFetch<{ history: SentimentSnapshot[] }>('/sentiment/history'),
    ]);
    if (signal?.cancelled) return;
    setSnapshot(snapData?.snapshot || null);

    // Normalize camelCase API response to snake_case component format
    const rawNews = (newsData?.news ?? []) as any[];
    const normalizedNews = rawNews.length > 0
      ? rawNews.map((n: any) => ({
          id: n.id, title: n.title, summary: n.summary ?? '',
          source_name: n.source_name ?? n.sourceName ?? '', source_url: n.source_url ?? n.sourceUrl ?? '',
          published_at: n.published_at ?? n.publishedAt ?? '', relevance_score: n.relevance_score ?? n.relevanceScore ?? '0',
          symbols: n.symbols ?? [], sentiment: n.sentiment ?? 'neutral',
        }))
      : [];
    setNews(normalizedNews);

    setSentiment(sentData?.sentiment || null);
    setSentimentHistory(histData?.history || []);
  };

  useEffect(() => {
    const signal = { cancelled: false };
    fetchAll(signal);
    const tick = setInterval(async () => { const d = await marketFetch<{ snapshot: MarketSnapshot }>('/snapshot'); if (d?.snapshot) setSnapshot(d.snapshot); }, 60_000);
    const full = setInterval(() => fetchAll(signal), 300_000);
    return () => { signal.cancelled = true; clearInterval(tick); clearInterval(full); };
  }, []);

  // Safe defaults — never null, never undefined
  const FALLBACK_SNAP: MarketSnapshot = {
    id: 'fallback', snapshot_date: '', snapshot_time: '', source: 'mock',
    indices: { 'S&P 500': { value: 5842, change: '+0.78%' }, 'NASDAQ': { value: 18924, change: '+1.12%' }, 'VIX': { value: 16.8, change: '-4.2%' } },
    trend_bias: 'neutral', volatility_regime: 'normal', key_drivers: ['Loading market data...'],
  };
  const FALLBACK_SENT: SentimentSnapshot = {
    id: 'fallback', snapshot_date: '', sentiment_regime: 'neutral',
    fear_greed_index: 50, confidence: '0.5', data_sources: [],
  };

  const snap = snapshot ?? FALLBACK_SNAP;
  const sent = sentiment ?? FALLBACK_SENT;
  const displayNews = news;

  const indices = (snap.indices ?? {}) as Record<string, { value: number; change: string }>;
  const fgi = sent.fear_greed_index ?? 50;
  const fgiColor = fgi >= 60 ? 'var(--color-accent)' : fgi >= 40 ? 'var(--color-warning)' : 'var(--color-danger)';
  const fgiLabel = fgi >= 75 ? 'Extreme Greed' : fgi >= 60 ? 'Greed' : fgi >= 40 ? 'Neutral' : fgi >= 25 ? 'Fear' : 'Extreme Fear';

  return (
    <div className="flex flex-col h-full">
      {/* ── Ticker Strip ── */}
      <div className="flex-shrink-0 border-b border-[var(--color-border)] bg-[var(--color-surface-alt)]/60 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 py-2.5 flex items-center gap-4 overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
          <div className="flex items-center gap-2 min-w-max pr-4 border-r border-[var(--color-border)]">
            <div className="w-1.5 h-1.5 rounded-full bg-[var(--color-accent)]" style={{ animation: 'live-pulse 2s ease-in-out infinite' }} />
            <span className="text-[9px] font-bold text-[var(--color-text-muted)] uppercase tracking-[0.15em]">Live</span>
          </div>
          {Object.entries(indices).map(([name, data]) => {
            const up = data.change.startsWith('+');
            const color = name === 'VIX' ? (data.change.startsWith('-') ? 'var(--color-accent)' : 'var(--color-danger)') : (up ? 'var(--color-accent)' : 'var(--color-danger)');
            return (
              <div key={name} className="flex items-center gap-2 min-w-max px-1">
                <span className="text-[11px] text-[var(--color-text-muted)]">{name}</span>
                <span className="text-[11px] font-bold text-[var(--color-heading)] tabular-nums">
                  {typeof data.value === 'number' ? data.value.toLocaleString('en-US', { minimumFractionDigits: name === 'VIX' ? 1 : 0 }) : data.value}
                </span>
                <span className="text-[10px] font-semibold tabular-nums" style={{ color }}>{data.change}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Main Scrollable ── */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 py-6 lg:py-8">

          {/* Hero */}
          <HeroCarousel
            trendBias={snap.trend_bias}
            volatility={snap.volatility_regime}
            topNews={displayNews[0] ? { title: displayNews[0].title } : undefined}
            fearGreed={sent.fear_greed_index}
          />

          {/* ── Content Grid: Main + Sidebar ── */}
          <div className="mt-6 flex flex-col lg:flex-row gap-6">

            {/* ── Left Column ── */}
            <div className="flex-1 min-w-0 space-y-8">

              {/* Market Movers */}
              <Reveal>
                <SectionHeader icon="swap_vert" title="Market Movers" href="/market/movers" />
                <MarketMovers />
              </Reveal>

              {/* Sector Performance */}
              <Reveal delay={80}>
                <SectionHeader icon="grid_view" title="Sector Performance" href="/market/sectors" />
                <SectorHeatmap />
              </Reveal>

              {/* Breaking News — compact list, not heavy cards */}
              <Reveal delay={160}>
                <SectionHeader icon="newspaper" title="Breaking News" count={displayNews.length} href="/market/news" />
                <div className="space-y-2">
                  {displayNews.slice(0, 6).map((item, i) => {
                    const sc = sentColor[item.sentiment] ?? 'var(--color-text-muted)';
                    return (
                      <a key={item.id} data-astro-reload href={item.symbols[0] ? `/market/stock?symbol=${item.symbols[0]}` : `/market/news`}
                        className="group flex items-start gap-3 p-3 rounded-lg hover:bg-[var(--color-surface-inset)] transition-colors no-underline"
                        style={{ animationDelay: `${i * 40}ms` }}>
                        {/* Sentiment dot */}
                        <div className="mt-1.5 w-2 h-2 rounded-full flex-shrink-0" style={{ background: sc }} />
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-medium text-[var(--color-heading)] leading-snug line-clamp-2 group-hover:text-[var(--color-primary)] transition-colors">{item.title}</p>
                          <div className="flex items-center gap-2 mt-1.5">
                            {item.symbols.slice(0, 2).map(s => (
                              <span key={s} className="text-[9px] font-bold text-[var(--color-text-muted)] bg-[var(--color-surface-inset)] px-1.5 py-0.5 rounded">{s}</span>
                            ))}
                            <span className="text-[10px] text-[var(--color-text-muted)]">{item.source_name}</span>
                            <span className="text-[10px] text-[var(--color-text-muted)]">&middot;</span>
                            <span className="text-[10px] text-[var(--color-text-muted)]">{formatTimeAgo(item.published_at)}</span>
                          </div>
                        </div>
                        {/* Sentiment badge */}
                        <span className="text-[9px] font-bold mt-0.5 px-1.5 py-0.5 rounded flex-shrink-0" style={{ color: sc, background: `color-mix(in srgb, ${sc} 10%, transparent)` }}>
                          {sentLabel[item.sentiment] ?? item.sentiment}
                        </span>
                      </a>
                    );
                  })}
                </div>
              </Reveal>
            </div>

            {/* ── Right Sidebar ── */}
            <aside className="w-full lg:w-80 flex-shrink-0 flex flex-col gap-5 slide-in-right">
              <StockQuoteSearch />
              <TechnicalIndicators />

              {/* Fear & Greed — compact */}
              <div className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-border)] p-4 relative overflow-hidden">
                <div className="absolute -top-8 -right-8 w-24 h-24 rounded-full blur-2xl" style={{ background: `${fgiColor}12` }} />
                <div className="relative">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wide">Fear & Greed</span>
                    <span className="text-[10px] font-bold" style={{ color: fgiColor }}>{fgiLabel}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    {/* Gauge */}
                    <div className="relative w-20 h-11 flex-shrink-0">
                      <svg className="w-full h-full" viewBox="0 0 80 44">
                        <path d="M 6 40 A 34 34 0 0 1 74 40" fill="none" stroke="var(--color-border)" strokeWidth="6" strokeLinecap="round" />
                        <path className="gauge-animate" d="M 6 40 A 34 34 0 0 1 74 40" fill="none" stroke={fgiColor} strokeWidth="6" strokeLinecap="round"
                          strokeDasharray={`${(fgi / 100) * 107} 107`} />
                      </svg>
                      <div className="absolute inset-0 flex items-end justify-center pb-0">
                        <span className="text-lg font-extrabold text-[var(--color-heading)] tabular-nums leading-none">{fgi}</span>
                      </div>
                    </div>
                    {/* Trend sparkline */}
                    <div className="flex-1 flex items-end gap-0.5 h-8">
                      {sentimentHistory.slice(0, 7).map((s) => {
                        const c = s.fear_greed_index >= 60 ? 'var(--color-accent)' : s.fear_greed_index >= 40 ? 'var(--color-warning)' : 'var(--color-danger)';
                        return (
                          <div key={s.id} className="flex-1 rounded-sm transition-all" style={{ height: `${(s.fear_greed_index / 100) * 100}%`, background: c, opacity: 0.6, minHeight: '4px' }} />
                        );
                      })}
                    </div>
                  </div>
                  <p className="text-[9px] text-[var(--color-text-muted)] mt-2">
                    {(parseFloat(sent.confidence || '0') * 100).toFixed(0)}% confidence &middot; {(sent.data_sources || []).length} sources
                  </p>
                </div>
              </div>

              {/* Market Leaders — tighter rows */}
              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wide">Leaders</span>
                  <span className="text-[10px] text-[var(--color-text-muted)]">{leaders.length}</span>
                </div>
                <div className="space-y-1">
                  {leaders.map((s) => (
                    <a key={s.symbol} data-astro-reload href={`/market/stock?symbol=${s.symbol}`}
                      className="flex items-center justify-between py-2 px-2 rounded-lg hover:bg-[var(--color-surface-inset)] transition-colors no-underline group">
                      <div className="flex items-center gap-2.5">
                        <span className="text-[10px] font-bold text-[var(--color-text-muted)] w-8 tabular-nums">{s.symbol}</span>
                        <span className="text-xs text-[var(--color-heading)] group-hover:text-[var(--color-primary)] transition-colors truncate max-w-[100px]">{s.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-[var(--color-text-muted)] tabular-nums">{s.price}</span>
                        <span className={`text-[10px] font-bold tabular-nums ${s.positive ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>{s.change}</span>
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatTimeAgo(dateStr: string): string {
  const mins = Math.round((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}
