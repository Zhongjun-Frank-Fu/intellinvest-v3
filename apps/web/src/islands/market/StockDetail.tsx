import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;

interface Quote { symbol: string; price: string; change: string; changePct: string; volume: number; marketCap?: string; peRatio?: string; dayHigh?: string; dayLow?: string; open?: string; previousClose?: string }
interface Indicator { sma_20?: number; sma_50?: number; sma_200?: number; rsi_14?: number; macd?: { value: number | string; signal: number | string; histogram: number | string } }
function safeFixed(v: unknown, digits = 2): string { if (typeof v === 'number' && Number.isFinite(v)) return v.toFixed(digits); const n = Number(v); if (Number.isFinite(n)) return n.toFixed(digits); return String(v ?? '—'); }
interface News { id: string; title: string; summary: string; sourceName: string; publishedAt: string; sentiment: string; symbols: string[] }

function normalizeQuote(q: any): Quote {
  return { symbol: q.symbol, price: q.price, change: q.change, changePct: q.changePct ?? q.change_pct ?? '0', volume: q.volume ?? 0, marketCap: q.marketCap ?? q.market_cap, peRatio: q.peRatio ?? q.pe_ratio, dayHigh: q.dayHigh ?? q.day_high, dayLow: q.dayLow ?? q.day_low, open: q.open, previousClose: q.previousClose ?? q.previous_close };
}
function normalizeNews(n: any): News {
  return { id: n.id, title: n.title, summary: n.summary ?? '', sourceName: n.sourceName ?? n.source_name ?? '', publishedAt: n.publishedAt ?? n.published_at ?? '', sentiment: n.sentiment ?? 'neutral', symbols: n.symbols ?? [] };
}

function fmt(v?: string) { return v ?? '—'; }
function fmtCap(v?: string) { if (!v) return '—'; const n = Number(v); return n >= 1e12 ? `$${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : `$${n.toLocaleString()}`; }
function fmtVol(v: number) { return v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}K` : String(v); }
function timeAgo(d: string) { const m = Math.round((Date.now() - new Date(d).getTime()) / 60000); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; }

function Skeleton() {
  return (
    <div className="flex flex-col gap-6 mt-4">
      <div className="flex justify-between items-end">
        <div className="flex items-center gap-3"><div className="w-12 h-12 skeleton rounded-xl" /><div className="space-y-2"><div className="h-6 w-20 skeleton rounded" /><div className="h-3 w-24 skeleton rounded" /></div></div>
        <div className="text-right space-y-2"><div className="h-8 w-28 skeleton rounded" /><div className="h-4 w-20 skeleton rounded-full ml-auto" /></div>
      </div>
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-2"><div className="flex justify-between"><div className="h-3 w-20 skeleton rounded" /><div className="h-3 w-20 skeleton rounded" /></div><div className="h-2 w-full skeleton rounded-full" /></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 space-y-3">
            <div className="h-3 w-24 skeleton rounded" />
            {Array.from({ length: 4 }).map((_, j) => <div key={j} className="flex justify-between py-1.5"><div className="h-3 w-16 skeleton rounded" /><div className="h-3 w-20 skeleton rounded" /></div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function StockDetail() {
  const [symbol, setSymbol] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [indicators, setIndicators] = useState<Indicator | null>(null);
  const [news, setNews] = useState<News[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sym = params.get('symbol')?.toUpperCase() ?? 'AAPL';
    setSymbol(sym);

    Promise.all([
      fetch(`${API()}/quote/${sym}`).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`${API()}/indicators/${sym}`).then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(`${API()}/news?page=1&page_size=5&symbol=${sym}`).then(r => r.ok ? r.json() : null).catch(() => null),
    ]).then(([qRes, iRes, nRes]) => {
      const raw = qRes?.data?.quote ?? null;
      if (raw) setQuote(normalizeQuote(raw));
      setIndicators(iRes?.data?.indicators?.indicatorData ?? null);
      setNews((nRes?.data?.news ?? []).map(normalizeNews));
    }).finally(() => setLoading(false));
  }, []);

  if (loading) return <Skeleton />;
  if (!quote) return <div className="text-center py-20 text-[var(--color-text-muted)]">No data for {symbol}</div>;

  const isPos = !quote.change.startsWith('-');
  const chgColor = isPos ? 'var(--color-accent)' : 'var(--color-danger)';
  const dayLow = parseFloat(quote.dayLow ?? '0');
  const dayHigh = parseFloat(quote.dayHigh ?? '0');
  const price = parseFloat(quote.price);
  const rangePct = dayHigh > dayLow ? ((price - dayLow) / (dayHigh - dayLow)) * 100 : 50;
  const rsi = indicators?.rsi_14;
  const rsiLabel = rsi != null ? (rsi >= 70 ? 'Overbought' : rsi >= 60 ? 'Bullish' : rsi >= 40 ? 'Neutral' : rsi >= 30 ? 'Bearish' : 'Oversold') : null;
  const rsiColor = rsi != null ? (rsi >= 60 ? 'var(--color-accent)' : rsi >= 40 ? 'var(--color-warning)' : 'var(--color-danger)') : 'var(--color-text-muted)';

  return (
    <div className="flex flex-col gap-6 mt-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[var(--color-surface-inset)] border border-[var(--color-border)] flex items-center justify-center font-bold text-sm text-[var(--color-heading)]">{symbol}</div>
          <div><h1 className="text-2xl font-extrabold text-[var(--color-heading)]">{symbol}</h1><p className="text-xs text-[var(--color-text-muted)]">Real-time quote</p></div>
        </div>
        <div className="text-right">
          <span className="text-3xl font-extrabold text-[var(--color-heading)] tabular-nums">${quote.price}</span>
          <span className="text-sm font-bold ml-3 px-2.5 py-1 rounded-full" style={{ color: chgColor, background: `color-mix(in srgb, ${chgColor} 12%, transparent)` }}>
            <span className="material-symbols-outlined text-sm align-middle">{isPos ? 'arrow_drop_up' : 'arrow_drop_down'}</span>
            {isPos ? '+' : ''}{quote.change} ({isPos ? '+' : ''}{quote.changePct}%)
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="flex justify-between text-xs text-[var(--color-text-muted)] mb-2">
          <span>Day Low: ${fmt(quote.dayLow)}</span><span>Day High: ${fmt(quote.dayHigh)}</span>
        </div>
        <div className="relative w-full h-2 rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-warning)] to-[var(--color-accent)]">
          <div className="absolute top-[-3px] w-1.5 h-3.5 bg-[var(--color-heading)] rounded-full shadow transition-all duration-500" style={{ left: `${Math.max(2, Math.min(98, rangePct))}%`, transform: 'translateX(-50%)' }} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4 flex items-center gap-2">
            <span className="material-symbols-outlined text-[var(--color-primary)] text-base">bar_chart</span>Key Stats
          </h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[['Mkt Cap', fmtCap(quote.marketCap)], ['P/E', fmt(quote.peRatio)], ['Volume', fmtVol(quote.volume)], ['Prev Close', `$${fmt(quote.previousClose)}`], ['Open', `$${fmt(quote.open)}`], ['Day High', `$${fmt(quote.dayHigh)}`]].map(([l, v]) => (
              <div key={l} className="flex justify-between px-2.5 py-2 rounded-lg bg-[var(--color-surface-inset)]">
                <span className="text-[var(--color-text-muted)]">{l}</span><span className="font-bold text-[var(--color-heading)] tabular-nums">{v}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4 flex items-center gap-2">
            <span className="material-symbols-outlined text-[var(--color-primary)] text-base">analytics</span>Technical Indicators
          </h3>
          {indicators ? (
            <div className="space-y-2 text-xs">
              {[['SMA 20', indicators.sma_20], ['SMA 50', indicators.sma_50], ['SMA 200', indicators.sma_200]].map(([l, v]) => (
                <div key={l as string} className="flex justify-between px-2.5 py-2 rounded-lg bg-[var(--color-surface-inset)]">
                  <span className="text-[var(--color-text-muted)]">{l}</span><span className="font-bold text-[var(--color-heading)] tabular-nums">{safeFixed(v, 2)}</span>
                </div>
              ))}
              {rsi != null && (
                <div className="px-2.5 py-2.5 rounded-lg bg-[var(--color-surface-inset)]">
                  <div className="flex justify-between items-center mb-1.5">
                    <span className="text-[var(--color-text-muted)]">RSI (14)</span>
                    <span className="font-bold px-2 py-0.5 rounded-full text-[10px]" style={{ color: rsiColor, background: `color-mix(in srgb, ${rsiColor} 12%, transparent)` }}>{rsiLabel}</span>
                  </div>
                  <div className="relative w-full h-1.5 rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-warning)] to-[var(--color-accent)]">
                    <div className="absolute top-[-2px] w-0.5 h-2.5 bg-[var(--color-heading)] rounded-full" style={{ left: `${rsi}%` }} />
                  </div>
                  <div className="text-center mt-1 font-bold text-[var(--color-heading)] tabular-nums">{safeFixed(rsi, 1)}</div>
                </div>
              )}
              {indicators.macd && (
                <div className="flex justify-between px-2.5 py-2 rounded-lg bg-[var(--color-surface-inset)]">
                  <span className="text-[var(--color-text-muted)]">MACD</span>
                  <span className="font-bold tabular-nums" style={{ color: Number(indicators.macd.histogram) > 0 ? 'var(--color-accent)' : 'var(--color-danger)' }}>{safeFixed(indicators.macd.value)} / {safeFixed(indicators.macd.signal)}</span>
                </div>
              )}
            </div>
          ) : <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No indicator data</p>}
        </div>

        <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4 flex items-center gap-2">
            <span className="material-symbols-outlined text-[var(--color-primary)] text-base">newspaper</span>Related News
          </h3>
          {news.length > 0 ? (
            <div className="space-y-3">
              {news.map((n) => {
                const sc = n.sentiment === 'positive' ? 'var(--color-accent)' : n.sentiment === 'negative' ? 'var(--color-danger)' : 'var(--color-text-muted)';
                return (
                  <div key={n.id} className="p-2.5 rounded-lg bg-[var(--color-surface-inset)]">
                    <div className="flex items-center gap-2 mb-1"><span className="w-1.5 h-1.5 rounded-full" style={{ background: sc }} /><span className="text-[9px] text-[var(--color-text-muted)]">{timeAgo(n.publishedAt)} &middot; {n.sourceName}</span></div>
                    <p className="text-xs font-medium text-[var(--color-heading)] line-clamp-2">{n.title}</p>
                  </div>
                );
              })}
            </div>
          ) : <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No related news</p>}
        </div>
      </div>

      <a data-astro-reload href={`/chat?intent=analyze-stock&from=market&ticker=${symbol}&source=system`}
        className="flex items-center justify-center gap-2 rounded-xl border border-[var(--color-primary)] bg-[var(--color-primary)]/5 hover:bg-[var(--color-primary)]/10 transition-colors p-4 no-underline btn-press">
        <span className="material-symbols-outlined text-[var(--color-primary)]">auto_awesome</span>
        <span className="text-sm font-bold text-[var(--color-primary)]">Chat about {symbol} with AI</span>
        <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">arrow_forward</span>
      </a>
    </div>
  );
}
