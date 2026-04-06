/**
 * ICardResolver — Base interface for Card Pipeline V2 resolvers.
 *
 * Each resolver handles one domain: UD (user data), LF (live form),
 * MK (market data), CH (chart), AN (analytics).
 *
 * FEAT-15 · CP-03
 */

import type { ResolverType } from '@intellinvest/config';
import type { Container } from '../../../container.js';

// ─── Resolver Context ───────────────────────────────────────────────────────

export interface ResolverContext {
  user_id: string;
  session_id: string;
  conversation_id: string;
  /** Pre-allocated card_id (cuid2) */
  card_id: string;
  /** Slot identifier within composite card */
  slot_id?: string;
  intent: string;
  entities: EntityAnnotation[];
  enriched_context?: EnrichedContext;
  /** Waterfall mode: output from upstream slots */
  upstream_data?: Record<string, unknown>;
  /** DI container reference */
  container: Container;
}

export interface EntityAnnotation {
  type: string;
  value: string;
  confidence: number;
}

export interface EnrichedContext {
  tickers: string[];
  sectors: string[];
  timeframe?: string;
  preferences?: Record<string, unknown>;
}

// ─── Resolver Output ────────────────────────────────────────────────────────

export interface ResolverResult {
  card_type: string;
  data: Record<string, unknown>;
  metadata?: {
    data_source?: 'live' | 'cache' | 'mock';
    degraded?: boolean;
    data_age_ms?: number;
  };
}

export type ResolverPartialUpdate =
  | { phase: 'progress'; progress: number; message?: string }
  | { phase: 'partial'; data: Record<string, unknown> }
  | { phase: 'complete'; result: ResolverResult };

// ─── Resolver Interface ─────────────────────────────────────────────────────

export interface ICardResolver {
  readonly type: ResolverType;

  /** Whether this resolver can handle the given card_type */
  canResolve(card_type: string): boolean;

  /** Synchronous resolution — returns complete result */
  resolve(ctx: ResolverContext): Promise<ResolverResult>;

  /** Streaming resolution (optional, for CH/AN long-running work) */
  resolveStreaming?(ctx: ResolverContext): AsyncIterable<ResolverPartialUpdate>;
}
