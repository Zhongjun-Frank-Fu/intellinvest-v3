import { useState, useEffect } from 'react';
import { getApiBaseUrl } from '../../lib/api-client';

const API = () => `${getApiBaseUrl()}/v3/market`;
async function fetchIndicatorsApi(symbol: string) {
  try {
    const res = await fetch(`${API()}/indicators/${symbol}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.data?.indicators?.indicatorData ?? json.data?.indicators?.indicator_data ?? null;
  } catch { return null; }
}

interface IndicatorData {
  sma_20?: number;
  sma_50?: number;
  sma_200?: number;
  rsi_14?: number;
  macd?: { value: number | string; signal: number | string; histogram: number | string };
}

/** Safely format a numeric-ish value to fixed decimals */
function safeFixed(v: unknown, digits = 2): string {
  if (typeof v === 'number' && Number.isFinite(v)) return v.toFixed(digits);
  const n = Number(v);
  if (Number.isFinite(n)) return n.toFixed(digits);
  return String(v ?? '—');
}

interface Props {
  /** @deprecated No longer used — API data only */
  demo?: boolean;
  symbol?: string;
}

function rsiSignal(rsi: number): { label: string; color: string; icon: string } {
  if (rsi >= 70) return { label: 'Overbought', color: 'var(--color-danger)', icon: 'warning' };
  if (rsi >= 60) return { label: 'Bullish', color: 'var(--color-accent)', icon: 'trending_up' };
  if (rsi >= 40) return { label: 'Neutral', color: 'var(--color-warning)', icon: 'trending_flat' };
  if (rsi >= 30) return { label: 'Bearish', color: 'var(--color-danger)', icon: 'trending_down' };
  return { label: 'Oversold', color: 'var(--color-danger)', icon: 'warning' };
}

function macdSignal(macd: IndicatorData['macd']): { label: string; color: string } {
  if (!macd) return { label: '—', color: 'var(--color-text-muted)' };
  if (Number(macd.histogram) > 0) return { label: 'Bullish', color: 'var(--color-accent)' };
  return { label: 'Bearish', color: 'var(--color-danger)' };
}

export default function TechnicalIndicators({ symbol = 'AAPL' }: Props) {
  const [data, setData] = useState<IndicatorData | null>(null);
  const [activeSymbol, setActiveSymbol] = useState(symbol);
  const [loading, setLoading] = useState(true);
  const [transitioning, setTransitioning] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetchIndicatorsApi(activeSymbol)
      .then((ind) => setData(ind))
      .finally(() => setLoading(false));
  }, [activeSymbol]);

  const handleSymbolChange = (s: string) => {
    if (s === activeSymbol) return;
    setTransitioning(true);
    setTimeout(() => {
      setActiveSymbol(s);
      setTransitioning(false);
    }, 150);
  };

  const symbols = ['AAPL', 'NVDA', 'MSFT', 'GOOGL', 'TSLA'];
  const rsi = data?.rsi_14;
  const rsiSig = rsi != null ? rsiSignal(rsi) : null;
  const macdSig = macdSignal(data?.macd);

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 card-interactive">
      <h3 className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-4 flex items-center gap-2">
        <span className="material-symbols-outlined text-[var(--color-primary)] text-base">analytics</span>
        Technical Indicators
      </h3>

      {/* Symbol pills */}
      <div className="flex gap-1.5 mb-4">
        {symbols.map((s) => (
          <button
            key={s}
            onClick={() => handleSymbolChange(s)}
            className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-all duration-200 ${
              activeSymbol === s
                ? 'bg-[var(--color-primary)] text-white shadow-[0_0_8px_rgba(25,120,229,0.25)]'
                : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] hover:text-[var(--color-heading)]'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-6 text-[var(--color-text-muted)]">
          <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
        </div>
      ) : data ? (
        <div
          className={`space-y-3 transition-all duration-200 ${transitioning ? 'opacity-0 translate-y-1' : 'opacity-100 translate-y-0'}`}
        >
          {/* SMA signals */}
          <div>
            <span className="text-[10px] text-[var(--color-text-muted)] font-medium mb-1.5 block">Moving Averages</span>
            <div className="space-y-1">
              {[
                { label: 'SMA 20', value: data.sma_20 },
                { label: 'SMA 50', value: data.sma_50 },
                { label: 'SMA 200', value: data.sma_200 },
              ].map(({ label, value }) => (
                <div key={label} className="flex justify-between items-center px-2.5 py-1.5 rounded-lg bg-[var(--color-surface-inset)] row-hover">
                  <span className="text-[10px] text-[var(--color-text-muted)]">{label}</span>
                  <span className="text-[10px] font-bold text-[var(--color-heading)] tabular-nums">{value?.toFixed(2) ?? '—'}</span>
                </div>
              ))}
            </div>
          </div>

          {/* RSI gauge */}
          {rsi != null && rsiSig && (
            <div className="px-2.5 py-2.5 rounded-lg bg-[var(--color-surface-inset)]">
              <div className="flex justify-between items-center mb-2">
                <span className="text-[10px] text-[var(--color-text-muted)] flex items-center gap-1">
                  RSI (14)
                </span>
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1"
                  style={{
                    color: rsiSig.color,
                    background: `color-mix(in srgb, ${rsiSig.color} 12%, transparent)`,
                  }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: '11px' }}>{rsiSig.icon}</span>
                  {rsiSig.label}
                </span>
              </div>

              {/* RSI bar with zones */}
              <div className="relative w-full h-2 rounded-full overflow-hidden bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-warning)] to-[var(--color-accent)]">
                {/* Needle indicator */}
                <div
                  className="absolute top-[-2px] w-0.5 h-3 bg-[var(--color-heading)] rounded-full transition-all duration-700 ease-out shadow-sm"
                  style={{ left: `${rsi}%`, transform: 'translateX(-50%)' }}
                />
              </div>
              <div className="flex justify-between mt-1 px-0.5">
                <span className="text-[8px] text-[var(--color-text-muted)]">0</span>
                <span className="text-[10px] font-bold text-[var(--color-heading)] tabular-nums">{rsi.toFixed(1)}</span>
                <span className="text-[8px] text-[var(--color-text-muted)]">100</span>
              </div>
            </div>
          )}

          {/* MACD */}
          {data.macd && (
            <div className="flex justify-between items-center px-2.5 py-2 rounded-lg bg-[var(--color-surface-inset)]">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[var(--color-text-muted)]">MACD</span>
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                  style={{
                    color: macdSig.color,
                    background: `color-mix(in srgb, ${macdSig.color} 12%, transparent)`,
                  }}
                >
                  {macdSig.label}
                </span>
              </div>
              <div className="text-right text-[10px] tabular-nums">
                <span className="text-[var(--color-heading)] font-bold">{safeFixed(data.macd.value)}</span>
                <span className="text-[var(--color-text-muted)] mx-1">/</span>
                <span className="text-[var(--color-text-muted)]">{safeFixed(data.macd.signal)}</span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-[var(--color-text-muted)] text-center py-4">No indicator data</p>
      )}
    </div>
  );
}
