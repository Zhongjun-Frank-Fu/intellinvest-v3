/**
 * Semantic Events — The bridge between Incremental Understanding (L3) and Conversation States (L4).
 *
 * Principle: "Semantic understanding and flow control are separated."
 * The understanding layer produces SemanticEvents; the state machine consumes them.
 *
 * 5 Event Types:
 *   IntentDetected  — New intent recognized (rule-based or AI)
 *   SlotFilled      — Parameter/entity extracted from user input
 *   UserConfirmed   — User confirmed an action (yes/ok/confirm)
 *   UserInterrupted — User interrupted the flow (abort/backtrack/intent_change)
 *   ToolResult      — Async tool/API call completed
 */

// ─── Event Types ─────────────────────────────────────────────────────────────

export const EventType = {
  INTENT_DETECTED: 'IntentDetected',
  SLOT_FILLED: 'SlotFilled',
  USER_CONFIRMED: 'UserConfirmed',
  USER_INTERRUPTED: 'UserInterrupted',
  TOOL_RESULT: 'ToolResult',
  CLARIFY_NEEDED: 'ClarifyNeeded',
} as const;

export type EventTypeValue = typeof EventType[keyof typeof EventType];

// ─── Event Payloads ──────────────────────────────────────────────────────────

export interface IntentPayload {
  /** Detected intent key (e.g., 'generate-strategy', 'analyze-stock') */
  intent: string;
  /** Intent category (query, command, greeting, etc.) */
  category?: string;
  /** Target module for command intents */
  target_module?: string;
  /** Target command within the module */
  target_command?: string;
}

export interface SlotPayload {
  /** Slot/parameter name (e.g., 'ticker', 'risk_tolerance', 'target_amount') */
  slot_name: string;
  /** Extracted value */
  slot_value: unknown;
  /** Whether this slot was explicitly provided vs inferred */
  explicit: boolean;
}

export interface ConfirmPayload {
  /** What was confirmed (e.g., 'params', 'execution', 'correction') */
  target: 'params' | 'execution' | 'correction' | 'general';
  /** The original value or action that was confirmed/denied */
  affirmed: boolean;
}

export interface InterruptPayload {
  /** Type of interruption */
  interrupt_type: 'abort' | 'backtrack' | 'intent_change';
  /** New intent if interrupt_type is 'intent_change' */
  new_intent?: string;
  /** Reason for the interrupt (for logging) */
  reason?: string;
}

export interface ClarifyPayload {
  /** Candidate intents with their confidence scores */
  candidates: Array<{ intent: string; confidence: number }>;
  /** Original user message */
  original_message: string;
}

export interface ToolResultPayload {
  /** Tool name that completed */
  tool_name: string;
  /** Correlation ID */
  request_id: string;
  /** Whether the call succeeded */
  success: boolean;
  /** Result data (on success) */
  result?: unknown;
  /** Error message (on failure) */
  error?: string;
  /** Whether this was a retry */
  is_retry: boolean;
}

// ─── Semantic Event (unified structure) ──────────────────────────────────────

export interface SemanticEvent {
  /** Event type discriminator */
  type: EventTypeValue;
  /** Type-specific payload */
  payload: IntentPayload | SlotPayload | ConfirmPayload | InterruptPayload | ToolResultPayload | ClarifyPayload;
  /** Confidence score [0, 1] — higher means more certain */
  confidence: number;
  /** How this event was produced */
  source: 'rule' | 'ai' | 'system';
  /** Event timestamp */
  timestamp: number;
}

// ─── Event Constructors (zero-allocation helper functions) ───────────────────

export function intentDetected(
  intent: string,
  confidence: number,
  source: 'rule' | 'ai' = 'rule',
  opts?: Partial<IntentPayload>,
): SemanticEvent {
  return {
    type: EventType.INTENT_DETECTED,
    payload: { intent, ...opts },
    confidence,
    source,
    timestamp: Date.now(),
  };
}

export function slotFilled(
  slotName: string,
  slotValue: unknown,
  confidence: number,
  source: 'rule' | 'ai' = 'rule',
  explicit = true,
): SemanticEvent {
  return {
    type: EventType.SLOT_FILLED,
    payload: { slot_name: slotName, slot_value: slotValue, explicit },
    confidence,
    source,
    timestamp: Date.now(),
  };
}

export function userConfirmed(
  affirmed: boolean,
  target: ConfirmPayload['target'] = 'general',
  confidence = 0.95,
): SemanticEvent {
  return {
    type: EventType.USER_CONFIRMED,
    payload: { target, affirmed },
    confidence,
    source: 'rule',
    timestamp: Date.now(),
  };
}

export function userInterrupted(
  interruptType: InterruptPayload['interrupt_type'],
  confidence = 0.9,
  newIntent?: string,
  reason?: string,
): SemanticEvent {
  return {
    type: EventType.USER_INTERRUPTED,
    payload: { interrupt_type: interruptType, new_intent: newIntent, reason },
    confidence,
    source: 'rule',
    timestamp: Date.now(),
  };
}

export function toolResult(
  toolName: string,
  requestId: string,
  success: boolean,
  result?: unknown,
  error?: string,
  isRetry = false,
): SemanticEvent {
  return {
    type: EventType.TOOL_RESULT,
    payload: { tool_name: toolName, request_id: requestId, success, result, error, is_retry: isRetry },
    confidence: 1.0, // Tool results are always certain
    source: 'system',
    timestamp: Date.now(),
  };
}

export function clarifyNeeded(
  candidates: ClarifyPayload['candidates'],
  originalMessage: string,
): SemanticEvent {
  return {
    type: EventType.CLARIFY_NEEDED,
    payload: { candidates, original_message: originalMessage },
    confidence: 0.5,
    source: 'rule',
    timestamp: Date.now(),
  };
}

// ─── Event Sorting ───────────────────────────────────────────────────────────

/** Sort events by confidence (highest first), then by priority of type */
const TYPE_PRIORITY: Record<EventTypeValue, number> = {
  [EventType.USER_INTERRUPTED]: 0,  // Interrupts take highest priority
  [EventType.TOOL_RESULT]: 1,       // Tool results should be processed promptly
  [EventType.USER_CONFIRMED]: 2,    // Confirmations before new intents
  [EventType.SLOT_FILLED]: 3,       // Slots before intents
  [EventType.CLARIFY_NEEDED]: 4,    // Clarify before intent (triggers disambiguation)
  [EventType.INTENT_DETECTED]: 5,   // Intents have lowest priority
};

export function sortEvents(events: SemanticEvent[]): SemanticEvent[] {
  return [...events].sort((a, b) => {
    // Primary: type priority (lower = higher priority)
    const typeDiff = TYPE_PRIORITY[a.type] - TYPE_PRIORITY[b.type];
    if (typeDiff !== 0) return typeDiff;
    // Secondary: confidence (higher first)
    return b.confidence - a.confidence;
  });
}

// ─── Type Guards ─────────────────────────────────────────────────────────────

export function isIntentEvent(e: SemanticEvent): e is SemanticEvent & { payload: IntentPayload } {
  return e.type === EventType.INTENT_DETECTED;
}

export function isSlotEvent(e: SemanticEvent): e is SemanticEvent & { payload: SlotPayload } {
  return e.type === EventType.SLOT_FILLED;
}

export function isConfirmEvent(e: SemanticEvent): e is SemanticEvent & { payload: ConfirmPayload } {
  return e.type === EventType.USER_CONFIRMED;
}

export function isClarifyEvent(e: SemanticEvent): e is SemanticEvent & { payload: ClarifyPayload } {
  return e.type === EventType.CLARIFY_NEEDED;
}

export function isInterruptEvent(e: SemanticEvent): e is SemanticEvent & { payload: InterruptPayload } {
  return e.type === EventType.USER_INTERRUPTED;
}

export function isToolResultEvent(e: SemanticEvent): e is SemanticEvent & { payload: ToolResultPayload } {
  return e.type === EventType.TOOL_RESULT;
}
