/**
 * chat.cards Topic — Card lifecycle events for multi-card SSE protocol.
 *
 * P02-S6-T01: card_directive, card_patch, cards_complete events.
 */

export const TOPIC_CHAT_CARDS = 'chat.cards';

export type CardEventType =
  | 'card_directive' | 'card_patch' | 'cards_complete'
  | 'composite_shell' | 'slot_loading' | 'slot_partial' | 'slot_ready' | 'card_error';

export interface CardEventMessage {
  /** Event subtype */
  event_type: CardEventType;
  /** Card slot index (for directive/patch) */
  slot?: number;
  /** Card type (for directive) */
  card_type?: string;
  /** Directive action (for directive) */
  directive?: 'append' | 'replace';
  /** Patch path (for patch, e.g., 'data.progress') */
  patch_path?: string;
  /** Patch value (for patch) */
  patch_value?: unknown;
  /** Card data (for directive) */
  card_data?: Record<string, unknown>;
  /** Total card count (for cards_complete) */
  total_cards?: number;
  // ── Card Pipeline V2 composite fields (FEAT-15) ──
  /** Composite layout type */
  layout?: string;
  /** Composite slot definitions */
  slots?: Array<{ slot_id: string; card_type?: string; position?: Record<string, unknown> }>;
  /** Slot identifier */
  slot_id?: string;
  /** Progress 0-1 (for slot_partial) */
  progress?: number;
  /** Error message (for card_error) */
  error?: string;
  /** Whether error is recoverable */
  recoverable?: boolean;
}
