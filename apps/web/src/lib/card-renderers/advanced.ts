/**
 * Advanced Card Renderers — Sprint 4 new card types.
 * comparison_table, backtest_result, watchlist_card, dividend_analysis, macro_dashboard
 */
import { escapeHtml } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;
const pct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
const usd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function renderComparisonTable(cd: CardData): string {
  const d = cd.data as Record<string, unknown>;
  const stocks = (d.stocks ?? []) as Array<Record<string, unknown>>;
  if (!stocks.length) {
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
      <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-3 flex items-center gap-2">
        <span class="material-symbols-outlined text-sm">compare_arrows</span> ${esc(cd.title)}</h4>
      <p class="text-xs text-[var(--color-text-muted)]">${esc(String(d.summary ?? 'No comparison data available.'))}</p></div>`;
  }

  const metrics = ['price', 'change_pct', 'pe_ratio', 'ps_ratio', 'market_cap', 'revenue_growth', 'dividend_yield', 'rsi', 'signal'];
  const labels: Record<string, string> = {
    price: 'Price', change_pct: 'Change', pe_ratio: 'P/E', ps_ratio: 'P/S',
    market_cap: 'Market Cap', revenue_growth: 'Rev Growth', dividend_yield: 'Div Yield', rsi: 'RSI', signal: 'Signal',
  };

  const headers = stocks.map(s => `<th class="px-3 py-2 text-right font-bold text-[var(--color-heading)]">${esc(String(s.ticker ?? s.symbol ?? ''))}</th>`).join('');
  const rows = metrics.filter(m => stocks.some(s => s[m] != null)).map(m => {
    const cells = stocks.map(s => {
      const v = s[m];
      if (v == null) return '<td class="px-3 py-1.5 text-right text-[var(--color-text-faint)]">—</td>';
      if (m === 'price') return `<td class="px-3 py-1.5 text-right font-medium text-[var(--color-heading)]">${usd(Number(v))}</td>`;
      if (m === 'change_pct') return `<td class="px-3 py-1.5 text-right font-medium ${Number(v) >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}">${pct(Number(v))}</td>`;
      if (m === 'signal') return `<td class="px-3 py-1.5 text-right"><span class="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${String(v).toLowerCase() === 'buy' ? 'bg-[var(--color-accent)]/20 text-[var(--color-accent)]' : String(v).toLowerCase() === 'sell' ? 'bg-[var(--color-danger)]/20 text-[var(--color-danger)]' : 'bg-[var(--color-warning)]/20 text-[var(--color-warning)]'}">${esc(String(v))}</span></td>`;
      if (typeof v === 'number') return `<td class="px-3 py-1.5 text-right text-[var(--color-heading)]">${v.toFixed(2)}</td>`;
      return `<td class="px-3 py-1.5 text-right text-[var(--color-heading)]">${esc(String(v))}</td>`;
    }).join('');
    return `<tr class="border-b border-[var(--color-border)]/50"><td class="px-3 py-1.5 text-[10px] uppercase font-bold text-[var(--color-text-faint)]">${labels[m] ?? m}</td>${cells}</tr>`;
  }).join('');

  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">compare_arrows</span> ${esc(cd.title)}</h4>
    ${d.summary ? `<p class="text-xs text-[var(--color-text-muted)] mb-4">${esc(String(d.summary))}</p>` : ''}
    <div class="overflow-x-auto"><table class="w-full text-xs">
      <thead><tr class="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
        <th class="px-3 py-2 text-left">Metric</th>${headers}</tr></thead>
      <tbody>${rows}</tbody></table></div></div>`;
}

function renderBacktestResult(cd: CardData): string {
  const d = cd.data as Record<string, unknown>;
  const metrics = [
    { label: 'Total Return', value: d.total_return != null ? pct(Number(d.total_return)) : '—', color: Number(d.total_return ?? 0) >= 0 ? 'accent' : 'danger' },
    { label: 'Annual Return', value: d.annual_return != null ? pct(Number(d.annual_return)) : '—', color: 'primary' },
    { label: 'Max Drawdown', value: d.max_drawdown != null ? pct(Number(d.max_drawdown)) : '—', color: 'danger' },
    { label: 'Sharpe Ratio', value: d.sharpe_ratio != null ? Number(d.sharpe_ratio).toFixed(2) : '—', color: 'primary' },
    { label: 'Win Rate', value: d.win_rate != null ? pct(Number(d.win_rate)) : '—', color: 'accent' },
    { label: 'Total Trades', value: d.total_trades != null ? String(d.total_trades) : '—', color: 'text-muted' },
  ].filter(m => m.value !== '—');

  const grid = metrics.map(m => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center">
    <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-1">${m.label}</p>
    <p class="text-sm font-bold text-[var(--color-${m.color})]">${m.value}</p></div>`).join('');

  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">query_stats</span> ${esc(cd.title)}</h4>
    ${d.period ? `<p class="text-xs text-[var(--color-text-muted)] mb-3">Period: ${esc(String(d.period))}</p>` : ''}
    <div class="grid grid-cols-3 gap-2 mb-4">${grid}</div>
    ${d.summary ? `<p class="text-xs text-[var(--color-text-muted)]">${esc(String(d.summary))}</p>` : ''}</div>`;
}

function renderWatchlistCard(cd: CardData): string {
  const d = cd.data as Record<string, unknown>;
  const items = (d.items ?? d.stocks ?? []) as Array<Record<string, unknown>>;

  const rows = items.map(item => {
    const change = Number(item.change_pct ?? 0);
    return `<div class="flex items-center justify-between py-2 border-b border-[var(--color-border)]/30 last:border-0">
      <div><p class="font-medium text-sm text-[var(--color-heading)]">${esc(String(item.ticker ?? item.symbol ?? ''))}</p>
        <p class="text-[10px] text-[var(--color-text-faint)]">${esc(String(item.name ?? ''))}</p></div>
      <div class="text-right">
        <p class="text-sm font-medium text-[var(--color-heading)]">${item.price != null ? usd(Number(item.price)) : '—'}</p>
        <p class="text-[10px] font-bold ${change >= 0 ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'}">${pct(change)}</p></div></div>`;
  }).join('');

  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">visibility</span> ${esc(cd.title)}</h4>
    <div>${rows || '<p class="text-xs text-[var(--color-text-muted)]">No items in watchlist.</p>'}</div></div>`;
}

function renderDividendAnalysis(cd: CardData): string {
  const d = cd.data as Record<string, unknown>;
  const history = (d.history ?? []) as Array<Record<string, unknown>>;

  const metrics = `<div class="grid grid-cols-3 gap-2 mb-4">
    ${d.yield != null ? `<div class="bg-[var(--color-accent)]/10 rounded-lg p-3 text-center"><p class="text-[10px] text-[var(--color-accent)] uppercase font-bold">Yield</p><p class="text-sm font-bold text-[var(--color-accent)]">${Number(d.yield).toFixed(2)}%</p></div>` : ''}
    ${d.payout_ratio != null ? `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center"><p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Payout</p><p class="text-sm font-bold text-[var(--color-heading)]">${Number(d.payout_ratio).toFixed(1)}%</p></div>` : ''}
    ${d.growth_5y != null ? `<div class="bg-[var(--color-primary)]/10 rounded-lg p-3 text-center"><p class="text-[10px] text-[var(--color-primary)] uppercase font-bold">5Y Growth</p><p class="text-sm font-bold text-[var(--color-primary)]">${pct(Number(d.growth_5y))}</p></div>` : ''}
  </div>`;

  const historyRows = history.slice(0, 8).map(h => `<div class="flex justify-between py-1.5 border-b border-[var(--color-border)]/30">
    <span class="text-xs text-[var(--color-text-muted)]">${esc(String(h.date ?? ''))}</span>
    <span class="text-xs font-medium text-[var(--color-heading)]">${h.amount != null ? usd(Number(h.amount)) : '—'}</span></div>`).join('');

  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">payments</span> ${esc(cd.title)}</h4>
    ${metrics}
    ${historyRows ? `<p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Dividend History</p>${historyRows}` : ''}
    ${d.summary ? `<p class="text-xs text-[var(--color-text-muted)] mt-3">${esc(String(d.summary))}</p>` : ''}</div>`;
}

function renderMacroDashboard(cd: CardData): string {
  const d = cd.data as Record<string, unknown>;
  const indicators = (d.indicators ?? []) as Array<Record<string, unknown>>;

  const grid = indicators.map(ind => {
    const trend = String(ind.trend ?? '').toLowerCase();
    const trendColor = trend === 'up' || trend === 'positive' ? 'accent' : trend === 'down' || trend === 'negative' ? 'danger' : 'warning';
    const trendIcon = trend === 'up' || trend === 'positive' ? 'trending_up' : trend === 'down' || trend === 'negative' ? 'trending_down' : 'trending_flat';
    return `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3">
      <div class="flex justify-between items-start mb-1">
        <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">${esc(String(ind.name ?? ''))}</p>
        <span class="material-symbols-outlined text-sm text-[var(--color-${trendColor})]">${trendIcon}</span></div>
      <p class="text-sm font-bold text-[var(--color-heading)]">${esc(String(ind.value ?? ''))}</p>
      ${ind.change != null ? `<p class="text-[10px] font-bold text-[var(--color-${trendColor})]">${pct(Number(ind.change))}</p>` : ''}</div>`;
  }).join('');

  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">public</span> ${esc(cd.title)}</h4>
    ${d.summary ? `<p class="text-xs text-[var(--color-text-muted)] mb-4">${esc(String(d.summary))}</p>` : ''}
    <div class="grid grid-cols-2 gap-2">${grid || '<p class="text-xs text-[var(--color-text-muted)]">No macro data available.</p>'}</div></div>`;
}

/**
 * P4-2: Prompt guide HTML fallback — renders guide items as clickable tiles.
 * Primary rendering uses the React PromptGuideCard; this is the HTML fallback.
 */
function renderPromptGuide(cd: CardData): string {
  const d = cd.data as Record<string, unknown>;
  const items = (d.items ?? d.guides ?? []) as Array<Record<string, unknown>>;

  const tiles = items.map(item => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 flex items-start gap-3 border border-[var(--color-border)]/50">
    <span class="material-symbols-outlined text-base text-[var(--color-primary)] mt-0.5">${esc(String(item.icon ?? 'lightbulb'))}</span>
    <div>
      <p class="text-sm font-medium text-[var(--color-heading)]">${esc(String(item.label ?? ''))}</p>
      <p class="text-xs text-[var(--color-text-muted)] mt-0.5">${esc(String(item.description ?? ''))}</p>
    </div>
  </div>`).join('');

  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">auto_awesome</span> ${esc(cd.title)}</h4>
    ${cd.subtitle ? `<p class="text-xs text-[var(--color-text-muted)] mb-4">${esc(cd.subtitle)}</p>` : ''}
    <div class="grid gap-2">${tiles || '<p class="text-xs text-[var(--color-text-muted)]">No guide items available.</p>'}</div></div>`;
}

export const advancedRenderers: Record<string, (cd: CardData) => string> = {
  comparison_table: renderComparisonTable,
  backtest_result: renderBacktestResult,
  // P4-1: watchlist_card removed — no React component; feature not yet implemented
  dividend_analysis: renderDividendAnalysis,
  macro_dashboard: renderMacroDashboard,
  // P4-2: prompt_guide HTML fallback renderer
  prompt_guide: renderPromptGuide,
};
