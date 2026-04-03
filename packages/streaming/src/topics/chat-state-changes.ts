/**
 * chat.state-changes Topic — HSM state transitions.
 *
 * P02-S6-T01: Tracks core state machine transitions for observability and replay.
 */

export const TOPIC_CHAT_STATE_CHANGES = 'chat.state-changes';

export interface StateChangeMessage {
  /** Previous core state */
  from_state: string;
  /** New core state */
  to_state: string;
  /** What triggered the transition */
  trigger: 'intent' | 'slot' | 'confirm' | 'interrupt' | 'tool_result' | 'system';
  /** Active flow at time of transition */
  active_flow: string | null;
  /** Active page at time of transition */
  active_page: string | null;
  /** Turn within the conversation */
  turn_id: number;
  /** Duration in previous state (ms) */
  duration_ms: number;
}
