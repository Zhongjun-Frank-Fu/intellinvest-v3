import React, { useState, useEffect } from 'react';
import { api, ApiError } from '../lib/api-client';
import type { Strategy } from '@intellinvest/contracts';

const STATUS_STYLES: Record<string, string> = {
  draft: 'bg-[var(--color-warning)]/10 text-[var(--color-warning)]',
  active: 'bg-[var(--color-accent)]/10 text-[var(--color-accent)]',
  paused: 'bg-[var(--color-text-muted)]/10 text-[var(--color-text-muted)]',
  archived: 'bg-[var(--color-danger)]/10 text-[var(--color-danger)]',
};

interface StrategyWorkspaceProps {
  demo?: boolean;
}

function StrategyWorkspace({ demo = false }: StrategyWorkspaceProps) {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadStrategies();
  }, []);

  async function loadStrategies() {
    setLoading(true);
    setError(null);
    try {
      const result = await api.strategies.list(1, 20);
      setStrategies(result.items);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : String(err);
      if (msg.includes('401') || msg.includes('Unauthorized')) {
        setStrategies([]);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-40 animate-pulse rounded-xl bg-[var(--color-surface-alt)]" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/5 p-4 text-sm text-[var(--color-danger)]">
        {error}
        <button onClick={loadStrategies} className="ml-2 underline">Retry</button>
      </div>
    );
  }

  if (strategies.length === 0) {
    return (
      <div className="rounded-xl border-2 border-dashed border-[var(--color-border)] p-12 text-center">
        <svg
          className="mx-auto h-12 w-12 text-[var(--color-text-muted)]"
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M12 6v6m0 0v6m0-6h6m-6 0H6"
          />
        </svg>
        <h3 className="mt-4 text-lg font-semibold">No strategies yet</h3>
        <p className="mt-2 text-sm text-[var(--color-text-muted)]">
          Create an investment goal first, then generate an AI-powered strategy.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {strategies.map((strategy) => (
        <a
          key={strategy.id}
          href={demo ? '#' : `/strategies/detail?id=${strategy.id}`}
          className="group rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5 transition-shadow hover:shadow-md"
        >
          <div className="flex items-start justify-between">
            <h3 className="font-semibold group-hover:text-[var(--color-primary)]">
              {strategy.name}
            </h3>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[strategy.status] ?? ''}`}
            >
              {strategy.status}
            </span>
          </div>
          <div className="mt-3 space-y-1 text-sm text-[var(--color-text-muted)]">
            <p>Version {strategy.current_version}</p>
            <p>
              Created{' '}
              {new Date(strategy.created_at).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </p>
          </div>
        </a>
      ))}
    </div>
  );
}

export default React.memo(StrategyWorkspace);
