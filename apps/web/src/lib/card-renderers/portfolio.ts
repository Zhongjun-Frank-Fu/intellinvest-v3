import { cardShellHtml, escapeHtml, formatPct, formatUsd } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;
const pct = formatPct;
const usd = formatUsd;
const clr = (n: number) => n >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

export const portfolioRenderers: Record<string, (cd: CardData) => string> = {
  portfolio_review: (cd) => {
    const d = cd.data;
    const rows = (d.rows ?? []) as any[];
    const content = `<div class="mb-3 flex items-center justify-between">
          <span class="text-xs text-[var(--color-text-muted)]">Total Value</span>
          <div class="text-right"><p class="text-lg font-bold text-[var(--color-heading)]">${usd(d.total_value ?? 0)}</p>
          ${d.daily_change != null ? `<p class="text-xs font-medium" style="color:${clr(d.daily_change)}">${d.daily_change >= 0 ? '+' : ''}${usd(Math.abs(d.daily_change))} (${pct(d.daily_change_pct ?? 0)})</p>` : ''}</div>
        </div>
        <table class="w-full text-xs"><thead><tr class="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]">
          <th class="px-5 py-2 text-left font-bold">Asset</th><th class="px-3 py-2 text-right font-bold">Shares</th>
          <th class="px-3 py-2 text-right font-bold">Price</th><th class="px-3 py-2 text-right font-bold">Value</th>
          <th class="px-3 py-2 text-right font-bold">P&L</th><th class="px-5 py-2 text-right font-bold">Weight</th></tr></thead>
        <tbody>${rows.map(r => `<tr class="border-b border-[var(--color-border)] last:border-0 hover:bg-[var(--color-surface-inset)]">
          <td class="px-5 py-2.5"><span class="font-bold text-[var(--color-heading)]">${esc(r.ticker)}</span> <span class="text-[var(--color-text-muted)]">${esc(r.name)}</span></td>
          <td class="px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">${r.shares ?? '—'}</td>
          <td class="px-3 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">${usd(r.price)}</td>
          <td class="px-3 py-2.5 text-right font-medium text-[var(--color-heading)] tabular-nums">${usd(r.value ?? r.price * (r.shares ?? 0))}</td>
          <td class="px-3 py-2.5 text-right font-medium tabular-nums" style="color:${clr(r.pnl_pct ?? 0)}">${r.pnl_pct != null ? pct(r.pnl_pct) : '—'}</td>
          <td class="px-5 py-2.5 text-right text-[var(--color-text-muted)] tabular-nums">${r.weight != null ? r.weight.toFixed(1) + '%' : '—'}</td></tr>`).join('')}</tbody></table>`;
    return cardShellHtml({
      icon: 'assessment',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'primary',
      content,
      ariaLabel: 'Portfolio Review',
    });
  },

  portfolio_created: (cd) => {
    const d = cd.data;
    const positions = (d.positions ?? []) as any[];
    const cashPos = positions.find((p: any) => p.symbol === 'CASH');
    const content = `<div class="grid grid-cols-3 gap-3 mb-4">
          <div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Initial Cash</p>
            <p class="text-sm font-bold text-[var(--color-heading)] mt-1">${usd(Number(d.initial_cash ?? 0))}</p></div>
          <div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Currency</p>
            <p class="text-sm font-bold text-[var(--color-heading)] mt-1">${esc(d.base_currency ?? 'USD')}</p></div>
          <div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
            <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">Positions</p>
            <p class="text-sm font-bold text-[var(--color-heading)] mt-1">${positions.length}</p></div>
        </div>
        ${cashPos ? `<p class="text-xs text-[var(--color-text-muted)]">\u{1F4B5} Available cash: <span class="font-medium text-[var(--color-accent)]">${usd(Number(cashPos.quantity ?? 0))}</span></p>` : ''}`;
    const actions = `<div class="flex gap-2" data-card-actions>
          <button data-action-type="navigate" data-href="/portfolio"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            <span class="material-symbols-outlined text-sm align-middle mr-1">open_in_new</span>View Portfolio</button>
        </div>`;
    return cardShellHtml({
      icon: 'add_circle',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'accent',
      content,
      actions,
      ariaLabel: 'Portfolio Created',
    });
  },

  portfolio_position_added: (cd) => {
    const d = cd.data;
    const content = `<div class="bg-[var(--color-surface-inset)] rounded-lg p-4 border border-[var(--color-border)]">
          <div class="flex items-center justify-between mb-2">
            <span class="text-lg font-bold text-[var(--color-heading)]">${esc(d.symbol)}</span>
            <span class="text-xs px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-medium">${esc(d.asset_type ?? 'stock')}</span>
          </div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div><span class="text-[var(--color-text-faint)]">Quantity:</span> <span class="font-medium text-[var(--color-text)]">${esc(d.quantity)}</span></div>
            <div><span class="text-[var(--color-text-faint)]">Cost:</span> <span class="font-medium text-[var(--color-text)]">${usd(Number(d.cost ?? 0))}</span></div>
          </div>
        </div>
        <p class="text-xs text-[var(--color-text-muted)] mt-2">\u{1F4CA} Portfolio: ${esc(d.portfolio_name)}</p>`;
    return cardShellHtml({
      icon: 'trending_up',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'accent',
      content,
      ariaLabel: 'Position Added',
    });
  },

  portfolio_position_removed: (cd) => {
    const d = cd.data;
    const content = `<div class="bg-[var(--color-surface-inset)] rounded-lg p-4 border border-[var(--color-border)] text-center">
          <p class="text-2xl font-bold text-[var(--color-heading)]">${usd(Number(d.refunded ?? 0))}</p>
          <p class="text-xs text-[var(--color-text-muted)] mt-1">Refunded to cash</p>
        </div>
        <p class="text-xs text-[var(--color-text-muted)] mt-2">\u{1F4CA} Portfolio: ${esc(d.portfolio_name)}</p>`;
    return cardShellHtml({
      icon: 'remove_circle',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'danger',
      content,
      ariaLabel: 'Position Removed',
    });
  },

  portfolio_optimize: (cd) => {
    const d = cd.data;
    const trades = (d.trades ?? []) as any[];
    const targetAlloc = (d.target_allocation ?? []) as any[];
    const riskImprove = (d.risk_improvement ?? {}) as any;
    const warnings = (d.warnings ?? []) as string[];
    const content = `${d.analysis ? `<p class="text-xs text-[var(--color-text-muted)] mb-4 leading-relaxed">${esc(String(d.analysis))}</p>` : ''}
        ${riskImprove.current_risk ? `<div class="flex items-center gap-3 mb-4 p-3 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]">
          <div class="text-center flex-1">
            <p class="text-[10px] text-[var(--color-text-faint)] uppercase">Current Risk</p>
            <p class="text-xs font-bold capitalize mt-0.5" style="color:${riskImprove.current_risk === 'high' ? 'var(--color-danger)' : riskImprove.current_risk === 'medium' ? 'var(--color-warning)' : 'var(--color-accent)'}">${esc(riskImprove.current_risk)}</p>
          </div>
          <span class="material-symbols-outlined text-[var(--color-primary)]">arrow_forward</span>
          <div class="text-center flex-1">
            <p class="text-[10px] text-[var(--color-text-faint)] uppercase">Target Risk</p>
            <p class="text-xs font-bold capitalize mt-0.5" style="color:${riskImprove.target_risk === 'high' ? 'var(--color-danger)' : riskImprove.target_risk === 'medium' ? 'var(--color-warning)' : 'var(--color-accent)'}">${esc(riskImprove.target_risk)}</p>
          </div>
        </div>` : ''}
        ${trades.length ? `<p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Recommended Trades</p>
        <div class="space-y-2 mb-4">${trades.map((t: any) => `<div class="flex items-center gap-3 p-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)]">
          <span class="text-xs font-bold px-2 py-0.5 rounded" style="background:${t.action === 'buy' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)'};color:${t.action === 'buy' ? 'var(--color-accent)' : 'var(--color-danger)'}">${(t.action ?? '').toUpperCase()}</span>
          <div class="flex-1"><span class="text-xs font-bold text-[var(--color-heading)]">${esc(t.symbol)}</span> <span class="text-xs text-[var(--color-text-muted)]">\u00d7${esc(t.quantity)}</span></div>
          <span class="text-xs text-[var(--color-text-muted)]">${usd(Number(t.estimated_cost ?? 0))}</span>
        </div>`).join('')}</div>` : ''}
        ${targetAlloc.length ? `<p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Target Allocation</p>
        <div class="space-y-1.5 mb-4">${targetAlloc.map((a: any) => `<div class="flex items-center gap-2">
          <span class="text-xs font-medium text-[var(--color-heading)] w-12">${esc(a.symbol)}</span>
          <div class="flex-1 h-2 bg-[var(--color-surface-inset)] rounded-full overflow-hidden">
            <div class="h-full rounded-full bg-[var(--color-primary)]" style="width:${parseFloat(a.target_weight_pct ?? '0')}%"></div></div>
          <span class="text-[10px] text-[var(--color-text-muted)] w-10 text-right">${esc(a.target_weight_pct)}</span>
        </div>`).join('')}</div>` : ''}
        ${d.expected_benefit ? `<p class="text-xs text-[var(--color-accent)] p-2 rounded-lg bg-[var(--color-accent)]/5 mb-3">${esc(String(d.expected_benefit))}</p>` : ''}
        ${warnings.length ? `<div class="text-xs text-[var(--color-warning)] p-2 rounded-lg bg-[var(--color-warning)]/5">${warnings.map(w => `\u26A0\uFE0F ${esc(w)}`).join('<br>')}</div>` : ''}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/portfolio"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            View Portfolio</button>
        </div>`;
    return cardShellHtml({
      icon: 'auto_fix_high',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Portfolio Optimization',
    });
  },

  portfolio_strategy_linked: (cd) => {
    const d = cd.data;
    const content = `<div class="bg-[var(--color-surface-inset)] rounded-lg p-4 border border-[var(--color-border)]">
          <div class="flex items-center gap-3">
            <div class="flex-1">
              <p class="text-[10px] text-[var(--color-text-faint)] uppercase mb-0.5">Portfolio</p>
              <p class="text-xs font-medium text-[var(--color-heading)]">${esc(d.portfolio_name)}</p>
            </div>
            <span class="material-symbols-outlined text-[var(--color-primary)] text-sm">sync_alt</span>
            <div class="flex-1">
              <p class="text-[10px] text-[var(--color-text-faint)] uppercase mb-0.5">Strategy</p>
              <p class="text-xs font-medium text-[var(--color-heading)]">${esc(d.strategy_name)}</p>
            </div>
          </div>
        </div>`;
    return cardShellHtml({
      icon: 'link',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'primary',
      content,
      ariaLabel: 'Strategy Linked',
    });
  },
};
