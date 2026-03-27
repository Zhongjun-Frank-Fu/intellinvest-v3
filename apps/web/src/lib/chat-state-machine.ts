/**
 * Client Chat State Machine — Layer 1 (Client & UI Layer).
 *
 * Wraps the existing ChatPanel useReducer with a higher-level state machine
 * that mirrors server-side CoreState for UI rendering.
 *
 * Design principles:
 *   - Server owns the conversation state; client mirrors it for UI
 *   - Backward-compatible: same dispatch(ChatAction) API as the old reducer
 *   - Client phases are simpler than server states (UI concern only)
 *   - StreamNormalizer integration via event callbacks
 *
 * Migration: Replace `useReducer(chatReducer, init)` with `useChatStateMachine(init)`
 * in ChatPanel.tsx — all existing dispatch calls continue to work.
 */

import { useReducer, useCallback, useRef, useMemo } from 'react';
import type { NormalizedEvent } from './stream-normalizer';

// ─── Client Phase (UI-only state, simpler than server CoreState) ─────────────

export type ClientPhase =
  | 'idle'        // Waiting for user input
  | 'composing'   // User is typing
  | 'sending'     // Request sent, waiting for response
  | 'streaming'   // SSE stream active, receiving chunks
  | 'loading';    // Loading conversation history

// ─── Server State Mirror (synced from API responses) ─────────────────────────

export interface ServerStateMirror {
  /** Server's core_state (6 states) */
  core_state: string | null;
  /** Active flow ID on server */
  active_flow: string | null;
  /** Active page on server */
  active_page: string | null;
  /** Server turn counter */
  turn_id: number;
  /** Whether a tool call is in progress */
  tool_pending: boolean;
  /** Tool name if pending */
  tool_name: string | null;
}

// ─── Chat Message (same as ChatPanel) ────────────────────────────────────────

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  card_data?: Record<string, unknown> | null;
  emotion?: string | null;
  _setup_state?: Record<string, unknown> | null;
  suggested_actions?: Array<{ icon: string; label: string; href?: string; action_type?: string; primary?: boolean }>;
  isDemo?: boolean;
}

// ─── Extended State (ChatState + server mirror + phase) ──────────────────────

export interface ChatMachineState {
  // ── Existing ChatState fields (backward-compatible) ──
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
  loadingConvId: string | null;

  // ── HSM v2 additions ──
  /** Client UI phase */
  phase: ClientPhase;
  /** Mirror of server state for UI rendering */
  serverState: ServerStateMirror;
}

// ─── Actions (superset of existing ChatAction) ───────────────────────────────

export type ChatMachineAction =
  // Existing actions (backward-compatible)
  | { type: 'API_READY' }
  | { type: 'SET_INPUT'; text: string }
  | { type: 'SEND_START'; userMsg: ChatMessage }
  | { type: 'SEND_SUCCESS'; assistantMsg: ChatMessage; convId: string; setupState?: Record<string, unknown> | null; followUps: string[] }
  | { type: 'SEND_DEMO_FALLBACK'; assistantMsg: ChatMessage; followUps: string[]; error?: string }
  | { type: 'STREAM_START' }
  | { type: 'STREAM_CHUNK'; text: string }
  | { type: 'STREAM_DONE'; assistantMsg: ChatMessage; convId: string; followUps: string[] }
  | { type: 'LOAD_CONV_START'; convId: string }
  | { type: 'LOAD_CONV_DONE'; convId: string; messages: ChatMessage[]; setupState?: Record<string, unknown> | null }
  | { type: 'LOAD_CONV_FAIL'; convId: string }
  | { type: 'NEW_CONVERSATION' }
  | { type: 'SYSTEM_ENTRY_DONE'; messages: ChatMessage[]; convId: string }
  | { type: 'SET_BANNER'; show: boolean }
  | { type: 'CLEAR_ERROR' }
  // HSM v2 new actions
  | { type: 'SERVER_STATE_UPDATE'; state: Partial<ServerStateMirror> }
  | { type: 'TOOL_STATUS'; tool_name: string; request_id: string; status: 'start' | 'done' | 'error' }
  | { type: 'STREAM_EMOTION'; emotion: string };

// ─── Initial State ───────────────────────────────────────────────────────────

const INITIAL_SERVER_STATE: ServerStateMirror = {
  core_state: null,
  active_flow: null,
  active_page: null,
  turn_id: 0,
  tool_pending: false,
  tool_name: null,
};

export function createInitialMachineState(): ChatMachineState {
  return {
    messages: [],
    input: '',
    convId: null,
    loading: false,
    streaming: false,
    streamText: '',
    apiReady: false,
    setupState: null,
    followUps: [],
    showBanner: false,
    error: null,
    loadingConvId: null,
    phase: 'idle',
    serverState: { ...INITIAL_SERVER_STATE },
  };
}

// ─── Reducer ─────────────────────────────────────────────────────────────────

function derivePhase(state: ChatMachineState): ClientPhase {
  if (state.streaming) return 'streaming';
  if (state.loading && state.loadingConvId) return 'loading';
  if (state.loading) return 'sending';
  if (state.input.length > 0) return 'composing';
  return 'idle';
}

function chatMachineReducer(state: ChatMachineState, action: ChatMachineAction): ChatMachineState {
  let next: ChatMachineState;

  switch (action.type) {
    // ── Existing actions (1:1 mapping from old reducer) ──

    case 'API_READY':
      next = { ...state, apiReady: true };
      break;

    case 'SET_INPUT':
      next = { ...state, input: action.text };
      break;

    case 'SEND_START':
      next = {
        ...state,
        messages: [...state.messages, action.userMsg],
        input: '',
        loading: true,
        error: null,
        followUps: [],
      };
      break;

    case 'SEND_SUCCESS':
      next = {
        ...state,
        messages: [...state.messages, action.assistantMsg],
        convId: action.convId,
        loading: false,
        setupState: action.setupState !== undefined ? action.setupState : state.setupState,
        followUps: action.followUps,
      };
      break;

    case 'SEND_DEMO_FALLBACK':
      next = {
        ...state,
        messages: [...state.messages, { ...action.assistantMsg, isDemo: true }],
        loading: false,
        followUps: action.followUps,
        error: action.error ?? null,
      };
      break;

    case 'STREAM_START':
      next = { ...state, streaming: true, streamText: '' };
      break;

    case 'STREAM_CHUNK':
      next = { ...state, streamText: state.streamText + action.text };
      break;

    case 'STREAM_DONE':
      next = {
        ...state,
        messages: [...state.messages, action.assistantMsg],
        streaming: false,
        streamText: '',
        loading: false,
        convId: action.convId,
        followUps: action.followUps,
      };
      break;

    case 'LOAD_CONV_START':
      next = { ...state, loadingConvId: action.convId, loading: true, messages: [] };
      break;

    case 'LOAD_CONV_DONE':
      if (state.loadingConvId !== action.convId) return state;
      next = {
        ...state,
        messages: action.messages,
        convId: action.convId,
        loadingConvId: null,
        loading: false,
        setupState: action.setupState ?? null,
      };
      break;

    case 'LOAD_CONV_FAIL':
      if (state.loadingConvId !== action.convId) return state;
      next = { ...state, loadingConvId: null, loading: false };
      break;

    case 'NEW_CONVERSATION':
      next = {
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
        serverState: { ...INITIAL_SERVER_STATE },
      };
      break;

    case 'SYSTEM_ENTRY_DONE':
      next = {
        ...state,
        messages: action.messages,
        convId: action.convId,
        loading: false,
      };
      break;

    case 'SET_BANNER':
      next = { ...state, showBanner: action.show };
      break;

    case 'CLEAR_ERROR':
      next = { ...state, error: null };
      break;

    // ── HSM v2 new actions ──

    case 'SERVER_STATE_UPDATE':
      next = {
        ...state,
        serverState: { ...state.serverState, ...action.state },
      };
      break;

    case 'TOOL_STATUS':
      next = {
        ...state,
        serverState: {
          ...state.serverState,
          tool_pending: action.status === 'start',
          tool_name: action.status === 'start' ? action.tool_name : null,
        },
      };
      break;

    case 'STREAM_EMOTION':
      // Store emotion on the last assistant message or as pending
      next = state; // Emotion is informational, no state change needed yet
      break;

    default:
      return state;
  }

  // Derive phase from new state
  next.phase = derivePhase(next);
  return next;
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export interface ChatMachineHook {
  state: ChatMachineState;
  dispatch: React.Dispatch<ChatMachineAction>;
  /** Current client phase (derived) */
  phase: ClientPhase;
  /** Server state mirror */
  serverState: ServerStateMirror;
  /** Process a NormalizedEvent from StreamNormalizer */
  handleStreamEvent: (event: NormalizedEvent) => void;
  /** Whether the UI should show a "tool in progress" indicator */
  isToolPending: boolean;
  /** Whether the server is in a collecting/confirming flow */
  isInFlow: boolean;
}

/**
 * useChatStateMachine — Drop-in replacement for useReducer(chatReducer, init).
 *
 * Provides the same dispatch API plus:
 *   - phase: derived client UI phase
 *   - serverState: mirror of server-side HSM state
 *   - handleStreamEvent: callback for StreamNormalizer events
 *
 * Migration: Replace `const [state, dispatch] = useReducer(chatReducer, init)`
 * with `const { state, dispatch, phase } = useChatStateMachine()`
 */
export function useChatStateMachine(): ChatMachineHook {
  const [state, dispatch] = useReducer(chatMachineReducer, undefined, createInitialMachineState);
  const emotionRef = useRef<string | null>(null);

  const handleStreamEvent = useCallback((event: NormalizedEvent) => {
    switch (event.type) {
      case 'stream.start':
        dispatch({ type: 'STREAM_START' });
        break;

      case 'stream.text':
        dispatch({ type: 'STREAM_CHUNK', text: event.text });
        break;

      case 'stream.emotion':
        emotionRef.current = event.emotion;
        dispatch({ type: 'STREAM_EMOTION', emotion: event.emotion });
        break;

      case 'stream.done':
        dispatch({
          type: 'STREAM_DONE',
          assistantMsg: {
            id: `msg-${Date.now()}-ai`,
            role: 'assistant',
            text: event.fullText,
            timestamp: event.timestamp,
            card_data: event.card_data ?? null,
            emotion: emotionRef.current,
          },
          convId: event.conversation_id ?? state.convId ?? '',
          followUps: [],
        });
        emotionRef.current = null;
        break;

      case 'stream.error':
        dispatch({
          type: 'SEND_DEMO_FALLBACK',
          assistantMsg: {
            id: `msg-${Date.now()}-err`,
            role: 'assistant',
            text: `Error: ${event.message}`,
            timestamp: event.timestamp,
          },
          followUps: [],
          error: event.message,
        });
        break;

      case 'state.update':
        dispatch({
          type: 'SERVER_STATE_UPDATE',
          state: {
            core_state: event.core_state ?? undefined,
            active_flow: event.active_flow,
            active_page: event.active_page,
            turn_id: event.turn_id,
          },
        });
        break;

      case 'tool.status':
        dispatch({
          type: 'TOOL_STATUS',
          tool_name: event.tool_name,
          request_id: event.request_id,
          status: event.status,
        });
        break;
    }
  }, [state.convId]);

  const isToolPending = useMemo(() => state.serverState.tool_pending, [state.serverState.tool_pending]);
  const isInFlow = useMemo(() => state.serverState.active_flow !== null, [state.serverState.active_flow]);

  return {
    state,
    dispatch,
    phase: state.phase,
    serverState: state.serverState,
    handleStreamEvent,
    isToolPending,
    isInFlow,
  };
}
