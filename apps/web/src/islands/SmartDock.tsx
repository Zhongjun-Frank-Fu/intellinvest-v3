import { useState, useEffect, useRef, useCallback } from 'react';
import ApprovalBanner from './ApprovalBanner';

/* ------------------------------------------------------------------ */
/*  Mock data — will be replaced by real API calls                    */
/* ------------------------------------------------------------------ */

const mockTasks = [
  { id: '1', title: 'Buy SPY x 5', status: 'pending', type: 'buy' },
  { id: '2', title: 'Review portfolio allocation', status: 'pending', type: 'rebalance' },
  { id: '3', title: 'Check market sentiment', status: 'completed', type: 'research' },
] as const;

const mockApprovals = [
  { id: 'a1', symbol: 'AAPL', action: 'buy', quantity: 10, risk: 'medium' },
];

const mockNotifications = [
  { id: 'n1', title: 'Report ready', desc: 'Weekly performance report', icon: 'bar_chart', time: '5m ago' },
];

/* ------------------------------------------------------------------ */
/*  Type icon color map                                               */
/* ------------------------------------------------------------------ */

const typeColor: Record<string, string> = {
  buy: 'var(--color-accent)',
  rebalance: 'var(--color-warning)',
  research: 'var(--color-primary)',
};

const typeIcon: Record<string, string> = {
  buy: 'shopping_cart',
  rebalance: 'sync_alt',
  research: 'query_stats',
};

/* ------------------------------------------------------------------ */
/*  SmartDock component                                               */
/* ------------------------------------------------------------------ */

export default function SmartDock() {
  const [open, setOpen] = useState(false);
  const [tasks, setTasks] = useState(mockTasks.map((t) => ({ ...t })));
  const panelRef = useRef<HTMLDivElement>(null);

  /* Total badge count */
  const pendingTasks = tasks.filter((t) => t.status === 'pending').length;
  const totalCount = pendingTasks + mockApprovals.length + mockNotifications.length;
  const hasApprovals = mockApprovals.length > 0;

  /* Close on outside click */
  const handleClickOutside = useCallback(
    (e: MouseEvent) => {
      if (open && panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    },
    [open],
  );

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [handleClickOutside]);

  /* Close on Escape + focus trap */
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && open) { setOpen(false); return; }
      if (e.key === 'Tab' && open && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (e.shiftKey) {
          if (document.activeElement === first) { e.preventDefault(); last.focus(); }
        } else {
          if (document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open]);

  /* Toggle task completion (optimistic) */
  function toggleTask(id: string) {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, status: t.status === 'completed' ? 'pending' : 'completed' } : t,
      ),
    );
  }

  return (
    <div
      ref={panelRef}
      className="fixed z-[9980]"
      style={{
        /* Desktop: bottom-right. Mobile: bottom-center above MobileNav */
        right: 'var(--smartdock-right, 1.5rem)',
        bottom: 'var(--smartdock-bottom, 1.5rem)',
        left: 'var(--smartdock-left, auto)',
      }}
    >
      {/* Inject responsive positioning via a <style> block */}
      <style>{`
        :root {
          --smartdock-right: 1.5rem;
          --smartdock-bottom: 1.5rem;
          --smartdock-left: auto;
        }
        @media (max-width: 639px) {
          :root {
            --smartdock-right: auto;
            --smartdock-bottom: 5rem;
            --smartdock-left: 50%;
          }
          .smartdock-root { transform: translateX(-50%); }
        }
      `}</style>

      <div className="smartdock-root relative">
        {/* ---- Collapsed: FAB ---- */}
        {!open && (
          <button
            onClick={() => setOpen(true)}
            aria-label="Open SmartDock"
            className="relative flex items-center justify-center rounded-full cursor-pointer"
            style={{
              width: 56,
              height: 56,
              background: 'var(--color-primary)',
              border: 'none',
              boxShadow: '0 8px 24px rgba(25,120,229,0.25)',
              transition: 'transform 150ms ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.transform = 'scale(1.05)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.transform = 'scale(1)'; }}
          >
            <span className="material-symbols-outlined" style={{ color: '#fff', fontSize: 24 }}>
              checklist
            </span>

            {/* Badge */}
            {totalCount > 0 && (
              <span
                className="absolute flex items-center justify-center rounded-full text-[10px] font-bold text-white"
                style={{
                  top: -2,
                  right: -2,
                  minWidth: 20,
                  height: 20,
                  padding: '0 5px',
                  background: hasApprovals ? 'var(--color-danger)' : 'var(--color-accent)',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
                }}
              >
                {totalCount}
              </span>
            )}
          </button>
        )}

        {/* ---- Expanded: Panel ---- */}
        {open && (
          <div
            className="w-80 overflow-hidden rounded-2xl"
            style={{
              maxHeight: '28rem',
              border: '1px solid var(--color-border)',
              background: 'var(--color-surface)',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
              animation: 'smartdock-in 200ms ease-out both',
            }}
          >
            <style>{`
              @keyframes smartdock-in {
                from { opacity: 0; transform: translateY(12px); }
                to   { opacity: 1; transform: translateY(0); }
              }
            `}</style>

            {/* Scrollable body */}
            <div style={{ maxHeight: '28rem', overflowY: 'auto' }}>
              {/* Header */}
              <div
                className="flex items-center gap-2 px-4 py-3"
                style={{ borderBottom: '1px solid var(--color-border)' }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18, color: 'var(--color-primary)' }}>
                  checklist
                </span>
                <span className="text-sm font-semibold" style={{ color: 'var(--color-heading)', flex: 1 }}>
                  SmartDock
                </span>
                <button
                  onClick={() => setOpen(false)}
                  aria-label="Close SmartDock"
                  className="flex items-center justify-center rounded-md cursor-pointer"
                  style={{
                    width: 28,
                    height: 28,
                    background: 'transparent',
                    border: 'none',
                    transition: 'background 150ms ease',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-surface-raised)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 16, color: 'var(--color-text-muted)' }}>
                    close
                  </span>
                </button>
              </div>

              {/* ---- Tasks section ---- */}
              <div className="px-4 py-3" style={{ borderBottom: '1px solid var(--color-border)' }}>
                <div className="flex items-center justify-between mb-2">
                  <span
                    className="font-bold uppercase tracking-wider"
                    style={{ fontSize: 10, color: 'var(--color-text-muted)' }}
                  >
                    Today's Tasks
                  </span>
                  <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                    ({tasks.length})
                  </span>
                </div>

                <div className="space-y-1">
                  {tasks.map((task) => {
                    const done = task.status === 'completed';
                    return (
                      <button
                        key={task.id}
                        onClick={() => toggleTask(task.id)}
                        aria-label={done ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" complete`}
                        className="flex items-center gap-2.5 w-full text-left rounded-lg px-2 py-1.5 cursor-pointer"
                        style={{
                          background: 'transparent',
                          border: 'none',
                          transition: 'background 120ms ease',
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-surface-alt)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                      >
                        {/* Checkbox */}
                        <span
                          className="flex items-center justify-center rounded"
                          style={{
                            width: 18,
                            height: 18,
                            border: done ? 'none' : '1.5px solid var(--color-border-hover)',
                            background: done ? 'var(--color-accent)' : 'transparent',
                            flexShrink: 0,
                            transition: 'background 150ms ease, border-color 150ms ease',
                          }}
                        >
                          {done && (
                            <span className="material-symbols-outlined" style={{ fontSize: 14, color: '#fff' }}>
                              check
                            </span>
                          )}
                        </span>

                        {/* Icon */}
                        <span
                          className="material-symbols-outlined"
                          style={{
                            fontSize: 16,
                            color: typeColor[task.type] || 'var(--color-text-muted)',
                            opacity: done ? 0.4 : 1,
                          }}
                        >
                          {typeIcon[task.type] || 'task_alt'}
                        </span>

                        {/* Title */}
                        <span
                          className="text-[13px]"
                          style={{
                            color: done ? 'var(--color-text-muted)' : 'var(--color-heading)',
                            textDecoration: done ? 'line-through' : 'none',
                            opacity: done ? 0.6 : 1,
                          }}
                        >
                          {task.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ---- Approvals section ---- */}
              {mockApprovals.length > 0 && (
                <div className="px-4 py-3" style={{ borderBottom: '1px solid var(--color-border)' }}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined" style={{ fontSize: 14, color: 'var(--color-warning)' }}>
                        bolt
                      </span>
                      <span
                        className="font-bold uppercase tracking-wider"
                        style={{ fontSize: 10, color: 'var(--color-text-muted)' }}
                      >
                        Pending Approvals
                      </span>
                    </div>
                    <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      ({mockApprovals.length})
                    </span>
                  </div>

                  <ApprovalBanner intents={mockApprovals} compact />
                </div>
              )}

              {/* ---- Notifications section ---- */}
              {mockNotifications.length > 0 && (
                <div className="px-4 py-3">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="material-symbols-outlined" style={{ fontSize: 14, color: 'var(--color-primary)' }}>
                        notifications
                      </span>
                      <span
                        className="font-bold uppercase tracking-wider"
                        style={{ fontSize: 10, color: 'var(--color-text-muted)' }}
                      >
                        Notifications
                      </span>
                    </div>
                    <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      ({mockNotifications.length})
                    </span>
                  </div>

                  <div className="space-y-1">
                    {mockNotifications.map((n) => (
                      <div
                        key={n.id}
                        className="flex items-center gap-2.5 rounded-lg px-2 py-2"
                        style={{ transition: 'background 120ms ease' }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--color-surface-alt)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                      >
                        <span
                          className="flex items-center justify-center rounded-lg"
                          style={{
                            width: 28,
                            height: 28,
                            background: 'rgba(25,120,229,0.08)',
                            flexShrink: 0,
                          }}
                        >
                          <span className="material-symbols-outlined" style={{ fontSize: 16, color: 'var(--color-primary)' }}>
                            {n.icon}
                          </span>
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-[13px] font-medium" style={{ color: 'var(--color-heading)' }}>
                            {n.title}
                          </p>
                          <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                            {n.desc}
                          </p>
                        </div>
                        <span className="text-[11px] flex-shrink-0" style={{ color: 'var(--color-text-faint)' }}>
                          {n.time}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
