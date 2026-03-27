import { cardShellHtml, escapeHtml } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;

export const goalRenderers: Record<string, (cd: CardData) => string> = {
  goal_setup_form: (cd) => {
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
      icon: 'flag',
      title: cd.title,
      subtitle: cd.subtitle ?? (confidence > 0 ? `${Math.round(confidence * 100)}% complete` : undefined),
      accentColor: 'primary',
      content,
      ariaLabel: 'Goal Setup',
    });
  },

  goal_created: (cd) => {
    const d = cd.data;
    const goalTitle = String(d.title ?? d.goal_title ?? 'New Goal');
    const targetAmount = d.target_amount ? `\u00A5${Number(d.target_amount).toLocaleString()}` : null;
    const targetDate = d.target_date ? String(d.target_date) : null;
    const priority = d.priority ? `P${d.priority}` : null;
    const description = d.description ? String(d.description) : null;
    const content = `${description ? `<p class="text-xs text-[var(--color-text-muted)] mb-3">${esc(description)}</p>` : ''}
        <div class="flex flex-wrap gap-2 mb-4">${[
          targetAmount ? `<span class="text-[10px] px-2 py-1 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)]">\u{1F3AF} ${esc(targetAmount)}</span>` : '',
          targetDate ? `<span class="text-[10px] px-2 py-1 rounded-full border border-[var(--color-border)] text-[var(--color-text-muted)]">\u{1F4C5} ${esc(targetDate)}</span>` : '',
        ].filter(Boolean).join('')}</div>`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="generate_strategy_for_goal" data-goal-id="${esc(String(d.goal_id ?? ''))}"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer">
            \u4E3A\u6B64\u76EE\u6807\u751F\u6210\u7B56\u7565</button>
          <button data-action-type="navigate" data-href="/goals"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u76EE\u6807</button>
        </div>`;
    return cardShellHtml({
      icon: 'check_circle',
      title: goalTitle,
      subtitle: cd.subtitle ?? (priority ? `Priority: ${priority}` : undefined),
      accentColor: 'accent',
      content,
      actions,
      ariaLabel: 'Goal Created',
    });
  },

  goal_list: (cd) => {
    const d = cd.data;
    const goals = (d.goals ?? []) as any[];
    const content = `${goals.length === 0
          ? `<p class="text-xs text-[var(--color-text-muted)] text-center py-4">\u6682\u65E0\u76EE\u6807\u3002\u8BD5\u8BD5\u8BF4\u201C\u5E2E\u6211\u8BBE\u4E2A\u9000\u4F11\u76EE\u6807\u201D\u6765\u521B\u5EFA\u4E00\u4E2A\uFF01</p>`
          : `<div class="space-y-2">${goals.map((g: any) => {
            const statusColors: Record<string, string> = { active: 'var(--color-primary)', achieved: 'var(--color-accent)', abandoned: 'var(--color-text-faint)' };
            const statusColor = statusColors[g.status] ?? 'var(--color-text-muted)';
            return `<div class="rounded-lg border border-[var(--color-border)] px-4 py-3 flex items-center gap-3">
              <span class="w-2 h-2 rounded-full flex-shrink-0" style="background:${statusColor}"></span>
              <div class="flex-1 min-w-0">
                <div class="text-xs font-medium text-[var(--color-heading)] truncate">${esc(g.title)}</div>
                <div class="text-[10px] text-[var(--color-text-faint)] flex gap-2 mt-0.5">${[
                  g.target_amount ? `\u{1F3AF} \u00A5${Number(g.target_amount).toLocaleString()}` : '',
                  g.target_date ? `\u{1F4C5} ${g.target_date}` : '',
                  g.strategy_count != null ? `\u{1F4CA} ${g.strategy_count} strategies` : '',
                ].filter(Boolean).join(' \u00B7 ')}</div>
              </div>
              <span class="text-[10px] px-2 py-0.5 rounded-full" style="color:${statusColor};border:1px solid ${statusColor}40">${esc(g.status)}</span>
            </div>`;
          }).join('')}</div>`}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/goals"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u5168\u90E8\u76EE\u6807</button>
        </div>`;
    return cardShellHtml({
      icon: 'flag',
      title: cd.title,
      subtitle: cd.subtitle ?? `${goals.length} goals`,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Goal List',
    });
  },

  goal_progress: (cd) => {
    const d = cd.data;
    const goalTitle = String(d.title ?? d.goal_title ?? 'Goal');
    const targetAmount = typeof d.target_amount === 'number' ? d.target_amount : (d.target_amount ? Number(d.target_amount) : null);
    const currentAmount = typeof d.current_amount === 'number' ? d.current_amount : 0;
    const progressPct = targetAmount && targetAmount > 0 ? Math.min(Math.round((currentAmount / targetAmount) * 100), 100) : 0;
    const daysLeft = typeof d.days_remaining === 'number' ? d.days_remaining : null;
    const isSimulated = d.is_simulated === true;
    const strategies = (d.strategies ?? []) as any[];
    const pctColor = progressPct >= 70 ? 'var(--color-accent)' : progressPct >= 40 ? 'var(--color-warning)' : 'var(--color-primary)';
    const content = `<div class="flex items-baseline gap-2 mb-2">
          <span class="text-2xl font-bold" style="color:${pctColor}">${progressPct}%</span>
          <span class="text-xs text-[var(--color-text-muted)]">${targetAmount ? `\u00A5${currentAmount.toLocaleString()} / \u00A5${targetAmount.toLocaleString()}` : 'No target set'}</span>
        </div>
        <div class="h-2 bg-[var(--color-surface-inset)] rounded-full overflow-hidden mb-3" role="progressbar" aria-valuenow="${progressPct}" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full rounded-full transition-all" style="width:${progressPct}%;background:${pctColor}"></div></div>
        <div class="flex flex-wrap gap-2 mb-3 text-[10px] text-[var(--color-text-faint)]">${[
          daysLeft != null ? (daysLeft > 0 ? `\u23F0 ${daysLeft} days remaining` : `\u23F0 Target date reached`) : '',
          strategies.length > 0 ? `\u{1F4CA} ${strategies.length} strategies linked` : '',
        ].filter(Boolean).map(t => `<span>${t}</span>`).join(' \u00B7 ')}</div>
        ${strategies.length > 0 ? `<div class="space-y-1 mb-3">${strategies.slice(0, 3).map((s: any) =>
          `<div class="text-[10px] text-[var(--color-text-muted)] flex items-center gap-1">
            <span class="material-symbols-outlined text-[10px]">strategy</span> ${esc(s.title ?? s.name ?? 'Strategy')}
            ${s.status ? `<span class="ml-auto text-[var(--color-text-faint)]">${esc(s.status)}</span>` : ''}</div>`
        ).join('')}</div>` : ''}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          ${strategies.length === 0 ? `<button data-action-type="generate_strategy_for_goal" data-goal-id="${esc(String(d.goal_id ?? ''))}"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer">
            \u4E3A\u6B64\u76EE\u6807\u751F\u6210\u7B56\u7565</button>` : ''}
          <button data-action-type="navigate" data-href="/goals"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u76EE\u6807\u8BE6\u60C5</button>
        </div>`;
    return cardShellHtml({
      icon: 'trending_up',
      title: goalTitle,
      subtitle: cd.subtitle ?? (isSimulated ? '\u6A21\u62DF\u6570\u636E' : undefined),
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Goal Progress',
    });
  },

  goal_updated: (cd) => {
    const d = cd.data;
    const goalTitle = String(d.title ?? d.goal_title ?? 'Goal');
    const changes = (d.changes ?? []) as any[];
    const newStatus = d.new_status ? String(d.new_status) : null;
    const content = `${changes.length > 0 ? `<div class="space-y-1.5 mb-3">${changes.map((c: any) =>
          `<div class="flex items-center gap-2 text-xs">
            <span class="text-[var(--color-text-faint)]">${esc(c.field)}:</span>
            ${c.old_value != null ? `<span class="line-through text-[var(--color-text-faint)]">${esc(String(c.old_value))}</span>
            <span class="material-symbols-outlined text-[10px] text-[var(--color-text-faint)]">arrow_forward</span>` : ''}
            <span class="font-medium text-[var(--color-heading)]">${esc(String(c.new_value))}</span></div>`
        ).join('')}</div>` : ''}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="navigate" data-href="/goals"
            class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            \u67E5\u770B\u76EE\u6807</button>
        </div>`;
    return cardShellHtml({
      icon: 'edit',
      title: goalTitle,
      subtitle: cd.subtitle ?? (newStatus ?? undefined),
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Goal Updated',
    });
  },

  goal_advice: (cd) => {
    const d = cd.data;
    const goalTitle = String(d.goal_title ?? d.title ?? 'Goal');
    const assessment = String(d.assessment ?? '');
    const recommendations = (d.recommendations ?? []) as any[];
    const riskFactors = (d.risk_factors ?? []) as any[];
    const confidence = typeof d.confidence === 'number' ? d.confidence : 0;
    const goalId = d.goal_id ? String(d.goal_id) : '';
    const confidenceColor = confidence >= 0.7 ? 'var(--color-accent)' : confidence >= 0.4 ? 'var(--color-warning)' : 'var(--color-text-muted)';
    const priorityIcon: Record<string, string> = { high: 'priority_high', medium: 'drag_handle', low: 'keyboard_arrow_down' };
    const priorityColor: Record<string, string> = { high: 'var(--color-danger)', medium: 'var(--color-warning)', low: 'var(--color-primary)' };
    const content = `${assessment ? `<p class="text-xs text-[var(--color-text-muted)] leading-relaxed mb-4">${esc(assessment)}</p>` : ''}
        ${recommendations.length > 0 ? `<div class="mb-4">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Recommendations</p>
          <div class="space-y-2">${recommendations.map((r: any) => {
            const pColor = priorityColor[r.priority] ?? 'var(--color-text-muted)';
            const pIcon = priorityIcon[r.priority] ?? 'drag_handle';
            return `<div class="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-3">
              <div class="flex items-center gap-2 mb-1">
                <span class="material-symbols-outlined text-sm" style="color:${pColor}">${pIcon}</span>
                <span class="text-xs font-medium text-[var(--color-heading)]">${esc(r.title)}</span>
                ${r.action_type ? `<span class="ml-auto text-[9px] px-1.5 py-0.5 rounded bg-[var(--color-primary)]/10 text-[var(--color-primary)] font-medium">${esc(r.action_type)}</span>` : ''}
              </div>
              <p class="text-[11px] text-[var(--color-text-muted)] leading-relaxed pl-6">${esc(r.description)}</p>
            </div>`;
          }).join('')}</div></div>` : ''}
        ${riskFactors.length > 0 ? `<div class="mb-4">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Risk Factors</p>
          <div class="flex flex-wrap gap-1.5">${riskFactors.map((rf: any) =>
            `<span class="text-[10px] px-2 py-1 rounded-full border border-[var(--color-danger)]/20 text-[var(--color-danger)]">${esc(String(rf))}</span>`
          ).join('')}</div></div>` : ''}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          ${goalId ? `<button data-action-type="navigate" data-href="/goals/${esc(goalId)}"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
            <span class="material-symbols-outlined text-sm">open_in_new</span> View Goal Details</button>` : ''}
          <button data-action-type="navigate" data-href="/goals"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            All Goals</button>
        </div>`;
    return cardShellHtml({
      icon: 'lightbulb',
      title: goalTitle,
      subtitle: cd.subtitle ?? `Confidence: ${Math.round(confidence * 100)}%`,
      accentColor: 'warning',
      content,
      actions,
      ariaLabel: 'Goal Advice',
    });
  },

  goal_refine_preview: (cd) => {
    const d = cd.data;
    const goalTitle = String(d.goal_title ?? 'Goal');
    const assessment = String(d.assessment ?? '');
    const recommendations = (d.recommendations ?? []) as any[];
    const riskFactors = (d.risk_factors ?? []) as any[];
    const confidence = typeof d.confidence === 'number' ? d.confidence : 0;
    const turn = typeof d.turn === 'number' ? d.turn : 1;
    const linkedStrategies = typeof d.linked_strategies === 'number' ? d.linked_strategies : 0;
    const confidenceColor = confidence >= 0.7 ? 'var(--color-accent)' : confidence >= 0.4 ? 'var(--color-warning)' : 'var(--color-text-muted)';
    const priorityIcon: Record<string, string> = { high: 'priority_high', medium: 'drag_handle', low: 'keyboard_arrow_down' };
    const priorityColor: Record<string, string> = { high: 'var(--color-danger)', medium: 'var(--color-warning)', low: 'var(--color-primary)' };
    const content = `${assessment ? `<p class="text-xs text-[var(--color-text-muted)] leading-relaxed mb-4">${esc(assessment)}</p>` : ''}
        ${recommendations.length > 0 ? `<div class="mb-4">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Suggested Improvements</p>
          <div class="space-y-2">${recommendations.map((r: any) => {
            const pColor = priorityColor[r.priority] ?? 'var(--color-text-muted)';
            const pIcon = priorityIcon[r.priority] ?? 'drag_handle';
            return `<div class="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-inset)] p-3">
              <div class="flex items-center gap-2 mb-1">
                <span class="material-symbols-outlined text-sm" style="color:${pColor}">${pIcon}</span>
                <span class="text-xs font-medium text-[var(--color-heading)]">${esc(r.title)}</span>
                ${r.action_type ? `<span class="ml-auto text-[9px] px-1.5 py-0.5 rounded bg-[var(--color-warning)]/10 text-[var(--color-warning)] font-medium">${esc(r.action_type)}</span>` : ''}
              </div>
              <p class="text-[11px] text-[var(--color-text-muted)] leading-relaxed pl-6">${esc(r.description)}</p>
            </div>`;
          }).join('')}</div></div>` : ''}
        ${riskFactors.length > 0 ? `<div class="mb-4">
          <p class="text-[10px] uppercase font-bold text-[var(--color-text-faint)] mb-2 tracking-wider">Risk Factors</p>
          <div class="flex flex-wrap gap-1.5">${riskFactors.map((rf: any) =>
            `<span class="text-[10px] px-2 py-1 rounded-full border border-[var(--color-danger)]/20 text-[var(--color-danger)]">${esc(String(rf))}</span>`
          ).join('')}</div></div>` : ''}
        ${linkedStrategies > 0 ? `<div class="mb-3 text-[10px] text-[var(--color-warning)] flex items-center gap-1">
          <span class="material-symbols-outlined text-xs">warning</span>
          ${linkedStrategies} linked strategy(ies) will need re-evaluation after refinement
        </div>` : ''}`;
    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
          <button data-action-type="apply_goal_refinement"
            class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
            <span class="material-symbols-outlined text-sm">check</span> Apply Refinement</button>
          <button data-action-type="chat_reply" data-message="\u4E0D\uFF0C\u6211\u60F3\u8C03\u6574\u65B9\u5411"
            class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
            Adjust</button>
        </div>`;
    return cardShellHtml({
      icon: 'preview',
      title: `${goalTitle} \u2014 Refinement`,
      subtitle: cd.subtitle ?? `Turn ${turn}`,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Goal Refinement Preview',
    });
  },
};
