import React from 'react';

interface CardActionProps {
  icon: string;
  label: string;
  variant?: 'primary' | 'ghost';
  onClick: () => void;
  disabled?: boolean;
}

export function CardAction({ icon, label, variant = 'ghost', onClick, disabled }: CardActionProps) {
  const base = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium min-h-[36px]';
  const styles = variant === 'primary'
    ? `${base} card-action-primary bg-[var(--color-primary)] text-white`
    : `${base} card-action-ghost border border-[var(--color-border)] text-[var(--color-text)] hover:text-[var(--color-primary)]`;

  return (
    <button className={styles} onClick={onClick} disabled={disabled} aria-label={label}>
      <span className="material-symbols-outlined text-sm" aria-hidden="true">{icon}</span>
      {label}
    </button>
  );
}
