import React from 'react';

type AccentColor = 'primary' | 'accent' | 'danger' | 'warning';

interface CardShellProps {
  icon: string;
  title: string;
  subtitle?: string;
  accentColor?: AccentColor;
  /** Extra element rendered right-aligned in the header row */
  headerRight?: React.ReactNode;
  /** Action buttons rendered in a footer bar below content */
  actions?: React.ReactNode;
  children: React.ReactNode;
}

const ACCENT_LINES: Record<AccentColor, string> = {
  primary: 'card-accent-line',
  accent: 'card-accent-line-accent',
  danger: 'card-accent-line-danger',
  warning: 'card-accent-line-warning',
};

const ICON_BG: Record<AccentColor, string> = {
  primary: 'bg-[var(--color-primary)]/10 text-[var(--color-primary)]',
  accent: 'bg-[var(--color-accent)]/10 text-[var(--color-accent)]',
  danger: 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]',
  warning: 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]',
};

export function CardShell({ icon, title, subtitle, accentColor = 'primary', headerRight, actions, children }: CardShellProps) {
  return (
    <div className="card-hover-unified card-reveal bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] shadow-sm overflow-hidden">
      {/* Accent line */}
      <div className={ACCENT_LINES[accentColor]} />

      {/* Header */}
      <div className="flex items-center gap-2.5 px-5 pt-4 pb-3">
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${ICON_BG[accentColor]}`}>
          <span className="material-symbols-outlined text-sm">{icon}</span>
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-bold text-[var(--color-heading)] truncate">{title}</h4>
          {subtitle && <p className="text-[10px] text-[var(--color-text-muted)] truncate">{subtitle}</p>}
        </div>
        {headerRight}
      </div>

      {/* Content */}
      <div className="px-5 pb-5 stagger-reveal">
        {children}
      </div>

      {/* Action bar */}
      {actions && (
        <div className="px-5 pb-4 pt-2.5 border-t border-[var(--color-border)] flex flex-wrap gap-2 action-bar-enter">
          {actions}
        </div>
      )}
    </div>
  );
}
