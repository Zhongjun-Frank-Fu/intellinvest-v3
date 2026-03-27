import { cardShellHtml, escapeHtml, formatUsd } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;
const usd = formatUsd;

export const taskRenderers: Record<string, (cd: CardData) => string> = {
  task_today: (cd) => {
    const d = cd.data;
    const tasks = (d.tasks ?? []) as any[];
    const stats = d.stats as any ?? { total: 0, completed: 0, pending: 0, skipped: 0, completion_pct: 0 };
    const date = String(d.date ?? '');
    const catColor = (c: string) => c === 'must' ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]' : c === 'should' ? 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]' : 'bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]';
    const iconMap: Record<string, string> = { buy: 'shopping_cart', sell: 'sell', hold: 'front_hand', rebalance: 'balance', monitor: 'monitoring', research: 'search', alert: 'notifications' };
    const content = `<div class="mb-4">
          <div class="flex justify-between text-[10px] text-[var(--color-text-muted)] mb-1">
            <span>\u5B8C\u6210\u8FDB\u5EA6</span><span>${stats.completed}/${stats.total} (${stats.completion_pct}%)</span>
          </div>
          <div class="h-1.5 rounded-full bg-[var(--color-border)] overflow-hidden">
            <div class="h-full rounded-full bg-[var(--color-accent)] transition-all" style="width:${stats.completion_pct}%"></div>
          </div>
        </div>
        <div class="space-y-1.5">${tasks.map((t: any) => {
          const isDone = t.status === 'completed' || t.status === 'skipped';
          return `<div class="flex items-center gap-2.5 p-2.5 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]${isDone ? ' opacity-60' : ''}">
            <span class="material-symbols-outlined text-sm text-[var(--color-text-muted)]">${iconMap[t.action_type] ?? 'task_alt'}</span>
            <div class="flex-1 min-w-0">
              <div class="text-xs font-medium text-[var(--color-heading)] truncate">${esc(t.title)}</div>
              ${t.target_asset ? `<div class="text-[10px] text-[var(--color-text-muted)]">${esc(t.target_asset)}${t.target_quantity ? ` \u00B7 ${esc(t.target_quantity)}` : ''}</div>` : ''}
            </div>
            <span class="text-[8px] px-1.5 py-0.5 rounded-full font-bold uppercase ${catColor(t.category)}">${esc(t.category)}</span>
            ${isDone
              ? `<span class="text-[10px] text-[var(--color-text-faint)]">${t.status === 'completed' ? '\u2713' : '\u23ED\uFE0F'}</span>`
              : `<button data-action-type="complete_task" data-task-id="${esc(t.daily_task_id)}" data-task-title="${esc(t.title)}"
                  class="p-1 rounded-md hover:bg-[var(--color-accent)]/10 text-[var(--color-accent)] cursor-pointer" title="\u5B8C\u6210">
                  <span class="material-symbols-outlined text-sm">check_circle</span></button>
                <button data-action-type="skip_task" data-task-id="${esc(t.daily_task_id)}" data-task-title="${esc(t.title)}"
                  class="p-1 rounded-md hover:bg-[var(--color-warning)]/10 text-[var(--color-text-muted)] cursor-pointer" title="\u8DF3\u8FC7">
                  <span class="material-symbols-outlined text-sm">skip_next</span></button>`}
          </div>`;
        }).join('')}</div>`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/tasks"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs text-white hover:opacity-90 min-h-[44px] cursor-pointer font-medium flex items-center justify-center gap-1">
            <span class="material-symbols-outlined text-sm">checklist</span> \u67E5\u770B\u6240\u6709\u4EFB\u52A1</button>
          <button data-action-type="navigate" data-href="/strategies"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
            <span class="material-symbols-outlined text-sm">trending_up</span> Strategies</button>
        </div>`;
    return cardShellHtml({
      icon: 'task_alt',
      title: cd.title,
      subtitle: cd.subtitle ?? date,
      accentColor: 'accent',
      content,
      actions,
      ariaLabel: "Today's Tasks",
    });
  },

  task_generated: (cd) => {
    const d = cd.data;
    const tasks = (d.tasks ?? []) as any[];
    const stratName = String(d.strategy_name ?? '');
    const dateRange = String(d.date_range ?? '');
    const autoTactics = d.auto_generated_tactics as boolean;
    const catDot = (c: string) => c === 'must' ? 'bg-[var(--color-danger)]' : c === 'should' ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-text-faint)]';
    const content = `<div class="text-[10px] text-[var(--color-text-muted)] mb-3">
          \u7B56\u7565: ${esc(stratName)} \u00B7 ${esc(dateRange)} \u00B7 \u5171 ${tasks.length} \u4E2A\u4EFB\u52A1${autoTactics ? ' \u00B7 <span class="text-[var(--color-primary)]">\u81EA\u52A8\u751F\u6210\u6218\u672F</span>' : ''}
        </div>
        <div class="space-y-1">${tasks.map((t: any) =>
          `<div class="flex items-center gap-2 text-xs py-1">
            <span class="w-1.5 h-1.5 rounded-full flex-shrink-0 ${catDot(t.category)}"></span>
            <span class="text-[var(--color-heading)] truncate flex-1">${esc(t.title)}</span>
            ${t.target_asset ? `<span class="text-[10px] text-[var(--color-text-muted)]">${esc(t.target_asset)}</span>` : ''}
            <span class="text-[10px] text-[var(--color-text-faint)] flex-shrink-0">${esc(t.due_date)}</span>
          </div>`
        ).join('')}</div>`;
    const strategyId = String(d.strategy_id ?? '');
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/tasks"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs text-white min-h-[44px] cursor-pointer font-medium flex items-center justify-center gap-1">
            <span class="material-symbols-outlined text-sm">checklist</span> \u67E5\u770B\u6240\u6709\u4EFB\u52A1</button>
          ${strategyId ? `<button data-action-type="navigate" data-href="/strategies/detail?id=${esc(strategyId)}"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
            <span class="material-symbols-outlined text-sm">trending_up</span> View Strategy</button>` : ''}
        </div>`;
    return cardShellHtml({
      icon: 'auto_awesome',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Tasks Generated',
    });
  },

  task_completed: (cd) => {
    const d = cd.data;
    const action = String(d.action ?? 'completed');
    const isSkip = action === 'skipped';
    const borderColor = isSkip ? 'var(--color-warning)' : 'var(--color-accent)';
    const stats = d.updated_stats as any ?? { total: 0, completed: 0, pending: 0, completion_pct: 0 };
    return `<div class="bg-[var(--color-surface)] rounded-xl border shadow-sm p-5" style="border-color:${borderColor}40" role="region" aria-label="Task ${action}">
        <div class="flex items-center gap-2 mb-2">
          <span class="material-symbols-outlined text-sm" style="color:${borderColor}">${isSkip ? 'skip_next' : 'check_circle'}</span>
          <h4 class="font-semibold text-[var(--color-heading)] text-sm">${isSkip ? '\u4EFB\u52A1\u5DF2\u8DF3\u8FC7' : '\u4EFB\u52A1\u5DF2\u5B8C\u6210'}</h4>
        </div>
        <div class="text-xs text-[var(--color-text)] mb-2">${esc(d.title)}</div>
        ${d.note ? `<div class="text-[10px] text-[var(--color-text-muted)] mb-3">\u5907\u6CE8: ${esc(d.note)}</div>` : ''}
        <div class="flex justify-between text-[10px] text-[var(--color-text-muted)] mb-1">
          <span>\u4ECA\u65E5\u8FDB\u5EA6</span><span>${stats.completed}/${stats.total} (${stats.completion_pct}%)</span>
        </div>
        <div class="h-1.5 rounded-full bg-[var(--color-border)] overflow-hidden">
          <div class="h-full rounded-full bg-[var(--color-accent)] transition-all" style="width:${stats.completion_pct}%"></div>
        </div></div>`;
  },

  task_summary: (cd) => {
    const d = cd.data;
    const overall = d.overall as any ?? { total: 0, completed: 0, skipped: 0, pending: 0, completion_pct: 0 };
    const byCat = (d.by_category ?? {}) as Record<string, any>;
    const dateRange = String(d.date_range ?? '');
    const skippedPct = overall.total > 0 ? Math.round((overall.skipped / overall.total) * 100) : 0;
    const catColor = (c: string) => c === 'must' ? 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]' : c === 'should' ? 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]' : 'bg-[var(--color-surface-inset)] text-[var(--color-text-muted)]';
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5" role="region" aria-label="Task Summary">
        <h4 class="font-semibold text-[var(--color-heading)] text-sm mb-1">${esc(cd.title)}</h4>
        <div class="text-[10px] text-[var(--color-text-muted)] mb-4">${esc(dateRange)}</div>
        <div class="grid grid-cols-4 gap-3 mb-4">
          <div class="text-center"><div class="text-lg font-bold text-[var(--color-heading)]">${overall.total}</div><div class="text-[10px] text-[var(--color-text-muted)]">\u603B\u8BA1</div></div>
          <div class="text-center"><div class="text-lg font-bold text-[var(--color-accent)]">${overall.completed}</div><div class="text-[10px] text-[var(--color-text-muted)]">\u5DF2\u5B8C\u6210</div></div>
          <div class="text-center"><div class="text-lg font-bold text-[var(--color-warning)]">${overall.skipped}</div><div class="text-[10px] text-[var(--color-text-muted)]">\u8DF3\u8FC7</div></div>
          <div class="text-center"><div class="text-lg font-bold text-[var(--color-text-muted)]">${overall.pending}</div><div class="text-[10px] text-[var(--color-text-muted)]">\u5F85\u5904\u7406</div></div>
        </div>
        <div class="h-2.5 rounded-full bg-[var(--color-border)] mb-4 flex overflow-hidden">
          <div class="bg-[var(--color-accent)]" style="width:${overall.completion_pct}%"></div>
          <div class="bg-[var(--color-warning)]" style="width:${skippedPct}%"></div>
        </div>
        ${Object.keys(byCat).length > 0 ? `<div class="space-y-1.5">${Object.entries(byCat).map(([cat, v]: [string, any]) =>
          `<div class="flex items-center justify-between text-xs">
            <span class="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${catColor(cat)}">${esc(cat)}</span>
            <span class="text-[var(--color-text-muted)]">${v.completed}/${v.total} (${v.completion_pct}%)</span>
          </div>`
        ).join('')}</div>` : ''}
        <div class="flex gap-2 pt-3 mt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/tasks"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u6240\u6709\u4EFB\u52A1</button>
        </div></div>`;
  },

  task_plan: (cd) => {
    const d = cd.data;
    const tk=(d.tasks??[]) as any[];const pC2:Record<string,string>={high:'var(--color-danger)',medium:'var(--color-warning)',low:'var(--color-accent)'};return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5"><div class="flex items-center justify-between mb-4"><h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest flex items-center gap-2"><span class="material-symbols-outlined text-sm">checklist</span> ${esc(cd.title)}</h4>${d.date?`<span class="text-xs text-[var(--color-text-muted)]">${esc(d.date)}</span>`:''}</div><div class="space-y-2">${tk.map((t:any)=>{const pc3=pC2[t.priority]??pC2.medium;return `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]"><div class="flex items-center justify-between mb-1"><div class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full" style="background:${pc3}"></span><span class="text-xs font-bold text-[var(--color-heading)]">${esc(t.title)}</span></div><span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded" style="color:${pc3};background:color-mix(in srgb,${pc3} 15%,transparent)">${esc(t.priority??'med')}</span></div><div class="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)]"><span class="capitalize">${esc(t.type)}</span>${t.ticker?`<span class="font-bold text-[var(--color-primary)]">${esc(t.ticker)}</span>`:''}${t.action?`<span>${esc(t.action)}</span>`:''}${t.quantity!=null?`<span>x${t.quantity}</span>`:''}</div>${t.rationale?`<p class="text-[10px] text-[var(--color-text-faint)] mt-1">${esc(t.rationale)}</p>`:''}</div>`;}).join('')}</div></div>`;
  },

  compliance_check: (cd) => {
    const d = cd.data;
    const ci=(d.items??[]) as any[];const si2:Record<string,string>={pass:'check_circle',fail:'cancel',warning:'warning'};const sc3:Record<string,string>={pass:'var(--color-accent)',fail:'var(--color-danger)',warning:'var(--color-warning)'};const pCnt=ci.filter((i:any)=>i.status==='pass').length,fCnt=ci.filter((i:any)=>i.status==='fail').length;return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5"><h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">verified_user</span> ${esc(cd.title)}</h4><div class="flex gap-3 mb-4"><div class="flex-1 rounded-lg p-2 text-center border border-[var(--color-accent)]/20" style="background:rgba(16,185,129,0.1)"><p class="text-lg font-bold text-[var(--color-accent)]">${pCnt}</p><p class="text-[10px] text-[var(--color-accent)] uppercase font-bold">Pass</p></div><div class="flex-1 rounded-lg p-2 text-center border border-[var(--color-danger)]/20" style="background:rgba(239,68,68,0.1)"><p class="text-lg font-bold text-[var(--color-danger)]">${fCnt}</p><p class="text-[10px] text-[var(--color-danger)] uppercase font-bold">Fail</p></div></div><div class="space-y-1.5">${ci.map((it:any)=>`<div class="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]"><span class="material-symbols-outlined text-sm" style="color:${sc3[it.status]??sc3.warning}">${si2[it.status]??'help'}</span><div class="flex-1"><p class="text-xs text-[var(--color-heading)] font-medium">${esc(it.rule)}</p>${it.detail?`<p class="text-[10px] text-[var(--color-text-faint)] truncate">${esc(it.detail)}</p>`:''}</div></div>`).join('')}</div></div>`;
  },

  rebalance_analysis: (cd) => {
    const d = cd.data;
    const rb=(d.trades??[]) as any[];return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5"><h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">swap_horiz</span> ${esc(cd.title)}</h4>${d.summary?`<p class="text-xs text-[var(--color-text-muted)] mb-4">${esc(d.summary)}</p>`:''}${rb.length?`<table class="w-full text-xs mb-4"><thead><tr class="text-[10px] uppercase tracking-wider text-[var(--color-text-faint)] border-b border-[var(--color-border)]"><th class="px-3 py-2 text-left font-bold">Action</th><th class="px-3 py-2 text-left font-bold">Ticker</th><th class="px-3 py-2 text-right font-bold">Shares</th><th class="px-3 py-2 text-right font-bold">Value</th></tr></thead><tbody>${rb.map((t:any)=>`<tr class="border-b border-[var(--color-border)] last:border-0"><td class="px-3 py-2.5"><span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded" style="color:${t.action?.toLowerCase()==='buy'?'var(--color-accent)':'var(--color-danger)'};background:color-mix(in srgb,currentColor 15%,transparent)">${esc(t.action)}</span></td><td class="px-3 py-2.5 font-bold text-[var(--color-heading)]">${esc(t.ticker)}</td><td class="px-3 py-2.5 text-right tabular-nums">${t.shares}</td><td class="px-3 py-2.5 text-right font-medium tabular-nums">${t.estimated_value!=null?usd(t.estimated_value):'--'}</td></tr>`).join('')}</tbody></table>`:''}<div class="flex gap-3 text-xs">${d.total_cost!=null?`<div class="bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]"><span class="text-[var(--color-text-faint)]">Cost: </span><span class="font-bold text-[var(--color-heading)]">${usd(d.total_cost)}</span></div>`:''}${d.tax_impact?`<div class="bg-[var(--color-surface-inset)] rounded-lg px-3 py-2 border border-[var(--color-border)]"><span class="text-[var(--color-text-faint)]">Tax: </span><span class="font-bold">${esc(d.tax_impact)}</span></div>`:''}</div></div>`;
  },
};
