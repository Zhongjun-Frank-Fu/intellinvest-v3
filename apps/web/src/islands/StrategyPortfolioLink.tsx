/**
 * StrategyPortfolioLink — React island for a SINGLE strategy's portfolio connections.
 *
 * Placed on the Strategy DETAIL page (not the list page). Shows portfolios
 * linked to this specific strategy and allows linking/unlinking.
 *
 * Bidirectional real-time sync:
 * - localStorage persistence (demo/offline mode)
 * - Custom DOM events for same-tab sync (`portfolio:linked`, `portfolio:unlinked`)
 * - `storage` events for cross-tab sync
 */
import { useState, useEffect, useCallback } from 'react';

// ─── Types ───────────────────────────────────────────────

interface NormalizedPortfolio {
  id: string;
  name: string;
  portfolioType: string;
  baseCurrency: string;
  initialCash: string;
  status: string;
  linkedStrategyId: string | null;
  linkedGoalId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Props {
  strategyId: string;
  strategyName: string;
  goalId: string;
}

// ─── localStorage keys (shared with PortfolioManager) ────

const LS_KEY_PORTFOLIOS = 'intellinvest:portfolios';

function readPortfolios(): NormalizedPortfolio[] {
  try {
    const raw = localStorage.getItem(LS_KEY_PORTFOLIOS);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function savePortfolios(portfolios: NormalizedPortfolio[]) {
  localStorage.setItem(LS_KEY_PORTFOLIOS, JSON.stringify(portfolios));
}

// ─── Toast ───────────────────────────────────────────────

function showToast(msg: string, type: 'success' | 'error' = 'success') {
  const el = document.createElement('div');
  el.className = `fixed bottom-6 right-6 z-[9999] px-4 py-3 rounded-lg text-sm font-medium shadow-lg text-white ${type === 'success' ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-danger)]'}`;
  el.style.cssText = 'transform:translateY(12px);opacity:0;transition:transform 300ms cubic-bezier(0.22,0.61,0.36,1),opacity 300ms ease';
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translateY(0)'; el.style.opacity = '1'; });
  setTimeout(() => { el.style.transform = 'translateY(12px)'; el.style.opacity = '0'; }, 2500);
  setTimeout(() => el.remove(), 2800);
}

// ─── Component ───────────────────────────────────────────

export default function StrategyPortfolioLink({ strategyId, strategyName, goalId }: Props) {
  const [portfolios, setPortfolios] = useState<NormalizedPortfolio[]>([]);
  const [showPicker, setShowPicker] = useState(false);

  const reload = useCallback(() => {
    setPortfolios(readPortfolios());
  }, []);

  useEffect(() => { reload(); }, [reload]);

  // Same-tab events from PortfolioManager
  useEffect(() => {
    const handler = () => reload();
    window.addEventListener('portfolio:linked', handler);
    window.addEventListener('portfolio:unlinked', handler);
    window.addEventListener('portfolio:created', handler);
    window.addEventListener('portfolio:deleted', handler);
    return () => {
      window.removeEventListener('portfolio:linked', handler);
      window.removeEventListener('portfolio:unlinked', handler);
      window.removeEventListener('portfolio:created', handler);
      window.removeEventListener('portfolio:deleted', handler);
    };
  }, [reload]);

  // Cross-tab localStorage changes
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key === LS_KEY_PORTFOLIOS) reload();
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, [reload]);

  // ─── Link / Unlink ────────────────────────────────────

  const handleLink = async (portfolioId: string) => {
    const pName = portfolios.find(p => p.id === portfolioId)?.name;

    // Optimistic UI update
    const updated = portfolios.map(p =>
      p.id === portfolioId
        ? { ...p, linkedStrategyId: strategyId, linkedGoalId: goalId, updatedAt: new Date().toISOString() }
        : p
    );
    savePortfolios(updated);
    setPortfolios(updated);
    setShowPicker(false);

    // Call API
    try {
      const { api } = await import('../lib/api-client.js');
      await api.portfolios.linkStrategy(portfolioId, strategyId);
      showToast(`Linked "${pName}" to "${strategyName}"`);
    } catch (err) {
      // Revert on failure
      const reverted = portfolios.map(p =>
        p.id === portfolioId
          ? { ...p, linkedStrategyId: null, linkedGoalId: null }
          : p
      );
      savePortfolios(reverted);
      setPortfolios(reverted);
      showToast(`Failed to link portfolio`, 'error');
      return;
    }

    window.dispatchEvent(new CustomEvent('portfolio:linked', { detail: { portfolioId, strategyId } }));
  };

  const handleUnlink = async (portfolioId: string) => {
    const portfolio = portfolios.find(p => p.id === portfolioId);

    // Optimistic UI update
    const updated = portfolios.map(p =>
      p.id === portfolioId
        ? { ...p, linkedStrategyId: null, linkedGoalId: null, updatedAt: new Date().toISOString() }
        : p
    );
    savePortfolios(updated);
    setPortfolios(updated);

    // Call API
    try {
      const { api } = await import('../lib/api-client.js');
      await api.portfolios.unlinkStrategy(portfolioId);
      showToast(`Unlinked "${portfolio?.name}"`);
    } catch {
      // Revert on failure
      const reverted = portfolios.map(p =>
        p.id === portfolioId
          ? { ...p, linkedStrategyId: strategyId, linkedGoalId: goalId }
          : p
      );
      savePortfolios(reverted);
      setPortfolios(reverted);
      showToast(`Failed to unlink portfolio`, 'error');
      return;
    }

    window.dispatchEvent(new CustomEvent('portfolio:unlinked', { detail: { portfolioId } }));
  };

  // ─── Computed ──────────────────────────────────────────

  const activePortfolios = portfolios.filter(p => p.status === 'active');
  const linkedToThis = activePortfolios.filter(p => p.linkedStrategyId === strategyId);
  const unlinkedPortfolios = activePortfolios.filter(p => !p.linkedStrategyId);
  const hasAnyPortfolio = activePortfolios.length > 0;

  // ─── Render ────────────────────────────────────────────

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
      <h2 className="text-base font-semibold text-[var(--color-heading)] mb-4 flex items-center gap-2">
        <span className="material-symbols-outlined text-[var(--color-primary)]">link</span>
        Connected Portfolios
        {linkedToThis.length > 0 && (
          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)]">
            {linkedToThis.length}
          </span>
        )}
      </h2>

      {!hasAnyPortfolio ? (
        <div className="text-center py-6">
          <span className="material-symbols-outlined text-3xl text-[var(--color-text-muted)]/40 mb-2 block">account_balance_wallet</span>
          <p className="text-xs text-[var(--color-text-muted)] mb-3">No portfolios yet. Create one to link to this strategy.</p>
          <a
            href="/portfolio"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 py-2 text-xs font-medium text-white hover:bg-[var(--color-primary-dark)] transition-colors no-underline"
          >
            <span className="material-symbols-outlined text-sm">add</span>
            Create Portfolio
          </a>
        </div>
      ) : (
        <div className="space-y-2">
          {/* Linked portfolios */}
          {linkedToThis.map(p => (
            <div key={p.id} className="flex items-center justify-between group rounded-lg bg-[var(--color-accent)]/5 px-4 py-3 border border-[var(--color-accent)]/20">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[var(--color-accent)]/10 flex items-center justify-center flex-shrink-0">
                  <span className="material-symbols-outlined text-base text-[var(--color-accent)]">account_balance_wallet</span>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-[var(--color-heading)]">{p.name}</p>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full text-[var(--color-accent)] bg-[var(--color-accent)]/10">
                      Linked
                    </span>
                  </div>
                  <p className="text-[10px] text-[var(--color-text-muted)]">
                    {p.portfolioType} · {p.baseCurrency} · ${Number(p.initialCash).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href="/portfolio"
                  className="opacity-0 group-hover:opacity-100 flex items-center gap-1 text-[10px] text-[var(--color-primary)] font-medium transition-opacity no-underline"
                >
                  <span className="material-symbols-outlined text-xs">open_in_new</span>
                  View
                </a>
                <button
                  onClick={() => handleUnlink(p.id)}
                  className="opacity-0 group-hover:opacity-100 flex items-center gap-1 text-[10px] text-[var(--color-danger)] font-medium transition-opacity"
                >
                  <span className="material-symbols-outlined text-xs">link_off</span>
                  Unlink
                </button>
              </div>
            </div>
          ))}

          {/* Link button / picker */}
          {unlinkedPortfolios.length > 0 && !showPicker && (
            <button
              onClick={() => setShowPicker(true)}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--color-border)] px-4 py-3 text-xs text-[var(--color-primary)] font-medium hover:bg-[var(--color-primary)]/5 hover:border-[var(--color-primary)]/30 transition-all"
            >
              <span className="material-symbols-outlined text-sm">add_link</span>
              Link a Portfolio
            </button>
          )}

          {showPicker && (
            <div className="rounded-lg border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5 p-3">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-xs font-semibold text-[var(--color-heading)]">Select a portfolio to link:</p>
                <button
                  onClick={() => setShowPicker(false)}
                  className="text-[10px] text-[var(--color-text-muted)] hover:text-[var(--color-heading)] transition-colors"
                >
                  Cancel
                </button>
              </div>
              <div className="space-y-1.5">
                {unlinkedPortfolios.map(p => (
                  <button
                    key={p.id}
                    onClick={() => handleLink(p.id)}
                    className="w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-[var(--color-primary)]/10 border border-transparent hover:border-[var(--color-primary)]/30 transition-all"
                  >
                    <span className="material-symbols-outlined text-base text-[var(--color-text-muted)]">account_balance_wallet</span>
                    <div className="flex-1">
                      <p className="text-xs font-medium text-[var(--color-heading)]">{p.name}</p>
                      <p className="text-[10px] text-[var(--color-text-muted)]">{p.portfolioType} · ${Number(p.initialCash).toLocaleString()}</p>
                    </div>
                    <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">add_link</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* No unlinked portfolios available */}
          {linkedToThis.length === 0 && unlinkedPortfolios.length === 0 && (
            <p className="text-xs text-[var(--color-text-muted)] italic text-center py-2">
              All portfolios are linked to other strategies.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
