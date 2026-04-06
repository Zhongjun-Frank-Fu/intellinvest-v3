/**
 * CardEvent — Output event stream for Card Pipeline V2.
 *
 * CardOrchestrator emits a stream of CardEvents as it resolves a CardPlan.
 * These events are consumed by:
 *   1. Bridge → BridgeResult.card_events → routes.ts → CardEmitter → SSE
 *   2. entry_action → CardEvent[] → CardDirective[] → PageResult.cards[]
 *
 * CompositeCardShell extends the existing CardShell (audit fix M-2).
 *
 * FEAT-15 · CP-01
 */

import type { CompositeLayout } from '@intellinvest/config';
import type { CardShell } from '../card-entity.js';
import type { SlotPosition } from './card-plan.js';

// ─── Composite Shell (extends base CardShell) ───────────────────────────────

export interface SlotPlaceholder {
  slot_id: string;
  card_type: string;
  position: SlotPosition;
  expected_fields: string[];
}

export interface CompositeCardShell extends CardShell {
  layout: CompositeLayout;
  slots: SlotPlaceholder[];
}

// ─── CardEvent Union ────────────────────────────────────────────────────────

export type CardEvent =
  | CardShellEvent
  | CompositeShellEvent
  | SlotLoadingEvent
  | SlotPartialEvent
  | SlotReadyEvent
  | CardReadyEvent
  | CardErrorEvent;

export interface CardShellEvent {
  type: 'shell';
  card_id: string;
  shell: CardShell;
}

export interface CompositeShellEvent {
  type: 'composite_shell';
  card_id: string;
  shell: CompositeCardShell;
}

export interface SlotLoadingEvent {
  type: 'slot_loading';
  card_id: string;
  slot_id: string;
}

export interface SlotPartialEvent {
  type: 'slot_partial';
  card_id: string;
  slot_id: string;
  data: Record<string, unknown>;
  progress?: number;
}

export interface SlotReadyEvent {
  type: 'slot_ready';
  card_id: string;
  slot_id: string;
  data: Record<string, unknown>;
}

export interface CardReadyEvent {
  type: 'card_ready';
  card_id: string;
  data: Record<string, unknown>;
}

export interface CardErrorEvent {
  type: 'card_error';
  card_id: string;
  error: string;
  recoverable: boolean;
}
