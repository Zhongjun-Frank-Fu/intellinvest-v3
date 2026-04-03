/**
 * chat.cards Topic — Card lifecycle events for multi-card SSE protocol.
 *
 * P02-S6-T01: card_directive, card_patch, cards_complete events.
 */

export const TOPIC_CHAT_CARDS = 'chat.cards';

export type CardEventType = 'card_directive' | 'card_patch' | 'cards_complete';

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
}
