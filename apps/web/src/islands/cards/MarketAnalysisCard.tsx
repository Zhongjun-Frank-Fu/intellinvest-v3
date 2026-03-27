import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

export function MarketAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const trendBias = data.trend_bias as string | undefined;
  const volatilityRegime = data.volatility_regime as string | undefined;
  const sentimentRegime = data.sentiment_regime as string | undefined;
  const keyDrivers = (data.key_drivers ?? []) as string[];
  const fearGreedIndex = data.fear_greed_index as number | undefined;
  const summary = data.summary as string | undefined;
  const [expandedDriver, setExpandedDriver] = useState<number | null>(null);

  const biasColor = trendBias === 'bullish' ? 'var(--color-accent)' : trendBias === 'bearish' ? 'var(--color-danger)' : 'var(--color-text-muted)';

  return (
    <CardShell icon="analytics" title={title} subtitle={subtitle} accentColor="primary" actions={
      <>
        <CardAction icon="psychology" label="Create strategy" variant="primary" onClick={() => sendMessage('Create a strategy based on current market conditions')} />
        <CardAction icon="grid_view" label="Sector breakdown" onClick={() => sendMessage('Show me a detailed sector analysis')} />
        <CardAction icon="newspaper" label="Latest news" onClick={() => sendMessage('Show me the latest market news and impact')} />
      </>
    }>
      {/* Market Gauges */}
      <div className="grid grid-cols-3 gap-3 mb-5">
        {trendBias && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Trend</p>
            <p className="text-sm font-bold capitalize mt-1" style={{ color: biasColor }}>{trendBias}</p>
          </div>
        )}
        {volatilityRegime && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Volatility</p>
            <p className="text-sm font-bold text-[var(--color-heading)] capitalize mt-1">{volatilityRegime}</p>
          </div>
        )}
        {sentimentRegime && (
          <div className="card-stat bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Sentiment</p>
            <p className="text-sm font-bold text-[var(--color-heading)] capitalize mt-1">{sentimentRegime}</p>
          </div>
        )}
      </div>

      {/* Fear & Greed */}
      {fearGreedIndex != null && (
        <div className="card-gauge mb-5">
          <div className="flex items-center justify-between mb-1">
            <p className="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Fear & Greed Index</p>
            <p className="text-xs font-bold text-[var(--color-heading)]">{fearGreedIndex}</p>
          </div>
          <div className="h-2.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
            <div className="card-gauge-fill h-full rounded-full bg-gradient-to-r from-[var(--color-danger)] via-[var(--color-warning)] to-[var(--color-accent)] transition-all duration-500" style={{ width: `${fearGreedIndex}%` }} />
          </div>
          <div className="flex justify-between text-[9px] text-[var(--color-text-faint)] mt-0.5">
            <span>Extreme Fear</span>
            <span>Extreme Greed</span>
          </div>
        </div>
      )}

      {/* Key Drivers */}
      {keyDrivers.length > 0 && (
        <div className="mb-4">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Key Drivers</p>
          <div className="space-y-1.5">
            {keyDrivers.map((d, i) => (
              <div
                key={i}
                className="card-row flex items-start gap-2 rounded-lg px-2.5 py-1.5 border border-transparent"
                onClick={() => setExpandedDriver(expandedDriver === i ? null : i)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && setExpandedDriver(expandedDriver === i ? null : i)}
              >
                <span className="material-symbols-outlined text-xs text-[var(--color-primary)] mt-0.5 shrink-0">
                  {expandedDriver === i ? 'radio_button_checked' : 'radio_button_unchecked'}
                </span>
                <span className="text-xs text-[var(--color-text-muted)]">{d}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {summary && <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">{summary}</p>}
    </CardShell>
  );
}
