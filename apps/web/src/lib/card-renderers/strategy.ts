import { cardShellHtml, escapeHtml, formatPct, formatUsd } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;
const clr = (n: number) => n >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';

/** Human-readable strategy type labels */
const STRATEGY_TYPE_LABELS: Record<string, string> = {
  sma_crossover: 'SMA Crossover',
  macd: 'MACD',
  rsi: 'RSI',
  bollinger: 'Bollinger Bands',
  momentum: 'Momentum',
  mean_reversion: 'Mean Reversion',
  dual_thrust: 'Dual Thrust',
  turtle: 'Turtle Trading',
};

/** Render backtest config params as a compact grid */
function renderBacktestParams(config: any): string {
  if (!config || typeof config !== 'object') return '';
  const strategyType = config.strategy_type as string | undefined;
  const params = config.params as Record<string, unknown> | undefined;
  if (!strategyType) return '';

  const label = STRATEGY_TYPE_LABELS[strategyType] ?? strategyType;
  const ticker = config.primary_ticker ? esc(String(config.primary_ticker)) : '';

  let paramsHtml = '';
  if (params && typeof params === 'object') {
    const entries = Object.entries(params).filter(([, v]) => v != null);
    if (entries.length > 0) {
      paramsHtml = `<div class="grid grid-cols-3 gap-1.5 mt-2">${entries.map(([k, v]) =>
        `<div class="bg-[var(--color-surface)] rounded px-2 py-1 border border-[var(--color-border)]">
          <div class="text-[9px] text-[var(--color-text-faint)] uppercase">${esc(k.replace(/([A-Z])/g, ' $1').replace(/_/g, ' '))}</div>
          <div class="text-[11px] font-medium text-[var(--color-heading)]">${esc(String(v))}</div>
        </div>`
      ).join('')}</div>`;
    }
  }

  return `<div class="bg-[var(--color-surface-inset)] rounded-xl p-3 border border-[var(--color-border)] mt-3">
    <div class="flex items-center justify-between mb-1">
      <div class="flex items-center gap-2">
        <span class="material-symbols-outlined text-sm text-[var(--color-primary)]">insights</span>
        <span class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider">Quant Strategy</span>
      </div>
      <span class="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-primary)]/15 text-[var(--color-primary)] font-bold">${esc(label)}</span>
    </div>
    ${ticker ? `<p class="text-[10px] text-[var(--color-text-muted)]">Primary: <span class="font-bold text-[var(--color-heading)]">${ticker}</span></p>` : ''}
    ${paramsHtml}
  </div>`;
}

export const strategyRenderers: Record<string, (cd: CardData) => string> = {
  strategy_report: (cd) => {
    const d = cd.data;
    const allocs = (d.allocations ?? []) as any[];
    const backtestConfig = d.backtest_config as any;
    return `<div class="bg-black rounded-2xl border border-[var(--color-border)] shadow-2xl overflow-hidden p-6">
        <div class="flex items-center justify-between">
          <span class="bg-[var(--color-primary)]/20 text-[var(--color-primary)] text-[10px] font-bold px-2.5 py-1 rounded uppercase tracking-wider">Strategy Report</span>
          ${d.user_archetype ? `<span class="text-[10px] px-2 py-0.5 rounded-full border border-[var(--color-accent)]/30 text-[var(--color-accent)]">${esc(String(d.user_archetype))}</span>` : ''}
        </div>
        <h3 class="text-white text-lg font-bold mt-2">${esc(cd.title)}</h3>
        ${cd.subtitle ? `<p class="text-[var(--color-text-muted)] text-xs mt-0.5">${esc(cd.subtitle)}</p>` : ''}
        <div class="grid grid-cols-3 gap-4 mt-5">${[
          d.risk_level && { label: 'Risk', value: d.risk_level },
          d.max_drawdown != null && { label: 'Max Drawdown', value: d.max_drawdown.toFixed(1) + '%' },
          d.sharpe_ratio != null && { label: 'Sharpe Ratio', value: d.sharpe_ratio.toFixed(2) },
        ].filter(Boolean).map((m: any) => `<div><p class="text-[var(--color-text-faint)] text-[10px] uppercase font-bold">${m.label}</p><p class="text-white font-bold text-sm capitalize">${esc(m.value)}</p></div>`).join('')}</div>
        ${d.expected_return != null ? `<div class="mt-4 text-right"><p class="text-[var(--color-accent)] text-xl font-bold">${d.expected_return.toFixed(1)}% <span class="text-xs">APY</span></p></div>` : ''}
        ${allocs.length ? `<div class="bg-[var(--color-surface-inset)] rounded-xl p-4 border border-[var(--color-border)] mt-5">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-3">Key Allocations</p>
          <div class="space-y-2.5">${allocs.map(a => `<div class="flex items-center justify-between">
            <div class="flex items-center gap-2"><span class="material-symbols-outlined text-sm" style="color:${clr(a.change ?? 0)}">${(a.change ?? 0) >= 0 ? 'trending_up' : 'trending_down'}</span>
              <span class="text-xs text-white font-medium">${esc(a.category ?? a.asset_class ?? 'Unknown')}${a.tickers?.length ? ` (${a.tickers.join(', ')})` : ''}${a.symbols?.length ? ` (${a.symbols.join(', ')})` : ''}</span></div>
            ${a.change != null ? `<span class="text-xs font-bold" style="color:${clr(a.change)}">${a.change >= 0 ? '+' : ''}${a.change}%</span>` : a.target_pct != null ? `<span class="text-xs font-bold text-[var(--color-text)]">${a.target_pct}%</span>` : ''}</div>`).join('')}</div></div>` : ''}
        ${renderBacktestParams(backtestConfig)}</div>`;
  },

  strategy_setup_form: (cd) => {
    const d = cd.data;
    const fields = (d.fields ?? []) as any[];
    const missing = new Set((d.missing ?? []) as string[]);
    const confidence = typeof d.confidence === 'number' ? d.confidence : 0;
    const content = `<div class="grid grid-cols-2 gap-3 mb-3">${fields.map((f: any) => {
          const filled = f.value != null && f.value !== '';
          const isMissing = missing.has(f.key);
          if (filled) {
            const displayVal = Array.isArray(f.value) ? f.value.join(', ') : String(f.value);
            return `<div class="rounded-lg bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/30 px-3 py-2">
              <div class="text-[10px] text-[var(--color-text-muted)]">${esc(f.label_zh ?? f.label)}</div>
              <div class="text-xs font-medium text-[var(--color-primary)]">${esc(displayVal)}</div></div>`;
          }
          return `<div class="rounded-lg border ${isMissing && f.required ? 'border-[var(--color-warning)]/50 bg-[var(--color-warning)]/5' : 'border-dashed border-[var(--color-border)]'} px-3 py-2">
            <div class="text-[10px] text-[var(--color-text-muted)]">${esc(f.label_zh ?? f.label)}${f.required ? ' *' : ''}</div>
            <div class="text-xs text-[var(--color-text-faint)]">\u5F85\u8865\u5145</div></div>`;
        }).join('')}</div>
        ${missing.size > 0 ? (() => {
          const labelMap = new Map(fields.map((f: any) => [f.key, f.label_zh ?? f.label ?? f.key.replace(/_/g, ' ')]));
          const missingLabels = [...missing].map(k => esc(labelMap.get(k) ?? k.replace(/_/g, ' ')));
          return `<p class="text-[10px] text-[var(--color-text-muted)] leading-relaxed">
          <span class="text-[var(--color-warning)]">*</span> \u8FD8\u9700\u8981: ${missingLabels.join(', ')}\u3002\u8BF7\u5728\u4E0B\u65B9\u8F93\u5165\u8865\u5145\u4FE1\u606F\u3002</p>`;
        })() : ''}
        ${confidence > 0 ? `<div class="mt-2 h-1.5 bg-[var(--color-surface-inset)] rounded-full overflow-hidden" role="progressbar" aria-valuenow="${Math.round(confidence * 100)}" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full rounded-full bg-[var(--color-primary)]" style="width:${Math.round(confidence * 100)}%"></div></div>` : ''}`;
    return cardShellHtml({
      icon: 'psychology',
      title: cd.title,
      subtitle: cd.subtitle ?? (confidence > 0 ? `${Math.round(confidence * 100)}% complete` : undefined),
      accentColor: 'primary',
      content,
      ariaLabel: 'Strategy Setup',
    });
  },

  strategy_setup_result: (cd) => {
    const d = cd.data;
    const allocs = ((d.asset_allocation as any)?.allocations ?? d.allocations ?? []) as any[];
    const profile = (d.profile ?? {}) as any;
    const backtestConfig = d.backtest_config as any ?? (d.asset_allocation as any)?.backtest_config;
    const userArchetype = d.user_archetype as string | undefined;
    const chartColors = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--chart-6)'];

    // Collect all symbols across allocations
    const allSymbols = allocs.flatMap((a: any) => a.symbols ?? a.tickers ?? []).filter(Boolean);

    const content = `${userArchetype ? `<div class="mb-3"><span class="text-[10px] px-2.5 py-1 rounded-full bg-[var(--color-accent)]/10 border border-[var(--color-accent)]/30 text-[var(--color-accent)] font-medium">${esc(userArchetype)}</span></div>` : ''}
        ${allocs.length > 0 ? `<div class="mb-3">
          <div class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-1">Asset Allocation</div>
          <div class="flex h-6 rounded-lg overflow-hidden">${allocs.map((a: any, i: number) => {
            const color = chartColors[i % chartColors.length];
            const pctVal = typeof a.target_pct === 'number' ? a.target_pct : 0;
            return `<div style="width:${pctVal}%;background:${color}" title="${esc(a.asset_class ?? 'Unknown')} ${pctVal}%"></div>`;
          }).join('')}</div>
          <div class="flex flex-wrap gap-x-3 gap-y-1 mt-1.5">${allocs.map((a: any, i: number) => {
            const color = chartColors[i % chartColors.length];
            const symbols = (a.symbols ?? a.tickers ?? []) as string[];
            return `<span class="text-[10px] text-[var(--color-text-muted)] flex items-center gap-1">
              <span class="inline-block w-2 h-2 rounded-full" style="background:${color}"></span>
              ${esc(a.asset_class ?? 'Unknown')} ${typeof a.target_pct === 'number' ? a.target_pct + '%' : ''}${symbols.length ? ` <span class="text-[var(--color-text-faint)]">(${symbols.join(', ')})</span>` : ''}</span>`;
          }).join('')}</div></div>` : ''}
        <div class="flex flex-wrap gap-2 mb-3">${[
          profile.risk_tolerance ? `<span class="text-[10px] px-2 py-1 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)]">${esc(profile.risk_tolerance)}</span>` : '',
          profile.investment_horizon ? `<span class="text-[10px] px-2 py-1 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)]">${esc(profile.investment_horizon)}</span>` : '',
          profile.experience_level ? `<span class="text-[10px] px-2 py-1 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)]">${esc(profile.experience_level)}</span>` : '',
        ].filter(Boolean).join('')}</div>
        ${allSymbols.length > 0 ? `<div class="mb-3"><div class="text-[10px] text-[var(--color-text-faint)] uppercase font-bold mb-1">Symbol Universe</div><div class="flex flex-wrap gap-1">${allSymbols.map((s: string) => `<span class="text-[10px] px-2 py-0.5 rounded bg-[var(--color-surface-inset)] border border-[var(--color-border)] text-[var(--color-heading)] font-mono font-bold">${esc(s)}</span>`).join('')}</div></div>` : ''}
        ${d.methodology ? `<p class="text-xs text-[var(--color-text-muted)] mb-2"><span class="font-bold text-[var(--color-heading)]">Methodology:</span> ${esc(String(d.methodology))}</p>` : ''}
        ${d.rationale ? `<p class="text-xs text-[var(--color-text-muted)] leading-relaxed line-clamp-3 mb-3">${esc(String(d.rationale))}</p>` : ''}
        ${renderBacktestParams(backtestConfig)}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="activate_strategy" data-strategy-id="${esc(String(d.strategy_id ?? ''))}"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer">
            \u6FC0\u6D3B\u7B56\u7565</button>
          <button data-action-type="generate_tasks" data-strategy-id="${esc(String(d.strategy_id ?? ''))}"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u751F\u6210\u4EFB\u52A1</button>
          <button data-action-type="navigate" data-href="/strategies"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u8BE6\u60C5</button>
        </div>`;
    return cardShellHtml({
      icon: 'check_circle',
      title: cd.title,
      subtitle: cd.subtitle ?? (d.goal_title ? String(d.goal_title) : undefined),
      accentColor: 'accent',
      content,
      actions,
      ariaLabel: 'Strategy Generation Result',
    });
  },

  strategy_fitness: (cd) => {
    const d = cd.data;
    const score = typeof d.fitness_score === 'number' ? d.fitness_score : 0;
    const grade = String(d.grade ?? 'N/A');
    const summary = String(d.summary ?? '');
    const criteria = (d.criteria ?? []) as any[];
    const strengths = (d.strengths ?? []) as any[];
    const gaps = (d.gaps ?? []) as any[];
    const recommendation = String(d.recommendation ?? 'keep');
    const strategyId = d.strategy_id ? String(d.strategy_id) : '';

    const gradeColor: Record<string, string> = {
      A: 'var(--color-accent)', B: 'var(--color-primary)', C: 'var(--color-warning)',
      D: 'var(--color-danger)', F: 'var(--color-danger)',
    };
    const scoreColor = score >= 80 ? 'var(--color-accent)' : score >= 60 ? 'var(--color-primary)' : score >= 40 ? 'var(--color-warning)' : 'var(--color-danger)';
    const recLabels: Record<string, { label: string; color: string; icon: string }> = {
      keep: { label: 'Keep', color: 'var(--color-accent)', icon: 'check_circle' },
      refine: { label: 'Needs Refinement', color: 'var(--color-warning)', icon: 'tune' },
      replace: { label: 'Replace Strategy', color: 'var(--color-danger)', icon: 'swap_horiz' },
    };
    const rec = recLabels[recommendation] ?? recLabels['keep']!;
    const sevColor: Record<string, string> = { high: 'var(--color-danger)', medium: 'var(--color-warning)', low: 'var(--color-text-muted)' };

    const content = `<div class="flex items-center gap-4 mb-4">
          <div class="relative w-16 h-16 flex items-center justify-center">
            <svg viewBox="0 0 36 36" class="w-16 h-16 -rotate-90">
              <circle cx="18" cy="18" r="16" fill="none" stroke="var(--color-border)" stroke-width="2"/>
              <circle cx="18" cy="18" r="16" fill="none" stroke="${scoreColor}" stroke-width="2.5"
                stroke-dasharray="${Math.round(score)}  100" stroke-linecap="round"/>
            </svg>
            <span class="absolute text-lg font-bold" style="color:${scoreColor}">${score}</span>
          </div>
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-2xl font-black" style="color:${gradeColor[grade] ?? 'var(--color-text)'}">${esc(grade)}</span>
              <span class="text-[10px] px-2 py-0.5 rounded-full flex items-center gap-1" style="color:${rec.color};border:1px solid ${rec.color}40">
                <span class="material-symbols-outlined text-xs">${rec.icon}</span> ${rec.label}</span>
            </div>
            <p class="text-xs text-[var(--color-text-muted)] max-w-[280px]">${esc(summary)}</p>
          </div>
        </div>
        ${criteria.length > 0 ? `<div class="mb-4">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Criteria Breakdown</p>
          <div class="space-y-1.5">${criteria.map((c: any) =>
            `<div class="flex items-center gap-2 text-xs">
              <span class="w-28 text-[var(--color-text-muted)] truncate">${esc(String(c.name).replace(/_/g, ' '))}</span>
              <div class="flex-1 h-1.5 rounded-full bg-[var(--color-border)] overflow-hidden">
                <div class="h-full rounded-full transition-all" style="width:${c.score}%;background:${c.score >= 70 ? 'var(--color-accent)' : c.score >= 40 ? 'var(--color-warning)' : 'var(--color-danger)'}"></div>
              </div>
              <span class="w-8 text-right text-[10px] font-medium text-[var(--color-text-muted)]">${c.score}</span>
            </div>`
          ).join('')}</div></div>` : ''}
        ${strengths.length > 0 ? `<div class="mb-3">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-1.5 tracking-wider">Strengths</p>
          <div class="flex flex-wrap gap-1">${strengths.map((s: any) =>
            `<span class="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)]">${esc(String(s))}</span>`
          ).join('')}</div></div>` : ''}
        ${gaps.length > 0 ? `<div class="mb-3">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-1.5 tracking-wider">Gaps</p>
          <div class="space-y-1">${gaps.map((g: any) =>
            `<div class="text-[11px] flex items-start gap-1.5">
              <span class="material-symbols-outlined text-xs mt-0.5" style="color:${sevColor[g.severity] ?? 'var(--color-text-muted)'}">error_outline</span>
              <div><span class="text-[var(--color-text)]">${esc(g.issue)}</span>
              <span class="text-[var(--color-text-faint)]"> \u2192 ${esc(g.fix)}</span></div>
            </div>`
          ).join('')}</div></div>` : ''}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          ${recommendation === 'refine' && strategyId ? `<button data-action-type="apply_fitness_refinement" data-strategy-id="${esc(strategyId)}"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
            <span class="material-symbols-outlined text-sm">tune</span> Refine Strategy</button>` : ''}
          ${strategyId ? `<button data-action-type="navigate" data-href="/strategies?id=${esc(strategyId)}"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            View Strategy</button>` : ''}
        </div>`;
    return cardShellHtml({
      icon: 'fitness_center',
      title: cd.title,
      subtitle: cd.subtitle,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Strategy Fitness',
    });
  },

  strategy_refine: (cd) => {
    const d = cd.data;
    const sg = (d.suggestions ?? []) as any[];
    const predictedTactics = (d.predicted_tactics ?? []) as any[];
    const backtestConfig = d.backtest_config as any;
    const riskAssessment = d.risk_assessment as string | undefined;

    return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
      <div class="flex items-center justify-between mb-4">
        <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest flex items-center gap-2">
          <span class="material-symbols-outlined text-sm">tune</span> ${esc(cd.title)}</h4>
        ${d.overall_score != null ? `<div class="text-center"><p class="text-lg font-bold text-[var(--color-primary)]">${d.overall_score}/100</p></div>` : ''}
      </div>
      ${d.summary ? `<p class="text-xs text-[var(--color-text-muted)] mb-4">${esc(d.summary)}</p>` : ''}
      <div class="space-y-2">${sg.map((s: any) => `<div class="bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">
        <p class="text-xs font-bold text-[var(--color-heading)] mb-2">${esc(s.area)}</p>
        <div class="flex items-center gap-2 text-xs">
          <div class="flex-1 rounded px-2 py-1 border border-[var(--color-danger)]/20" style="background:rgba(239,68,68,0.1)">
            <p class="text-[10px] uppercase font-bold">Current</p>
            <p class="text-[var(--color-text-muted)]">${esc(s.current)}</p></div>
          <span class="material-symbols-outlined text-sm text-[var(--color-primary)]">arrow_forward</span>
          <div class="flex-1 rounded px-2 py-1 border border-[var(--color-accent)]/20" style="background:rgba(16,185,129,0.1)">
            <p class="text-[10px] uppercase font-bold">Recommended</p>
            <p class="text-[var(--color-text-muted)]">${esc(s.recommended)}</p></div>
        </div>
        ${s.impact ? `<p class="text-[10px] text-[var(--color-primary)] mt-1 font-medium">${esc(s.impact)}</p>` : ''}</div>`).join('')}</div>
      ${renderBacktestParams(backtestConfig)}
      ${riskAssessment ? `<div class="mt-3 p-2 rounded-lg bg-[var(--color-warning)]/5 border border-[var(--color-warning)]/20"><p class="text-[10px] text-[var(--color-warning)] flex items-center gap-1"><span class="material-symbols-outlined text-xs">shield</span> ${esc(riskAssessment)}</p></div>` : ''}
      ${predictedTactics.length > 0 ? `<div class="mt-3">
        <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] tracking-wider mb-2">Predicted Tactic Changes</p>
        <div class="space-y-1">${predictedTactics.slice(0, 5).map((t: any) => {
          const actionColors: Record<string, string> = { buy: 'var(--color-accent)', sell: 'var(--color-danger)', monitor: 'var(--color-primary)', rebalance: 'var(--color-warning)', research: 'var(--color-text-muted)' };
          const color = actionColors[t.action_type] ?? 'var(--color-text-muted)';
          return `<div class="flex items-center gap-2 text-[11px]">
            <span class="w-14 text-right font-bold uppercase" style="color:${color}">${esc(t.action_type)}</span>
            <span class="text-[var(--color-text)]">${esc(t.title)}</span>
            ${t.target_asset ? `<span class="font-mono text-[10px] text-[var(--color-heading)] bg-[var(--color-surface-inset)] px-1.5 py-0.5 rounded">${esc(t.target_asset)}</span>` : ''}
          </div>`;
        }).join('')}${predictedTactics.length > 5 ? `<p class="text-[10px] text-[var(--color-text-faint)]">+${predictedTactics.length - 5} more</p>` : ''}</div></div>` : ''}
    </div>`;
  },
};
