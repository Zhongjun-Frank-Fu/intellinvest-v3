/**
 * CardOrchestrator — Core dispatch engine for Card Pipeline V2.
 *
 * Takes a CardPlan and produces an AsyncIterable<CardEvent> by dispatching
 * to the appropriate ICardResolver(s) via the ResolverRegistry.
 *
 * - SingleCardPlan: resolve → shell → card_ready
 * - CompositeCardPlan: schedule slots per merge_strategy → composite_shell → slot_* → card_ready
 *
 * FEAT-15 · CP-01
 */

import { createId } from '@intellinvest/domain';
import {
  CARD_ORCHESTRATOR_TIMEOUT_MS,
  COMPOSITE_CARD_TIMEOUT_MS,
  COMPOSITE_SLOT_TIMEOUT_MS,
} from '@intellinvest/config';
import type { CardPlan, SingleCardPlan, CompositeCardPlan, CardSlot } from './card-plan.js';
import type {
  CardEvent,
  CompositeCardShell,
  SlotPlaceholder,
} from './card-event.js';
import type { IResolverRegistry, ResolverContext, ResolverResult } from '../resolvers/index.js';
import type { Container } from '../../../container.js';
import { createCardShell, createCompositeCardShell } from '../card-entity.js';
import { findExpectationByCardType } from '../hsm/card-field-collector.js';

// ─── Orchestrator Context ───────────────────────────────────────────────────

export interface OrchestratorContext {
  user_id: string;
  session_id: string;
  conversation_id: string;
  intent: string;
  entities: import('../resolvers/base-resolver.js').EntityAnnotation[];
  enriched_context?: import('../resolvers/base-resolver.js').EnrichedContext;
  container: Container;
}

// ─── CardOrchestrator ───────────────────────────────────────────────────────

export class CardOrchestrator {
  constructor(private readonly registry: IResolverRegistry) {}

  /**
   * Execute a CardPlan, yielding CardEvents as they become available.
   * @param signal Optional AbortSignal for client disconnect cleanup.
   */
  async *execute(plan: CardPlan, ctx: OrchestratorContext, signal?: AbortSignal): AsyncIterable<CardEvent> {
    if (signal?.aborted) return;
    if (plan.kind === 'single') {
      yield* this.executeSingle(plan, ctx, signal);
    } else {
      yield* this.executeComposite(plan, ctx, signal);
    }
  }

  // ─── Single Card ────────────────────────────────────────────────────────

  private async *executeSingle(
    plan: SingleCardPlan,
    ctx: OrchestratorContext,
    signal?: AbortSignal,
  ): AsyncGenerator<CardEvent> {
    const resolver = this.registry.getResolver(plan.resolver);
    if (!resolver) {
      const cardId = createId();
      yield { type: 'card_error', card_id: cardId, error: `No resolver for type: ${plan.resolver}`, recoverable: false };
      return;
    }

    // Phase 1: Emit shell
    const shell = createCardShell(plan.card_type, undefined, ctx.enriched_context);
    yield { type: 'shell', card_id: shell.card_id, shell };

    if (signal?.aborted) return;

    // Phase 2: Resolve data with timeout
    const resolverCtx = this.buildResolverContext(shell.card_id, undefined, plan.params, ctx);

    try {
      const result = await withTimeout(
        resolver.resolve(resolverCtx),
        CARD_ORCHESTRATOR_TIMEOUT_MS,
        `Resolver ${plan.resolver} timed out`,
        signal,
      );

      yield { type: 'card_ready', card_id: shell.card_id, data: result.data };
    } catch (err) {
      if (signal?.aborted) return;
      const message = err instanceof Error ? err.message : String(err);
      yield { type: 'card_error', card_id: shell.card_id, error: message, recoverable: true };
    }
  }

  // ─── Composite Card ─────────────────────────────────────────────────────

  private async *executeComposite(
    plan: CompositeCardPlan,
    ctx: OrchestratorContext,
    signal?: AbortSignal,
  ): AsyncGenerator<CardEvent> {
    const cardId = createId();

    // Build slot placeholders
    const placeholders: SlotPlaceholder[] = plan.slots.map(slot => ({
      slot_id: slot.slot_id,
      card_type: slot.card_type,
      position: slot.position,
      expected_fields: findExpectationByCardType(slot.card_type)?.required_fields ?? [],
    }));

    // Build composite title
    const title = this.buildCompositeTitle(plan);

    // Phase 1: Emit composite shell
    // Bug fix (M30): previously we created the shell, then mutated its (effectively
    // readonly) card_id via a type cast. Now we pass cardId in directly so no mutation
    // is needed and the shell stays immutable from the caller's POV.
    const compositeShell = createCompositeCardShell(plan.layout, placeholders, title, cardId);

    yield { type: 'composite_shell', card_id: cardId, shell: compositeShell };

    if (signal?.aborted) return;

    // Phase 2: Resolve slots based on merge_strategy
    const slotResults = new Map<string, Record<string, unknown>>();

    try {
      switch (plan.merge_strategy) {
        case 'parallel':
          yield* this.resolveParallel(cardId, plan.slots, ctx, slotResults, signal);
          break;
        case 'sequential':
          yield* this.resolveSequential(cardId, plan.slots, ctx, slotResults, signal);
          break;
        case 'waterfall':
          yield* this.resolveWaterfall(cardId, plan.slots, ctx, slotResults, signal);
          break;
      }

      // Phase 3: Emit card_ready with merged data
      const mergedData: Record<string, unknown> = {
        layout: plan.layout,
        slots: Object.fromEntries(slotResults),
      };
      yield { type: 'card_ready', card_id: cardId, data: mergedData };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      yield { type: 'card_error', card_id: cardId, error: message, recoverable: true };
    }
  }

  // ─── Merge Strategies ───────────────────────────────────────────────────

  private async *resolveParallel(
    cardId: string,
    slots: CardSlot[],
    ctx: OrchestratorContext,
    results: Map<string, Record<string, unknown>>,
    signal?: AbortSignal,
  ): AsyncGenerator<CardEvent> {
    // Emit all slot_loading events
    for (const slot of slots) {
      yield { type: 'slot_loading', card_id: cardId, slot_id: slot.slot_id };
    }

    // Resolve all in parallel with per-slot timeout
    const promises = slots.map(async (slot): Promise<{ slot: CardSlot; result?: ResolverResult; error?: string }> => {
      const resolver = this.registry.getResolver(slot.resolver);
      if (!resolver) return { slot, error: `No resolver for type: ${slot.resolver}` };

      try {
        const resolverCtx = this.buildResolverContext(cardId, slot.slot_id, slot.params, ctx);
        const result = await withTimeout(
          resolver.resolve(resolverCtx),
          COMPOSITE_SLOT_TIMEOUT_MS,
          `Slot ${slot.slot_id} timed out`,
          signal,
        );
        return { slot, result };
      } catch (err) {
        return { slot, error: err instanceof Error ? err.message : String(err) };
      }
    });

    const settled = await Promise.all(promises);
    if (signal?.aborted) return;

    // Yield slot_ready / slot errors
    for (const { slot, result, error } of settled) {
      if (result) {
        results.set(slot.slot_id, result.data);
        yield { type: 'slot_ready', card_id: cardId, slot_id: slot.slot_id, data: result.data };
      } else {
        results.set(slot.slot_id, { error });
        yield { type: 'card_error', card_id: cardId, error: error ?? 'Unknown slot error', recoverable: true };
      }
    }
  }

  private async *resolveSequential(
    cardId: string,
    slots: CardSlot[],
    ctx: OrchestratorContext,
    results: Map<string, Record<string, unknown>>,
    signal?: AbortSignal,
  ): AsyncGenerator<CardEvent> {
    for (const slot of slots) {
      if (signal?.aborted) return;
      yield { type: 'slot_loading', card_id: cardId, slot_id: slot.slot_id };

      const resolver = this.registry.getResolver(slot.resolver);
      if (!resolver) {
        results.set(slot.slot_id, { error: `No resolver for type: ${slot.resolver}` });
        continue;
      }

      try {
        const resolverCtx = this.buildResolverContext(cardId, slot.slot_id, slot.params, ctx);
        const result = await withTimeout(
          resolver.resolve(resolverCtx),
          COMPOSITE_SLOT_TIMEOUT_MS,
          `Slot ${slot.slot_id} timed out`,
          signal,
        );
        results.set(slot.slot_id, result.data);
        yield { type: 'slot_ready', card_id: cardId, slot_id: slot.slot_id, data: result.data };
      } catch (err) {
        if (signal?.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        results.set(slot.slot_id, { error: message });
        yield { type: 'card_error', card_id: cardId, error: message, recoverable: true };
      }
    }
  }

  private async *resolveWaterfall(
    cardId: string,
    slots: CardSlot[],
    ctx: OrchestratorContext,
    results: Map<string, Record<string, unknown>>,
    signal?: AbortSignal,
  ): AsyncGenerator<CardEvent> {
    // Topological resolution: process slots respecting depends_on
    const resolved = new Set<string>();
    const pending = [...slots];

    while (pending.length > 0) {
      if (signal?.aborted) return;

      // Find next slot whose dependencies are all resolved
      const readyIdx = pending.findIndex(s =>
        !s.depends_on || s.depends_on.every(dep => resolved.has(dep)),
      );

      if (readyIdx === -1) {
        // Circular dependency or missing dependency — fail remaining
        const slotIds = pending.map(s => s.slot_id).join(' → ');
        for (const slot of pending) {
          yield { type: 'card_error', card_id: cardId, error: `Unresolvable dependency for slot: ${slot.slot_id} (cycle: ${slotIds})`, recoverable: false };
        }
        break;
      }

      const slot = pending.splice(readyIdx, 1)[0]!;
      yield { type: 'slot_loading', card_id: cardId, slot_id: slot.slot_id };

      // Build upstream_data from resolved dependencies
      const upstreamData: Record<string, unknown> = {};
      if (slot.depends_on) {
        for (const depId of slot.depends_on) {
          upstreamData[depId] = results.get(depId);
        }
      }

      const resolver = this.registry.getResolver(slot.resolver);
      if (!resolver) {
        results.set(slot.slot_id, { error: `No resolver for type: ${slot.resolver}` });
        resolved.add(slot.slot_id);
        continue;
      }

      try {
        const resolverCtx = this.buildResolverContext(cardId, slot.slot_id, slot.params, ctx, upstreamData);
        const result = await withTimeout(
          resolver.resolve(resolverCtx),
          COMPOSITE_SLOT_TIMEOUT_MS,
          `Slot ${slot.slot_id} timed out`,
          signal,
        );
        results.set(slot.slot_id, result.data);
        resolved.add(slot.slot_id);
        yield { type: 'slot_ready', card_id: cardId, slot_id: slot.slot_id, data: result.data };
      } catch (err) {
        if (signal?.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        results.set(slot.slot_id, { error: message });
        resolved.add(slot.slot_id);
        yield { type: 'card_error', card_id: cardId, error: message, recoverable: true };
      }
    }
  }

  // ─── Helpers ────────────────────────────────────────────────────────────

  private buildResolverContext(
    cardId: string,
    slotId: string | undefined,
    params: Record<string, unknown>,
    ctx: OrchestratorContext,
    upstreamData?: Record<string, unknown>,
  ): ResolverContext {
    // Bug fix (M32): `...params` was spread AFTER the built-in fields, which means a slot
    // with a malicious or buggy `params: { container: null }` could overwrite the
    // container reference and crash the resolver. Strip any keys that conflict with
    // built-in fields before spreading.
    const RESERVED_KEYS = new Set([
      'user_id', 'session_id', 'conversation_id', 'card_id', 'slot_id',
      'intent', 'entities', 'enriched_context', 'upstream_data', 'container',
    ]);
    const safeParams: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params)) {
      if (!RESERVED_KEYS.has(k)) safeParams[k] = v;
    }
    return {
      user_id: ctx.user_id,
      session_id: ctx.session_id,
      conversation_id: ctx.conversation_id,
      card_id: cardId,
      slot_id: slotId,
      intent: ctx.intent,
      entities: ctx.entities,
      enriched_context: ctx.enriched_context,
      upstream_data: upstreamData,
      container: ctx.container,
      ...safeParams,
    } as ResolverContext;
  }

  private buildCompositeTitle(plan: CompositeCardPlan): string {
    const layoutTitles: Record<string, string> = {
      comparison: 'Comparison',
      dashboard: 'Dashboard',
      drill_down: 'Detail View',
      timeline: 'Timeline',
    };
    return layoutTitles[plan.layout] ?? 'Composite Card';
  }
}

// ─── Timeout Utility ──────────────────────────────────────────────────────────

function withTimeout<T>(promise: Promise<T>, ms: number, message: string, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) { reject(new Error('Aborted')); return; }

    const timer = setTimeout(() => reject(new Error(message)), ms);

    const cleanup = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); };
    const onAbort = () => { cleanup(); reject(new Error('Aborted')); };

    signal?.addEventListener('abort', onAbort, { once: true });

    promise
      .then(val => { cleanup(); resolve(val); })
      .catch(err => { cleanup(); reject(err); });
  });
}
