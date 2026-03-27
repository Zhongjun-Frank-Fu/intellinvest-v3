import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface NewsItem {
  headline: string;
  source?: string;
  sentiment: string;
  impact?: string;
  tickers?: string[];
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SENTIMENT_STYLE: Record<string, { bg: string; text: string; icon: string }> = {
  bullish: { bg: 'var(--color-accent)', text: 'var(--color-accent)', icon: 'trending_up' },
  bearish: { bg: 'var(--color-danger)', text: 'var(--color-danger)', icon: 'trending_down' },
  neutral: { bg: 'var(--color-text-muted)', text: 'var(--color-text-muted)', icon: 'trending_flat' },
};

export function NewsImpactCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const news = (data.news ?? []) as NewsItem[];
  const overallSentiment = data.overall_sentiment as string | undefined;
  const sentimentScore = data.sentiment_score as number | undefined;
  const [expandedRow, setExpandedRow] = useState<number | null>(null);

  const actions = (
    <>
      <CardAction icon="account_balance" label="Impact on holdings" variant="primary" onClick={() => sendMessage('How does this news affect my holdings?')} />
      <CardAction icon="device_hub" label="Related stocks" onClick={() => sendMessage('Show stocks most affected by this news')} />
      <CardAction icon="psychology" label="Create strategy" onClick={() => sendMessage('Create a strategy based on this news analysis')} />
    </>
  );

  return (
    <CardShell icon="newspaper" title={title} subtitle={subtitle} accentColor="warning" actions={actions}>
      {sentimentScore != null && (
        <div className="mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)] text-center">
          <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Overall Sentiment</p>
          <p className="text-lg font-bold text-[var(--color-heading)] capitalize">{overallSentiment ?? 'neutral'}</p>
          <div className="card-gauge h-2 bg-[var(--color-surface)] rounded-full overflow-hidden mt-2 mx-auto max-w-48">
            <div className="h-full rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-text-muted)] to-[var(--color-accent)]" style={{ width: `${sentimentScore}%` }} />
          </div>
        </div>
      )}

      <div className="space-y-2">
        {news.map((n, i) => {
          const style = SENTIMENT_STYLE[n.sentiment] ?? SENTIMENT_STYLE.neutral;
          return (
            <React.Fragment key={i}>
              <div
                className="card-row bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]"
                onClick={() => setExpandedRow(expandedRow === i ? null : i)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setExpandedRow(expandedRow === i ? null : i)}
              >
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-sm mt-0.5" style={{ color: style.text }}>{style.icon}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-[var(--color-heading)] font-medium leading-relaxed">{n.headline}</p>
                    <div className="flex items-center gap-2 mt-1">
                      {n.source && <span className="text-[10px] text-[var(--color-text-faint)]">{n.source}</span>}
                      {n.impact && <span className="text-[10px] text-[var(--color-text-muted)]">{n.impact}</span>}
                      {n.tickers?.length && (
                        <span className="card-tag text-[10px] font-bold text-[var(--color-primary)]">{n.tickers.join(', ')}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              {expandedRow === i && (
                <div className="card-row-detail ml-5 mt-1 px-3 py-2 text-[11px] text-[var(--color-text-muted)] bg-[var(--color-surface-inset)] rounded-lg border border-[var(--color-border)]">
                  <p>Sentiment: <span className="font-medium capitalize">{n.sentiment}</span>{n.impact ? ` — Impact: ${n.impact}` : ''}</p>
                  {n.tickers?.length ? <p className="mt-1">Related tickers: {n.tickers.join(', ')}</p> : null}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </CardShell>
  );
}
