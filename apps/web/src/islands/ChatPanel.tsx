/**
 * ChatPanel — Full React island chat component.
 *
 * Architecture: useReducer for centralized state (eliminates race conditions).
 * Supports: conversation persistence, streaming, demo fallback, card rendering.
 */
import React, { useReducer, useRef, useEffect, useCallback, useMemo } from 'react';
import { api, ApiError } from '../lib/api-client';
import { isSessionDead, reportAuthFailure } from '../lib/auth-recovery';
import { cardDataStore, generateCardId } from '../lib/card-data-store';
import { CardRenderer } from './cards/CardRenderer.js';
import { CardSkeleton } from './cards/CardSkeleton.js';
import { MarkdownRenderer } from './cards/MarkdownRenderer.js';
import { SuggestedActions } from './cards/SuggestedActions.js';
import type { SuggestedAction } from './cards/SuggestedActions.js';
import { handleAction } from '../lib/action-handlers';
import {
  detectIntent,
  getIntro,
  FOLLOW_UP_MAP,
  DEFAULT_FOLLOW_UPS,
} from '../lib/chat-intents';
import type { ActionButton } from '../lib/chat-intents';
import type { CardData } from '@intellinvest/contracts';
import { StreamNormalizer } from '../lib/stream-normalizer';
import { useChatStateMachine } from '../lib/chat-state-machine';
import { cardStateBridge } from '../lib/card-state-bridge';
import { applyPatch } from '../lib/card-patch';

// ─── Types ──────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  card_data?: CardData | null;
  emotion?: string | null;
  _setup_state?: Record<string, unknown> | null;
  suggested_actions?: ActionButton[];
  isDemo?: boolean;
}

interface ChatPanelProps {
  demo?: boolean;
  initialIntent?: string;
  initialTicker?: string;
  initialGoal?: string;
  initialStrategy?: string;
  initialFrom?: string;
  initialSource?: string;
  conversationId?: string;
}

// ─── State + Reducer ────────────────────────────────────────────────────────

interface ChatState {
  messages: ChatMessage[];
  input: string;
  convId: string | null;
  loading: boolean;
  streaming: boolean;
  streamText: string;
  apiReady: boolean;
  setupState: Record<string, unknown> | null;
  followUps: string[];
  showBanner: boolean;
  error: string | null;
  /** Tracks which conv is being loaded to prevent race conditions */
  loadingConvId: string | null;
  /** HSM server state for flow-aware streaming UI */
  serverState: { core_state?: string | null; active_flow?: string | null };
  /** P02-S8-T11: Multi-card SSE — cards accumulated during streaming */
  streamCards: Array<Record<string, unknown>>;
  /** P02-S8-T11: Whether all cards for this turn have been received */
  streamCardsFinalized: boolean;
  /** Two-phase cards: server card_id → entity with shell/loading/ready status */
  cardEntities: Map<string, CardEntityState>;
}

/** Two-phase card entity state tracked during streaming */
interface CardEntityState {
  card_id: string;
  card_type: string;
  title: string;
  subtitle?: string | null;
  status: 'shell' | 'loading' | 'ready';
  shell_data: Record<string, unknown>;
  full_data: Record<string, unknown> | null;
  expected_fields: string[];
}

type ChatAction =
  | { type: 'API_READY' }
  | { type: 'SET_INPUT'; text: string }
  | { type: 'SEND_START'; userMsg: ChatMessage }
  | { type: 'SEND_SUCCESS'; assistantMsg: ChatMessage & { _cards?: Array<Record<string, unknown>> }; convId: string; setupState?: Record<string, unknown> | null; followUps: string[] }
  | { type: 'SEND_DEMO_FALLBACK'; assistantMsg: ChatMessage; followUps: string[]; error?: string }
  | { type: 'STREAM_START' }
  | { type: 'STREAM_CHUNK'; text: string }
  | { type: 'STREAM_DONE'; assistantMsg: ChatMessage; convId: string; followUps: string[] }
  | { type: 'STREAM_CANCEL' }
  | { type: 'LOAD_CONV_START'; convId: string }
  | { type: 'LOAD_CONV_DONE'; convId: string; messages: ChatMessage[]; setupState?: Record<string, unknown> | null }
  | { type: 'LOAD_CONV_FAIL'; convId: string }
  | { type: 'NEW_CONVERSATION' }
  | { type: 'SET_CONV_ID'; convId: string }
  | { type: 'SYSTEM_ENTRY_DONE'; messages: ChatMessage[]; convId: string }
  | { type: 'SET_BANNER'; show: boolean }
  | { type: 'CLEAR_ERROR' }
  | { type: 'SERVER_STATE_UPDATE'; serverState: { core_state?: string | null; active_flow?: string | null } }
  | { type: 'STREAM_CARD_DIRECTIVE'; directive: 'append' | 'replace'; slot: number; card_type: string; data: Record<string, unknown> }
  | { type: 'STREAM_CARDS_COMPLETE'; total: number }
  | { type: 'STREAM_CARD_PATCH'; slot: number; patch: Record<string, unknown> }
  | { type: 'CARD_SHELL'; entity: CardEntityState }
  | { type: 'CARD_DATA'; card_id: string; data: Record<string, unknown>; data_source: string; title?: string; subtitle?: string }
  | { type: 'CARD_UPDATE'; card_type: string; data: Record<string, unknown> };

function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case 'API_READY':
      return { ...state, apiReady: true };

    case 'SET_INPUT':
      return { ...state, input: action.text };

    case 'SEND_START':
      return {
        ...state,
        messages: [...state.messages, action.userMsg],
        input: '',
        loading: true,
        error: null,
        followUps: [],
      };

    case 'SEND_SUCCESS':
      return {
        ...state,
        messages: [...state.messages, action.assistantMsg],
        convId: action.convId,
        loading: false,
        setupState: action.setupState !== undefined ? action.setupState : state.setupState,
        followUps: action.followUps,
      };

    case 'SEND_DEMO_FALLBACK':
      return {
        ...state,
        messages: [...state.messages, { ...action.assistantMsg, isDemo: true }],
        loading: false,
        followUps: action.followUps,
        error: action.error ?? null,
      };

    case 'STREAM_START':
      return { ...state, streaming: true, streamText: '', serverState: {}, streamCards: [], streamCardsFinalized: false, cardEntities: new Map() };

    case 'STREAM_CHUNK':
      return { ...state, streamText: state.streamText + action.text };

    case 'STREAM_DONE': {
      // Defense-in-depth: prevent duplicate assistant messages if stream.done fires twice
      const lastMsg = state.messages[state.messages.length - 1];
      if (lastMsg?.role === 'assistant' && lastMsg.text === action.assistantMsg.text) {
        return { ...state, streaming: false, streamText: '', loading: false, convId: action.convId, followUps: action.followUps, serverState: {}, streamCards: [], streamCardsFinalized: false, cardEntities: new Map() };
      }
      return {
        ...state,
        messages: [...state.messages, action.assistantMsg],
        streaming: false,
        streamText: '',
        loading: false,
        convId: action.convId,
        followUps: action.followUps,
        serverState: {},
        streamCards: [],
        streamCardsFinalized: false,
        cardEntities: new Map(),
      };
    }

    case 'STREAM_CANCEL':
      // P3-1: streaming: false, but keep loading=true for fallback API call
      return { ...state, streaming: false, streamText: '', loading: true, serverState: {}, streamCards: [], streamCardsFinalized: false, cardEntities: new Map() };

    case 'LOAD_CONV_START':
      return { ...state, loadingConvId: action.convId, loading: true, messages: [] };

    case 'LOAD_CONV_DONE':
      // Only apply if this is still the conv we're loading (prevents race)
      if (state.loadingConvId !== action.convId) return state;
      return {
        ...state,
        messages: action.messages,
        convId: action.convId,
        loadingConvId: null,
        loading: false,
        setupState: action.setupState ?? null,
      };

    case 'LOAD_CONV_FAIL':
      if (state.loadingConvId !== action.convId) return state;
      return { ...state, loadingConvId: null, loading: false };

    case 'NEW_CONVERSATION':
      return {
        ...state,
        messages: [],
        input: '',
        convId: null,
        loading: false,
        streaming: false,
        streamText: '',
        setupState: null,
        followUps: [],
        showBanner: false,
        error: null,
        loadingConvId: null,
        serverState: {},
        streamCards: [],
        streamCardsFinalized: false,
        cardEntities: new Map(),
      };

    case 'SET_CONV_ID':
      return { ...state, convId: action.convId };

    case 'SYSTEM_ENTRY_DONE':
      return {
        ...state,
        messages: action.messages,
        convId: action.convId,
        loading: false,
      };

    case 'SET_BANNER':
      return { ...state, showBanner: action.show };

    case 'SERVER_STATE_UPDATE':
      return {
        ...state,
        serverState: {
          core_state: action.serverState.core_state ?? state.serverState.core_state,
          active_flow: action.serverState.active_flow ?? state.serverState.active_flow,
        },
      };

    case 'STREAM_CARD_DIRECTIVE': {
      const cards = [...state.streamCards];
      const cardEntry = { card_type: action.card_type, data: action.data };
      if (action.directive === 'replace' && action.slot < cards.length) {
        cards[action.slot] = cardEntry;
      } else {
        cards.push(cardEntry);
      }
      return { ...state, streamCards: cards, streamCardsFinalized: false };
    }

    case 'STREAM_CARDS_COMPLETE':
      return { ...state, streamCardsFinalized: true };

    case 'STREAM_CARD_PATCH': {
      if (action.slot >= state.streamCards.length) return state;
      const patched = [...state.streamCards];
      patched[action.slot] = applyPatch(
        patched[action.slot] as Record<string, unknown>,
        action.patch,
      );
      return { ...state, streamCards: patched };
    }

    // ── Two-phase card entity events ──

    case 'CARD_SHELL': {
      const updated = new Map(state.cardEntities);
      updated.set(action.entity.card_id, action.entity);
      return { ...state, cardEntities: updated };
    }

    case 'CARD_DATA': {
      const entity = state.cardEntities.get(action.card_id);
      if (!entity) return state;
      const updated = new Map(state.cardEntities);
      updated.set(action.card_id, {
        ...entity,
        status: 'ready',
        full_data: action.data,
        // Prefer AI-generated title over CFC shell title
        ...(action.title ? { title: action.title } : {}),
        ...(action.subtitle ? { subtitle: action.subtitle } : {}),
      });
      return { ...state, cardEntities: updated };
    }

    case 'CARD_UPDATE': {
      // Continuous form collection: update the most recent card of this type
      // in the messages array with new CFC-collected data.
      const msgs = [...state.messages];
      // Bug fix (M20): previously the loop returned `state` unchanged when no
      // `_cards` was found — so an old assistant message (e.g. loaded from DB
      // without `_cards` populated) would silently drop the user's new form data.
      // Now we also check the legacy `card_data` field, and if neither matches
      // we still apply the update to the latest assistant message by attaching
      // a fresh `_cards` array. As a last resort log so dropped updates are visible.
      for (let i = msgs.length - 1; i >= 0; i--) {
        const msg = msgs[i] as any;
        if (msg?.role === 'assistant' && msg._cards) {
          const cards = [...msg._cards] as Array<Record<string, unknown>>;
          for (let j = cards.length - 1; j >= 0; j--) {
            if (cards[j]?.card_type === action.card_type) {
              const existingData = (cards[j]!.data ?? {}) as Record<string, unknown>;
              const existingCollected = (existingData.collected ?? {}) as Record<string, unknown>;
              const newCollected = ((action.data?.collected as Record<string, unknown>) ?? {});
              cards[j] = {
                ...cards[j]!,
                data: {
                  ...existingData,
                  ...action.data,
                  collected: { ...existingCollected, ...newCollected },
                },
              };
              msgs[i] = { ...msg, _cards: cards };
              return { ...state, messages: msgs };
            }
          }
        }
      }
      // Fallback: walk again looking for legacy single card_data with matching type
      for (let i = msgs.length - 1; i >= 0; i--) {
        const msg = msgs[i] as any;
        if (msg?.role === 'assistant' && msg.card_data?.card_type === action.card_type) {
          const existingData = (msg.card_data.data ?? {}) as Record<string, unknown>;
          const existingCollected = (existingData.collected ?? {}) as Record<string, unknown>;
          const newCollected = ((action.data?.collected as Record<string, unknown>) ?? {});
          msgs[i] = {
            ...msg,
            card_data: {
              ...msg.card_data,
              data: {
                ...existingData,
                ...action.data,
                collected: { ...existingCollected, ...newCollected },
              },
            },
          };
          return { ...state, messages: msgs };
        }
      }
      console.warn('[ChatPanel] CARD_UPDATE dropped — no matching card found',
        { card_type: action.card_type, msgCount: msgs.length });
      return state;
    }

    case 'CLEAR_ERROR':
      return { ...state, error: null };

    default:
      return state;
  }
}

// ─── Constants ──────────────────────────────────────────────────────────────

const CONTEXT_PROMPTS: Record<string, (p: ChatPanelProps) => string> = {
  'set-goal': (p) => p.initialGoal ? `帮我设一个${p.initialGoal}投资目标` : '帮我设定一个新的投资目标',
  'goal-update': (p) => p.initialGoal ? `我想修改"${p.initialGoal}"目标的内容` : '我想修改我的投资目标',
  'goal-progress': (p) => p.initialGoal ? `查看"${p.initialGoal}"目标的进度` : '查看我的投资目标进度',
  'generate-strategy': (p) => `Generate a new investment strategy${p.initialGoal ? ` aligned with my goal "${p.initialGoal}"` : ''} based on current market conditions.`,
  'generate-tasks': () => "Generate today's investment tasks based on my active strategies and current market signals.",
  'generate-report': (p) => `Generate a comprehensive ${p.initialGoal ? `"${p.initialGoal}" ` : ''}performance report for my portfolio.`,
  'market-analysis': (p) => `Provide a detailed market analysis${p.initialTicker ? ` focusing on ${p.initialTicker}` : ''} with institutional-grade insights.`,
  'analyze-news': (p) => `Analyze the latest market news${p.initialTicker ? ` related to ${p.initialTicker}` : ''} and its potential impact.`,
  'rebalance': () => 'Analyze my current portfolio allocation and recommend a rebalancing strategy.',
  'portfolio-review': () => 'Review my portfolio health, identify concentration risks, and suggest improvements.',
  'strategy-refine': (p) => `Refine my ${p.initialStrategy ?? 'current'} strategy to be more aligned with changing market conditions.`,
  'compliance-check': () => 'Run a full compliance check on my current positions and pending orders.',
  'risk-analysis': (p) => `Perform a detailed risk analysis${p.initialTicker ? ` for ${p.initialTicker}` : ''} including VaR, stress testing, and drawdown scenarios.`,
};

const SOURCE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard', strategies: 'Strategies', strategy: 'Strategy Detail',
  tasks: 'Tasks', portfolio: 'Portfolio', reports: 'Reports', report: 'Report Detail',
  market: 'Market', conduct: 'Execution Center', activity: 'Activity Log',
  community: 'Community', settings: 'Settings', insight: 'AI Insight', chat: 'Chat',
};

const SUGGESTION_CHIPS: Array<{ icon: string; label: string; prompt: string; intent?: string }> = [
  { icon: 'flag', label: 'Set a goal', prompt: 'Help me set my first investment goal', intent: 'set-goal' },
  { icon: 'candlestick_chart', label: 'Analyze AAPL', prompt: 'Analyze AAPL stock — technical chart, support/resistance, and momentum signals' },
  { icon: 'lightbulb', label: 'What should I invest in?', prompt: 'What should I invest in as a beginner with $5,000?' },
  { icon: 'cases', label: 'Review portfolio', prompt: 'Review my portfolio health and suggest improvements' },
  { icon: 'trending_up', label: 'Create strategy', prompt: 'Generate a new investment strategy based on current market conditions', intent: 'generate-strategy' },
  { icon: 'school', label: 'Explain ETFs', prompt: 'Explain ETFs in simple terms — how do they work and which ones are best for beginners?' },
];

// ─── Lazy visibility hook ────────────────────────────────────────────────────

/** Fades in children when they scroll into the viewport. */
function LazyReveal({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry!.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { rootMargin: '40px 0px', threshold: 0.05 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(12px)',
        transition: 'opacity 350ms ease-out, transform 350ms ease-out',
      }}
    >
      {children}
    </div>
  );
}

// ─── Sub-components ─────────────────────────────────────────────────────────

function ContextBanner({ intent, from, ticker, goal, strategy, onDismiss }: {
  intent: string; from?: string; ticker?: string; goal?: string; strategy?: string; onDismiss: () => void;
}) {
  const fromLabel = from ? (SOURCE_LABELS[from] ?? from) : '';
  return (
    <div className="banner-enter flex items-center gap-2.5 px-5 py-2.5 bg-gradient-to-r from-[var(--color-primary)]/8 via-[var(--color-primary)]/5 to-transparent border-b border-[var(--color-primary)]/15 text-xs">
      <div className="w-6 h-6 rounded-md bg-[var(--color-primary)]/12 flex items-center justify-center shrink-0">
        <span className="material-symbols-outlined text-[var(--color-primary)] text-sm">auto_awesome</span>
      </div>
      <span className="text-[var(--color-primary)] font-medium">
        Contextual prompt loaded{fromLabel ? ` from ${fromLabel}` : ''}
      </span>
      <div className="flex items-center gap-1.5">
        {ticker && (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[var(--color-primary)]/10 text-[var(--color-primary)] px-2 py-0.5 rounded-md">
            <span className="material-symbols-outlined text-[10px]">candlestick_chart</span>
            {ticker}
          </span>
        )}
        {goal && (
          <span className="inline-flex items-center gap-1 text-[10px] text-[var(--color-accent)] bg-[var(--color-accent)]/10 px-2 py-0.5 rounded-md">
            <span className="material-symbols-outlined text-[10px]">flag</span>
            {goal}
          </span>
        )}
        {strategy && (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[var(--color-warning)]/10 text-[var(--color-warning)] px-2 py-0.5 rounded-md">
            <span className="material-symbols-outlined text-[10px]">psychology</span>
            {strategy}
          </span>
        )}
      </div>
      <button onClick={onDismiss} className="ml-auto w-6 h-6 rounded-md flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:bg-[var(--color-surface-raised)] transition-all">
        <span className="material-symbols-outlined text-sm">close</span>
      </button>
    </div>
  );
}

function WelcomeScreen({ onSelectChip }: { onSelectChip: (prompt: string, intent?: string) => void }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[45vh] text-center px-6 fade-up">
      {/* Hero icon */}
      <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-[var(--color-primary)]/12 to-[var(--color-secondary)]/8 flex items-center justify-center mb-6 chat-hero-icon">
        <span className="material-symbols-outlined text-3xl text-[var(--color-primary)]">auto_awesome</span>
        <div className="absolute -inset-2 rounded-3xl bg-[var(--color-primary)]/4 blur-xl -z-10" />
      </div>

      {/* Title */}
      <h2 className="text-2xl font-bold text-[var(--color-heading)] mb-2 tracking-tight">
        What can I help you with?
      </h2>
      <p className="text-sm text-[var(--color-text-muted)] max-w-md mb-8 leading-relaxed">
        Ask anything about investing — set goals, analyze stocks, build strategies, and manage your portfolio.
      </p>

      {/* Suggestion chips */}
      <div className="flex flex-wrap justify-center gap-3 max-w-xl stagger-reveal">
        {SUGGESTION_CHIPS.map((chip) => (
          <button
            key={chip.label}
            onClick={() => onSelectChip(chip.prompt, chip.intent)}
            className="chat-suggestion-chip group flex items-center gap-2.5 px-4 py-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[13px] font-medium text-[var(--color-heading)]"
          >
            <span className="w-8 h-8 rounded-lg bg-[var(--color-surface-raised)] flex items-center justify-center group-hover:bg-[var(--color-primary)]/10 transition-colors shrink-0">
              <span className="material-symbols-outlined text-base text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors">{chip.icon}</span>
            </span>
            <span className="group-hover:text-[var(--color-primary)] transition-colors">{chip.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex items-start gap-3 max-w-4xl mx-auto msg-enter" role="status" aria-label="AI is thinking">
      <div className="w-8 h-8 mt-0.5 rounded-full bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] flex items-center justify-center shrink-0 text-white shadow-sm ai-avatar-ring">
        <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
      </div>
      <div className="bg-[var(--color-surface)] px-4 py-3 rounded-2xl rounded-tl-sm border border-[var(--color-border)] shadow-sm flex items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
        </div>
        <span className="text-[10px] text-[var(--color-text-faint)] font-medium">Thinking...</span>
      </div>
    </div>
  );
}

function UserMessage({ text, timestamp }: { text: string; timestamp: number }) {
  return (
    <div className="flex flex-row-reverse items-start gap-3 max-w-4xl mx-auto" role="article" aria-label="User message">
      <div className="chat-avatar w-8 h-8 mt-0.5 rounded-full bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-secondary)] flex items-center justify-center shrink-0 text-white shadow-sm">
        <span className="material-symbols-outlined text-[15px]">person</span>
      </div>
      <div className="flex flex-col items-end max-w-[75%]">
        <div className="chat-bubble chat-bubble-user px-4 py-3 rounded-2xl rounded-tr-sm border shadow-sm">
          <p className="text-[var(--color-text)] text-[13px] leading-[1.75] whitespace-pre-wrap">{text}</p>
        </div>
        <span className="text-[10px] text-[var(--color-text-faint)] mt-1 mr-0.5">
          {new Date(timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </span>
      </div>
    </div>
  );
}

function AssistantMessage({ msg, apiReady, onSendMessage }: { msg: ChatMessage; apiReady: boolean; onSendMessage?: (msg: string) => void }) {
  const ts = new Date(msg.timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const providerLabel = msg.isDemo ? 'Demo' : (apiReady ? 'GPT-4o' : 'Demo');

  // S2-5: Support multiple cards (cards[] array or legacy single card_data)
  const cards = useMemo(() => {
    const result: Array<{ cardData: CardData; cardId: string }> = [];
    const cardArray = (msg as any)._cards as Array<Record<string, unknown>> | undefined;

    // Robust data extraction: if card has nested `data`, use it; otherwise
    // extract non-meta fields as data (handles flat AI card_data).
    const META_KEYS = new Set(['card_type', 'title', 'subtitle', 'card_id', '_two_phase', '_fallback', '_data_source', 'suggested_actions', '_query_intent']);
    const extractData = (cd: Record<string, unknown>): Record<string, unknown> => {
      if (cd.data && typeof cd.data === 'object' && Object.keys(cd.data as object).length > 0) {
        return cd.data as Record<string, unknown>;
      }
      const rest: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(cd)) {
        if (!META_KEYS.has(k)) rest[k] = v;
      }
      return Object.keys(rest).length > 0 ? rest : {};
    };

    if (cardArray && cardArray.length > 0) {
      // Multi-card from stream.card events
      for (const card of cardArray) {
        const id = generateCardId((card as any).card_id);
        const cd = card as unknown as CardData;
        const cardRaw = card as Record<string, unknown>;
        const resolvedData = extractData(cardRaw);
        cardDataStore.put(id, {
          card_type: (cd as any).card_type ?? 'unknown',
          title: (cd as any).title ?? '',
          subtitle: (cd as any).subtitle,
          data: resolvedData,
          suggested_actions: (cd as any).suggested_actions,
          timestamp: Date.now(),
        });
        result.push({ cardData: { ...cardRaw, data: resolvedData } as unknown as CardData, cardId: id });
      }
    } else if (msg.card_data && typeof msg.card_data === 'object') {
      // Single card — prefer server card_id (two-phase) over client-generated
      // Guard: card_data from DB history may lack card_type — skip rendering if invalid
      const cd = msg.card_data as any;
      const cardType = cd.card_type;
      if (!cardType) {
        // Invalid/incomplete card_data — skip rather than crash
      } else {
        const id = generateCardId(cd.card_id);
        const resolvedData = extractData(cd);
        cardDataStore.put(id, {
          card_type: cardType,
          title: cd.title ?? '',
          subtitle: cd.subtitle,
          data: resolvedData,
          suggested_actions: msg.suggested_actions as unknown as Array<Record<string, unknown>>,
          timestamp: Date.now(),
        });
        result.push({ cardData: { ...cd, title: cd.title ?? '', data: resolvedData } as unknown as CardData, cardId: id });
      }
    }
    return result;
  }, [msg.card_data, (msg as any)._cards]);

  return (
    <div className="flex items-start gap-3 max-w-4xl mx-auto" role="article" aria-label="AI response">
      <div className="chat-avatar w-8 h-8 mt-0.5 rounded-full bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] flex items-center justify-center shrink-0 text-white shadow-sm">
        <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
      </div>
      <div className="flex-1 min-w-0 space-y-2.5">
        {/* S2-4: Markdown-rendered message text */}
        <div className={`chat-bubble bg-[var(--color-surface)] px-4 py-3 rounded-2xl rounded-tl-sm border shadow-sm max-w-[75%] ${msg.isDemo ? 'border-dashed border-[var(--color-warning)]/30' : 'border-[var(--color-border)]'}`}>
          <MarkdownRenderer content={msg.text} />
        </div>
        {/* Meta line */}
        <div className="flex items-center gap-1.5 ml-0.5">
          <span className="text-[10px] text-[var(--color-text-faint)]">{ts}</span>
          <span className="text-[10px] text-[var(--color-text-faint)]">·</span>
          <span className="text-[10px] text-[var(--color-text-faint)]">{providerLabel}</span>
          {msg.isDemo && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-[var(--color-warning)]/10 text-[var(--color-warning)] font-semibold uppercase">Demo</span>
          )}
        </div>
        {/* S2-5: Multi-card rendering (vertical stack) */}
        {cards.map(({ cardData, cardId }: { cardData: CardData; cardId: string }) => (
          <div key={cardId} className="card-glow" data-card-id={cardId}>
            <CardRenderer cardData={cardData} />
          </div>
        ))}
        {/* S2-3: Suggested actions as clickable pills */}
        {msg.suggested_actions && msg.suggested_actions.length > 0 && (
          <SuggestedActions
            actions={msg.suggested_actions as SuggestedAction[]}
            onSendMessage={onSendMessage}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Unescape a JSON string value — handles all standard JSON escape sequences.
 */
function unescapeJsonString(s: string): string {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/')
    .replace(/\\b/g, '\b')
    .replace(/\\f/g, '\f')
    .replace(/\\\\/g, '\\');
}

/**
 * Extract displayable text from streaming content.
 * During streaming, the AI may output raw JSON. We try to extract
 * the response_text field progressively so users see natural text.
 */
function extractStreamDisplayText(raw: string): string {
  // Strip <think>...</think> blocks (Claude extended thinking) — should not be displayed
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/g, '');
  // Also strip unclosed <think> blocks (still streaming the thinking)
  const openThinkIdx = cleaned.indexOf('<think>');
  if (openThinkIdx !== -1) {
    cleaned = cleaned.slice(0, openThinkIdx);
  }
  cleaned = cleaned.trim();

  if (!cleaned) return '';

  // If the text starts with { it's likely JSON — try to extract response_text
  if (cleaned.startsWith('{')) {
    // Try to extract response_text value from partial JSON using regex
    // This handles the case where JSON is still being streamed
    const match = cleaned.match(/"response_text"\s*:\s*"((?:[^"\\]|\\.)*)(?:"|$)/);
    if (match?.[1]) {
      return unescapeJsonString(match[1]);
    }
    // JSON but no response_text found yet — show thinking indicator
    return '';
  }
  return cleaned;
}

/** Map HSM active_flow to user-friendly status labels with icons */
const FLOW_STATUS_MAP: Record<string, { label: string; icon: string }> = {
  'strategy-generation': { label: 'Building your strategy', icon: 'architecture' },
  'goal-management': { label: 'Managing your goals', icon: 'flag' },
  'task-management': { label: 'Processing tasks', icon: 'task_alt' },
  'report-generation': { label: 'Generating report', icon: 'summarize' },
};

function StreamingMessage({ text, serverState }: { text: string; serverState?: { core_state?: string | null; active_flow?: string | null } }) {
  // S2-2: HSM state-aware streaming indicator with flow-specific labels
  const flowKey = serverState?.active_flow ?? '';
  const flowInfo = FLOW_STATUS_MAP[flowKey] ?? null;
  const statusLabel = flowInfo?.label
    ?? (flowKey ? `Processing ${flowKey.replace(/-/g, ' ')}` : 'Generating response');
  const statusIcon = flowInfo?.icon ?? 'auto_awesome';

  // Extract displayable text (handles raw JSON streaming)
  const displayText = useMemo(() => extractStreamDisplayText(text), [text]);

  // Track elapsed time for long operations
  const [elapsed, setElapsed] = React.useState(0);
  React.useEffect(() => {
    const t0 = Date.now();
    const iv = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(iv);
  }, []);

  return (
    <div className="flex items-start gap-3 max-w-4xl mx-auto" role="article" aria-label="AI is generating a response">
      <div className="w-8 h-8 mt-0.5 rounded-full bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-dark)] flex items-center justify-center shrink-0 text-white shadow-sm ai-avatar-ring">
        <span className="material-symbols-outlined text-[15px]">auto_awesome</span>
      </div>
      <div className="flex-1 min-w-0 space-y-2.5">
        {/* Status banner — always visible, shows what's happening */}
        <div className="streaming-status-bar inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--color-primary)]/[0.06] border border-[var(--color-primary)]/10">
          <span className="material-symbols-outlined text-sm text-[var(--color-primary)] streaming-status-icon">{statusIcon}</span>
          <span className="text-[11px] font-medium text-[var(--color-primary)]">{statusLabel}</span>
          <span className="streaming-progress-bar" />
          {elapsed >= 3 && (
            <span className="text-[10px] text-[var(--color-text-faint)] tabular-nums">{elapsed}s</span>
          )}
        </div>

        {/* Message bubble with streaming content */}
        <div className="chat-bubble bg-[var(--color-surface)] px-4 py-3 rounded-2xl rounded-tl-sm border border-[var(--color-primary)]/15 shadow-sm max-w-[75%]" style={{ boxShadow: '0 0 0 1px rgba(25,120,229,0.06), 0 2px 12px -2px rgba(25,120,229,0.08)' }}>
          {displayText ? (
            <MarkdownRenderer content={displayText} className="stream-cursor" />
          ) : (
            <div className="flex items-center gap-2.5 py-0.5">
              <div className="flex items-center gap-1.5">
                <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
              </div>
              <span className="text-[11px] text-[var(--color-text-faint)]">Thinking...</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FollowUpChips({ items, onSelect }: { items: string[]; onSelect: (msg: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-2.5 max-w-4xl mx-auto pl-[2.75rem] followup-bar-enter">
      {items.map((text, i) => (
        <button key={text} onClick={() => onSelect(text)}
          className="chat-followup-chip group inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] text-[13px] font-medium text-[var(--color-heading)]"
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <span className="material-symbols-outlined text-xs text-[var(--color-text-faint)] group-hover:text-[var(--color-primary)] transition-colors">arrow_forward</span>
          <span className="group-hover:text-[var(--color-primary)] transition-colors">{text}</span>
        </button>
      ))}
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Maps API GET /conversations/:id/messages response items to frontend ChatMessage shape.
 *  API contract: all fields are snake_case, card_data is already a parsed object. */
function mapApiMessages(items: any[]): ChatMessage[] {
  return items.map((m: any) => ({
    id: m.id,
    role: m.role,
    text: m.content,
    timestamp: new Date(m.created_at).getTime(),
    card_data: m.card_data ?? null,
    emotion: m.emotion ?? null,
    _setup_state: m.setup_state ?? null,
  }));
}

function notifySidebar() {
  if ((window as any).__loadChatConversations) (window as any).__loadChatConversations();
  window.dispatchEvent(new CustomEvent('chat:conversations-changed'));
}

function getUrlParams(): Record<string, string | null> {
  if (typeof window === 'undefined') return {};
  const p = new URLSearchParams(window.location.search);
  return {
    intent: p.get('intent'),
    ticker: p.get('ticker'),
    goal: p.get('goal'),
    strategy: p.get('strategy') ?? p.get('strategy_id'),
    from: p.get('from'),
    source: p.get('source'),
    conv: p.get('conv'),
  };
}

// ─── Main Component ─────────────────────────────────────────────────────────

function ChatPanel(props: ChatPanelProps) {
  const urlParams = useMemo(getUrlParams, []);
  const demo = props.demo ?? false;
  const initialIntent = props.initialIntent ?? urlParams.intent ?? undefined;
  const initialTicker = props.initialTicker ?? urlParams.ticker ?? undefined;
  const initialGoal = props.initialGoal ?? urlParams.goal ?? undefined;
  const initialStrategy = props.initialStrategy ?? urlParams.strategy ?? undefined;
  const initialFrom = props.initialFrom ?? urlParams.from ?? undefined;
  const initialSource = props.initialSource ?? urlParams.source ?? undefined;
  const initialConvId = props.conversationId ?? urlParams.conv ?? null;

  const resolvedProps = useMemo<ChatPanelProps>(() => ({
    ...props, initialIntent, initialTicker, initialGoal, initialStrategy, initialFrom, initialSource,
  }), [initialIntent, initialTicker, initialGoal, initialStrategy, initialFrom, initialSource]);

  // ─── Reducer state ─────────────────────────────────────────────────────
  const [state, dispatch] = useReducer(chatReducer, {
    messages: [],
    input: '',
    convId: initialConvId,
    loading: false,
    streaming: false,
    streamText: '',
    apiReady: false,
    setupState: null,
    followUps: [],
    showBanner: !!initialIntent,
    error: null,
    loadingConvId: null,
    serverState: {},
    streamCards: [],
    streamCardsFinalized: false,
    cardEntities: new Map(),
  });

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const normalizerRef = useRef<StreamNormalizer | null>(null);
  const streamCardsRef = useRef<Array<Record<string, unknown>>>([]);
  /** Two-phase card entities ref — synced from state to avoid stale closures in stream callbacks */
  const cardEntitiesRef = useRef<Map<string, CardEntityState>>(new Map());

  const doSendRef = useRef<(text?: string, formData?: Record<string, unknown>) => void>(() => {});
  const apiReadyRef = useRef(false);
  /** Re-entry guard: prevents duplicate sends when useCallback recreates during state transitions */
  const sendingRef = useRef(false);
  /** Tracks conversation_id received from stream session event (available before stream.done) */
  const streamConvIdRef = useRef<string | null>(null);
  /** Tracks the latest conversation load request to prevent stale responses from overwriting */
  const loadConvIdRef = useRef<string | null>(null);
  apiReadyRef.current = state.apiReady;

  const showWelcome = state.messages.length === 0 && !state.loading && !state.streaming;

  // ─── API readiness check (auth is handled globally by ProdLayout) ──────
  useEffect(() => {
    if (demo) return;
    let cancelled = false;

    // Listen for global auth-ready event from ProdLayout
    const onReady = () => { if (!cancelled) dispatch({ type: 'API_READY' }); };
    window.addEventListener('chat:api-ready', onReady);

    // Retry /me check with backoff — ProdLayout's auto-login may still be in progress
    const apiUrl = document.querySelector('meta[name="api-base-url"]')?.getAttribute('content') ?? 'http://localhost:3001';
    const checkAuth = (attempt: number) => {
      if (cancelled || isSessionDead()) return;
      fetch(`${apiUrl}/v3/identity/me`, { credentials: 'include' })
        .then(r => {
          if (r.ok && !cancelled) {
            dispatch({ type: 'API_READY' });
          } else if (r.status === 401) {
            // Bug fix (HIGH-9): a 401 here means the user is genuinely logged out (or
            // their token expired). Previously this was treated as "API not ready" and
            // we retried 5 times to no effect. Now: trigger the global auth recovery flow
            // so the user gets redirected to login instead of silently sitting in skeleton.
            reportAuthFailure();
            return;
          } else if (r.status === 429) {
            // Rate limited — stop retrying
            return;
          } else if (attempt < 5 && !cancelled && !isSessionDead()) {
            // Retry — auto-login may still be completing
            setTimeout(() => checkAuth(attempt + 1), 1000 * attempt);
          }
        })
        .catch(() => {
          if (attempt < 5 && !cancelled && !isSessionDead()) {
            setTimeout(() => checkAuth(attempt + 1), 1000 * attempt);
          }
        });
    };
    checkAuth(1);

    return () => { cancelled = true; window.removeEventListener('chat:api-ready', onReady); };
  }, [demo]);

  // ─── API health watchdog (auto-reconnect) ──────────────────────────────
  useEffect(() => {
    if (demo) return;
    const apiUrl = document.querySelector('meta[name="api-base-url"]')?.getAttribute('content') ?? 'http://localhost:3001';
    let consecutive_fails = 0;

    const check = async () => {
      try {
        const r = await fetch(`${apiUrl}/v3/health`, { signal: AbortSignal.timeout(3000) });
        if (r.ok) {
          if (consecutive_fails > 0) {
            console.log(`[chat] API reconnected after ${consecutive_fails} failures`);
            // Re-authenticate if we lost connection
            if (!state.apiReady) {
              const me = await fetch(`${apiUrl}/v3/identity/me`, { credentials: 'include' });
              if (me.ok) {
                dispatch({ type: 'API_READY' });
                notifySidebar();
                window.dispatchEvent(new CustomEvent('chat:api-ready'));
              }
            }
            (window as any).showToast?.('AI service reconnected', 'success');
          }
          consecutive_fails = 0;
        } else {
          consecutive_fails++;
        }
      } catch {
        consecutive_fails++;
        if (consecutive_fails === 2) {
          (window as any).showToast?.('AI service connection lost — retrying...', 'warning');
        }
      }
    };

    // Check every 30s (lightweight — only hits /health)
    const interval = setInterval(check, 30_000);
    return () => clearInterval(interval);
  }, [demo, state.apiReady]);

  // ─── Load conversation when convId changes (after auth) ────────────────
  useEffect(() => {
    if (!state.convId || demo || !state.apiReady) return;
    if (state.messages.length > 0) return; // Already have messages
    if (state.loadingConvId === state.convId) return; // Already loading this one

    const convIdToLoad = state.convId;
    loadConvIdRef.current = convIdToLoad; // Track latest request
    dispatch({ type: 'LOAD_CONV_START', convId: convIdToLoad });

    (async () => {
      try {
        const result = await api.conversations.getMessages(convIdToLoad, 1, 100);
        // Guard: discard stale response if user navigated to a different conversation
        if (loadConvIdRef.current !== convIdToLoad) return;
        const loaded = mapApiMessages(result.items);
        const lastState = [...loaded].reverse().find(m => m.role === 'assistant' && m._setup_state)?._setup_state;
        dispatch({ type: 'LOAD_CONV_DONE', convId: convIdToLoad, messages: loaded, setupState: lastState ?? undefined });
      } catch {
        if (loadConvIdRef.current !== convIdToLoad) return;
        dispatch({ type: 'LOAD_CONV_FAIL', convId: convIdToLoad });
      }
    })();
  }, [state.convId, state.apiReady]);

  // ─── Auto-fill from URL intent (user-initiated, once) ─────────────────
  useEffect(() => {
    if (!initialIntent || initialSource === 'system') return;
    if (CONTEXT_PROMPTS[initialIntent]) {
      dispatch({ type: 'SET_INPUT', text: CONTEXT_PROMPTS[initialIntent]!(resolvedProps) });
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, []);

  // ─── System entry (after auth) ─────────────────────────────────────────
  useEffect(() => {
    if (!initialIntent || initialSource !== 'system' || !state.apiReady) return;
    if (state.messages.length > 0) return;

    (async () => {
      try {
        const params: Record<string, string> = {};
        if (initialTicker) params.ticker = initialTicker;
        if (initialGoal) params.goal = initialGoal;
        if (initialStrategy) params.strategy = initialStrategy;
        if (initialFrom) params.from = initialFrom;

        const result = await api.chat.systemEntry(initialIntent, params, state.convId ?? undefined);
        if (result.conversation_id) {
          window.history.replaceState({}, '', '/chat?conv=' + result.conversation_id);
          notifySidebar();
        }
        dispatch({
          type: 'SYSTEM_ENTRY_DONE',
          convId: result.conversation_id,
          messages: [
            { id: `msg-${Date.now()}-user`, role: 'user', text: result.user_message, timestamp: Date.now() },
            { id: `msg-${Date.now()}-ai`, role: 'assistant', text: result.response_text, timestamp: Date.now(), card_data: (result.card_data as unknown as CardData) ?? null },
          ],
        });
      } catch {
        if (CONTEXT_PROMPTS[initialIntent]) {
          dispatch({ type: 'SET_INPUT', text: CONTEXT_PROMPTS[initialIntent]!(resolvedProps) });
        }
      }
    })();
  }, [state.apiReady]);

  // ─── Sidebar events ────────────────────────────────────────────────────
  useEffect(() => {
    const handleNewConv = (e: Event) => {
      const convId = (e as CustomEvent).detail?.convId ?? null;
      dispatch({ type: 'NEW_CONVERSATION' });
      cardStateBridge.clear(); // S3-4: Reset cross-turn state on new conversation
      if (convId) {
        // Pre-created conversation — set convId so first message uses it
        setTimeout(() => dispatch({ type: 'SET_CONV_ID', convId }), 0);
      }
      inputRef.current?.focus();
    };
    const handleLoadConv = (e: Event) => {
      const id = (e as CustomEvent).detail?.id;
      if (!id) return;
      loadConvIdRef.current = id; // Track latest request — prevents stale responses
      dispatch({ type: 'NEW_CONVERSATION' }); // Clear first
      cardStateBridge.clear(); // S3-4: Reset cross-turn state on conversation load
      // Use setTimeout to ensure NEW_CONVERSATION is processed before loading
      setTimeout(() => {
        dispatch({ type: 'LOAD_CONV_START', convId: id });
        (async () => {
          try {
            const result = await api.conversations.getMessages(id, 1, 100);
            // Guard: discard stale response if user switched conversations
            if (loadConvIdRef.current !== id) return;
            const loaded = mapApiMessages(result.items);
            const lastState = [...loaded].reverse().find(m => m.role === 'assistant' && m._setup_state)?._setup_state;
            dispatch({ type: 'LOAD_CONV_DONE', convId: id, messages: loaded, setupState: lastState ?? undefined });
          } catch {
            if (loadConvIdRef.current !== id) return;
            dispatch({ type: 'LOAD_CONV_FAIL', convId: id });
          }
        })();
      }, 0);
    };
    // Card action buttons dispatch this to send a message (uses ref for latest doSend)
    const handleCardMessage = (e: Event) => {
      const msg = (e as CustomEvent).detail?.message;
      if (msg) doSendRef.current(msg);
    };
    // Interactive card forms dispatch this with structured form data
    const handleCardFormSubmit = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail?.card_type || !detail?.form_data) return;
      const cardType = detail.card_type as string;
      const formData = detail.form_data as Record<string, unknown>;
      // Build a human-readable summary for the chat message
      const summary = Object.entries(formData)
        .filter(([, v]) => v != null && v !== '')
        .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
        .join(', ');
      const msg = `[Form: ${cardType}] ${summary}`;
      doSendRef.current(msg, { _form_type: cardType, ...formData });
    };
    window.addEventListener('chat:new-conversation', handleNewConv);
    window.addEventListener('chat:load-conversation', handleLoadConv);
    window.addEventListener('card:send-message', handleCardMessage);
    window.addEventListener('card:form-submit', handleCardFormSubmit);
    return () => {
      window.removeEventListener('chat:new-conversation', handleNewConv);
      window.removeEventListener('chat:load-conversation', handleLoadConv);
      window.removeEventListener('card:send-message', handleCardMessage);
      window.removeEventListener('card:form-submit', handleCardFormSubmit);
    };
  }, []);

  // ─── Auto scroll ───────────────────────────────────────────────────────
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [state.messages, state.loading, state.streaming, state.streamText]);

  // ─── Action delegation for card buttons ────────────────────────────────
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const onClick = async (e: MouseEvent) => {
      const btn = (e.target as HTMLElement).closest('[data-action-type]') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      const actionType = btn.dataset.actionType!;
      const apiUrl = document.querySelector('meta[name="api-base-url"]')?.getAttribute('content') ?? 'http://localhost:3001';
      const cardId = btn.closest('[data-card-id]')?.getAttribute('data-card-id') ?? '';
      const resolvedCard = cardId ? cardDataStore.get(cardId) : null;
      const originalText = btn.textContent ?? '';
      btn.disabled = true;
      btn.innerHTML = '<span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current"></span>';
      try {
        await handleAction(actionType, {
          btn, apiUrl, headers: { 'Content-Type': 'application/json' },
          cardData: resolvedCard,
          sendMessage: (msg: string) => doSend(msg, undefined),
          showToast: (window as any).showToast,
        });
      } catch {
        btn.textContent = originalText;
        btn.disabled = false;
        (window as any).showToast?.('操作失败，请重试', 'error');
      }
    };
    container.addEventListener('click', onClick);
    return () => container.removeEventListener('click', onClick);
  }, []);

  // ─── Send message ──────────────────────────────────────────────────────
  const doSend = useCallback(async (overrideText?: string, formData?: Record<string, unknown>) => {
    // Read input from ref to avoid stale closure
    const text = (overrideText ?? inputRef.current?.value ?? '').trim();
    // Use ref-based guard instead of state.loading/state.streaming to prevent
    // duplicate sends caused by useCallback recreation during state transitions
    if (!text || sendingRef.current) return;
    sendingRef.current = true;

    abortRef.current?.abort();
    abortRef.current = new AbortController();

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-user`, role: 'user', text, timestamp: Date.now(),
    };
    dispatch({ type: 'SEND_START', userMsg });

    const intentKey = detectIntent(text);
    const followUps = intentKey ? (FOLLOW_UP_MAP[intentKey] ?? DEFAULT_FOLLOW_UPS) : DEFAULT_FOLLOW_UPS;

    if (demo || !apiReadyRef.current) {
      const responseText = getIntro(intentKey, text);
      await new Promise((r) => setTimeout(r, 600));
      dispatch({
        type: 'SEND_DEMO_FALLBACK',
        assistantMsg: { id: `msg-${Date.now()}-ai`, role: 'assistant', text: responseText, timestamp: Date.now() },
        followUps,
      });
      sendingRef.current = false;
      return;
    }

    // ─── Primary path: SSE Streaming via StreamNormalizer ────────────────
    // Abort any previous normalizer (barge-in support)
    normalizerRef.current?.abort();
    streamConvIdRef.current = null; // Reset for new stream
    console.log('[chat] Creating StreamNormalizer, apiReady:', state.apiReady);
    const normalizer = new StreamNormalizer((event) => {
      console.log('[chat] StreamNormalizer event:', event.type);
      // Route normalized events to the state machine
      if (event.type === 'stream.done') {
        // Bug fix (P0-2): use streamConvIdRef (locked at stream.session) instead of state.convId.
        // If the user navigated to another conversation mid-stream, state.convId reflects the NEW
        // conversation, causing the AI reply + history.replaceState to land on the wrong target.
        // streamConvIdRef.current is captured at stream.session and stays stable for THIS stream.
        const streamConvId = streamConvIdRef.current ?? (event as any).conversation_id ?? null;
        const convId = streamConvId ?? state.convId ?? '';
        const isFirstMessage = state.messages.length <= 1; // 1 = user msg just added

        // Only mutate URL / sidebar if the user is still on the conversation that produced this stream.
        const userStillOnThisConv = !state.convId || state.convId === streamConvId;
        const isNewConv = !!(convId && convId !== state.convId);
        if (isNewConv && userStillOnThisConv) {
          window.history.replaceState({}, '', '/chat?conv=' + convId);
        }
        // Auto-rename on first message — also gated on user still being here
        if (isFirstMessage && convId && userStillOnThisConv) {
          const title = text.length > 40 ? text.slice(0, 40) + '...' : text;
          const apiUrl = document.querySelector('meta[name="api-base-url"]')?.getAttribute('content') ?? 'http://localhost:3001';
          fetch(`${apiUrl}/v3/conversations/${convId}`, {
            method: 'PATCH', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title }),
          }).finally(() => setTimeout(notifySidebar, 100));
        } else if (isNewConv && userStillOnThisConv) {
          setTimeout(notifySidebar, 300);
        }
      }

      // Dispatch to state machine (handles STREAM_START, STREAM_CHUNK, STREAM_DONE, etc.)
      switch (event.type) {
        case 'stream.start':
          // Bug fix (M19): cardEntitiesRef + streamCardsRef must be cleared synchronously
          // alongside the dispatch — the reducer clears state.cardEntities, but until React
          // re-renders, callbacks that read the REF (e.g. immediately-arriving stream.card_shell)
          // would see stale entries from the previous turn.
          cardEntitiesRef.current = new Map();
          streamCardsRef.current = [];
          dispatch({ type: 'STREAM_START' } as any);
          break;
        case 'stream.session':
          // Track conversation_id early (before stream.done) so error fallback can reuse it
          streamConvIdRef.current = (event as any).conversation_id ?? null;
          break;
        case 'stream.text':
          dispatch({ type: 'STREAM_CHUNK', text: (event as any).text } as any);
          break;
        case 'stream.emotion':
          // Store emotion for the assistant message
          break;
        case 'stream.card': {
          // Two-phase mode: skip legacy card accumulation when card entities are active
          // The card_data event will fill the entity; legacy card would cause duplicates
          // Use ref (not state) to avoid stale closure — state.cardEntities may not reflect latest dispatches
          if (cardEntitiesRef.current.size > 0) {
            console.log('[chat] Skipping legacy stream.card — two-phase card entities active');
            break;
          }
          // S1-2: Structured card event from HSM pipeline — accumulate for stream.done
          // S3-4: Check cross-turn update before accumulating
          const cardEvt = event as any;
          const cardPayload = {
            card_type: cardEvt.card_type,
            title: cardEvt.title ?? '',
            subtitle: cardEvt.subtitle,
            data: cardEvt.data ?? {},
            suggested_actions: cardEvt.suggested_actions,
          };
          // Try cross-turn update first (updates existing card in-place)
          const wasCrossTurnUpdate = cardStateBridge.pushUpdate(cardEvt.card_type, cardEvt.data ?? {});
          if (!wasCrossTurnUpdate) {
            // P3-3: Deduplicate by card_type — replace existing card of same type
            const existingIdx = streamCardsRef.current.findIndex(
              (c) => c.card_type === cardEvt.card_type,
            );
            if (existingIdx !== -1) {
              streamCardsRef.current[existingIdx] = cardPayload;
            } else {
              streamCardsRef.current.push(cardPayload);
            }
          }
          break;
        }
        // P02-S8-T11: Multi-card SSE protocol events → dispatch to reducer
        case 'stream.card_directive': {
          const cde = event as any;
          dispatch({
            type: 'STREAM_CARD_DIRECTIVE',
            directive: cde.directive,
            slot: cde.slot,
            card_type: cde.card_type,
            data: cde.data,
          } as any);
          break;
        }
        case 'stream.cards_complete': {
          const cce = event as any;
          dispatch({ type: 'STREAM_CARDS_COMPLETE', total: cce.total } as any);
          break;
        }
        case 'stream.card_patch': {
          const cpe = event as any;
          dispatch({
            type: 'STREAM_CARD_PATCH',
            slot: cpe.slot,
            patch: cpe.patch,
          } as any);
          break;
        }

        // ── Two-phase card events (FF_TWO_PHASE_CARDS) ──

        case 'stream.card_shell': {
          const she = event as any;
          const shellEntity: CardEntityState = {
            card_id: she.card_id,
            card_type: she.card_type,
            title: she.title ?? '',
            subtitle: she.subtitle ?? null,
            status: 'shell' as const,
            shell_data: she.shell_data ?? {},
            full_data: null,
            expected_fields: she.expected_fields ?? [],
          };
          // Sync ref immediately (avoids stale closure in stream.done)
          cardEntitiesRef.current.set(she.card_id, shellEntity);
          dispatch({ type: 'CARD_SHELL', entity: shellEntity } as any);
          break;
        }

        case 'stream.card_data': {
          const cde = event as any;
          // Sync ref immediately (avoids stale closure in stream.done)
          const existing = cardEntitiesRef.current.get(cde.card_id);
          if (existing) {
            cardEntitiesRef.current.set(cde.card_id, {
              ...existing,
              status: 'ready',
              full_data: cde.data ?? {},
              ...(cde.title ? { title: cde.title } : {}),
              ...(cde.subtitle ? { subtitle: cde.subtitle } : {}),
            });
          }
          dispatch({
            type: 'CARD_DATA',
            card_id: cde.card_id,
            data: cde.data ?? {},
            data_source: cde.data_source ?? 'unknown',
            title: cde.title,
            subtitle: cde.subtitle,
          } as any);
          break;
        }

        case 'stream.card_update': {
          // Continuous form collection: update existing form card with new CFC data
          const upd = event as any;
          dispatch({
            type: 'CARD_UPDATE',
            card_type: upd.card_type,
            data: upd.data ?? {},
          } as any);
          break;
        }

        case 'stream.done': {
          const doneEvt = event as any;

          // ── Build allCards: two-phase entities FIRST, then legacy fallback ──
          // Read from ref (not state) to avoid stale closure issues
          const twoPhaseCards: Array<Record<string, unknown>> = [];
          for (const entity of cardEntitiesRef.current.values()) {
            if (entity.status === 'ready' && entity.full_data) {
              twoPhaseCards.push({
                card_type: entity.card_type,
                card_id: entity.card_id,
                title: entity.title,
                subtitle: entity.subtitle,
                data: entity.full_data,
                _two_phase: true,
              });
            }
          }

          // Bug fix (HIGH-7): previously, if ANY two-phase card existed we discarded the
          // entire legacy streamCardsRef array — even non-overlapping legacy cards
          // disappeared silently. Now: start with two-phase cards (primary source) and
          // append any legacy cards whose card_type isn't already represented.
          const allCards: Array<Record<string, unknown>> = [...twoPhaseCards];
          if (twoPhaseCards.length > 0) {
            const seenTypes = new Set(twoPhaseCards.map((c) => c.card_type));
            for (const legacy of streamCardsRef.current) {
              if (!seenTypes.has(legacy.card_type)) {
                allCards.push(legacy);
                seenTypes.add(legacy.card_type);
              }
            }
          } else {
            allCards.push(...streamCardsRef.current);
          }

          // P3-4: Merge done event's card_data if it's a new card_type not yet in allCards
          const doneCard = doneEvt.card_data as Record<string, unknown> | null | undefined;
          if (doneCard && doneCard.card_type) {
            const alreadyHas = allCards.some((c) => c.card_type === doneCard.card_type);
            if (!alreadyHas) {
              allCards.push(doneCard);
            }
          }

          // Use last structured card as primary card_data (backward compat)
          const cardFromStream = allCards.length > 0
            ? allCards[allCards.length - 1]
            : null;
          // Robust data extraction: handle both nested { data: {...} } and flat card structures
          // where the AI puts fields at the top level instead of inside a `data` sub-object
          let cardStreamData: Record<string, unknown> = {};
          if (cardFromStream) {
            if (cardFromStream.data && typeof cardFromStream.data === 'object' && Object.keys(cardFromStream.data as object).length > 0) {
              cardStreamData = cardFromStream.data as Record<string, unknown>;
            } else {
              // Flat card_data: extract all non-meta fields as data
              const { card_type: _ct, title: _t, subtitle: _st, card_id: _ci, _two_phase: _tp, suggested_actions: _sa, _fallback: _fb, _data_source: _ds, ...rest } = cardFromStream;
              if (Object.keys(rest).length > 0) cardStreamData = rest;
            }
          }
          const finalCardData = cardFromStream
            ? { card_type: cardFromStream.card_type, title: cardFromStream.title ?? '', data: cardStreamData, card_id: (cardFromStream as any).card_id }
            : null;
          const assistantMsg: any = {
            id: `msg-${Date.now()}-ai`, role: 'assistant',
            text: doneEvt.fullText ?? '',
            timestamp: Date.now(),
            card_data: finalCardData as CardData ?? null,
            emotion: doneEvt.emotion ?? null,
            // S2-3: Pass suggested_actions from server
            suggested_actions: doneEvt.suggested_actions ?? null,
          };
          // S2-5: Attach all cards for multi-card rendering
          if (allCards.length > 1) {
            assistantMsg._cards = allCards;
          }
          dispatch({
            type: 'STREAM_DONE',
            assistantMsg,
            convId: doneEvt.conversation_id ?? state.convId ?? '',
            followUps,
          } as any);
          streamCardsRef.current = [];
          cardEntitiesRef.current = new Map();
          sendingRef.current = false;
          break;
        }
        case 'stream.error': {
          const errEvt = event as any;
          console.warn('[chat] Stream error, falling back to non-streaming:', errEvt.message);
          // Reset streaming state, keep loading=true for the fallback API call
          dispatch({ type: 'STREAM_CANCEL' } as any);
          // P3-1: Clear accumulated stream cards on cancel to prevent stale cards
          streamCardsRef.current = [];
          cardEntitiesRef.current = new Map();
          // Use conversation_id from stream session event (if received) to avoid creating a duplicate conversation
          const fallbackConvId = streamConvIdRef.current ?? state.convId ?? undefined;
          // Merge _stream_retry flag into formData so backend skips user message re-persistence
          const retryFormData = fallbackConvId && fallbackConvId !== state.convId
            ? { ...(formData ?? {}), _stream_retry: true }
            : formData;
          // Fallback to non-streaming API call
          api.chat.send(text, fallbackConvId, state.setupState ?? undefined, retryFormData)
            .then((result) => {
              dispatch({
                type: 'SEND_SUCCESS',
                assistantMsg: {
                  id: `msg-${Date.now()}-ai`, role: 'assistant', text: result.response_text, timestamp: Date.now(),
                  card_data: (result.card_data as unknown as CardData) ?? null, emotion: result.emotion,
                  _setup_state: result._setup_state, suggested_actions: result.suggested_actions as unknown as ActionButton[],
                },
                convId: result.conversation_id ?? state.convId ?? '',
                setupState: result._setup_state,
                followUps,
              });
              const cid = result.conversation_id ?? state.convId ?? '';
              if (cid && cid !== state.convId) {
                window.history.replaceState({}, '', '/chat?conv=' + cid);
                setTimeout(notifySidebar, 300);
              }
            })
            .catch(() => {
              const responseText = getIntro(intentKey, text);
              dispatch({
                type: 'SEND_DEMO_FALLBACK',
                assistantMsg: { id: `msg-${Date.now()}-ai`, role: 'assistant', text: responseText, timestamp: Date.now() },
                followUps,
                error: errEvt.message ?? 'AI service unavailable',
              });
              (window as any).showToast?.('AI 服务暂时不可用，使用演示数据', 'warning');
            })
            .finally(() => { sendingRef.current = false; });
          break;
        }
        case 'state.update': {
          // S2-2: Mirror server state for HSM-aware UI rendering (dispatch to trigger re-render)
          const stateEvt = event as any;
          dispatch({
            type: 'SERVER_STATE_UPDATE',
            serverState: {
              core_state: stateEvt.core_state,
              active_flow: stateEvt.active_flow,
            },
          } as any);
          break;
        }
        default:
          break;
      }
    });

    normalizerRef.current = normalizer;
    normalizer.connect(text, state.convId ?? undefined, state.setupState ?? undefined, formData);

    // Bug fix (M23): hard timeout for streams that hang (AI provider stuck, network limbo).
    // Without this the user sees "Generating response... 300s" with no recovery path.
    // 120s is generous for long card pipelines but well under typical browser timeouts.
    const STREAM_HARD_TIMEOUT_MS = 120_000;
    const timeoutId = setTimeout(() => {
      if (normalizerRef.current === normalizer) {
        console.warn('[ChatPanel] stream hard timeout — aborting after', STREAM_HARD_TIMEOUT_MS, 'ms');
        normalizer.abort();
        (window as any).showToast?.('回复超时，已取消。请重试。', 'warning');
      }
    }, STREAM_HARD_TIMEOUT_MS);
    // Clear timeout when this normalizer is replaced or when stream completes naturally.
    // We hook into abort()/disconnect by attaching to the controller's signal indirectly:
    // store the timeout id so handleStop and the next doSend can clear it.
    (normalizer as unknown as { _timeoutId?: ReturnType<typeof setTimeout> })._timeoutId = timeoutId;
  // Note: state.loading and state.streaming intentionally excluded — using sendingRef
  // re-entry guard instead to prevent duplicate sends from useCallback recreation
  }, [demo, state.apiReady, state.convId, state.setupState]);

  // Keep ref current so event listeners always call the latest doSend
  doSendRef.current = doSend;

  const handleSend = useCallback(() => doSend(), [doSend]);
  /** Abort the current stream — barge-in / stop generation */
  const handleStop = useCallback(() => {
    // P3-1: Clear accumulated stream cards on manual stop
    streamCardsRef.current = [];
    const n = normalizerRef.current;
    n?.abort();
    // Bug fix (M23 cleanup): clear the hard-timeout we registered in doSend so it doesn't
    // fire later and show a stale "回复超时" toast.
    const tid = (n as unknown as { _timeoutId?: ReturnType<typeof setTimeout> } | null)?._timeoutId;
    if (tid) clearTimeout(tid);
    normalizerRef.current = null;
    // NOTE: Do NOT clear cardEntitiesRef here — the AbortError-synthesized stream.done
    // handler needs to read it to preserve any ready card entities. The stream.done
    // handler (line ~1251) clears it after building the final message.
    // Reset re-entry guard so user can send again after stopping
    sendingRef.current = false;
  }, []);
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }, [handleSend]);
  const handleChipSelect = useCallback(async (prompt: string, intent?: string) => {
    // If intent is provided and API is ready, use system-entry (zero AI tokens, returns form card)
    if (intent && state.apiReady && !demo) {
      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-user`, role: 'user', text: prompt, timestamp: Date.now(),
      };
      dispatch({ type: 'SEND_START', userMsg });
      try {
        const result = await api.chat.systemEntry(intent, {}, state.convId ?? undefined);
        const convId = result.conversation_id ?? state.convId ?? '';
        const isNewConv = !!(convId && convId !== state.convId);
        if (isNewConv) {
          window.history.replaceState({}, '', '/chat?conv=' + convId);
        }
        dispatch({
          type: 'SEND_SUCCESS',
          assistantMsg: {
            id: `msg-${Date.now()}-ai`, role: 'assistant', text: result.response_text, timestamp: Date.now(),
            card_data: (result.card_data as unknown as CardData) ?? null,
            suggested_actions: result.suggested_actions as unknown as ActionButton[],
          },
          convId,
          setupState: result.session_state,
          followUps: [],
        });
        if (isNewConv) setTimeout(notifySidebar, 300);
      } catch (err) {
        console.warn('[chat] systemEntry failed, falling back to text input:', err);
        dispatch({ type: 'SET_INPUT', text: prompt });
        setTimeout(() => inputRef.current?.focus(), 50);
      }
      return;
    }
    // Fallback: populate input for user to send manually
    dispatch({ type: 'SET_INPUT', text: prompt });
    setTimeout(() => inputRef.current?.focus(), 50);
  }, [demo, state.apiReady, state.convId]);

  // ─── Render ────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full">
      {/* Sub-header */}
      {!showWelcome && (
        <div className="flex items-center justify-between px-5 lg:px-6 py-2.5 border-b border-[var(--color-border)] chat-glass">
          <div className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-lg bg-[var(--color-primary)]/10 flex items-center justify-center">
              <span className="material-symbols-outlined text-sm text-[var(--color-primary)]">chat</span>
            </div>
            <span className="text-sm font-semibold text-[var(--color-heading)] truncate max-w-[200px] lg:max-w-[300px]">
              {state.messages.length > 0 && state.messages[0]!.role === 'user'
                ? (state.messages[0]!.text.length > 30 ? state.messages[0]!.text.slice(0, 30) + '...' : state.messages[0]!.text)
                : 'New Conversation'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full ${state.apiReady ? 'bg-[var(--color-accent)]/10' : 'bg-[var(--color-surface-raised)]'}`}>
              <div className={`w-1.5 h-1.5 rounded-full ${state.apiReady ? 'bg-[var(--color-accent)] animate-pulse' : 'bg-[var(--color-text-faint)]'}`} />
              <span className={`text-[10px] font-semibold uppercase tracking-wide ${state.apiReady ? 'text-[var(--color-accent)]' : 'text-[var(--color-text-faint)]'}`}>
                {state.apiReady ? 'Live' : 'Demo'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Context banner */}
      {state.showBanner && initialIntent && (
        <ContextBanner intent={initialIntent} from={initialFrom} ticker={initialTicker} goal={initialGoal} strategy={initialStrategy}
          onDismiss={() => dispatch({ type: 'SET_BANNER', show: false })} />
      )}

      {/* Error banner */}
      {state.error && (
        <div className="banner-enter flex items-center gap-2.5 px-5 py-2.5 bg-gradient-to-r from-[var(--color-warning)]/8 via-[var(--color-warning)]/4 to-transparent border-b border-[var(--color-warning)]/15 text-xs">
          <div className="w-6 h-6 rounded-md bg-[var(--color-warning)]/12 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[var(--color-warning)] text-sm">warning</span>
          </div>
          <span className="text-[var(--color-warning)] font-medium">{state.error}</span>
          <button onClick={() => dispatch({ type: 'CLEAR_ERROR' })} className="ml-auto w-6 h-6 rounded-md flex items-center justify-center text-[var(--color-text-muted)] hover:text-[var(--color-heading)] hover:bg-[var(--color-surface-raised)] transition-all">
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Messages area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto scroll-smooth px-4 lg:px-6 py-5 lg:py-6 space-y-5 lg:space-y-6" aria-live="polite" aria-label="Chat messages">
        {showWelcome && <WelcomeScreen onSelectChip={handleChipSelect} />}

        {state.messages.map((msg: ChatMessage) => (
          <LazyReveal key={msg.id}>
            {msg.role === 'user'
              ? <UserMessage text={msg.text} timestamp={msg.timestamp} />
              : <AssistantMessage msg={msg} apiReady={state.apiReady} onSendMessage={(text) => doSend(text)} />}
          </LazyReveal>
        ))}

        {state.streaming && <StreamingMessage text={state.streamText} serverState={state.serverState} />}

        {/* Two-phase card entities: skeleton (shell/loading) or full card (ready) */}
        {/* Gated on cardEntities.size only (not streaming) to avoid brief flash:
            STREAM_DONE clears cardEntities + streaming in the same reducer tick,
            so entities and the new message card swap atomically. */}
        {state.cardEntities.size > 0 && (
          <div className="px-4 lg:px-8 space-y-3">
            {[...state.cardEntities.values()].map((entity) => {
              if (entity.status === 'shell' || entity.status === 'loading') {
                return (
                  <CardSkeleton
                    key={entity.card_id}
                    card_id={entity.card_id}
                    card_type={entity.card_type}
                    title={entity.title}
                    subtitle={entity.subtitle}
                    shell_data={entity.shell_data}
                    expected_fields={entity.expected_fields}
                  />
                );
              }
              if (entity.status === 'ready' && entity.full_data) {
                // Entity is filled — render the full card immediately (no wait for stream.done)
                const cardId = generateCardId(entity.card_id);
                const cardData = {
                  card_type: entity.card_type,
                  title: entity.title,
                  subtitle: entity.subtitle ?? undefined,
                  data: entity.full_data as Record<string, unknown>,
                };
                cardDataStore.put(cardId, {
                  ...cardData,
                  timestamp: Date.now(),
                });
                return (
                  <div key={entity.card_id} className="card-reveal" data-card-id={cardId}>
                    <CardRenderer cardData={cardData as any} />
                  </div>
                );
              }
              return null;
            })}
          </div>
        )}

        {state.loading && !state.streaming && <TypingIndicator />}

        {!state.loading && !state.streaming && state.followUps.length > 0 && (
          <FollowUpChips items={state.followUps} onSelect={(text) => doSend(text)} />
        )}
      </div>

      {/* Input area */}
      <div className="border-t border-[var(--color-border)] chat-glass px-4 lg:px-8 py-4 relative">
        {/* Loading progress bar at top of input area */}
        {(state.loading || state.streaming) && (
          <div className="absolute top-0 left-0 right-0 h-[2px] overflow-hidden">
            <div className="chat-input-progress" />
          </div>
        )}
        <div className="max-w-4xl mx-auto">
          <div className={`chat-input-wrap flex items-end gap-3 rounded-2xl border bg-[var(--color-surface)] px-4 py-2 transition-all shadow-sm ${
            state.loading || state.streaming
              ? 'border-[var(--color-primary)]/20 bg-[var(--color-primary)]/[0.02]'
              : 'border-[var(--color-border)]'
          }`}>
            <textarea
              ref={inputRef}
              value={state.input}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
                dispatch({ type: 'SET_INPUT', text: e.target.value });
                e.target.style.height = 'auto';
                e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px';
              }}
              onKeyDown={handleKeyDown}
              placeholder={state.loading || state.streaming ? 'AI is generating a response...' : 'Message IntelliInvest AI...'}
              rows={1}
              className={`flex-1 resize-none bg-transparent px-1 py-2.5 text-[14px] leading-relaxed text-[var(--color-text)] placeholder-[var(--color-text-faint)] focus:outline-none ${
                state.loading || state.streaming ? 'opacity-50' : ''
              }`}
              disabled={state.loading || state.streaming}
              style={{ minHeight: '44px', maxHeight: '140px' }}
            />
            {state.loading || state.streaming ? (
              /* ── Stop button (active during generation) ── */
              <button
                onClick={handleStop}
                className="shrink-0 w-10 h-10 mb-0.5 rounded-xl flex items-center justify-center transition-all stop-btn-active group"
                aria-label="Stop generating"
                title="Stop generating"
              >
                <span className="stop-btn-icon" />
              </button>
            ) : (
              /* ── Send button (normal state) ── */
              <button
                onClick={handleSend}
                disabled={!state.input.trim()}
                className={`shrink-0 w-10 h-10 mb-0.5 rounded-xl flex items-center justify-center transition-all ${
                  state.input.trim()
                    ? 'bg-[var(--color-primary)] text-white shadow-md shadow-[var(--color-primary)]/25 send-btn-ready'
                    : 'bg-[var(--color-surface-raised)] text-[var(--color-text-faint)] cursor-not-allowed'
                }`}
                aria-label="Send message"
              >
                <span className="material-symbols-outlined text-base">arrow_upward</span>
              </button>
            )}
          </div>
          <p className="text-center text-[10px] text-[var(--color-text-faint)] mt-2.5 opacity-50">
            AI-powered financial guidance · Not financial advice · Always DYOR
          </p>
        </div>
      </div>
    </div>
  );
}

import { withErrorBoundary } from './ErrorBoundary';
export default withErrorBoundary(React.memo(ChatPanel), 'ChatPanel');
