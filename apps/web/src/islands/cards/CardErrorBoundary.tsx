/**
 * CardErrorBoundary — Catches render errors in individual card components.
 *
 * Prevents a single broken card from crashing the entire chat panel.
 * Uses React.Component class (the only API that supports getDerivedStateFromError).
 *
 * Sprint 1 · Audit fix A5
 */

// @ts-nocheck — React 19 without @types/react (pre-existing project-wide issue)
import React from 'react';

interface Props {
  cardType: string;
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage?: string;
}

export class CardErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[CardErrorBoundary] ${this.props.cardType} render failed:`, error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-5">
          <div className="flex items-center gap-2 text-[var(--color-danger)]">
            <span className="material-symbols-outlined text-lg">error_outline</span>
            <span className="text-sm font-medium">Card render failed</span>
          </div>
          <p className="mt-2 text-xs text-[var(--color-text-muted)]">
            <code className="rounded bg-[var(--color-surface-inset)] px-1.5 py-0.5">
              {this.props.cardType}
            </code>
            {' — '}
            {this.state.errorMessage ?? 'An unexpected error occurred'}
          </p>
        </div>
      );
    }

    return this.props.children;
  }
}
