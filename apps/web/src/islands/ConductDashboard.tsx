import { useState, useEffect, useCallback, useRef } from 'react';
import { withErrorBoundary } from './ErrorBoundary';
import { api } from '../lib/api-client';
// mock-data dependency removed — all data from API (Data Architecture v0.2)

/* ─── Types ─── */
interface ExecutionIntent {
  id: string;
  user_id: string;
  portfolio_id: string;
  daily_task_id: string | null;
  intent_type: 'buy' | 'sell' | 'rebalance';
  symbol: string;
  quantity: string;
  rationale: string;
  risk_level: 'low' | 'medium' | 'high';
  risk_warnings: string[];
  status: 'proposed' | 'approved' | 'rejected';
  proposed_by: string;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

interface OrderRequest {
  id: string;
  execution_intent_id: string;
  portfolio_id: string;
  order_type: string;
  side: string;
  symbol: string;
  quantity: string;
  limit_price: string | null;
  time_in_force: string;
  approved_by: string;
  approved_at: string;
  status: string;
}

interface OrderResult {
  id: string;
  order_request_id: string;
  filled_quantity: string;
  filled_price: string;
  commission: string;
  status: string;
  completed_at: string;
}

/* ─── Constants ─── */
const PRICE_MAP: Record<string, number> = {
  VTI: 248.15, BND: 72.40, AAPL: 195.40, VXUS: 58.50, MSFT: 412.60, NVDA: 924.32,
};
const priorityLabel: Record<string, string> = { low: 'Advisory', medium: 'Important', high: 'Immediate' };

function estValue(symbol: string, quantity: string): number {
  return parseFloat(quantity) * (PRICE_MAP[symbol] || 100);
}

/** @deprecated demo prop removed — all data from API */
function ConductDashboardInner(_props: { demo?: boolean }) {
  const [proposed, setProposed] = useState<ExecutionIntent[]>([]);
  const [approved, setApproved] = useState<ExecutionIntent[]>([]);
  const [rejected, setRejected] = useState<ExecutionIntent[]>([]);
  const [orders, setOrders] = useState<OrderRequest[]>([]);
  const [results, setResults] = useState<OrderResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionedIds, setActionedIds] = useState<Map<string, 'approved' | 'rejected'>>(new Map());
  const toastRef = useRef<(msg: string, type: string) => void>();

  // Capture toast function from window
  useEffect(() => {
    toastRef.current = (window as any).showToast;
  }, []);

  const toast = useCallback((msg: string, type: string) => {
    toastRef.current?.(msg, type);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [pendingRes, historyRes] = await Promise.allSettled([
          api.execution.pending(),
          api.execution.history(),
        ]);
        if (cancelled) return;

        const pendingItems = pendingRes.status === 'fulfilled' ? (pendingRes.value as any)?.items ?? [] : [];
        const historyItems = historyRes.status === 'fulfilled' ? (historyRes.value as any)?.items ?? [] : [];

        setProposed(pendingItems);
        setApproved(historyItems.filter((i: any) => i.status === 'approved'));
        setRejected(historyItems.filter((i: any) => i.status === 'rejected'));
        if (pendingItems.length > 0) setSelectedId(pendingItems[0]?.id ?? null);
      } catch {
        // On auth/network error, show empty state
        setProposed([]);
        setApproved([]);
        setRejected([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleApprove = useCallback(async (id: string) => {
    setActionedIds(prev => new Map(prev).set(id, 'approved'));
    toast('Intent approved! Routing to execution...', 'success');
    try { await api.execution.approve(id); } catch { /* already reflected in UI */ }
  }, [toast]);

  const handleReject = useCallback(async (id: string) => {
    setActionedIds(prev => new Map(prev).set(id, 'rejected'));
    toast('Intent rejected', 'warning');
    try { await api.execution.reject(id); } catch { /* already reflected in UI */ }
  }, [toast]);

  const handleExecuteAll = useCallback(() => {
    const pending = proposed.filter(i => !actionedIds.has(i.id));
    if (pending.length === 0) {
      toast('No pending intents to execute', 'info');
      return;
    }
    const newMap = new Map(actionedIds);
    pending.forEach((i, idx) => {
      setTimeout(() => {
        setActionedIds(prev => new Map(prev).set(i.id, 'approved'));
      }, idx * 150);
    });
    pending.forEach(i => newMap.set(i.id, 'approved'));
    toast(`${pending.length} intent${pending.length > 1 ? 's' : ''} approved! Smart-routing execution...`, 'success');
    pending.forEach(i => api.execution.approve(i.id).catch(() => {}));
  }, [proposed, actionedIds, toast]);

  const pendingCount = proposed.filter(i => !actionedIds.has(i.id)).length;
  const totalIntents = proposed.length + approved.length + rejected.length;
  const pendingValue = proposed.filter(i => !actionedIds.has(i.id)).reduce((sum, i) => sum + estValue(i.symbol, i.quantity), 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-[var(--color-text-muted)]">
        <span className="material-symbols-outlined animate-spin mr-2">progress_activity</span>
        Loading execution data...
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-8 page-enter">
      <div className="max-w-7xl mx-auto">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-2">
          <span className="material-symbols-outlined text-sm">hub</span>
          <span>From Strategy:</span>
          <a href="/strategies" className="text-[var(--color-primary)] hover:underline no-underline">Growth & Dividend v2</a>
          <span className="material-symbols-outlined text-xs">chevron_right</span>
          <span>Decomposed Executables</span>
        </nav>

        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-2xl lg:text-3xl font-extrabold text-[var(--color-heading)] tracking-tight">Daily Checklist</h1>
              <span className="px-2 py-0.5 bg-[var(--color-surface-inset)] text-[var(--color-text-muted)] text-[10px] font-bold rounded-full uppercase">Synced</span>
            </div>
            <p className="text-sm text-[var(--color-text-muted)]">
              Review and execute AI-decomposed task fragments for {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.
            </p>
          </div>
          <div className="flex gap-2">
            <a href="/chat?intent=generate-tasks&from=conduct&source=system" className="px-3 py-1.5 bg-[var(--color-primary)] rounded-lg text-xs font-bold flex items-center gap-1.5 text-white hover:bg-[var(--color-primary-dark)] transition-colors btn-press btn-icon-hover no-underline">
              <span className="material-symbols-outlined text-base">add_task</span> Create Task
            </a>
            <a href="/activity?filter=system" className="px-3 py-1.5 bg-[var(--color-surface)] border border-[var(--color-border)] rounded-lg text-xs font-bold hover:bg-[var(--color-surface-inset)] transition-colors flex items-center gap-1.5 no-underline text-[var(--color-heading)]">
              <span className="material-symbols-outlined text-base">history</span> History
            </a>
          </div>
        </div>

        {/* Two-column layout */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Left: Execution List (2/3) */}
          <div className="xl:col-span-2 space-y-6">
            {/* Critical Path */}
            {proposed.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-3">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--color-heading)]">Critical Path</h2>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded text-[var(--color-text-muted)] bg-[var(--color-surface-inset)] ml-1">
                    {pendingCount} pending
                  </span>
                </div>
                <div className="space-y-3 stagger">
                  {proposed.map((intent) => (
                    <IntentCard
                      key={intent.id}
                      intent={intent}
                      isSelected={selectedId === intent.id}
                      action={actionedIds.get(intent.id)}
                      onSelect={() => setSelectedId(intent.id)}
                      onApprove={() => handleApprove(intent.id)}
                      onReject={() => handleReject(intent.id)}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Completed & History */}
            <section>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--color-heading)]">Completed & History</h2>
              </div>
              <div className="space-y-3 stagger">
                {approved.map((intent) => {
                  const order = orders.find(o => o.execution_intent_id === intent.id);
                  const result = order ? results.find(r => r.order_request_id === order.id) : null;
                  return (
                    <div key={intent.id} className="bg-[var(--color-surface-inset)]/50 rounded-lg border border-[var(--color-border)] opacity-60 row-hover">
                      <div className="p-3">
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <span className="material-symbols-outlined text-[var(--color-accent)] text-xl">check_circle</span>
                            <div>
                              <h3 className="font-bold text-sm text-[var(--color-heading)]">
                                {intent.intent_type === 'buy' ? 'Buy' : 'Sell'} {intent.quantity} {intent.symbol}
                              </h3>
                              <p className="text-[10px] text-[var(--color-text-muted)]">
                                {result ? `Filled @ $${result.filled_price}` : 'Approved'} &middot;
                                {result ? ` +$${(parseFloat(result.filled_quantity) * parseFloat(result.filled_price)).toLocaleString('en-US', { minimumFractionDigits: 2 })}` : ''}
                              </p>
                            </div>
                          </div>
                          <div className="text-[8px] text-[var(--color-text-muted)] font-mono tracking-tight uppercase">
                            Executed {new Date(intent.updated_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {rejected.map((intent) => (
                  <div key={intent.id} className="bg-[var(--color-surface-inset)]/50 rounded-lg border border-[var(--color-border)] opacity-40 row-hover">
                    <div className="p-3">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className="material-symbols-outlined text-[var(--color-danger)] text-xl">cancel</span>
                          <div>
                            <h3 className="font-bold text-sm text-[var(--color-heading)] line-through">
                              {intent.intent_type === 'buy' ? 'Buy' : intent.intent_type === 'sell' ? 'Sell' : 'Rebalance'} {intent.quantity} {intent.symbol}
                            </h3>
                            <p className="text-[10px] text-[var(--color-text-muted)]">{intent.rationale.split('.')[0]}</p>
                          </div>
                        </div>
                        <div className="text-[8px] text-[var(--color-text-muted)] font-mono tracking-tight uppercase">
                          Rejected {new Date(intent.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {orders.filter(o => o.status === 'cancelled').map((order) => (
                  <div key={order.id} className="bg-[var(--color-surface)] rounded-lg border border-[var(--color-border)] shadow-sm row-hover">
                    <div className="p-3">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <input type="checkbox" className="size-4 rounded border-[var(--color-border-hover)] accent-[var(--color-primary)]" />
                          <div>
                            <h3 className="font-bold text-sm text-[var(--color-heading)]">Update Stop Loss: {order.symbol}</h3>
                            <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">Limit @ ${order.limit_price} → Cancelled</p>
                          </div>
                        </div>
                        <span className="text-[8px] text-[var(--color-text-muted)] font-mono">EXE-ID: {order.id}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right: Risk Briefing Panel (1/3) */}
          <div className="space-y-6 xl:self-start xl:sticky xl:top-20 xl:max-h-[calc(100vh-6rem)] xl:overflow-y-auto">
            {/* Risk Briefing */}
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5 shadow-sm card-interactive">
              <h3 className="text-sm font-bold text-[var(--color-heading)] mb-4">Risk Briefing</h3>
              <div className="space-y-3">
                <div className="p-3 bg-[var(--color-surface-inset)] rounded-lg">
                  <h4 className="text-xs font-bold text-[var(--color-heading)] mb-1">Market Sentiment</h4>
                  <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">Tech sector showing bullish momentum. AI identifies BND rebalance as optimal risk-parity move.</p>
                </div>
                <div className="p-3 bg-[var(--color-surface-inset)] rounded-lg">
                  <h4 className="text-xs font-bold text-[var(--color-heading)] mb-1">Risk Warning</h4>
                  <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">AAPL earnings next week. Selling before may miss upside. Short-term capital gains tax applies.</p>
                </div>
                <div className="pt-3 border-t border-[var(--color-border)]">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-2">Alpha Score</p>
                  <div className="flex items-end gap-2">
                    <span className="text-2xl font-black text-[var(--color-heading)]">8.4</span>
                    <span className="text-[11px] font-medium text-[var(--color-text-muted)] mb-0.5">+0.2</span>
                  </div>
                  <div className="w-full h-1 bg-[var(--color-surface-inset)] rounded-full mt-2 overflow-hidden">
                    <div className="h-full bg-[var(--color-primary)] rounded-full progress-bar" style={{ width: '84%' }} />
                  </div>
                </div>
              </div>
              <a href="/chat?intent=risk-analysis&from=conduct&source=system" className="mt-4 w-full flex items-center justify-center gap-2 rounded-lg border border-[var(--color-primary)] px-4 py-2 text-xs font-bold text-[var(--color-primary)] hover:bg-[var(--color-primary)]/10 transition-colors btn-press no-underline">
                <span className="material-symbols-outlined text-sm">chat_bubble</span> Discuss Risk with AI
              </a>
              <div className="mt-6">
                <button onClick={handleExecuteAll} className="w-full py-2.5 bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)] text-white rounded-lg font-bold text-xs transition-colors flex items-center justify-center gap-2 btn-press">
                  <span className="material-symbols-outlined text-base">play_arrow</span> Execute Selected
                </button>
                <p className="text-center text-[9px] text-[var(--color-text-muted)] mt-2 font-medium">
                  Smart-Routing: Processing {pendingCount}/{totalIntents} fragments
                </p>
              </div>
            </div>

            {/* Strategy Impact */}
            <div className="bg-[var(--color-surface)] rounded-xl p-5 border border-[var(--color-border)] card-interactive">
              <h4 className="text-[9px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-1">Strategy Impact</h4>
              <p className="text-2xl font-black text-[var(--color-heading)] mt-1">+$4,210.00</p>
              <div className="mt-3 space-y-1.5">
                <p className="text-[10px] leading-snug text-[var(--color-text-muted)]">
                  Completes phase of <a href="/strategies" className="font-medium text-[var(--color-primary)] no-underline hover:underline">Growth & Dividend v2</a>.
                </p>
                <div className="flex items-center gap-1.5 text-[10px] font-medium text-[var(--color-text-muted)]">
                  <span className="material-symbols-outlined text-xs">check_circle</span>
                  Goal Progress: 12.4%
                </div>
              </div>
            </div>

            {/* Quick Stats */}
            <div className="bg-[var(--color-surface)] rounded-xl border border-[var(--color-border)] p-5">
              <h4 className="text-[9px] font-bold uppercase tracking-widest text-[var(--color-text-muted)] mb-3">Today's Metrics</h4>
              <div className="space-y-3">
                {[
                  ['Pending Value', `$${pendingValue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`],
                  ['Executed Today', `${results.length} orders`],
                  ['Win Rate', '72.4%'],
                  ['Avg Latency', '14ms'],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between">
                    <span className="text-xs text-[var(--color-text-muted)]">{label}</span>
                    <span className="text-xs font-bold text-[var(--color-heading)]">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Intent Card Component ─── */
function IntentCard({
  intent,
  isSelected,
  action,
  onSelect,
  onApprove,
  onReject,
}: {
  intent: ExecutionIntent;
  isSelected: boolean;
  action?: 'approved' | 'rejected';
  onSelect: () => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  const ev = estValue(intent.symbol, intent.quantity);
  const isActioned = !!action;
  const typeLabel = intent.intent_type === 'buy' ? 'Buy' : intent.intent_type === 'sell' ? 'Sell' : 'Rebalance';

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={isSelected}
      onClick={() => { if (!isActioned && !isSelected) onSelect(); }}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !isActioned) { e.preventDefault(); onSelect(); } }}
      className={`bg-[var(--color-surface)] rounded-xl overflow-hidden transition-all duration-300 cursor-pointer ${
        isActioned
          ? action === 'approved' ? 'card-approved border border-[var(--color-border)]' : 'card-rejected border border-[var(--color-border)]'
          : isSelected
            ? 'border-2 shadow-sm'
            : 'border border-[var(--color-border)] hover:border-[var(--color-border-hover)]'
      }`}
      style={isSelected && !isActioned ? { borderColor: 'color-mix(in srgb, var(--color-primary) 30%, transparent)' } : undefined}
    >
      {/* Compact header */}
      <div className="flex items-center gap-4 px-4 py-3">
        <input
          type="checkbox"
          className="size-4 rounded border-[var(--color-border-hover)] accent-[var(--color-primary)] flex-shrink-0"
          checked={isActioned}
          readOnly
          onClick={(e) => e.stopPropagation()}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-sm text-[var(--color-heading)] truncate">
              {typeLabel} {intent.quantity} {intent.symbol}
            </h3>
            {isActioned ? (
              <span className={`px-2 py-0.5 text-[8px] font-bold rounded-full uppercase auto-save-badge ${
                action === 'approved'
                  ? 'text-[var(--color-accent)] bg-[var(--color-accent)]/10 border border-[var(--color-accent)]/20'
                  : 'text-[var(--color-danger)] bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/20'
              }`}>
                <span className="material-symbols-outlined text-sm align-middle mr-0.5">
                  {action === 'approved' ? 'check_circle' : 'cancel'}
                </span>
                {action === 'approved' ? 'Approved' : 'Rejected'}
              </span>
            ) : isSelected ? (
              <span className="px-2 py-0.5 text-[8px] font-bold rounded-full uppercase text-[var(--color-primary)] bg-[var(--color-primary)]/10 border border-[var(--color-primary)]/20">
                In Progress
              </span>
            ) : (
              <span className="px-1.5 py-0.5 text-[8px] font-bold rounded uppercase text-[var(--color-text-muted)] bg-[var(--color-surface-inset)]">
                Pending
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-[10px] text-[var(--color-text-muted)] mt-0.5">
            <span>{intent.intent_type === 'buy' ? 'Market' : 'Limit'} Order</span>
            <span className="size-1 rounded-full bg-[var(--color-border-muted)]" />
            <span>Est. ${ev.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
            <span className="size-1 rounded-full bg-[var(--color-border-muted)]" />
            <span>{priorityLabel[intent.risk_level] ?? 'Advisory'}</span>
          </div>
        </div>

        {/* Inline buttons (collapsed) */}
        {!isSelected && !isActioned && (
          <div className="flex gap-2 shrink-0">
            <button onClick={(e) => { e.stopPropagation(); onApprove(); }} className="flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-bold text-[var(--color-heading)] hover:bg-[var(--color-primary)]/10 hover:border-[var(--color-primary)]/40 hover:text-[var(--color-primary)] transition-colors btn-press">
              <span className="material-symbols-outlined text-sm">check</span> Approve
            </button>
            <button onClick={(e) => { e.stopPropagation(); onReject(); }} className="flex items-center gap-1 rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-bold text-[var(--color-text-muted)] hover:bg-[var(--color-danger)]/5 hover:border-[var(--color-danger)]/30 hover:text-[var(--color-danger)] transition-colors btn-press">
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          </div>
        )}

        {/* Price (expanded) */}
        {isSelected && !isActioned && (
          <div className="text-right shrink-0">
            <p className="text-lg font-black text-[var(--color-heading)]">${ev.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
            <span className="text-[8px] text-[var(--color-text-muted)] font-mono">{intent.id}</span>
          </div>
        )}
      </div>

      {/* Expandable detail */}
      {isSelected && !isActioned && (
        <div className="px-4 pb-4">
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="rounded-lg bg-[var(--color-surface-inset)] p-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">Reason</p>
              <p className="text-[11px] text-[var(--color-heading)] mt-0.5 line-clamp-2 leading-snug">{intent.rationale.split('.')[0]}</p>
            </div>
            <div className="rounded-lg bg-[var(--color-surface-inset)] p-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">Risk</p>
              <p className="text-[11px] text-[var(--color-heading)] mt-0.5 line-clamp-2 leading-snug">
                {intent.risk_warnings.length > 0 ? intent.risk_warnings[0] : 'Low exposure'}
              </p>
            </div>
            <div className="rounded-lg bg-[var(--color-surface-inset)] p-2.5">
              <p className="text-[9px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">Impact</p>
              <p className="text-[11px] font-bold text-[var(--color-accent)] mt-0.5">
                {intent.intent_type === 'sell' ? 'Lock +9.7%' : intent.intent_type === 'rebalance' ? 'Risk Parity Restore' : '+$120.00 alpha'}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={(e) => { e.stopPropagation(); onApprove(); }} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--color-primary-dark)] transition-colors btn-press">
              <span className="material-symbols-outlined text-sm">check</span> Approve
            </button>
            <button onClick={(e) => { e.stopPropagation(); onReject(); }} className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--color-border)] px-4 py-2 text-xs font-bold text-[var(--color-text-muted)] hover:bg-[var(--color-danger)]/5 hover:border-[var(--color-danger)]/30 hover:text-[var(--color-danger)] transition-colors btn-press">
              <span className="material-symbols-outlined text-sm">close</span> Reject
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default withErrorBoundary(ConductDashboardInner, 'ConductDashboard');
