import { portfolioRenderers } from './portfolio.js';
import { marketRenderers } from './market.js';
import { strategyRenderers } from './strategy.js';
import { goalRenderers } from './goal.js';
import { taskRenderers } from './task.js';
import { tacticRenderers } from './tactic.js';
import { reportRenderers } from './report.js';
import { chartRenderers } from './chart.js';
import { advancedRenderers } from './advanced.js';
import { escapeHtml } from './types.js';
import type { CardData } from './types.js';

const esc = escapeHtml;

const allRenderers: Record<string, (cd: CardData) => string> = {
  ...portfolioRenderers,
  ...marketRenderers,
  ...strategyRenderers,
  ...goalRenderers,
  ...taskRenderers,
  ...tacticRenderers,
  ...reportRenderers,
  ...chartRenderers,
  ...advancedRenderers,
};

export type { CardData } from './types.js';

export function renderCardData(cd: CardData): string {
  const renderer = allRenderers[cd.card_type];
  if (renderer) return renderer(cd);

  // Default fallback
  return `<div class="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm p-5">
    <h4 class="text-[var(--color-primary)] font-bold text-[10px] uppercase tracking-widest mb-3 flex items-center gap-2">
      <span class="material-symbols-outlined text-sm">dashboard</span> ${esc(cd.title)}
      <span class="text-[var(--color-text-faint)] normal-case font-normal">${cd.card_type.replace(/_/g, ' ')}</span></h4>
    <pre class="text-[10px] text-[var(--color-text-muted)] max-h-48 overflow-auto whitespace-pre-wrap bg-[var(--color-surface-inset)] rounded-lg p-3 border border-[var(--color-border)]">${esc(JSON.stringify(cd.data, null, 2))}</pre></div>`;
}
