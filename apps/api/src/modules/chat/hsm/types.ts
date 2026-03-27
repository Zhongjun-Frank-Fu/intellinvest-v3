/**
 * HSM (Hierarchical State Machine) — Type Definitions
 *
 * 4-Layer architecture inspired by Dialogflow CX + Amazon Lex:
 *   L1: Client & UI Layer — input/output rendering
 *   L2: Stream Injection Layer — event normalization
 *   L3: Incremental Understanding — semantic events production
 *   L4: Conversation States — core state machine + transition engine
 */

import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../../container.js';
import type { CoreStateType, ToolCallState, InterruptEntry } from './core-states.js';
import { CoreState } from './core-states.js';

// ─── Session State v1 (legacy, kept for migration) ──────────────────────────

export interface SessionStateV1 {
  source: 'user' | 'system';
  preset_intent?: string;
  preset_params?: Record<string, string>;
  active_flow: string | null;
  active_page: string | null;
  parameters: Record<string, unknown>;
  confirmed_params: Record<string, unknown>;
  error_stack: ErrorEntry[];
  version: 1;
}

// ─── ISA-88 Phase Gate Types (state trail overlay) ──────────────────────────

/** Phase identifiers — ISA-88 inspired phase gate model */
export type PhaseId =
  | 'classifying'   // Intent detection + confidence scoring
  | 'collecting'    // Slot extraction (instant for queries, multi-turn for commands)
  | 'confirming'    // User confirmation (commands only)
  | 'executing'     // API call / AI generation / tool execution
  | 'delivering'    // Streaming response to user
  | 'completed';    // Terminal phase with exit actions

/** Records one phase transition with timing + metadata */
export interface PhaseSnapshot {
  phase: PhaseId;
  entered_at: number;         // epoch ms
  exited_at: number | null;   // null if currently active
  duration_ms: number;        // computed on exit
  core_state: CoreStateType;  // core state at time of this phase
  metadata: Record<string, unknown>;
}

/** Ordered array of phase snapshots for a single intent procedure */
export interface StateTrail {
  intent: string;
  intent_category: string;  // query | command | meta | chart | emotion
  phases: PhaseSnapshot[];
  completed: boolean;
  total_duration_ms: number;
}

/** Stack entry for suspended intents (Lex V2 pattern) */
export interface IntentStackEntry {
  intent: string;
  trail: StateTrail;
  saved_state: {
    active_flow: string | null;
    active_page: string | null;
    parameters: Record<string, unknown>;
    confirmed_params: Record<string, unknown>;
    core_state: CoreStateType;
  };
  suspend_reason: 'intent_change' | 'user_request' | 'system';
  pushed_at: number;
}

// ─── Dialog Focus Entry (A+C: Focus Tracker + Anaphora Resolution) ──────────

/** Tracks a recently discussed entity cluster for cross-turn context continuity. */
export interface FocusEntry {
  /** Primary entities (tickers) discussed in this turn */
  tickers: string[];
  /** Sectors discussed in this turn */
  sectors: string[];
  /** The intent active during this turn */
  intent: string | null;
  /** Turn ID when this entry was created */
  turn_id: number;
  /** Timestamp */
  ts: number;
}

// ─── Session State v2 (current) ─────────────────────────────────────────────

export interface SessionState {
  /** Conversation entry source */
  source: 'user' | 'system';

  /** System preset intent (skip semantic detection) */
  preset_intent?: string;
  /** System preset context params from URL */
  preset_params?: Record<string, string>;

  /** Currently active Flow ID (null = no flow, freeform chat) */
  active_flow: string | null;
  /** Current Page within the active Flow */
  active_page: string | null;

  /** Accumulated slot parameters for the active Flow */
  parameters: Record<string, unknown>;
  /** Confirmed params (locked unless explicit backtrack) */
  confirmed_params: Record<string, unknown>;

  /** Error recovery stack */
  error_stack: ErrorEntry[];

  // ─── v2 additions ──────────────────────────────────────────────

  /** Core conversation state (6 states) */
  core_state: CoreStateType;

  /** Interrupt stack — pushed on intent_change, popped on flow completion */
  interrupt_stack: InterruptEntry[];

  /** Pending tool/API call state (explicit wait) */
  pending_tool_call: ToolCallState | null;

  /** Turn status — 'frozen' prevents interrupts during critical operations */
  turn_status: 'open' | 'frozen';

  /** Monotonically increasing turn counter */
  turn_id: number;

  /** Last user utterance (for context in multi-turn) */
  last_user_utterance?: string;

  // ─── Phase-gate additions (ISA-88 overlay) ────────────────────

  /** Current phase-gate state trail for active intent procedure */
  state_trail: StateTrail | null;

  /** Intent stack with phase locking (augments interrupt_stack) */
  intent_stack: IntentStackEntry[];

  /** Phase lock — prevents intent switching during executing phase */
  phase_locked: boolean;

  /** Ring buffer of completed trails (max 5, for multi-turn context) */
  completed_trails: StateTrail[];

  // ─── Dialog Focus Tracking (A+C) ─────────────────────────────────

  /** Focus stack — tracks recently discussed entities for anaphora resolution.
   *  Most recent entry at index 0. Max depth 5. */
  focus_stack: FocusEntry[];

  // ─── Industrial-grade additions ─────────────────────────────────

  /** Consecutive turns in COLLECTING state (reset on state change) */
  collecting_turns: number;

  /** Timestamp when current core_state was entered (for timeout enforcement) */
  state_entered_at: number;

  // ─── Conversation Summary (Proposal D) ──────────────────────────

  /** Structured conversation summary — replaces raw history for AI context.
   *  Incrementally updated after each turn. */
  conversation_summary?: import('../../services/conversation-summarizer.js').ConversationSummary | null;

  // ─── Streaming integration ────────────────────────────────────

  /** Pending form submission (set when a card form is expected, cleared on receipt) */
  pending_form?: {
    /** Expected form type (e.g., 'goal_setup_form') */
    form_type: string;
    /** Flow + page that will handle the submission */
    target_flow: string;
    target_page: string;
    /** Timestamp when the form was offered */
    offered_at: number;
  } | null;

  /** State schema version */
  version: 2;
}

export interface ErrorEntry {
  page: string;
  error_type: string;
  retry_count: number;
}

// ─── State Creation & Migration ──────────────────────────────────────────────

export function createInitialState(source: 'user' | 'system'): SessionState {
  return {
    source,
    active_flow: null,
    active_page: null,
    parameters: {},
    confirmed_params: {},
    error_stack: [],
    core_state: CoreState.IDLE,
    interrupt_stack: [],
    pending_tool_call: null,
    turn_status: 'open',
    turn_id: 0,
    state_trail: null,
    intent_stack: [],
    phase_locked: false,
    completed_trails: [],
    focus_stack: [],
    conversation_summary: null,
    collecting_turns: 0,
    state_entered_at: Date.now(),
    pending_form: null,
    version: 2,
  };
}

/**
 * Migrate SessionState from v1 to v2.
 * Infers core_state from active_flow/active_page.
 */
export function migrateState(raw: SessionStateV1 | SessionState): SessionState {
  if ('version' in raw && raw.version === 2) {
    // Backfill phase-gate fields for older v2 states missing them
    const s = raw as SessionState;
    if (!('state_trail' in s)) (s as any).state_trail = null;
    if (!('intent_stack' in s)) (s as any).intent_stack = [];
    if (!('phase_locked' in s)) (s as any).phase_locked = false;
    if (!('completed_trails' in s)) (s as any).completed_trails = [];
    if (!('collecting_turns' in s)) (s as any).collecting_turns = 0;
    if (!('state_entered_at' in s)) (s as any).state_entered_at = Date.now();
    if (!('pending_form' in s)) (s as any).pending_form = null;
    if (!('focus_stack' in s)) (s as any).focus_stack = [];
    if (!('conversation_summary' in s)) (s as any).conversation_summary = null;
    return s;
  }

  const v1 = raw as SessionStateV1;
  let coreState: CoreStateType = CoreState.IDLE;

  // Infer core_state from v1 flow/page state
  if (v1.active_flow) {
    if (v1.active_page === 'collecting') coreState = CoreState.COLLECTING;
    else if (v1.active_page === 'confirming') coreState = CoreState.CONFIRMING;
    else if (v1.active_page === 'executing') coreState = CoreState.RESPONDING;
    else if (v1.active_page === 'completed') coreState = CoreState.IDLE;
    else if (v1.active_page === 'error') coreState = CoreState.COLLECTING; // Error recovery → re-collect
    else coreState = CoreState.COLLECTING; // Default for unknown pages in a flow
  }

  return {
    source: v1.source,
    preset_intent: v1.preset_intent,
    preset_params: v1.preset_params,
    active_flow: v1.active_flow,
    active_page: v1.active_page,
    parameters: v1.parameters,
    confirmed_params: v1.confirmed_params,
    error_stack: v1.error_stack,
    core_state: coreState,
    interrupt_stack: [],
    pending_tool_call: null,
    turn_status: 'open',
    turn_id: 0,
    state_trail: null,
    intent_stack: [],
    phase_locked: false,
    completed_trails: [],
    focus_stack: [],
    conversation_summary: null,
    collecting_turns: 0,
    state_entered_at: Date.now(),
    pending_form: null,
    version: 2,
  };
}

// ─── Flow Context (passed to page actions) ──────────────────────────────────

export interface FlowContext {
  /** The current session state */
  state: SessionState;
  /** The user's message for this turn */
  userMessage: string;
  /** Fastify request (for auth, tracing) */
  request: FastifyRequest;
  /** Fastify reply */
  reply: FastifyReply;
  /** DI container */
  container: Container;
  /** User ID (from JWT) */
  userId: string;
  /** Trace ID */
  traceId: string;
  /** P2: Enriched semantic context from message decomposer (optional — absent in form fast-path) */
  enrichedContext?: {
    tickers: string[];
    sectors: string[];
    style_hints: string[];
    risk_preference: string | null;
    time_horizon: string | null;
    dialog_act: string;
    is_complex: boolean;
    /** S1-1: Fine-grained dialog sub-type (e.g. 'analyze_request', 'fact_lookup') */
    dialog_sub_type?: string | null;
    /** S1-1: Confidence score for dialog_act classification (0-1) */
    dialog_act_confidence?: number;
    /** S1-2: Per-entity annotations with roles, relations, and source tracking */
    entity_annotations?: Array<{
      entity_type: string;
      value: string;
      role: 'subject' | 'reference' | 'benchmark' | 'context';
      relation?: { type: string; target: string };
      segment_index: number;
      source: string;
    }>;
    /** S1-3: Multi-factor complexity assessment */
    complexity?: {
      complexity_level: string;
      complexity_score: number;
      factors: string[];
    };
  };
  /** P2: Detected language of the user message ('zh' | 'en' | 'mixed') */
  detectedLanguage?: string;
  /** P1: Expected card type hint for this intent */
  expectedCardType?: string | null;
}

// ─── Card Directive (structured card event for SSE) ──────────────────────────

export interface CardDirective {
  /** Card type key (maps to CARD_MAP on frontend) */
  card_type: string;
  /** Card title */
  title?: string;
  /** Card subtitle */
  subtitle?: string;
  /** Structured card payload */
  data: Record<string, unknown>;
  /** Suggested actions specific to this card */
  suggested_actions?: ActionButton[];
}

// ─── Page Result (returned by page entry actions) ───────────────────────────

export interface PageResult {
  /** Text response to user */
  response_text: string;
  /** Optional card data (legacy single-card — prefer cards[] for new code) */
  card_data?: Record<string, unknown> | null;
  /** Structured card directives (multi-card support, SSE-friendly) */
  cards?: CardDirective[];
  /** Suggested action buttons */
  suggested_actions?: ActionButton[];
  /** Whether the page awaits user input before transitioning */
  awaits_input: boolean;
  /** Partial state updates to merge */
  state_updates: Partial<SessionState>;
  /** Emotion override (if detected) */
  emotion?: string;
}

export interface ActionButton {
  icon: string;
  label: string;
  href?: string;
  action_type?: string;
  primary?: boolean;
}

// ─── Transition Rules ───────────────────────────────────────────────────────

export type TransitionCondition =
  | 'params_complete'    // All required_params are filled
  | 'user_confirmed'     // User confirmed the action
  | 'user_declined'      // User declined / wants changes
  | 'error'              // Execution error occurred
  | 'intent_change'      // User switched to a different intent
  | 'abort'              // User wants to cancel entirely
  | 'backtrack'          // User wants to go back one step
  | 'always';            // Unconditional transition

export interface TransitionRule {
  condition: TransitionCondition;
  target_page: string;
  /** Optional guard function */
  guard?: (ctx: FlowContext) => boolean;
}

// ─── Page Definition ────────────────────────────────────────────────────────

export interface PageDefinition {
  id: string;
  /** Action executed when entering this page */
  entry_action: (ctx: FlowContext) => Promise<PageResult>;
  /** Parameters this page needs to collect (for COLLECTING pages) */
  required_params?: string[];
  /** Transition rules evaluated after entry_action */
  transitions: TransitionRule[];
}

// ─── Standard Page IDs (shared across all command flows) ────────────────────

export const PAGE = {
  ENTRY: 'entry',
  COLLECTING: 'collecting',
  CONFIRMING: 'confirming',
  EXECUTING: 'executing',
  COMPLETED: 'completed',
  ERROR: 'error',
} as const;

// ─── Flow Definition ────────────────────────────────────────────────────────

export interface FlowDefinition {
  /** Unique Flow ID (e.g., 'strategy-generation') */
  id: string;
  /** Display name for UI */
  display_name: string;
  /** Intent keys that trigger this Flow */
  intents: string[];
  /** The first page to enter */
  entry_page: string;
  /** All pages in this Flow */
  pages: Record<string, PageDefinition>;
  /** Map system preset params → flow parameters */
  preset_mappings?: (params: Record<string, string>) => Record<string, unknown>;
}

// ─── Interrupt Detection ────────────────────────────────────────────────────

export type InterruptType = 'intent_change' | 'backtrack' | 'abort' | 'none';

// ─── Preset Text Entry ──────────────────────────────────────────────────────

export interface PresetTextEntry {
  /** @i18n Subject to Translation Dictionary */
  user_message: string;
  /** @i18n Subject to Translation Dictionary */
  ai_response: string;
  /** Optional preset card type */
  card_type?: string;
  /** Initial flow to activate */
  flow_id?: string;
  /** Initial page within the flow */
  initial_page?: string;
}
