import { cardShellHtml, escapeHtml, formatPct, formatUsd } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;
const pct = formatPct;
const usd = formatUsd;
const clr = (n: number) => n >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

export const reportRenderers: Record<string, (cd: CardData) => string> = {
  performance_report: (cd) => {
    const d = cd.data;
    const attr = (d.attribution ?? []) as any[];
    const maxC = Math.max(...attr.map((a: any) => Math.abs(a.contribution_pct)), 1);
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
        <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-4 flex items-center gap-2"><span class="material-symbols-outlined text-sm">assessment</span> ${esc(cd.title)}</h4>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">${[
          d.total_return != null && { label: 'Total Return', value: pct(d.total_return), color: clr(d.total_return) },
          d.period_pnl != null && { label: `P&L ${d.period ?? ''}`, value: usd(Math.abs(d.period_pnl)), color: clr(d.period_pnl) },
          d.benchmark_return != null && { label: 'Benchmark', value: pct(d.benchmark_return), color: 'var(--color-heading)' },
          d.alpha != null && { label: 'Alpha', value: pct(d.alpha), color: clr(d.alpha) },
        ].filter(Boolean).map((m: any) => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 text-center border border-[var(--color-border)]">
          <p class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold">${m.label}</p>
          <p class="text-sm font-bold mt-1" style="color:${m.color}">${m.value}</p></div>`).join('')}</div>
        ${attr.length ? `<p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2">Attribution</p>
          <div class="space-y-2">${attr.map(a => `<div class="flex items-center gap-3"><span class="text-xs text-[var(--color-text-muted)] w-28 shrink-0 truncate">${esc(a.source)}</span>
            <div class="flex-1 h-4 bg-[var(--color-surface-inset)] rounded-full overflow-hidden"><div class="h-full rounded-full" style="width:${(Math.abs(a.contribution_pct)/maxC)*100}%;background:${clr(a.contribution_pct)};opacity:0.7"></div></div>
            <span class="text-xs font-bold w-14 text-right" style="color:${clr(a.contribution_pct)}">${pct(a.contribution_pct)}</span></div>`).join('')}</div>` : ''}</div>`;
  },

  report_generated: (cd) => {
    const d = cd.data;
    const reportId = String(d.report_id ?? '');
    const reportType = String(d.report_type ?? 'weekly');
    const period = String(d.period ?? '');
    const summary = String(d.summary ?? '');
    const m = (d.metrics ?? {}) as Record<string, number>;
    const overallScore = Number(m.overall_score ?? 0);
    const disciplineScore = Number(m.discipline_score ?? 0);
    const performanceScore = Number(m.performance_score ?? 0);
    const perf = (d.performance_analysis ?? {}) as Record<string, unknown>;
    const recs = (d.recommendations ?? {}) as Record<string, unknown>;
    const topPerf = (Array.isArray(perf.top_performers) ? perf.top_performers : []) as string[];
    const stratAdj = (Array.isArray(recs.strategy_adjustments) ? recs.strategy_adjustments : []) as string[];
    const riskAlerts = (Array.isArray(recs.risk_alerts) ? recs.risk_alerts : []) as string[];
    const taskStats = String(d.task_stats ?? '');

    const typeLabels: Record<string, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', strategy_review: 'Strategy Review' };
    const typeLabel = typeLabels[reportType] ?? reportType;
    const scoreColor = overallScore >= 80 ? 'text-[var(--color-accent)]' : overallScore >= 60 ? 'text-[var(--color-warning)]' : 'text-[var(--color-danger)]';

    // SVG score arc
    const r = 32; const circ = 2 * Math.PI * r;
    const arcLen = (overallScore / 100) * circ;

    const content = `<div class="flex items-center gap-5 mb-4">
          <svg viewBox="0 0 72 72" class="w-16 h-16 flex-shrink-0">
            <circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--color-border)" stroke-width="5"/>
            <circle cx="36" cy="36" r="${r}" fill="none" stroke="var(--color-primary)" stroke-width="5"
              stroke-dasharray="${arcLen} ${circ}" stroke-dashoffset="${circ * 0.25}" stroke-linecap="round" transform="rotate(-90 36 36)"/>
            <text x="36" y="40" text-anchor="middle" class="${scoreColor}" font-size="16" font-weight="bold">${overallScore}</text>
          </svg>
          <div>
            <p class="text-lg font-bold ${scoreColor}">${overallScore}<span class="text-xs text-[var(--color-text-muted)] font-normal">/100</span></p>
            <p class="text-xs text-[var(--color-text-muted)]">\u7EFC\u5408\u8BC4\u5206</p>
          </div>
        </div>
        <div class="grid grid-cols-4 gap-2 mb-4">
          <div class="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
            <p class="text-sm font-semibold text-[var(--color-text)]">${esc(String(perf.portfolio_return ?? '-'))}</p>
            <p class="text-[10px] text-[var(--color-text-muted)]">\u6536\u76CA\u7387</p></div>
          <div class="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
            <p class="text-sm font-semibold text-[var(--color-text)]">${esc(String(perf.benchmark_comparison ?? '-'))}</p>
            <p class="text-[10px] text-[var(--color-text-muted)]">\u57FA\u51C6</p></div>
          <div class="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
            <p class="text-sm font-semibold text-[var(--color-text)]">${disciplineScore}</p>
            <p class="text-[10px] text-[var(--color-text-muted)]">\u7EAA\u5F8B\u6027</p></div>
          <div class="bg-[var(--color-surface-inset)] rounded-lg p-2 text-center">
            <p class="text-sm font-semibold text-[var(--color-text)]">${performanceScore}</p>
            <p class="text-[10px] text-[var(--color-text-muted)]">\u4E1A\u7EE9</p></div>
        </div>
        ${summary ? `<p class="text-xs text-[var(--color-text-secondary)] mb-3">${esc(summary)}</p>` : ''}
        ${taskStats ? `<p class="text-[10px] text-[var(--color-text-muted)] mb-3">\u4EFB\u52A1\u6267\u884C: ${esc(taskStats)}</p>` : ''}
        ${topPerf.length > 0 ? `<div class="mb-3"><p class="text-[10px] text-[var(--color-text-muted)] mb-1">Top Performers</p><div class="flex flex-wrap gap-1">${topPerf.map(t => `<span class="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)]">${esc(String(t))}</span>`).join('')}</div></div>` : ''}
        ${(stratAdj.length > 0 || riskAlerts.length > 0) ? `<div class="border-t border-[var(--color-border)] pt-3 mb-3">
          <p class="text-[10px] font-medium text-[var(--color-text-muted)] mb-1">Recommendations</p>
          <ul class="space-y-1 text-xs text-[var(--color-text-secondary)]">
            ${stratAdj.map(s => `<li>\u2022 ${esc(String(s))}</li>`).join('')}
            ${riskAlerts.map(s => `<li class="text-[var(--color-warning)]">\u26A0 ${esc(String(s))}</li>`).join('')}
          </ul></div>` : ''}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="view_report" data-report-id="${esc(reportId)}"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs text-white cursor-pointer min-h-[44px]">\u67E5\u770B\u5B8C\u6574\u62A5\u544A</button>
          <button data-action-type="compare_reports"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] cursor-pointer min-h-[44px]">\u5BF9\u6BD4\u4E0A\u5468</button>
        </div>`;
    return cardShellHtml({
      icon: 'summarize',
      title: cd.title,
      subtitle: cd.subtitle ?? `${typeLabel} \u00B7 ${period}`,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Investment Report',
    });
  },

  report_list: (cd) => {
    const d = cd.data;
    const reportItems = (Array.isArray(d.reports) ? d.reports : []) as Array<Record<string, unknown>>;
    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5" role="region" aria-label="Recent Reports">
        <div class="flex items-center gap-2 mb-4">
          <span class="material-symbols-outlined text-[var(--color-primary)] text-base">summarize</span>
          <h3 class="font-semibold text-sm text-[var(--color-text)]">${esc(cd.title)}</h3>
        </div>
        <div class="space-y-2">
          ${reportItems.map(r => {
            const score = r.overall_score != null ? Number(r.overall_score) : null;
            const scoreClass = score != null ? (score >= 80 ? 'text-[var(--color-accent)]' : score >= 60 ? 'text-[var(--color-warning)]' : 'text-[var(--color-danger)]') : '';
            return `<div class="flex items-center justify-between bg-[var(--color-surface-inset)] rounded-lg p-3">
              <div class="flex items-center gap-2">
                <span class="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-primary)]/10 text-[var(--color-primary)]">${esc(String(r.type_label ?? r.report_type ?? ''))}</span>
                <span class="text-xs text-[var(--color-text)]">${esc(String(r.period ?? ''))}</span>
              </div>
              <div class="flex items-center gap-3">
                ${score != null ? `<span class="text-xs font-medium ${scoreClass}">${score}/100</span>` : ''}
                <button data-action-type="view_report" data-report-id="${esc(String(r.id ?? ''))}"
                  class="text-xs text-[var(--color-primary)] hover:underline cursor-pointer">\u67E5\u770B</button>
              </div>
            </div>`;
          }).join('')}
        </div>
        <div class="flex gap-2 pt-3 mt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/reports"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u6240\u6709\u62A5\u544A</button>
        </div></div>`;
  },

  report_comparison: (cd) => {
    const d = cd.data;
    const cur = (d.current ?? {}) as Record<string, unknown>;
    const prev = (d.previous ?? {}) as Record<string, unknown>;
    const deltas = (d.deltas ?? {}) as Record<string, number>;
    const highlights = (Array.isArray(d.highlights) ? d.highlights : []) as string[];
    const curM = (cur.metrics ?? {}) as Record<string, number>;
    const prevM = (prev.metrics ?? {}) as Record<string, number>;

    const deltaArrow = (v: number) => v > 0 ? `<span class="text-[var(--color-accent)]">+${v} \u2191</span>` : v < 0 ? `<span class="text-[var(--color-danger)]">${v} \u2193</span>` : '<span class="text-[var(--color-text-muted)]">\u2014</span>';

    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5" role="region" aria-label="Report Comparison">
        <div class="flex items-center gap-2 mb-4">
          <span class="material-symbols-outlined text-[var(--color-primary)] text-base">compare</span>
          <h3 class="font-semibold text-sm text-[var(--color-text)]">${esc(cd.title)}</h3>
        </div>
        <div class="grid grid-cols-4 gap-1 text-center text-xs mb-4">
          <div class="font-medium text-[var(--color-text-muted)]">Metric</div>
          <div class="font-medium text-[var(--color-text)]">\u672C\u671F</div>
          <div class="font-medium text-[var(--color-text)]">\u4E0A\u671F</div>
          <div class="font-medium text-[var(--color-text-muted)]">\u53D8\u5316</div>
          <div class="text-[var(--color-text-muted)]">\u7EFC\u5408\u8BC4\u5206</div>
          <div class="font-semibold">${curM.overall_score ?? 0}</div>
          <div>${prevM.overall_score ?? 0}</div>
          <div>${deltaArrow(deltas.overall_score ?? 0)}</div>
          <div class="text-[var(--color-text-muted)]">\u7EAA\u5F8B\u6027</div>
          <div class="font-semibold">${curM.discipline_score ?? 0}</div>
          <div>${prevM.discipline_score ?? 0}</div>
          <div>${deltaArrow(deltas.discipline_score ?? 0)}</div>
          <div class="text-[var(--color-text-muted)]">\u4E1A\u7EE9</div>
          <div class="font-semibold">${curM.performance_score ?? 0}</div>
          <div>${prevM.performance_score ?? 0}</div>
          <div>${deltaArrow(deltas.performance_score ?? 0)}</div>
        </div>
        <div class="text-[10px] text-[var(--color-text-muted)] mb-3">
          <span>${esc(String(cur.period ?? ''))}</span> vs <span>${esc(String(prev.period ?? ''))}</span>
        </div>
        ${highlights.length > 0 ? `<div class="p-3 rounded-lg bg-[var(--color-accent)]/5 mb-3">
          <p class="text-xs text-[var(--color-accent)]">${highlights.map(h => esc(String(h))).join(' \u00B7 ')}</p>
        </div>` : ''}
        <div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/reports"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u6240\u6709\u62A5\u544A</button>
        </div></div>`;
  },
};
