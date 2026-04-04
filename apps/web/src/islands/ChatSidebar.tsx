import { useState, useEffect, useCallback, useRef } from 'react';
import { getApiBaseUrl } from '../lib/api-client';

interface Conversation {
  id: string;
  title: string;
  context: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

const QUICK_INTENTS = [
  { id: 'portfolio-review', label: 'Portfolio Deep Dive', sub: 'Holdings & attribution', icon: 'pie_chart', href: '/chat?intent=portfolio-review&source=system' },
  { id: 'generate-strategy', label: 'Create Strategy', sub: 'AI-powered allocation', icon: 'trending_up', href: '/chat?intent=generate-strategy&source=system' },
  { id: 'generate-tasks', label: 'Tasks & Goals', sub: 'Daily plan & revision', icon: 'checklist', href: '/chat?intent=generate-tasks&source=system' },
  { id: 'risk-analysis', label: 'Risk Assessment', sub: 'VaR & stress tests', icon: 'shield', href: '/chat?intent=risk-analysis&source=system' },
  { id: 'market-analysis', label: 'Market Intelligence', sub: 'Weekly outlook & earnings', icon: 'newspaper', href: '/chat?intent=market-analysis&source=system' },
  { id: 'generate-report', label: 'Report Analysis', sub: 'Weekly performance', icon: 'summarize', href: '/chat?intent=generate-report&source=system' },
];

const CONTEXT_ICONS: Record<string, string> = {
  'set-goal': 'flag',
  'generate-strategy': 'trending_up',
  'portfolio-review': 'pie_chart',
  'generate-tasks': 'checklist',
  'risk-analysis': 'shield',
  'market-analysis': 'newspaper',
  'generate-report': 'summarize',
  'rebalance': 'balance',
  'compliance-check': 'gavel',
  'general-help': 'help',
};

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMin = Math.floor((now - then) / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 7) return `${diffD}d ago`;
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ── Conversation item with animations ──────────────────────────────────────
function ConvItem({
  conv, isActive, onDelete,
}: {
  conv: Conversation; isActive: boolean; onDelete: (id: string, e: React.MouseEvent) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const ref = useRef<HTMLAnchorElement>(null);

  function handleDelete(e: React.MouseEvent) {
    setDeleting(true);
    // Animate out before actually deleting
    setTimeout(() => onDelete(conv.id, e), 250);
  }

  const icon = conv.context ? (CONTEXT_ICONS[conv.context] ?? 'auto_awesome') : 'chat_bubble_outline';

  return (
    <a
      ref={ref}
      href={`/chat?conv=${conv.id}`}
      style={{
        opacity: deleting ? 0 : 1,
        transform: deleting ? 'translateX(-12px) scale(0.95)' : 'translateX(0) scale(1)',
        maxHeight: deleting ? '0px' : '60px',
        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        overflow: 'hidden',
      }}
      className={[
        'group relative flex items-center gap-2.5 px-3 py-2 rounded-xl w-full',
        'transition-all duration-200 ease-out',
        'active:scale-[0.97]',
        isActive
          ? 'bg-[var(--color-primary)]/10 text-[var(--color-primary)] shadow-sm shadow-[var(--color-primary)]/5'
          : 'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] hover:text-[var(--color-text)]',
      ].join(' ')}
    >
      {/* Active indicator bar */}
      {isActive && (
        <span
          className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[var(--color-primary)]"
          style={{ animation: 'slideInLeft 0.2s ease-out' }}
        />
      )}

      {/* Icon with hover scale */}
      <span
        className={[
          'material-symbols-outlined text-base shrink-0 transition-transform duration-200',
          'group-hover:scale-110',
          isActive ? 'text-[var(--color-primary)]' : '',
        ].join(' ')}
      >
        {icon}
      </span>

      <div className="flex-1 min-w-0">
        <span className={`text-[13px] truncate block leading-tight ${isActive ? 'font-semibold' : 'font-medium'}`}>
          {conv.title}
        </span>
        <span className="text-[10px] text-[var(--color-text-faint)] leading-none mt-0.5 block">
          {timeAgo(conv.updated_at)}
        </span>
      </div>

      {/* Delete button — slides in from right on hover */}
      <button
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDelete(e); }}
        className={[
          'absolute right-1.5 top-1/2 -translate-y-1/2',
          'w-6 h-6 flex items-center justify-center rounded-lg',
          'opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0',
          'hover:bg-[var(--color-danger)]/10 hover:text-[var(--color-danger)]',
          'transition-all duration-200 ease-out',
          'active:scale-90',
        ].join(' ')}
        title="Delete"
      >
        <span className="material-symbols-outlined text-[14px]">close</span>
      </button>
    </a>
  );
}

// ── Quick intent item ──────────────────────────────────────────────────────
function IntentItem({ intent, index }: { intent: typeof QUICK_INTENTS[0]; index: number }) {
  return (
    <a
      href={intent.href}
      className={[
        'group flex items-center gap-2.5 px-3 py-2 rounded-xl',
        'text-[var(--color-text-muted)] hover:bg-[var(--color-surface-inset)] hover:text-[var(--color-text)]',
        'transition-all duration-200 ease-out',
        'active:scale-[0.97]',
      ].join(' ')}
      style={{
        animation: `fadeSlideUp 0.2s ease-out ${index * 0.04}s both`,
      }}
    >
      <span className="material-symbols-outlined text-base transition-transform duration-200 group-hover:scale-110 group-hover:text-[var(--color-primary)]">
        {intent.icon}
      </span>
      <div className="flex-1 min-w-0">
        <span className="text-[13px] font-medium truncate block">{intent.label}</span>
        <span className="text-[10px] text-[var(--color-text-faint)]">{intent.sub}</span>
      </div>
      <span className="material-symbols-outlined text-[12px] text-[var(--color-text-faint)] opacity-0 -translate-x-1 group-hover:opacity-60 group-hover:translate-x-0 transition-all duration-200">
        arrow_forward
      </span>
    </a>
  );
}

// ── Main sidebar component ─────────────────────────────────────────────────
export default function ChatSidebar() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [showIntents, setShowIntents] = useState(false);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setActiveConvId(params.get('conv'));
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const baseUrl = getApiBaseUrl();
      const res = await fetch(`${baseUrl}/v3/conversations?page=1&page_size=50`, { credentials: 'include' });
      if (!res.ok) { setLoading(false); return; }
      const json = await res.json();
      // Backend wraps list in { conversations: [...] } with snake_case fields
      const raw = json.data;
      const data = Array.isArray(raw) ? raw : (raw?.conversations ?? []);
      setConversations(data as Conversation[]);
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  useEffect(() => {
    function handleRefresh() { loadConversations(); }
    function handleNewConv(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (detail?.convId) setActiveConvId(detail.convId);
      setTimeout(loadConversations, 300);
    }
    function handleNav(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (detail?.convId) { setActiveConvId(detail.convId); loadConversations(); }
    }
    window.addEventListener('chat:conversations-changed', handleRefresh);
    window.addEventListener('chat:new-conversation', handleNewConv);
    window.addEventListener('chat:navigated', handleNav);
    return () => {
      window.removeEventListener('chat:conversations-changed', handleRefresh);
      window.removeEventListener('chat:new-conversation', handleNewConv);
      window.removeEventListener('chat:navigated', handleNav);
    };
  }, [loadConversations]);

  async function handleDelete(convId: string, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    try {
      const baseUrl = getApiBaseUrl();
      await fetch(`${baseUrl}/v3/conversations/${convId}`, { method: 'DELETE', credentials: 'include' });
      setConversations(prev => prev.filter(c => c.id !== convId));
      if (activeConvId === convId) window.location.href = '/chat';
      window.dispatchEvent(new CustomEvent('chat:conversations-changed'));
    } catch { /* ignore */ }
  }

  return (
    <>
      {/* Inline keyframes for animations */}
      <style>{`
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes slideInLeft {
          from { opacity: 0; transform: translateY(-50%) scaleY(0); }
          to { opacity: 1; transform: translateY(-50%) scaleY(1); }
        }
        @keyframes skeletonPulse {
          0%, 100% { opacity: 0.4; }
          50% { opacity: 0.15; }
        }
      `}</style>

      <div className="flex flex-col gap-5">
        {/* Conversation history */}
        <div>
          <h3 className="px-1 text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-widest mb-2.5">
            Conversations
          </h3>

          {loading ? (
            <div className="space-y-1.5 px-1">
              {[1, 2, 3, 4].map(i => (
                <div
                  key={i}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl"
                  style={{ animation: `fadeSlideUp 0.3s ease-out ${i * 0.08}s both` }}
                >
                  <div
                    className="w-5 h-5 rounded-lg bg-[var(--color-surface-inset)]"
                    style={{ animation: 'skeletonPulse 1.5s ease-in-out infinite' }}
                  />
                  <div className="flex-1 space-y-1.5">
                    <div
                      className="h-3 rounded bg-[var(--color-surface-inset)]"
                      style={{ width: `${60 + i * 8}%`, animation: `skeletonPulse 1.5s ease-in-out ${i * 0.15}s infinite` }}
                    />
                    <div
                      className="h-2 rounded bg-[var(--color-surface-inset)]"
                      style={{ width: '30%', animation: `skeletonPulse 1.5s ease-in-out ${i * 0.2}s infinite` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <div
              className="flex flex-col items-center py-8 px-2 text-center"
              style={{ animation: 'fadeSlideUp 0.3s ease-out' }}
            >
              <div className="w-11 h-11 rounded-xl bg-[var(--color-surface-inset)] border border-[var(--color-border)] flex items-center justify-center mb-3">
                <span className="material-symbols-outlined text-xl text-[var(--color-text-muted)]">forum</span>
              </div>
              <p className="text-[11px] text-[var(--color-text-muted)] leading-relaxed">
                No conversations yet.<br />Start a new chat to begin.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {conversations.map((conv, i) => (
                <div key={conv.id} style={{ animation: `fadeSlideUp 0.25s ease-out ${i * 0.03}s both` }}>
                  <ConvItem
                    conv={conv}
                    isActive={activeConvId === conv.id}
                    onDelete={handleDelete}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="h-px bg-[var(--color-border)] mx-1 opacity-50" />

        {/* Quick Start (collapsible) */}
        <div>
          <button
            onClick={() => setShowIntents(!showIntents)}
            className={[
              'flex items-center gap-1.5 px-1 w-full',
              'text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-widest',
              'hover:text-[var(--color-text)] transition-colors duration-200',
              'active:scale-[0.98]',
            ].join(' ')}
          >
            <span
              className="material-symbols-outlined text-xs transition-transform duration-300 ease-out"
              style={{ transform: showIntents ? 'rotate(90deg)' : 'rotate(0)' }}
            >
              chevron_right
            </span>
            Quick Start
          </button>

          {/* Animated collapse/expand */}
          <div
            className="overflow-hidden transition-all duration-300 ease-out"
            style={{
              maxHeight: showIntents ? '400px' : '0px',
              opacity: showIntents ? 1 : 0,
              marginTop: showIntents ? '8px' : '0px',
            }}
          >
            <div className="space-y-0.5">
              {QUICK_INTENTS.map((intent, i) => (
                <IntentItem key={intent.id} intent={intent} index={i} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
