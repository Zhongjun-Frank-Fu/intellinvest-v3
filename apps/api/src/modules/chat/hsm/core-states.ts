/**
 * Core States — 6 fundamental conversation states for HSM v2.
 *
 * Principle: "Semantic understanding and flow control are separated."
 * These states represent the conversation's control plane, NOT the understanding layer.
 *
 * State machine inspired by Dialogflow CX + Amazon Lex architectures.
 */

// ─── Core State Enum ─────────────────────────────────────────────────────────

export const CoreState = {
  /** No active conversation turn, waiting for user input */
  IDLE: 'idle',
  /** Receiving user input — reserved for future voice/streaming input */
  LISTENING: 'listening',
  /** Gathering slots/parameters for a flow */
  COLLECTING: 'collecting',
  /** Awaiting explicit user confirmation (yes/no) */
  CONFIRMING: 'confirming',
  /** Tool or API call in progress — explicit wait with timeout */
  WAITING_TOOL: 'waiting_tool',
  /** Generating and streaming response to user */
  RESPONDING: 'responding',
} as const;

export type CoreStateType = typeof CoreState[keyof typeof CoreState];

// ─── Industrial-Grade Constants ──────────────────────────────────────────────

/** Max consecutive turns in COLLECTING before bail-out to freeform AI */
export const MAX_COLLECTING_TURNS = 5;

/** Min intent confidence to trigger structured flow (below → freeform AI) */
export const MIN_INTENT_CONFIDENCE = 0.55;

/** COLLECTING timeout in ms (5 min) — stale collection resets to IDLE */
export const COLLECTING_TIMEOUT_MS = 5 * 60 * 1000;

/** CONFIRMING timeout in ms (2 min) — stale confirmation rolls back to COLLECTING */
export const CONFIRMING_TIMEOUT_MS = 2 * 60 * 1000;

// ─── Policy Flags (per-state behavior configuration) ─────────────────────────

export interface PolicyFlags {
  /** Whether the user can interrupt (barge-in) during this state */
  can_barge_in: boolean;
  /** Whether the state can be resumed after an interrupt */
  can_resume: boolean;
  /** Whether to require explicit confirmation before side effects */
  require_explicit_confirm: boolean;
}

/** Default policy per core state */
export const STATE_POLICIES: Record<CoreStateType, PolicyFlags> = {
  [CoreState.IDLE]: {
    can_barge_in: true,
    can_resume: false,
    require_explicit_confirm: false,
  },
  [CoreState.LISTENING]: {
    can_barge_in: true,
    can_resume: false,
    require_explicit_confirm: false,
  },
  [CoreState.COLLECTING]: {
    can_barge_in: true,
    can_resume: true,
    require_explicit_confirm: false,
  },
  [CoreState.CONFIRMING]: {
    can_barge_in: true,
    can_resume: true,
    require_explicit_confirm: true,
  },
  [CoreState.WAITING_TOOL]: {
    can_barge_in: false, // Tool calls cannot be interrupted by default
    can_resume: true,
    require_explicit_confirm: false,
  },
  [CoreState.RESPONDING]: {
    can_barge_in: true, // Stream can be interrupted
    can_resume: false,
    require_explicit_confirm: false,
  },
};

// ─── Tool Call State ─────────────────────────────────────────────────────────

export interface ToolCallState {
  /** Tool/function name being called */
  name: string;
  /** Unique request ID for correlation */
  request_id: string;
  /** Current tool call status */
  status: 'pending' | 'running' | 'done' | 'error';
  /** Number of retries attempted */
  retry_count: number;
  /** Maximum retries allowed */
  max_retries: number;
  /** Timestamp when the tool call started */
  started_at: number;
  /** Timeout in ms (default 30s) */
  timeout_ms: number;
  /** Error message if status is 'error' */
  error?: string;
}

// ─── Interrupt Stack Entry ───────────────────────────────────────────────────

export interface InterruptEntry {
  /** Saved flow ID before interrupt */
  saved_flow: string | null;
  /** Saved page ID before interrupt */
  saved_page: string | null;
  /** Saved parameters before interrupt */
  saved_parameters: Record<string, unknown>;
  /** Saved confirmed params before interrupt */
  saved_confirmed_params: Record<string, unknown>;
  /** Saved core state before interrupt */
  saved_core_state: CoreStateType;
  /** Why the interrupt happened */
  interrupt_reason: 'intent_change' | 'user_request' | 'system';
  /** When the interrupt occurred */
  timestamp: number;
}

// ─── State Timeouts ──────────────────────────────────────────────────────────

/** Default timeouts per state (ms) */
export const STATE_TIMEOUTS: Record<CoreStateType, number> = {
  [CoreState.IDLE]: 0,               // No timeout
  [CoreState.LISTENING]: 30_000,      // 30s voice input timeout
  [CoreState.COLLECTING]: 300_000,    // 5min inactivity timeout
  [CoreState.CONFIRMING]: 120_000,    // 2min confirmation timeout
  [CoreState.WAITING_TOOL]: 30_000,   // 30s tool call timeout
  [CoreState.RESPONDING]: 60_000,     // 60s stream timeout
};

// ─── Helper: Check if a state can be interrupted ─────────────────────────────

export function canInterrupt(state: CoreStateType, turnStatus: 'open' | 'frozen'): boolean {
  if (turnStatus === 'frozen') return false;
  return STATE_POLICIES[state].can_barge_in;
}

/** Check if a tool call has timed out */
export function isToolTimedOut(tool: ToolCallState): boolean {
  return Date.now() - tool.started_at > tool.timeout_ms;
}

/** Create initial tool call state */
export function createToolCall(name: string, requestId: string, timeoutMs = 30_000, maxRetries = 2): ToolCallState {
  return {
    name,
    request_id: requestId,
    status: 'pending',
    retry_count: 0,
    max_retries: maxRetries,
    started_at: Date.now(),
    timeout_ms: timeoutMs,
  };
}
