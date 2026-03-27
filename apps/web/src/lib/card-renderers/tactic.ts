import { cardShellHtml, escapeHtml } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;

const ACTION_ICONS: Record<string, string> = {
  buy: 'shopping_cart', sell: 'sell', hold: 'front_hand',
  rebalance: 'balance', monitor: 'monitoring', research: 'search',
};

const FREQ_LABELS: Record<string, string> = {
  once: 'One-time', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly',
};

const STATUS_DOTS: Record<string, string> = {
  active: 'var(--color-accent)', paused: 'var(--color-warning)',
  completed: 'var(--color-primary)', cancelled: 'var(--color-danger)',
};

export const tacticRenderers: Record<string, (cd: CardData) => string> = {

  /** List of tactics for a strategy (returned by generate-tasks or tactics list) */
  tactic_list: (cd) => {
    const d = cd.data;
    const tactics = (d.tactics ?? []) as any[];
    const strategyId = String(d.strategy_id ?? '');
    const strategyName = String(d.strategy_name ?? '');

    const content = `
      ${strategyName ? `<p class="text-xs text-[var(--color-text-muted)] mb-3">Strategy: <strong class="text-[var(--color-heading)]">${esc(strategyName)}</strong></p>` : ''}
      <div class="space-y-2">${tactics.map((t: any) => `
        <div class="flex items-start gap-2.5 p-2.5 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]">
          <span class="material-symbols-outlined text-sm text-[var(--color-primary)] mt-0.5">${ACTION_ICONS[t.action_type] ?? 'task'}</span>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-xs font-medium text-[var(--color-heading)]">${esc(t.title)}</span>
              ${t.target_asset ? `<span class="rounded bg-[var(--color-surface)] px-1 py-0.5 text-[9px] font-medium text-[var(--color-primary)] border border-[var(--color-border)]">${esc(t.target_asset)}</span>` : ''}
            </div>
            ${t.description ? `<p class="text-[10px] text-[var(--color-text-muted)] mt-0.5 line-clamp-2">${esc(t.description)}</p>` : ''}
            <div class="flex items-center gap-2 mt-1 text-[9px] text-[var(--color-text-muted)]">
              <span>${FREQ_LABELS[t.frequency] ?? t.frequency}</span>
              <span>P${t.priority ?? 3}</span>
              ${t.task_count !== undefined ? `<span>${t.task_completed ?? 0}/${t.task_count} tasks</span>` : ''}
            </div>
          </div>
          <span class="material-symbols-outlined text-xs mt-0.5" style="color:${STATUS_DOTS[t.status] ?? STATUS_DOTS.active}">${t.status === 'completed' ? 'done_all' : t.status === 'paused' ? 'pause_circle' : 'check_circle'}</span>
        </div>`).join('')}
      </div>`;

    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
      ${strategyId ? `<button data-action-type="navigate" data-href="/strategies/detail?id=${esc(strategyId)}"
        class="flex-1 rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
        <span class="material-symbols-outlined text-sm">trending_up</span> View Strategy</button>` : ''}
      <button data-action-type="navigate" data-href="/tasks"
        class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
        <span class="material-symbols-outlined text-sm">checklist</span> View Tasks</button>
    </div>`;

    return cardShellHtml({
      icon: 'target',
      title: cd.title || 'Tactics',
      subtitle: cd.subtitle ?? `${tactics.length} tactics`,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: 'Tactics List',
    });
  },

  /** Single tactic detail card (e.g., after generating tasks for one tactic) */
  tactic_detail: (cd) => {
    const d = cd.data;
    const tacticId = String(d.tactic_id ?? d.id ?? '');
    const strategyId = String(d.strategy_id ?? '');
    const title = String(d.title ?? '');
    const description = String(d.description ?? '');
    const actionType = String(d.action_type ?? 'monitor');
    const frequency = String(d.frequency ?? 'weekly');
    const targetAsset = d.target_asset ? String(d.target_asset) : '';
    const priority = d.priority ?? 3;
    const status = String(d.status ?? 'active');
    const taskCount = d.task_count ?? 0;
    const taskCompleted = d.task_completed ?? 0;
    const progress = taskCount > 0 ? Math.round((Number(taskCompleted) / Number(taskCount)) * 100) : 0;

    const content = `
      <div class="flex items-center gap-2 mb-3">
        <span class="material-symbols-outlined text-lg text-[var(--color-primary)]">${ACTION_ICONS[actionType] ?? 'task'}</span>
        <div>
          <p class="text-sm font-medium text-[var(--color-heading)]">${esc(title)}</p>
          ${targetAsset ? `<span class="rounded bg-[var(--color-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-primary)] border border-[var(--color-border)]">${esc(targetAsset)}</span>` : ''}
        </div>
      </div>
      ${description ? `<p class="text-xs text-[var(--color-text-muted)] mb-3">${esc(description)}</p>` : ''}
      <div class="grid grid-cols-3 gap-3 text-center mb-3">
        <div class="rounded-lg bg-[var(--color-surface-inset)] p-2">
          <p class="text-[10px] text-[var(--color-text-muted)]">Frequency</p>
          <p class="text-xs font-medium text-[var(--color-heading)]">${FREQ_LABELS[frequency] ?? frequency}</p>
        </div>
        <div class="rounded-lg bg-[var(--color-surface-inset)] p-2">
          <p class="text-[10px] text-[var(--color-text-muted)]">Priority</p>
          <p class="text-xs font-medium text-[var(--color-heading)]">P${priority}</p>
        </div>
        <div class="rounded-lg bg-[var(--color-surface-inset)] p-2">
          <p class="text-[10px] text-[var(--color-text-muted)]">Status</p>
          <p class="text-xs font-medium" style="color:${STATUS_DOTS[status] ?? STATUS_DOTS.active}">${status}</p>
        </div>
      </div>
      ${Number(taskCount) > 0 ? `
        <div class="flex justify-between text-[10px] text-[var(--color-text-muted)] mb-1">
          <span>Task Progress</span><span>${taskCompleted}/${taskCount} (${progress}%)</span>
        </div>
        <div class="h-1.5 rounded-full bg-[var(--color-border)] overflow-hidden">
          <div class="h-full rounded-full bg-[var(--color-accent)] transition-all" style="width:${progress}%"></div>
        </div>` : ''}`;

    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
      ${status === 'active' && strategyId && tacticId ? `<button data-action-type="regenerate_tactic_tasks" data-strategy-id="${esc(strategyId)}" data-tactic-id="${esc(tacticId)}"
        class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
        <span class="material-symbols-outlined text-sm">auto_awesome</span> Regenerate Tasks</button>` : ''}
      ${strategyId ? `<button data-action-type="navigate" data-href="/strategies/detail?id=${esc(strategyId)}"
        class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer">
        View Strategy</button>` : ''}
    </div>`;

    return cardShellHtml({
      icon: 'target',
      title: cd.title || title,
      subtitle: cd.subtitle,
      accentColor: 'primary',
      content,
      actions,
      ariaLabel: `Tactic: ${title}`,
    });
  },

  /** Tactics generation result (after POST /generate-tasks) */
  tactic_generated: (cd) => {
    const d = cd.data;
    const tactics = (d.tactics ?? []) as any[];
    const tasksGenerated = d.tasks_generated ?? 0;
    const dailyTasksGenerated = d.daily_tasks_generated ?? 0;
    const strategyId = String(d.strategy_id ?? '');

    const content = `
      <div class="grid grid-cols-3 gap-3 text-center mb-4">
        <div class="rounded-lg bg-[var(--color-accent)]/10 p-2.5">
          <p class="text-lg font-bold text-[var(--color-accent)]">${tactics.length}</p>
          <p class="text-[10px] text-[var(--color-text-muted)]">Tactics</p>
        </div>
        <div class="rounded-lg bg-[var(--color-primary)]/10 p-2.5">
          <p class="text-lg font-bold text-[var(--color-primary)]">${tasksGenerated}</p>
          <p class="text-[10px] text-[var(--color-text-muted)]">Tasks</p>
        </div>
        <div class="rounded-lg bg-[var(--color-surface-inset)] p-2.5">
          <p class="text-lg font-bold text-[var(--color-heading)]">${dailyTasksGenerated}</p>
          <p class="text-[10px] text-[var(--color-text-muted)]">Scheduled</p>
        </div>
      </div>
      <div class="space-y-1.5">${tactics.slice(0, 5).map((t: any) => `
        <div class="flex items-center gap-2 p-2 rounded-lg bg-[var(--color-surface-inset)] border border-[var(--color-border)]">
          <span class="material-symbols-outlined text-sm text-[var(--color-primary)]">${ACTION_ICONS[t.actionType ?? t.action_type] ?? 'task'}</span>
          <span class="text-xs text-[var(--color-heading)] flex-1 truncate">${esc(t.title)}</span>
          <span class="text-[9px] text-[var(--color-text-muted)]">${FREQ_LABELS[t.frequency] ?? t.frequency}</span>
        </div>`).join('')}
      ${tactics.length > 5 ? `<p class="text-[10px] text-[var(--color-text-muted)] text-center">+${tactics.length - 5} more tactics</p>` : ''}
      </div>`;

    const actions = `<div class="flex gap-2 pt-3 border-t border-[var(--color-border)]" data-card-actions>
      ${strategyId ? `<button data-action-type="navigate" data-href="/strategies/detail?id=${esc(strategyId)}"
        class="flex-1 rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
        <span class="material-symbols-outlined text-sm">trending_up</span> View Strategy</button>` : ''}
      <button data-action-type="navigate" data-href="/tasks"
        class="rounded-lg border border-[var(--color-border)] px-3 py-2 text-xs text-[var(--color-text)] hover:bg-[var(--color-surface-inset)] min-h-[44px] cursor-pointer flex items-center justify-center gap-1">
        <span class="material-symbols-outlined text-sm">checklist</span> View Tasks</button>
    </div>`;

    return cardShellHtml({
      icon: 'auto_awesome',
      title: cd.title || 'Tactics Generated',
      subtitle: cd.subtitle ?? `${tactics.length} tactics \u00B7 ${tasksGenerated} tasks created`,
      accentColor: 'accent',
      content,
      actions,
      ariaLabel: 'Tactics Generation Result',
    });
  },
};
