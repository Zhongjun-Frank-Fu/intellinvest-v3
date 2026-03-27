/**
 * Shared types and utility functions for card renderers.
 * These live here (not in chat-cards.ts) to avoid circular imports.
 */

// Re-export CardData from the single source of truth (contracts package).
// All card renderers import CardData from this file, so this is the only place
// that needs to reference the contracts package.
export type { CardData } from '@intellinvest/contracts';

/** Returns the semantic color for a numeric value. */
export function valueColor(n: number): string {
  return n >= 0 ? 'var(--color-accent)' : 'var(--color-danger)';
}

/** Formats a number as percentage with sign: "+12.3%" or "-4.5%" */
export function formatPct(n: number): string {
  return `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`;
}

/** Formats a number as USD: "$1,234.56" */
export function formatUsd(n: number): string {
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
}

/** Escapes HTML special characters for safe innerHTML insertion. */
export function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ─── Shared card shell for HTML renderers ────────────────────────────────────

type AccentColor = 'primary' | 'accent' | 'danger' | 'warning';

const ACCENT_LINE_CLASS: Record<AccentColor, string> = {
  primary: 'card-accent-line',
  accent: 'card-accent-line-accent',
  danger: 'card-accent-line-danger',
  warning: 'card-accent-line-warning',
};

const ICON_BG_STYLE: Record<AccentColor, string> = {
  primary: 'background:rgba(25,120,229,0.1);color:var(--color-primary)',
  accent: 'background:rgba(16,185,129,0.1);color:var(--color-accent)',
  danger: 'background:rgba(239,68,68,0.1);color:var(--color-danger)',
  warning: 'background:rgba(245,158,11,0.1);color:var(--color-warning)',
};

/**
 * Produces the standard card shell HTML wrapper used by all HTML card renderers.
 * Mirrors the React `<CardShell>` component structure.
 */
export function cardShellHtml(opts: {
  icon: string;
  title: string;
  subtitle?: string;
  accentColor?: AccentColor;
  content: string;
  actions?: string;
  ariaLabel?: string;
}): string {
  const accent = opts.accentColor ?? 'primary';
  const esc = escapeHtml;
  return `<div class="card-interactive card-reveal bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden" role="region"${opts.ariaLabel ? ` aria-label="${esc(opts.ariaLabel)}"` : ''}>
  <div class="${ACCENT_LINE_CLASS[accent]}"></div>
  <div class="flex items-center gap-2.5 px-5 pt-4 pb-3">
    <div class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" style="${ICON_BG_STYLE[accent]}">
      <span class="material-symbols-outlined text-sm">${esc(opts.icon)}</span>
    </div>
    <div style="flex:1;min-width:0">
      <h4 class="text-sm font-bold text-[var(--color-heading)]" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(opts.title)}</h4>
      ${opts.subtitle ? `<p class="text-[10px] text-[var(--color-text-muted)]">${esc(opts.subtitle)}</p>` : ''}
    </div>
  </div>
  <div class="px-5 pb-5 stagger-reveal">${opts.content}</div>
  ${opts.actions ? `<div class="px-5 pb-4">${opts.actions}</div>` : ''}
</div>`;
}
