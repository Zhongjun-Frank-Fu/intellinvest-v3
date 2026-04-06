/**
 * WatchlistViewCard — Displays watchlist symbols with real-time quotes.
 *
 * Split from StockAnalysisCard in Step 1 (false alias removal).
 * Watchlists show a multi-symbol table with mini sparkline indicators,
 * price alerts, and quick-action buttons — a fundamentally different
 * layout from single-stock deep analysis.
 */

import React from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

// ─── i18n ──────────────────────────────────────────────────────────────────

const I18N = {
  symbol: '代码',
  price: '价格',
  change: '涨跌',
  alert: '提醒',
  noSymbols: '自选列表为空',
  addSymbol: '添加自选股',
  analyzeAll: '批量分析',
  manageAlerts: '管理提醒',
  activeAlerts: '个活跃提醒',
} as const;

// ─── Types ─────────────────────────────────────────────────────────────────

interface WatchlistQuote {
  symbol: string;
  name?: string;
  price?: number | null;
  change_pct?: number | null;
  volume?: number | string | null;
  signal?: string | null;
}

interface WatchlistAlert {
  symbol: string;
  type: 'price_above' | 'price_below' | 'change_pct' | 'volume';
  threshold: number;
  triggered?: boolean;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function fmtCompact(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
  return String(n);
}

const SIGNAL_BADGE: Record<string, { color: string; icon: string }> = {
  buy: { color: 'var(--color-accent)', icon: 'arrow_upward' },
  strong_buy: { color: 'var(--color-accent)', icon: 'rocket_launch' },
  sell: { color: 'var(--color-danger)', icon: 'arrow_downward' },
  strong_sell: { color: 'var(--color-danger)', icon: 'trending_down' },
  neutral: { color: 'var(--color-warning)', icon: 'trending_flat' },
  hold: { color: 'var(--color-warning)', icon: 'trending_flat' },
};

// ─── Component ─────────────────────────────────────────────────────────────

export function WatchlistViewCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();

  // Parse quotes — support both quotes[] and symbols[] + quotes map
  const rawQuotes = Array.isArray(data.quotes) ? data.quotes as Array<Record<string, unknown>> : [];
  const rawSymbols = Array.isArray(data.symbols) ? data.symbols as string[] : [];
  const rawAlerts = Array.isArray(data.alerts) ? data.alerts as WatchlistAlert[] : [];

  const quotes: WatchlistQuote[] = rawQuotes.length > 0
    ? rawQuotes.map(q => ({
        symbol: String(q.symbol ?? q.ticker ?? ''),
        name: q.name as string | undefined,
        price: safeNum(q.price),
        change_pct: safeNum(q.change_pct ?? q.changePct),
        volume: q.volume as number | string | null,
        signal: q.signal as string | null,
      }))
    : rawSymbols.map(s => ({ symbol: s }));

  const activeAlerts = rawAlerts.filter(a => !a.triggered).length;
  const allSymbols = quotes.map(q => q.symbol).filter(Boolean);

  return (
    <CardShell icon="bookmark" title={title} subtitle={subtitle ?? `${quotes.length} symbols`} accentColor="primary" actions={
      <>
        <CardAction icon="add_circle" label={I18N.addSymbol} variant="primary" onClick={() => sendMessage('Add a stock to my watchlist')} />
        {allSymbols.length >= 2 && (
          <CardAction icon="analytics" label={I18N.analyzeAll} onClick={() => sendMessage(`Compare ${allSymbols.slice(0, 5).join(' ')}`)} />
        )}
        {activeAlerts > 0 && (
          <CardAction icon="notifications" label={I18N.manageAlerts} onClick={() => sendMessage('Show my price alerts')} />
        )}
      </>
    }>
      {/* Alert summary badge */}
      {activeAlerts > 0 && (
        <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg bg-[var(--color-primary)]/8 border border-[var(--color-primary)]/15">
          <span className="material-symbols-outlined text-sm text-[var(--color-primary)]" aria-hidden="true">notifications_active</span>
          <span className="text-xs text-[var(--color-primary)] font-medium">{activeAlerts} {I18N.activeAlerts}</span>
        </div>
      )}

      {/* Watchlist Table */}
      {quotes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <span className="material-symbols-outlined text-3xl text-[var(--color-text-faint)] mb-2" aria-hidden="true">bookmark_border</span>
          <p className="text-sm text-[var(--color-text-muted)]">{I18N.noSymbols}</p>
        </div>
      ) : (
        <div className="space-y-1">
          {/* Header */}
          <div className="flex items-center gap-2 px-3 py-1 text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider">
            <span className="w-14">{I18N.symbol}</span>
            <span className="flex-1" />
            <span className="w-16 text-right">{I18N.price}</span>
            <span className="w-16 text-right">{I18N.change}</span>
            <span className="w-10 text-right">Vol</span>
          </div>

          {/* Rows */}
          {quotes.map((q, i) => {
            const pct = q.change_pct;
            const isUp = pct != null && pct >= 0;
            const signal = q.signal ? SIGNAL_BADGE[q.signal.toLowerCase()] : null;
            const hasAlert = rawAlerts.some(a => a.symbol === q.symbol && !a.triggered);

            return (
              <div
                key={i}
                className="flex items-center gap-2 bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]/30 hover:border-[var(--color-border)] transition-colors cursor-pointer"
                role="button"
                tabIndex={0}
                onClick={() => sendMessage(`Analyze ${q.symbol}`)}
                onKeyDown={(e) => e.key === 'Enter' && sendMessage(`Analyze ${q.symbol}`)}
                aria-label={`Analyze ${q.symbol}`}
              >
                {/* Symbol + Name */}
                <div className="flex items-center gap-2 min-w-0">
                  {signal && (
                    <span className="material-symbols-outlined" style={{ fontSize: 14, color: signal.color }} aria-hidden="true">
                      {signal.icon}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-[var(--color-primary)]">{q.symbol}</span>
                      {hasAlert && (
                        <span className="material-symbols-outlined text-[var(--color-warning)]" style={{ fontSize: 12 }} aria-hidden="true">
                          notifications
                        </span>
                      )}
                    </div>
                    {q.name && <p className="text-[10px] text-[var(--color-text-faint)] truncate max-w-[120px]">{q.name}</p>}
                  </div>
                </div>

                <span className="flex-1" />

                {/* Price */}
                <span className="text-xs font-bold text-[var(--color-heading)] tabular-nums w-16 text-right">
                  {q.price != null ? `$${q.price.toFixed(2)}` : '—'}
                </span>

                {/* Change */}
                <span className={`text-[11px] font-bold tabular-nums w-16 text-right ${isUp ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
                  {pct != null ? `${isUp ? '+' : ''}${pct.toFixed(2)}%` : '—'}
                </span>

                {/* Volume */}
                <span className="text-[10px] text-[var(--color-text-faint)] tabular-nums w-10 text-right">
                  {q.volume != null ? fmtCompact(q.volume) : '—'}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </CardShell>
  );
}
