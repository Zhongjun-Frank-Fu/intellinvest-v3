import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface TechnicalIndicator {
  name: string;
  value: number | string;
  signal: string;
  description?: string;
}

function safeFixed(v: unknown, digits = 2): string {
  if (typeof v === 'number' && Number.isFinite(v)) return v.toFixed(digits);
  const n = Number(v);
  if (Number.isFinite(n)) return n.toFixed(digits);
  return String(v ?? '—');
}

function fmtLargeNumber(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v ?? '—');
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SIGNAL_COLORS: Record<string, string> = {
  buy: 'var(--color-accent)',
  'strong buy': 'var(--color-accent)',
  strong_buy: 'var(--color-accent)',
  bullish: 'var(--color-accent)',
  neutral: 'var(--color-text-muted)',
  hold: 'var(--color-warning)',
  sell: 'var(--color-danger)',
  'strong sell': 'var(--color-danger)',
  strong_sell: 'var(--color-danger)',
  bearish: 'var(--color-danger)',
  overbought: 'var(--color-warning)',
  oversold: 'var(--color-primary)',
};

const RECOMMENDATION_STYLES: Record<string, { bg: string; text: string; icon: string }> = {
  'strong buy': { bg: 'bg-[var(--color-accent)]/15', text: 'text-[var(--color-accent)]', icon: 'rocket_launch' },
  strong_buy: { bg: 'bg-[var(--color-accent)]/15', text: 'text-[var(--color-accent)]', icon: 'rocket_launch' },
  buy: { bg: 'bg-[var(--color-accent)]/15', text: 'text-[var(--color-accent)]', icon: 'trending_up' },
  bullish: { bg: 'bg-[var(--color-accent)]/15', text: 'text-[var(--color-accent)]', icon: 'trending_up' },
  hold: { bg: 'bg-[var(--color-warning)]/15', text: 'text-[var(--color-warning)]', icon: 'trending_flat' },
  neutral: { bg: 'bg-[var(--color-warning)]/15', text: 'text-[var(--color-warning)]', icon: 'trending_flat' },
  sell: { bg: 'bg-[var(--color-danger)]/15', text: 'text-[var(--color-danger)]', icon: 'trending_down' },
  bearish: { bg: 'bg-[var(--color-danger)]/15', text: 'text-[var(--color-danger)]', icon: 'trending_down' },
  'strong sell': { bg: 'bg-[var(--color-danger)]/15', text: 'text-[var(--color-danger)]', icon: 'arrow_downward' },
  strong_sell: { bg: 'bg-[var(--color-danger)]/15', text: 'text-[var(--color-danger)]', icon: 'arrow_downward' },
};

/** Mini donut SVG for signal summary */
function SignalDonut({ buy, neutral, sell }: { buy: number; neutral: number; sell: number }) {
  const total = buy + neutral + sell;
  if (total === 0) return null;
  const r = 20, cx = 24, cy = 24, stroke = 5;
  const circ = 2 * Math.PI * r;
  const buyPct = buy / total;
  const neutralPct = neutral / total;
  const sellPct = sell / total;

  return (
    <svg width="48" height="48" viewBox="0 0 48 48" className="shrink-0">
      {/* Sell segment */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-danger)" strokeWidth={stroke}
        strokeDasharray={`${sellPct * circ} ${circ}`}
        strokeDashoffset={0}
        transform={`rotate(-90 ${cx} ${cy})`} opacity="0.7" />
      {/* Neutral segment */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-warning)" strokeWidth={stroke}
        strokeDasharray={`${neutralPct * circ} ${circ}`}
        strokeDashoffset={`${-sellPct * circ}`}
        transform={`rotate(-90 ${cx} ${cy})`} opacity="0.7" />
      {/* Buy segment */}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--color-accent)" strokeWidth={stroke}
        strokeDasharray={`${buyPct * circ} ${circ}`}
        strokeDashoffset={`${-(sellPct + neutralPct) * circ}`}
        transform={`rotate(-90 ${cx} ${cy})`} opacity="0.7" />
      {/* Center count */}
      <text x={cx} y={cy + 1} textAnchor="middle" dominantBaseline="middle" fontSize="11" fontWeight="700" fill="var(--color-heading)">
        {total}
      </text>
    </svg>
  );
}

/** Price range bar showing current price position between support and resistance */
function PriceRangeBar({ price, support, resistance }: { price: number; support: number; resistance: number }) {
  const range = resistance - support;
  if (range <= 0) return null;
  const position = Math.max(0, Math.min(100, ((price - support) / range) * 100));
  return (
    <div className="relative mt-3 mb-1">
      <div className="flex justify-between text-[9px] text-[var(--color-text-faint)] mb-1">
        <span>Support ${support.toFixed(2)}</span>
        <span>Resistance ${resistance.toFixed(2)}</span>
      </div>
      <div className="h-1.5 bg-gradient-to-r from-[var(--color-accent)]/20 via-[var(--color-warning)]/20 to-[var(--color-danger)]/20 rounded-full relative">
        <div
          className="absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-[var(--color-primary)] border-2 border-[var(--color-surface)] shadow-sm shadow-[var(--color-primary)]/30"
          style={{ left: `calc(${position}% - 6px)` }}
        />
      </div>
    </div>
  );
}

export function StockAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const ticker = data.ticker as string | undefined;
  const price = safeNum(data.price);
  const changePct = safeNum(data.change_pct);
  const indicators = Array.isArray(data.indicators) ? data.indicators as TechnicalIndicator[] : [];
  const support = safeNum(data.support);
  const resistance = safeNum(data.resistance);
  const summary = data.summary as string | undefined;
  const recommendation = (data.recommendation ?? data.overall_signal ?? data.signal) as string | undefined;
  const marketCap = data.market_cap as number | string | undefined;
  const peRatio = safeNum(data.pe_ratio);
  const volume = data.volume as number | string | undefined;
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  // Count signals for donut
  const signalCounts = indicators.reduce(
    (acc, ind) => {
      const s = ind.signal.toLowerCase();
      if (s.includes('buy') || s === 'bullish') acc.buy++;
      else if (s.includes('sell') || s === 'bearish') acc.sell++;
      else acc.neutral++;
      return acc;
    },
    { buy: 0, neutral: 0, sell: 0 },
  );

  const recStyle = recommendation ? RECOMMENDATION_STYLES[recommendation.toLowerCase()] ?? RECOMMENDATION_STYLES.neutral : null;

  const priceHeader = ticker && price != null ? (
    <div className="text-right">
      <p className="text-lg font-bold text-[var(--color-heading)] tabular-nums">${price.toFixed(2)}</p>
      {changePct != null && (
        <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
          <span className="material-symbols-outlined" style={{ fontSize: 14 }}>{changePct >= 0 ? 'arrow_drop_up' : 'arrow_drop_down'}</span>
          {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%
        </div>
      )}
    </div>
  ) : undefined;

  return (
    <CardShell icon="candlestick_chart" title={title} subtitle={subtitle} accentColor="primary" headerRight={priceHeader} actions={
      <>
        <CardAction icon="add_circle" label="Add to strategy" variant="primary" onClick={() => sendMessage(`Add ${ticker} to my investment strategy`)} />
        <CardAction icon="compare" label="Compare peers" onClick={() => sendMessage(`Compare ${ticker} with its main competitors`)} />
        <CardAction icon="show_chart" label="Show chart" onClick={() => sendMessage(`Show me a technical chart for ${ticker}`)} />
      </>
    }>
      {/* Recommendation Badge */}
      {recStyle && recommendation && (
        <div className={`flex items-center gap-2 mb-4 px-3 py-2 rounded-lg ${recStyle.bg} border border-current/10`}>
          <span className={`material-symbols-outlined text-base ${recStyle.text}`}>{recStyle.icon}</span>
          <span className={`text-xs font-bold uppercase tracking-wider ${recStyle.text}`}>{recommendation}</span>
          {indicators.length > 0 && (
            <span className="text-[10px] text-[var(--color-text-muted)] ml-auto">
              Based on {indicators.length} indicator{indicators.length > 1 ? 's' : ''}
            </span>
          )}
        </div>
      )}

      {/* Key Metrics Grid */}
      {(marketCap != null || peRatio != null || volume != null) && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          {marketCap != null && (
            <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Market Cap</p>
              <p className="text-xs font-bold text-[var(--color-heading)] mt-0.5">{typeof marketCap === 'number' ? fmtLargeNumber(marketCap) : String(marketCap)}</p>
            </div>
          )}
          {peRatio != null && (
            <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">P/E Ratio</p>
              <p className="text-xs font-bold text-[var(--color-heading)] mt-0.5">{peRatio.toFixed(1)}</p>
            </div>
          )}
          {volume != null && (
            <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
              <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Avg Volume</p>
              <p className="text-xs font-bold text-[var(--color-heading)] mt-0.5">{typeof volume === 'number' ? fmtLargeNumber(volume) : String(volume)}</p>
            </div>
          )}
        </div>
      )}

      {/* Support / Resistance Range */}
      {support != null && resistance != null && price != null && (
        <PriceRangeBar price={price} support={support} resistance={resistance} />
      )}
      {/* Fallback: just show boxes if we don't have all three */}
      {(support != null || resistance != null) && (price == null || support == null || resistance == null) && (
        <div className="flex gap-3 mb-4">
          {support != null && (
            <div className="flex-1 bg-[var(--color-accent)]/10 rounded-lg p-2.5 text-center border border-[var(--color-accent)]/20">
              <p className="text-[10px] text-[var(--color-accent)] uppercase font-bold">Support</p>
              <p className="text-sm font-bold text-[var(--color-accent)]">${support.toFixed(2)}</p>
            </div>
          )}
          {resistance != null && (
            <div className="flex-1 bg-[var(--color-danger)]/10 rounded-lg p-2.5 text-center border border-[var(--color-danger)]/20">
              <p className="text-[10px] text-[var(--color-danger)] uppercase font-bold">Resistance</p>
              <p className="text-sm font-bold text-[var(--color-danger)]">${resistance.toFixed(2)}</p>
            </div>
          )}
        </div>
      )}

      {/* Technical Indicators with Signal Summary */}
      {indicators.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider">Technical Indicators</p>
            {/* Signal Summary Donut */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-[9px]">
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[var(--color-accent)]" />{signalCounts.buy} Buy</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[var(--color-warning)]" />{signalCounts.neutral} Hold</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-[var(--color-danger)]" />{signalCounts.sell} Sell</span>
              </div>
              <SignalDonut buy={signalCounts.buy} neutral={signalCounts.neutral} sell={signalCounts.sell} />
            </div>
          </div>

          <div className="space-y-1.5">
            {indicators.map((ind) => {
              const color = SIGNAL_COLORS[ind.signal.toLowerCase()] ?? 'var(--color-text-muted)';
              const isExpanded = expandedRow === ind.name;
              return (
                <div key={ind.name}>
                  <div
                    className="card-row flex items-center justify-between bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]/50 hover:border-[var(--color-border)] transition-colors cursor-pointer"
                    onClick={() => setExpandedRow(isExpanded ? null : ind.name)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setExpandedRow(isExpanded ? null : ind.name)}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`material-symbols-outlined text-xs transition-transform duration-200 ${isExpanded ? 'rotate-90' : ''}`} style={{ color }}>chevron_right</span>
                      <p className="text-xs font-medium text-[var(--color-heading)]">{ind.name}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{safeFixed(ind.value)}</p>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full" style={{ color, backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }}>{ind.signal}</span>
                    </div>
                  </div>
                  {isExpanded && ind.description && (
                    <div className="ml-6 mt-1 px-3 py-2 text-[11px] text-[var(--color-text-muted)] leading-relaxed bg-[var(--color-surface-inset)]/50 rounded-lg border-l-2 border-[var(--color-primary)]/30">
                      {ind.description}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {summary && (
        <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>
      )}
    </CardShell>
  );
}
