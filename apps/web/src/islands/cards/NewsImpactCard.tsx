import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

interface NewsItem {
  headline: string;
  source?: string;
  source_url?: string;
  sentiment: string;
  impact?: string;
  impact_score?: number;
  tickers?: string[];
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SENTIMENT_STYLE: Record<string, { color: string; icon: string; label: string }> = {
  bullish: { color: 'var(--color-accent)', icon: 'trending_up', label: 'Bullish' },
  bearish: { color: 'var(--color-danger)', icon: 'trending_down', label: 'Bearish' },
  neutral: { color: 'var(--color-text-muted)', icon: 'trending_flat', label: 'Neutral' },
};

const IMPACT_LEVEL: Record<string, { color: string; icon: string; width: number }> = {
  high: { color: 'var(--color-danger)', icon: 'priority_high', width: 90 },
  medium: { color: 'var(--color-warning)', icon: 'remove', width: 55 },
  low: { color: 'var(--color-text-muted)', icon: 'expand_more', width: 25 },
};

/** Sentiment gauge — semicircular arc */
function SentimentGauge({ score }: { score: number }) {
  const r = 40, cx = 48, cy = 44, strokeW = 8;
  const circ = Math.PI * r;
  const fill = (score / 100) * circ;
  const color = score <= 30 ? 'var(--color-danger)' : score <= 60 ? 'var(--color-warning)' : 'var(--color-accent)';
  const label = score <= 25 ? 'Very Bearish' : score <= 40 ? 'Bearish' : score <= 60 ? 'Mixed' : score <= 75 ? 'Bullish' : 'Very Bullish';

  return (
    <div className="flex flex-col items-center">
      <svg width="96" height="56" viewBox="0 0 96 56">
        <defs>
          <linearGradient id="sentGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--color-danger)" />
            <stop offset="50%" stopColor="var(--color-warning)" />
            <stop offset="100%" stopColor="var(--color-accent)" />
          </linearGradient>
        </defs>
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="var(--color-surface-inset)" strokeWidth={strokeW} strokeLinecap="round" />
        <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none" stroke="url(#sentGrad)" strokeWidth={strokeW} strokeLinecap="round"
          strokeDasharray={`${fill} ${circ}`}
          style={{ transition: 'stroke-dasharray 0.8s ease-out' }} />
        <text x={cx} y={cy - 10} textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--color-heading)">{score}</text>
      </svg>
      <div className="flex justify-between w-full px-1 -mt-0.5">
        <span className="text-[7px] text-[var(--color-danger)] font-bold">Bearish</span>
        <span className="text-[9px] font-bold" style={{ color }}>{label}</span>
        <span className="text-[7px] text-[var(--color-accent)] font-bold">Bullish</span>
      </div>
    </div>
  );
}

export function NewsImpactCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const news = (Array.isArray(data.news) ? data.news : []) as NewsItem[];
  const overallSentiment = data.overall_sentiment as string | undefined;
  const sentimentScore = safeNum(data.sentiment_score);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);

  // Count sentiments
  const sentCounts = { bullish: 0, bearish: 0, neutral: 0 };
  for (const n of news) {
    const s = n.sentiment as keyof typeof sentCounts;
    if (s in sentCounts) sentCounts[s]++;
  }

  // Collect all unique affected tickers
  const allTickers = [...new Set(news.flatMap(n => n.tickers ?? []))];

  const actions = (
    <>
      <CardAction icon="account_balance" label="Impact on holdings" variant="primary" onClick={() => sendMessage('How does this news affect my holdings?')} />
      <CardAction icon="device_hub" label="Related stocks" onClick={() => sendMessage('Show stocks most affected by this news')} />
      <CardAction icon="psychology" label="Create strategy" onClick={() => sendMessage('Create a strategy based on this news analysis')} />
    </>
  );

  return (
    <CardShell icon="newspaper" title={title} subtitle={subtitle} accentColor="warning" actions={actions}>
      {/* Sentiment Gauge */}
      {sentimentScore != null && (
        <div className="mb-4">
          <SentimentGauge score={sentimentScore} />
        </div>
      )}

      {/* Sentiment breakdown + affected tickers */}
      <div className="flex gap-2 mb-4">
        <div className="flex-1 bg-[var(--color-surface-inset)] rounded-lg p-2.5 border border-[var(--color-border)]/50">
          <div className="flex justify-between">
            {([['bullish', sentCounts.bullish, 'var(--color-accent)'], ['neutral', sentCounts.neutral, 'var(--color-text-muted)'], ['bearish', sentCounts.bearish, 'var(--color-danger)']] as const).map(([label, count, color]) => (
              <div key={label} className="text-center px-2">
                <p className="text-sm font-bold" style={{ color: color as string }}>{count}</p>
                <p className="text-[8px] uppercase font-bold" style={{ color: color as string }}>{label}</p>
              </div>
            ))}
          </div>
        </div>
        {allTickers.length > 0 && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 border border-[var(--color-border)]/50 flex flex-wrap items-center gap-1 max-w-[120px]">
            {allTickers.slice(0, 6).map((t, i) => (
              <span key={i} className="text-[9px] font-bold text-[var(--color-primary)] bg-[var(--color-primary)]/10 px-1.5 py-0.5 rounded">{t}</span>
            ))}
            {allTickers.length > 6 && <span className="text-[8px] text-[var(--color-text-faint)]">+{allTickers.length - 6}</span>}
          </div>
        )}
      </div>

      {/* News Items with Impact Bars */}
      <div className="space-y-2">
        {news.map((n, i) => {
          const style = SENTIMENT_STYLE[n.sentiment] ?? SENTIMENT_STYLE.neutral;
          const impactConfig = IMPACT_LEVEL[(n.impact ?? 'medium').toLowerCase()] ?? IMPACT_LEVEL.medium;
          const impactWidth = n.impact_score != null ? n.impact_score : impactConfig.width;

          return (
            <React.Fragment key={i}>
              <div
                className="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]/30 hover:border-[var(--color-border)]/60 transition-colors cursor-pointer"
                onClick={() => setExpandedRow(expandedRow === i ? null : i)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setExpandedRow(expandedRow === i ? null : i)}
              >
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-sm mt-0.5 shrink-0" style={{ color: style.color }}>{style.icon}</span>
                  <div className="flex-1 min-w-0">
                    {n.source_url ? (
                      <a href={n.source_url} target="_blank" rel="noopener noreferrer"
                        className="text-[11px] text-[var(--color-heading)] font-medium leading-relaxed hover:text-[var(--color-primary)] transition-colors inline-flex items-center gap-1 group"
                        onClick={(e) => e.stopPropagation()}>
                        {n.headline}
                        <span className="material-symbols-outlined text-[var(--color-text-faint)] group-hover:text-[var(--color-primary)] transition-colors shrink-0" style={{ fontSize: 9 }}>open_in_new</span>
                      </a>
                    ) : (
                      <p className="text-[11px] text-[var(--color-heading)] font-medium leading-relaxed">{n.headline}</p>
                    )}
                    {/* Impact severity bar */}
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-[8px] text-[var(--color-text-faint)] uppercase font-bold w-10">Impact</span>
                      <div className="flex-1 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-300" style={{
                          width: `${impactWidth}%`,
                          backgroundColor: impactConfig.color,
                          opacity: 0.65,
                        }} />
                      </div>
                      <span className="text-[9px] font-bold capitalize" style={{ color: impactConfig.color }}>
                        {n.impact ?? 'Medium'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      {n.source && <span className="text-[9px] text-[var(--color-text-faint)]">{n.source}</span>}
                      {n.tickers?.map((t, j) => (
                        <span key={j} className="text-[8px] font-bold text-[var(--color-primary)]">{t}</span>
                      ))}
                      <span className="ml-auto material-symbols-outlined text-[10px] text-[var(--color-text-faint)]">
                        {expandedRow === i ? 'expand_less' : 'expand_more'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              {expandedRow === i && (
                <div className="ml-6 px-3 py-2 text-[11px] text-[var(--color-text-muted)] bg-[var(--color-surface-inset)] rounded-lg border border-[var(--color-border)]/30">
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1">
                      <span className="text-[9px] text-[var(--color-text-faint)]">Sentiment:</span>
                      <span className="font-bold capitalize" style={{ color: style.color }}>{n.sentiment}</span>
                    </div>
                    {n.impact && (
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] text-[var(--color-text-faint)]">Impact:</span>
                        <span className="font-bold capitalize" style={{ color: impactConfig.color }}>{n.impact}</span>
                      </div>
                    )}
                  </div>
                  {n.tickers?.length ? <p className="mt-1 text-[10px]">Affected: <span className="font-bold text-[var(--color-primary)]">{n.tickers.join(', ')}</span></p> : null}
                  {n.source_url && (
                    <a href={n.source_url} target="_blank" rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-[10px] text-[var(--color-primary)] hover:text-[var(--color-accent)] transition-colors font-semibold">
                      <span className="material-symbols-outlined" style={{ fontSize: 12 }}>open_in_new</span>
                      Read original article
                    </a>
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </CardShell>
  );
}
