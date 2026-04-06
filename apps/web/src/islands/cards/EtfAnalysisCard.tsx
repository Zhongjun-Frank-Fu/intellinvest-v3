/**
 * EtfAnalysisCard — Dedicated ETF analysis card component.
 *
 * Split from StockAnalysisCard in Step 1 (false alias removal).
 * ETFs have fundamentally different data: expense ratio, AUM, holdings,
 * tracking index, category — none of which overlap with stock indicators.
 */

import React from 'react';
import { CardShell } from './CardShell.js';
import { CardAction } from './CardAction.js';
import { useCardActions } from './useCardActions.js';
import { safeNum } from './safeNum.js';

// ─── i18n ──────────────────────────────────────────────────────────────────

const I18N = {
  expenseRatio: '费率',
  aum: '管理规模',
  holdingsCount: '持仓数量',
  category: '分类',
  trackingIndex: '跟踪指数',
  topHoldings: '前十持仓',
  weight: '权重',
  compareEtfs: '对比 ETF',
  showChart: '查看走势',
  addToPortfolio: '加入组合',
} as const;

// ─── Helpers ───────────────────────────────────────────────────────────────

function fmtLargeNumber(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v ?? '—');
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

// ─── Types ─────────────────────────────────────────────────────────────────

interface TopHolding {
  ticker: string;
  name?: string;
  weight: number;
}

interface Props {
  data: Record<string, unknown>;
  title: string;
  subtitle?: string;
}

// ─── Component ─────────────────────────────────────────────────────────────

export function EtfAnalysisCard({ data, title, subtitle }: Props) {
  const { sendMessage } = useCardActions();
  const symbol = (data.symbol ?? data.ticker) as string | undefined;
  const price = safeNum(data.price);
  const changePct = safeNum(data.change_pct);
  const expenseRatio = safeNum(data.expense_ratio);
  const aum = data.aum as number | string | undefined;
  const holdingsCount = safeNum(data.holdings_count);
  const category = data.category as string | undefined;
  const trackingIndex = data.tracking_index as string | undefined;
  const topHoldings = Array.isArray(data.top_holdings) ? data.top_holdings as TopHolding[] : [];
  const dividendYield = safeNum(data.dividend_yield);
  const summary = data.summary as string | undefined;

  const priceHeader = symbol && price != null ? (
    <div className="text-right">
      <p className="text-lg font-bold text-[var(--color-heading)] tabular-nums">${price.toFixed(2)}</p>
      {changePct != null && (
        <div className={`flex items-center justify-end gap-0.5 text-xs font-semibold ${changePct >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}`}>
          <span className="material-symbols-outlined" style={{ fontSize: 14 }} aria-hidden="true">{changePct >= 0 ? 'arrow_drop_up' : 'arrow_drop_down'}</span>
          {changePct >= 0 ? '+' : ''}{changePct.toFixed(2)}%
        </div>
      )}
    </div>
  ) : undefined;

  return (
    <CardShell icon="account_balance" title={title} subtitle={subtitle ?? symbol} accentColor="primary" headerRight={priceHeader} actions={
      <>
        <CardAction icon="compare" label={I18N.compareEtfs} onClick={() => sendMessage(`Compare ${symbol} with similar ETFs`)} />
        <CardAction icon="show_chart" label={I18N.showChart} onClick={() => sendMessage(`Show chart for ${symbol}`)} />
        <CardAction icon="add_circle" label={I18N.addToPortfolio} variant="primary" onClick={() => sendMessage(`Add ${symbol} to my portfolio`)} />
      </>
    }>
      {/* Key Metrics Grid */}
      <div className="grid grid-cols-3 gap-2 mb-4">
        {expenseRatio != null && (
          <div className={`bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border ${expenseRatio > 0.5 ? 'border-[var(--color-warning)]/30' : 'border-[var(--color-accent)]/20'}`}>
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">{I18N.expenseRatio}</p>
            <p className={`text-sm font-bold mt-0.5 tabular-nums ${expenseRatio > 0.5 ? 'text-[var(--color-warning)]' : 'text-[var(--color-accent)]'}`}>
              {expenseRatio.toFixed(2)}%
            </p>
          </div>
        )}
        {aum != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">{I18N.aum}</p>
            <p className="text-sm font-bold text-[var(--color-heading)] mt-0.5 tabular-nums">
              {typeof aum === 'number' ? fmtLargeNumber(aum) : String(aum)}
            </p>
          </div>
        )}
        {holdingsCount != null && (
          <div className="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
            <p className="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">{I18N.holdingsCount}</p>
            <p className="text-sm font-bold text-[var(--color-heading)] mt-0.5 tabular-nums">{holdingsCount}</p>
          </div>
        )}
      </div>

      {/* Dividend Yield (if applicable) */}
      {dividendYield != null && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          <div className="bg-[var(--color-accent)]/8 rounded-lg p-2.5 text-center border border-[var(--color-accent)]/15">
            <p className="text-[9px] text-[var(--color-accent)] uppercase font-bold">Yield</p>
            <p className="text-sm font-bold text-[var(--color-accent)] mt-0.5 tabular-nums">{dividendYield.toFixed(2)}%</p>
          </div>
        </div>
      )}

      {/* Category + Index Info */}
      {(category || trackingIndex) && (
        <div className="flex gap-2 mb-4 flex-wrap">
          {category && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)] border border-[var(--color-primary)]/15">
              <span className="material-symbols-outlined" style={{ fontSize: 12 }} aria-hidden="true">category</span>
              {category}
            </span>
          )}
          {trackingIndex && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-full bg-[var(--color-surface-inset)] text-[var(--color-text-muted)] border border-[var(--color-border)]/50">
              <span className="material-symbols-outlined" style={{ fontSize: 12 }} aria-hidden="true">trending_up</span>
              {I18N.trackingIndex}: {trackingIndex}
            </span>
          )}
        </div>
      )}

      {/* Top Holdings List */}
      {topHoldings.length > 0 && (
        <div className="mt-3">
          <p className="text-[9px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">{I18N.topHoldings}</p>
          <div className="space-y-1">
            {topHoldings.slice(0, 10).map((h, i) => (
              <div key={i} className="flex items-center gap-2 bg-[var(--color-surface-inset)] rounded-lg px-3 py-1.5 border border-[var(--color-border)]/30">
                <span className="text-[10px] text-[var(--color-text-faint)] w-4 tabular-nums">{i + 1}</span>
                <span className="text-xs font-bold text-[var(--color-primary)] w-14">{h.ticker}</span>
                {h.name && <span className="text-[11px] text-[var(--color-text-muted)] flex-1 truncate">{h.name}</span>}
                <div className="flex items-center gap-1.5 ml-auto">
                  <div className="w-16 h-1.5 bg-[var(--color-surface)] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
                      style={{ width: `${Math.min(h.weight * 10, 100)}%`, opacity: 0.6 + (h.weight / 20) }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-[var(--color-heading)] tabular-nums w-12 text-right">
                    {h.weight.toFixed(1)}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {summary && (
        <p className="text-xs text-[var(--color-text-muted)] mt-4 leading-relaxed">{summary}</p>
      )}
    </CardShell>
  );
}
