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
  const initialCapital = d.initial_capital as number | undefined;
  const finalCapital = d.final_capital as number | undefined;
  const benchmark = d.benchmark as string | undefined;
  const benchmarkReturn = d.benchmark_return as number | undefined;
  const equityCurve = (d.equity_curve ?? []) as Array<{ date: string; value: number; benchmark_value?: number }>;
  const monthlyReturns = (d.monthly_returns ?? []) as Array<{ month: string; return_pct: number }>;
  const drawdowns = (d.drawdowns ?? []) as Array<{ start: string; end?: string; depth_pct: number; recovery_days?: number }>;
  const trades = (d.trades ?? []) as Array<{ date: string; ticker: string; action: string; price: number; quantity?: number; pnl?: number; pnl_pct?: number }>;

  const clr = (v: number) => v >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

  // Subtitle line
  const subtitleParts = [d.strategy_name, d.period, initialCapital != null ? `${usd(initialCapital)} initial` : null].filter(Boolean);
  const subtitleHtml = subtitleParts.length > 0 || cd.subtitle
    ? `<p class="text-xs text-[var(--color-text-muted)] mb-3">${esc(cd.subtitle ?? subtitleParts.join(' · '))}</p>` : '';

  // Capital summary bar
  let capitalHtml = '';
  if (initialCapital != null && finalCapital != null) {
    const benchHtml = benchmark != null && benchmarkReturn != null
      ? `<div style="width:1px;height:2rem;background:var(--color-border)"></div>
         <div style="flex:1;text-align:center"><p class="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">${esc(benchmark)}</p>
         <p class="text-sm font-bold" style="color:${clr(benchmarkReturn)}">${pct(benchmarkReturn)}</p></div>` : '';
    capitalHtml = `<div class="flex items-center gap-3 mb-4 bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
      <div style="flex:1;text-align:center"><p class="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Initial</p>
        <p class="text-sm font-bold text-[var(--color-heading)]">${usd(initialCapital)}</p></div>
      <span class="material-symbols-outlined text-sm text-[var(--color-text-faint)]">arrow_forward</span>
      <div style="flex:1;text-align:center"><p class="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Final</p>
        <p class="text-sm font-bold" style="color:${clr(finalCapital - initialCapital)}">${usd(finalCapital)}</p></div>
      ${benchHtml}</div>`;
  }

  // Metrics grid (12+ possible metrics)
  const coreMetrics = [
    d.total_return != null && { label: 'Total Return', value: pct(Number(d.total_return)), color: clr(Number(d.total_return)), lg: true },
    d.annual_return != null && { label: 'Annual Return', value: pct(Number(d.annual_return)), color: 'var(--color-primary)', lg: true },
    d.max_drawdown != null && { label: 'Max Drawdown', value: pct(Number(d.max_drawdown)), color: 'var(--color-danger)', lg: true },
    d.sharpe_ratio != null && { label: 'Sharpe', value: Number(d.sharpe_ratio).toFixed(2), color: 'var(--color-primary)' },
    d.sortino_ratio != null && { label: 'Sortino', value: Number(d.sortino_ratio).toFixed(2), color: 'var(--color-primary)' },
    d.calmar_ratio != null && { label: 'Calmar', value: Number(d.calmar_ratio).toFixed(2), color: 'var(--color-primary)' },
    d.win_rate != null && { label: 'Win Rate', value: pct(Number(d.win_rate)), color: 'var(--color-accent)' },
    d.profit_factor != null && { label: 'Profit Factor', value: Number(d.profit_factor).toFixed(2), color: 'var(--color-heading)' },
    d.total_trades != null && { label: 'Trades', value: String(d.total_trades), color: 'var(--color-text-muted)' },
    d.avg_trade_return != null && { label: 'Avg Trade', value: pct(Number(d.avg_trade_return)), color: clr(Number(d.avg_trade_return)) },
    d.max_consecutive_wins != null && { label: 'Max Win Streak', value: String(d.max_consecutive_wins), color: 'var(--color-accent)' },
    d.max_consecutive_losses != null && { label: 'Max Loss Streak', value: String(d.max_consecutive_losses), color: 'var(--color-danger)' },
  ].filter(Boolean) as Array<{ label: string; value: string; color: string; lg?: boolean }>;

  const metricsGrid = coreMetrics.length > 0
    ? `<div class="grid grid-cols-3 gap-2 mb-4">${coreMetrics.map(m =>
        `<div class="bg-[var(--color-surface-inset)] rounded-lg p-2.5 text-center border border-[var(--color-border)]/50">
          <p class="text-[9px] text-[var(--color-text-faint)] uppercase font-bold mb-0.5">${m.label}</p>
          <p class="${m.lg ? 'text-sm' : 'text-xs'} font-bold tabular-nums" style="color:${m.color}">${m.value}</p></div>`
      ).join('')}</div>` : '';

  // Alpha / Beta row
  let alphaBetaHtml = '';
  if (d.alpha != null || d.beta != null) {
    const alphaHtml = d.alpha != null
      ? `<div style="flex:1;text-align:center;border-radius:0.5rem;padding:0.625rem;border:1px solid ${Number(d.alpha) >= 0 ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)'};background:${Number(d.alpha) >= 0 ? 'rgba(16,185,129,0.05)' : 'rgba(239,68,68,0.05)'}">
          <p class="text-[9px] uppercase font-bold" style="color:${clr(Number(d.alpha))}">Alpha</p>
          <p class="text-sm font-bold" style="color:${clr(Number(d.alpha))}">${pct(Number(d.alpha))}</p></div>` : '';
    const betaHtml = d.beta != null
      ? `<div style="flex:1;text-align:center" class="bg-[var(--color-surface-inset)] rounded-lg p-2.5 border border-[var(--color-border)]/50">
          <p class="text-[9px] text-[var(--color-text-faint)] uppercase font-bold">Beta</p>
          <p class="text-sm font-bold text-[var(--color-heading)]">${Number(d.beta).toFixed(2)}</p></div>` : '';
    alphaBetaHtml = `<div class="flex gap-3 mb-4">${alphaHtml}${betaHtml}</div>`;
  }

  // Drawdowns
  let drawdownHtml = '';
  if (drawdowns.length > 0) {
    const rows = drawdowns.slice(0, 3).map((dd, i) => {
      const w = Math.min(Math.abs(dd.depth_pct), 100);
      const opacity = (0.7 - i * 0.15).toFixed(2);
      return `<div class="flex items-center gap-2">
        <div style="flex:1"><div class="h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
          <div class="h-full rounded-full bg-[var(--color-danger)]" style="width:${w}%;opacity:${opacity}"></div></div></div>
        <span class="text-[10px] font-bold text-[var(--color-danger)] tabular-nums" style="width:3.5rem;text-align:right">${pct(dd.depth_pct)}</span>
        <span class="text-[9px] text-[var(--color-text-faint)]" style="width:5rem;text-align:right">${esc(dd.start)}${dd.end ? ` → ${esc(dd.end)}` : ''}</span>
        ${dd.recovery_days != null ? `<span class="text-[9px] text-[var(--color-text-faint)]">${dd.recovery_days}d</span>` : ''}</div>`;
    }).join('');
    drawdownHtml = `<div class="mb-4"><p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Worst Drawdowns</p>
      <div class="space-y-1.5">${rows}</div></div>`;
  }

  // Equity curve (simplified SVG)
  let curveHtml = '';
  if (equityCurve.length >= 2) {
    const W = 480, H = 160, PX = 32, PY = 16;
    const values = equityCurve.map(p => p.value);
    const benchValues = equityCurve.map(p => p.benchmark_value).filter((v): v is number => v != null);
    const allVals = [...values, ...benchValues];
    const minV = Math.min(...allVals), maxV = Math.max(...allVals);
    const rangeV = maxV - minV || 1;
    const toX = (i: number) => PX + (i / (equityCurve.length - 1)) * (W - 2 * PX);
    const toY = (v: number) => PY + (1 - (v - minV) / rangeV) * (H - 2 * PY);

    const stratPath = equityCurve.map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.value).toFixed(1)}`).join(' ');
    const areaPath = `${stratPath} L${toX(equityCurve.length - 1).toFixed(1)},${(H - PY).toFixed(1)} L${PX},${(H - PY).toFixed(1)} Z`;
    const benchPath = benchValues.length === equityCurve.length
      ? equityCurve.map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.benchmark_value!).toFixed(1)}`).join(' ') : null;

    const yTicks = [minV, minV + rangeV * 0.5, maxV];
    const xLabels = [0, Math.floor(equityCurve.length / 2), equityCurve.length - 1];

    const gridLines = yTicks.map(v =>
      `<line x1="${PX}" y1="${toY(v).toFixed(1)}" x2="${W - PX}" y2="${toY(v).toFixed(1)}" stroke="var(--color-border)" stroke-width="0.5" stroke-dasharray="3,3"/>
       <text x="${PX - 4}" y="${(toY(v) + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="var(--color-text-faint)">${usd(v)}</text>`
    ).join('');
    const xLabelsSvg = xLabels.map(i =>
      `<text x="${toX(i).toFixed(1)}" y="${H - 2}" text-anchor="middle" font-size="8" fill="var(--color-text-faint)">${esc(equityCurve[i]!.date)}</text>`
    ).join('');

    const legendHtml = benchmark
      ? `<div class="flex items-center gap-4 mt-1.5 ml-8">
          <div class="flex items-center gap-1.5"><div style="width:1rem;height:2px;background:var(--color-primary);border-radius:1px"></div>
            <span class="text-[9px] text-[var(--color-text-faint)]">Strategy</span></div>
          <div class="flex items-center gap-1.5"><div style="width:1rem;height:2px;background:var(--color-text-muted);border-radius:1px;background-image:repeating-linear-gradient(90deg,var(--color-text-muted) 0 3px,transparent 3px 6px)"></div>
            <span class="text-[9px] text-[var(--color-text-faint)]">${esc(benchmark)}</span></div></div>` : '';

    curveHtml = `<div class="mb-4"><p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Equity Curve</p>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-height:180px">
        ${gridLines}${xLabelsSvg}
        <path d="${areaPath}" fill="var(--color-primary)" opacity="0.08"/>
        ${benchPath ? `<path d="${benchPath}" fill="none" stroke="var(--color-text-muted)" stroke-width="1.2" stroke-dasharray="4,3" opacity="0.6"/>` : ''}
        <path d="${stratPath}" fill="none" stroke="var(--color-primary)" stroke-width="1.8"/>
        <circle cx="${toX(0).toFixed(1)}" cy="${toY(values[0]!).toFixed(1)}" r="3" fill="var(--color-primary)"/>
        <circle cx="${toX(equityCurve.length - 1).toFixed(1)}" cy="${toY(values[values.length - 1]!).toFixed(1)}" r="3" fill="var(--color-primary)"/>
      </svg>${legendHtml}</div>`;
  }

  // Monthly returns heatmap
  let monthlyHtml = '';
  if (monthlyReturns.length > 0) {
    const maxAbs = Math.max(...monthlyReturns.map(r => Math.abs(r.return_pct)), 1);
    const cells = monthlyReturns.map(r => {
      const intensity = (Math.min(Math.abs(r.return_pct) / maxAbs, 1) * 0.35).toFixed(2);
      const bg = r.return_pct >= 0 ? `rgba(16,185,129,${intensity})` : `rgba(239,68,68,${intensity})`;
      return `<div class="rounded-md p-2 text-center border border-[var(--color-border)]/30" style="background:${bg}">
        <p class="text-[9px] text-[var(--color-text-faint)] font-bold uppercase">${esc(r.month)}</p>
        <p class="text-xs font-bold tabular-nums" style="color:${clr(r.return_pct)}">${pct(r.return_pct)}</p></div>`;
    }).join('');
    monthlyHtml = `<div class="mb-4"><p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Monthly Returns</p>
      <div class="grid grid-cols-4 gap-1.5">${cells}</div></div>`;
  }

  // Trades table
  let tradesHtml = '';
  if (trades.length > 0) {
    const hasQty = trades.some(t => t.quantity != null);
    const hasPnl = trades.some(t => t.pnl != null);
    const headerCells = [
      '<th class="px-2 py-1.5 text-left font-bold">Date</th>',
      '<th class="px-2 py-1.5 text-left font-bold">Ticker</th>',
      '<th class="px-2 py-1.5 text-center font-bold">Action</th>',
      '<th class="px-2 py-1.5 text-right font-bold">Price</th>',
      hasQty ? '<th class="px-2 py-1.5 text-right font-bold">Qty</th>' : '',
      hasPnl ? '<th class="px-2 py-1.5 text-right font-bold">P&amp;L</th>' : '',
    ].join('');
    const rows = trades.slice(0, 20).map(t => {
      const actionBadge = t.action === 'buy'
        ? '<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--color-accent)]/15 text-[var(--color-accent)]">buy</span>'
        : '<span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--color-danger)]/15 text-[var(--color-danger)]">sell</span>';
      const pnlCell = hasPnl
        ? `<td class="px-2 py-1.5 text-right font-medium tabular-nums" style="color:${clr(Number(t.pnl ?? 0))}">${t.pnl != null ? `$${Number(t.pnl).toFixed(0)}` : '—'}${t.pnl_pct != null ? `<span class="text-[9px] ml-0.5 opacity-70">(${pct(t.pnl_pct)})</span>` : ''}</td>` : '';
      return `<tr class="border-b border-[var(--color-border)]/30">
        <td class="px-2 py-1.5 text-[var(--color-text-muted)] tabular-nums">${esc(t.date)}</td>
        <td class="px-2 py-1.5 font-bold text-[var(--color-heading)]">${esc(t.ticker)}</td>
        <td class="px-2 py-1.5 text-center">${actionBadge}</td>
        <td class="px-2 py-1.5 text-right text-[var(--color-heading)] tabular-nums">$${Number(t.price).toFixed(2)}</td>
        ${hasQty ? `<td class="px-2 py-1.5 text-right text-[var(--color-text-muted)] tabular-nums">${t.quantity ?? '—'}</td>` : ''}
        ${pnlCell}</tr>`;
    }).join('');
    const moreNote = trades.length > 20 ? `<p class="text-[10px] text-[var(--color-text-faint)] mt-2 text-center">Showing 20 of ${trades.length} trades</p>` : '';
    tradesHtml = `<div class="mb-4"><p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Trade Log</p>
      <div class="overflow-x-auto"><table class="w-full text-xs">
        <thead><tr class="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">${headerCells}</tr></thead>
        <tbody>${rows}</tbody></table></div>${moreNote}</div>`;
  }

  const summaryHtml = d.summary ? `<p class="text-xs text-[var(--color-text-muted)] leading-relaxed">${esc(String(d.summary))}</p>` : '';

  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">query_stats</span> ${esc(cd.title)}</h4>
    ${subtitleHtml}${capitalHtml}${metricsGrid}${alphaBetaHtml}${drawdownHtml}${curveHtml}${monthlyHtml}${tradesHtml}${summaryHtml}</div>`;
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
