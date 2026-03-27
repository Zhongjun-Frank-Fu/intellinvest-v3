import { useState } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;
async function fetchQuoteApi(symbol: string): Promise<QuoteData | null> {
  try {
    const res = await fetch(`${API()}/quote/${symbol}`);
    if (!res.ok) return null;
    const json = await res.json();
    const q = json.data?.quote;
    if (!q) return null;
    // Normalize camelCase API response to snake_case component format
    return {
      symbol: q.symbol,
      price: q.price,
      change: q.change,
      change_pct: q.change_pct ?? q.changePct ?? '0',
      volume: q.volume ?? 0,
      market_cap: q.market_cap ?? q.marketCap,
      pe_ratio: q.pe_ratio ?? q.peRatio,
      day_high: q.day_high ?? q.dayHigh,
      day_low: q.day_low ?? q.dayLow,
      open: q.open,
      previous_close: q.previous_close ?? q.previousClose,
    };
  } catch { return null; }
}

interface QuoteData {
  symbol: string;
  price: string;
  change: string;
  change_pct: string;
  volume: number;
  market_cap?: string;
  pe_ratio?: string;
  day_high?: string;
  day_low?: string;
  open?: string;
  previous_close?: string;
}

interface Props {
  /** @deprecated No longer used — API data only */
  demo?: boolean;
}

function formatMarketCap(val?: string): string {
  if (!val) return '—';
  const n = Number(val);
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
  return `$${n.toLocaleString()}`;
}

function formatVolume(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return String(v);
}

export default function StockQuoteSearch(_props: Props) {
  const [query, setQuery] = useState('');
  const [quote, setQuote] = useState<QuoteData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showResult, setShowResult] = useState(false);

  const handleSearch = async () => {
    const symbol = query.trim().toUpperCase();
    if (!symbol || !/^[A-Z0-9.]{1,10}$/.test(symbol)) {
      setError('Enter a valid symbol (e.g., AAPL)');
      return;
    }
    setError('');
    setLoading(true);
    setShowResult(false);

    const quoteData = await fetchQuoteApi(symbol);
    if (quoteData) {
      setQuote(quoteData);
      setShowResult(true);
    } else {
      setError(`No data for ${symbol}`);
    }
    setLoading(false);
  };

  const isPositive = quote ? !quote.change.startsWith('-') : false;
  const changeColor = isPositive ? 'var(--color-accent)' : 'var(--color-danger)';

  // Day range visualization
  const dayLow = parseFloat(quote?.day_low ?? '0');
  const dayHigh = parseFloat(quote?.day_high ?? '0');
  const currentPrice = parseFloat(quote?.price ?? '0');
  const dayRangePct = dayHigh > dayLow ? ((currentPrice - dayLow) / (dayHigh - dayLow)) * 100 : 50;

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 card-interactive">
      <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4 flex items-center gap-2">
        <span className="material-symbols-outlined text-[var(--color-primary)] text-base">search</span>
        Stock Quote
      </h3>

      <div className="flex gap-2 mb-4">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          placeholder="AAPL"
          className="flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] text-sm px-3 py-2 text-[var(--color-text)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[0_0_0_3px_rgba(25,120,229,0.1)] transition-all"
          maxLength={10}
        />
        <button
          onClick={handleSearch}
          disabled={loading}
          className="rounded-lg bg-[var(--color-primary)] text-white px-3 py-2 text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-all btn-press disabled:opacity-50"
        >
          {loading
            ? <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
            : <span className="material-symbols-outlined text-sm">search</span>
          }
        </button>
      </div>

      {error && (
        <p className="text-xs text-[var(--color-danger)] mb-3 flex items-center gap-1">
          <span className="material-symbols-outlined text-sm">error</span>
          {error}
        </p>
      )}

      {quote && (
        <div className={`transition-all duration-300 ${showResult ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}`}>
          {/* Price header */}
          <div className="flex items-baseline justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)] flex items-center justify-center font-bold text-[9px] text-[var(--color-heading)]">
                {quote.symbol}
              </div>
              <span className="text-lg font-bold text-[var(--color-heading)] tabular-nums">${quote.price}</span>
            </div>
            <span
              className="text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-0.5"
              style={{
                color: changeColor,
                background: `color-mix(in srgb, ${changeColor} 12%, transparent)`,
              }}
            >
              <span className="material-symbols-outlined text-sm">{isPositive ? 'arrow_drop_up' : 'arrow_drop_down'}</span>
              {isPositive ? '+' : ''}{quote.change_pct}%
            </span>
          </div>

          {/* Day range bar */}
          <div className="mb-3">
            <div className="flex justify-between text-[9px] text-[var(--color-text-muted)] mb-1">
              <span>Low ${quote.day_low}</span>
              <span>High ${quote.day_high}</span>
            </div>
            <div className="relative w-full h-1.5 rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-warning)] to-[var(--color-accent)]">
              <div
                className="absolute top-[-2px] w-1 h-2.5 bg-[var(--color-heading)] rounded-full shadow-sm transition-all duration-500"
                style={{ left: `${Math.max(2, Math.min(98, dayRangePct))}%`, transform: 'translateX(-50%)' }}
              />
            </div>
          </div>

          {/* Stats grid */}
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            {[
              { label: 'Mkt Cap', value: formatMarketCap(quote.market_cap) },
              { label: 'P/E', value: quote.pe_ratio ?? '—' },
              { label: 'Volume', value: formatVolume(quote.volume) },
              { label: 'Prev Close', value: `$${quote.previous_close ?? '—'}` },
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between px-2 py-1.5 rounded-lg bg-[var(--color-surface-inset)]">
                <span className="text-[var(--color-text-muted)]">{label}</span>
                <span className="font-bold text-[var(--color-heading)] tabular-nums">{value}</span>
              </div>
            ))}
          </div>

          {/* CTA */}
          <a
            data-astro-reload href={`/market/stock?symbol=${quote.symbol}`}
            className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-[var(--color-primary)] hover:text-[var(--color-primary-dark)] font-bold transition-colors no-underline link-slide py-1"
          >
            <span className="material-symbols-outlined text-sm">auto_awesome</span>
            Analyze with AI
          </a>
        </div>
      )}
    </div>
  );
}
