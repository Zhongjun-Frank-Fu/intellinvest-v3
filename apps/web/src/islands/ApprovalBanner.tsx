import { useState } from 'react';

interface ApprovalIntent {
  id: string;
  symbol: string;
  action: string;
  quantity: number;
  risk: string;
}

interface ApprovalBannerProps {
  intents?: ApprovalIntent[];
  onApprove?: (id: string) => void;
  onReject?: (id: string) => void;
  compact?: boolean;
}

const riskColor: Record<string, string> = {
  low: 'var(--color-accent)',
  medium: 'var(--color-warning)',
  high: 'var(--color-danger)',
};

const actionIcon: Record<string, string> = {
  buy: 'trending_up',
  sell: 'trending_down',
  rebalance: 'sync_alt',
};

export default function ApprovalBanner({ intents = [], onApprove, onReject, compact = false }: ApprovalBannerProps) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  if (intents.length === 0) return null;

  const visible = intents.filter((i) => !dismissed.has(i.id));
  if (visible.length === 0) return null;

  function handleApprove(id: string) {
    onApprove?.(id);
    setDismissed((prev) => new Set(prev).add(id));
    if (typeof window !== 'undefined' && (window as any).showToast) {
      (window as any).showToast('Approved', 'success');
    }
  }

  function handleReject(id: string) {
    onReject?.(id);
    setDismissed((prev) => new Set(prev).add(id));
    if (typeof window !== 'undefined' && (window as any).showToast) {
      (window as any).showToast('Rejected', 'warning');
    }
  }

  const items = visible.map((intent) => (
    <div
      key={intent.id}
      className="flex items-center gap-3"
      style={{
        padding: compact ? '6px 0' : '10px 12px',
        borderRadius: compact ? 0 : 10,
        background: compact ? 'transparent' : 'var(--color-surface-alt)',
        ...(compact ? {} : { border: '1px solid var(--color-border)' }),
      }}
    >
      <span
        className="material-symbols-outlined"
        style={{
          fontSize: 18,
          color: intent.action === 'sell' ? 'var(--color-danger)' : 'var(--color-accent)',
          flexShrink: 0,
        }}
      >
        {actionIcon[intent.action] || 'swap_horiz'}
      </span>

      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium" style={{ color: 'var(--color-heading)' }}>
          {intent.action.charAt(0).toUpperCase() + intent.action.slice(1)} {intent.symbol} x {intent.quantity}
        </span>
      </div>

      <span
        className="text-[10px] font-semibold uppercase rounded-full px-2 py-0.5"
        style={{
          color: riskColor[intent.risk] || 'var(--color-text-muted)',
          background: `color-mix(in srgb, ${riskColor[intent.risk] || 'var(--color-text-muted)'} 12%, transparent)`,
        }}
      >
        {intent.risk}
      </span>

      <div className="flex gap-1.5 flex-shrink-0">
        <button
          onClick={() => handleApprove(intent.id)}
          aria-label={`Approve ${intent.action} ${intent.symbol}`}
          className="rounded-md px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
          style={{
            background: 'var(--color-accent)',
            border: 'none',
            transition: 'opacity 150ms ease',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.opacity = '0.85'; }}
          onMouseLeave={(e) => { e.currentTarget.style.opacity = '1'; }}
        >
          Approve
        </button>
        <button
          onClick={() => handleReject(intent.id)}
          aria-label={`Reject ${intent.action} ${intent.symbol}`}
          className="rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
          style={{
            background: 'transparent',
            border: '1px solid var(--color-danger)',
            color: 'var(--color-danger)',
            transition: 'background 150ms ease',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,0.08)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
        >
          Reject
        </button>
      </div>
    </div>
  ));

  if (compact) {
    return <div className="space-y-1" role="alert">{items}</div>;
  }

  return (
    <div
      role="alert"
      className="rounded-xl p-4 space-y-3"
      style={{
        border: '1px solid color-mix(in srgb, var(--color-warning) 35%, var(--color-border))',
        background: 'color-mix(in srgb, var(--color-warning) 4%, var(--color-surface))',
      }}
    >
      <div className="flex items-center gap-2">
        <span className="material-symbols-outlined" style={{ fontSize: 18, color: 'var(--color-warning)' }}>
          bolt
        </span>
        <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-warning)' }}>
          Pending Approvals
        </span>
        <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          ({visible.length})
        </span>
      </div>
      <div className="space-y-2">{items}</div>
    </div>
  );
}
