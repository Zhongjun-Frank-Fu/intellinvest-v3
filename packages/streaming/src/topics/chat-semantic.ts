/**
 * chat.semantic Topic — Semantic events from HSM evaluation pipeline.
 *
 * P02-S6-T01: Intent detection, slot extraction, confirmation, and interrupt events.
 */

export const TOPIC_CHAT_SEMANTIC = 'chat.semantic';

export interface SemanticEventMessage {
  /** Semantic event type (IntentDetected, SlotFilled, UserConfirmed, UserInterrupted, ToolResult) */
  event_type: string;
  /** Type-specific payload */
  payload: Record<string, unknown>;
  /** Confidence score [0, 1] */
  confidence: number;
  /** How this was detected */
  source: 'rule' | 'ai' | 'system';
  /** Flow context at time of event */
  active_flow: string | null;
  /** Turn within the conversation */
  turn_id: number;
}
