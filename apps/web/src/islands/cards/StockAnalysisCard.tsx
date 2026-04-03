import React, { useState } from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';

interface TechnicalIndicator {
  name: string;
  value: number | string;
  signal: string;
  description?: string;
}

/** Safely format a numeric-ish value to fixed decimals */
function safeFixed(v: unknown, digits = 2): string {
  if (typeof v === 'number' && Number.isFinite(v)) return v.toFixed(digits);
  const n = Number(v);
  if (Number.isFinite(n)) return n.toFixed(digits);
  return String(v ?? '—');
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

const SIGNAL_COLORS: Record<string, string> = {
  buy: 'var(--color-accent)',
  bullish: 'var(--color-accent)',
  neutral: 'var(--color-text-muted)',
  sell: 'var(--color-danger)',
  bearish: 'var(--color-danger)',
  overbought: 'var(--color-warning)',
  oversold: 'var(--color-primary)',
};

export function StockAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const ticker = data.ticker as string | undefined;
  const price = data.price as number | undefined;
  const changePct = data.change_pct as number | undefined;
  const indicators = (data.indicators ?? []) as TechnicalIndicator[];
  const support = data.support as number | undefined;
  const resistance = data.resistance as number | undefined;
  const summary = data.summary as string | undefined;
  const [expandedRow, setExpandedRow] = useState<string | null>(null);

  const priceHeader = ticker && price != null ? (
    <div className="text-right">
      <p className="text-xs text-[var(--color-text-faint)] uppercase font-bold">{ticker}</p>
      <p className="text-lg font-bold text-[var(--color-heading)]">${price.toFixed(2)}</p>
      {changePct != null && (
        <p className={`text-xs font-medium ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
          {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%
        </p>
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
      {/* Support / Resistance */}
      {(support != null || resistance != null) && (
        <div className="flex gap-3 mb-4">
          {support != null && (
            <div className="card-stat flex-1 bg-[var(--color-accent)]/10 rounded-lg p-2.5 text-center border border-[var(--color-accent)]/20">
              <p className="text-[10px] text-[var(--color-accent)] uppercase font-bold">Support</p>
              <p className="text-sm font-bold text-[var(--color-accent)]">${support.toFixed(2)}</p>
            </div>
          )}
          {resistance != null && (
            <div className="card-stat flex-1 bg-[var(--color-danger)]/10 rounded-lg p-2.5 text-center border border-[var(--color-danger)]/20">
              <p className="text-[10px] text-[var(--color-danger)] uppercase font-bold">Resistance</p>
              <p className="text-sm font-bold text-[var(--color-danger)]">${resistance.toFixed(2)}</p>
            </div>
          )}
        </div>
      )}

      {/* Technical Indicators */}
      {indicators.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider">Technical Indicators</p>
          {indicators.map((ind) => {
            const color = SIGNAL_COLORS[ind.signal.toLowerCase()] ?? 'var(--color-text-muted)';
            const isExpanded = expandedRow === ind.name;
            return (
              <div key={ind.name}>
                <div
                  className="card-row flex items-center justify-between bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]"
                  onClick={() => setExpandedRow(isExpanded ? null : ind.name)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setExpandedRow(isExpanded ? null : ind.name)}
                >
                  <div className="flex items-center gap-2">
                    <span className={`material-symbols-outlined text-xs transition-transform ${isExpanded ? 'rotate-90' : ''}`} style={{ color }}>chevron_right</span>
                    <div>
                      <p className="text-xs font-medium text-[var(--color-heading)]">{ind.name}</p>
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-3">
                    <p className="text-xs font-bold text-[var(--color-heading)] tabular-nums">{safeFixed(ind.value)}</p>
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded" style={{ color, backgroundColor: `color-mix(in srgb, ${color} 10%, transparent)` }}>{ind.signal}</span>
                  </div>
                </div>
                {isExpanded && ind.description && (
                  <div className="card-row-detail ml-5 mt-1 px-3 py-2 text-[11px] text-[var(--color-text-muted)] leading-relaxed bg-[var(--color-surface-inset)]/50 rounded-lg border-l-2 border-[var(--color-primary)]/30">
                    {ind.description}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {summary && (
        <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>
      )}
    </CardShell>
  );
}
