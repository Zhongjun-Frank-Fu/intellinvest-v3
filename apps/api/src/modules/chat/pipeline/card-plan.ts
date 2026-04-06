/**
 * CardPlan — Dispatch plan for Card Pipeline V2.
 *
 * CardPlan is the output of CTIE v2 / CompositeInferrer. It describes
 * *what* cards to produce and *how* to schedule their resolution.
 *
 * - SingleCardPlan → one Resolver → one card
 * - CompositeCardPlan → N Resolvers → composite card with slots
 *
 * FEAT-15 · CP-01
 */

import type { ResolverType, CompositeLayout, MergeStrategy } from '@intellinvest/config';

// ─── Single Card Plan ───────────────────────────────────────────────────────

export interface SingleCardPlan {
  kind: 'single';
  resolver: ResolverType;
  card_type: string;
  params: Record<string, unknown>;
  confidence: number;
}

// ─── Composite Card Plan ───────��────────────────────────────────────────────

export interface CompositeCardPlan {
  kind: 'composite';
  layout: CompositeLayout;
  slots: CardSlot[];
  merge_strategy: MergeStrategy;
}

export interface CardSlot {
  slot_id: string;
  resolver: ResolverType;
  card_type: string;
  params: Record<string, unknown>;
  /** Waterfall mode: slot_ids this slot depends on */
  depends_on?: string[];
  position: SlotPosition;
}

export interface SlotPosition {
  col: number;
  row: number;
  /** Column span (dashboard layout) */
  span?: number;
}

// ─── Union Type ──��──────────────────────────────────────────────────────────

export type CardPlan = SingleCardPlan | CompositeCardPlan;
