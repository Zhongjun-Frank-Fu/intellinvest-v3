/**
 * Waterfall Merge Strategy — CardOrchestrator integration tests.
 *
 * Validates slot dependency chains, upstream data flow, error cascading,
 * and AbortSignal cancellation in waterfall mode.
 *
 * Sprint 2 · Task 2.7
 */

import { describe, it, expect, vi } from 'vitest';
import { CardOrchestrator } from '../../modules/chat/pipeline/card-orchestrator.js';
import { ResolverRegistry } from '../../modules/chat/resolvers/index.js';
import type { ICardResolver, ResolverContext, ResolverResult } from '../../modules/chat/resolvers/base-resolver.js';
import type { CompositeCardPlan } from '../../modules/chat/pipeline/card-plan.js';
import type { CardEvent } from '../../modules/chat/pipeline/card-event.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function mockResolver(
  type: 'UD' | 'LF' | 'MK' | 'CH' | 'AN',
  impl: (ctx: ResolverContext) => Promise<ResolverResult>,
): ICardResolver {
  return {
    type,
    canResolve: () => true,
    resolve: vi.fn(impl),
  };
}

function makeCtx(overrides?: Partial<import('../../modules/chat/pipeline/card-orchestrator.js').OrchestratorContext>) {
  return {
    user_id: 'u1', session_id: 's1', conversation_id: 'c1',
    intent: 'test', entities: [], container: {} as any,
    ...overrides,
  };
}

async function collect(iter: AsyncIterable<CardEvent>): Promise<CardEvent[]> {
  const events: CardEvent[] = [];
  for await (const ev of iter) events.push(ev);
  return events;
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('CardOrchestrator — waterfall merge strategy', () => {
  it('slot[1] receives upstream_data from slot[0]', async () => {
    const registry = new ResolverRegistry();
    let receivedUpstream: unknown = undefined;

    registry.register(mockResolver('MK', async () => ({
      card_type: 'stock_analysis',
      data: { symbol: 'AAPL', price: 150 },
    })));

    registry.register(mockResolver('AN', async (ctx: ResolverContext) => {
      receivedUpstream = ctx.upstream_data;
      return { card_type: 'risk_analysis', data: { risk_score: 0.7 } };
    }));

    const orchestrator = new CardOrchestrator(registry);

    const plan: CompositeCardPlan = {
      kind: 'composite',
      layout: 'drill_down',
      merge_strategy: 'waterfall',
      slots: [
        { slot_id: 'analysis', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 0 } },
        { slot_id: 'risk', resolver: 'AN', card_type: 'risk_analysis', params: {}, position: { col: 0, row: 1 }, depends_on: ['analysis'] },
      ],
    };

    const events = await collect(orchestrator.execute(plan, makeCtx()));

    // Verify upstream data was passed to second slot
    expect(receivedUpstream).toBeDefined();
    expect((receivedUpstream as any).analysis).toEqual({ symbol: 'AAPL', price: 150 });

    // Both slots should be ready
    const readyEvents = events.filter(e => e.type === 'slot_ready');
    expect(readyEvents.length).toBe(2);

    // card_ready should be last
    const cardReady = events.find(e => e.type === 'card_ready');
    expect(cardReady).toBeDefined();
  });

  it('slot[0] error still allows slot[1] to execute with error in upstream', async () => {
    const registry = new ResolverRegistry();
    let receivedUpstream: unknown = undefined;

    registry.register(mockResolver('MK', async () => {
      throw new Error('Market data unavailable');
    }));

    registry.register(mockResolver('AN', async (ctx: ResolverContext) => {
      receivedUpstream = ctx.upstream_data;
      return { card_type: 'risk_analysis', data: { fallback: true } };
    }));

    const orchestrator = new CardOrchestrator(registry);

    const plan: CompositeCardPlan = {
      kind: 'composite',
      layout: 'drill_down',
      merge_strategy: 'waterfall',
      slots: [
        { slot_id: 'market', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 0 } },
        { slot_id: 'risk', resolver: 'AN', card_type: 'risk_analysis', params: {}, position: { col: 0, row: 1 }, depends_on: ['market'] },
      ],
    };

    const events = await collect(orchestrator.execute(plan, makeCtx()));

    // Should have error for market slot
    const errors = events.filter(e => e.type === 'card_error');
    expect(errors.length).toBeGreaterThanOrEqual(1);

    // Downstream slot should still execute with error data in upstream
    expect(receivedUpstream).toBeDefined();
    expect((receivedUpstream as any).market).toHaveProperty('error');

    // Should have slot_ready for risk slot
    const readyEvents = events.filter(e => e.type === 'slot_ready');
    expect(readyEvents.length).toBe(1);
  });

  it('detects circular dependencies and emits errors', async () => {
    const registry = new ResolverRegistry();
    registry.register(mockResolver('MK', async () => ({ card_type: 'stock_analysis', data: {} })));
    registry.register(mockResolver('AN', async () => ({ card_type: 'risk_analysis', data: {} })));

    const orchestrator = new CardOrchestrator(registry);

    const plan: CompositeCardPlan = {
      kind: 'composite',
      layout: 'dashboard',
      merge_strategy: 'waterfall',
      slots: [
        { slot_id: 'a', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 0 }, depends_on: ['b'] },
        { slot_id: 'b', resolver: 'AN', card_type: 'risk_analysis', params: {}, position: { col: 0, row: 1 }, depends_on: ['a'] },
      ],
    };

    const events = await collect(orchestrator.execute(plan, makeCtx()));

    // Should detect cycle and emit error events
    const errors = events.filter(e => e.type === 'card_error');
    expect(errors.length).toBeGreaterThanOrEqual(2);

    // Error messages should mention cycle
    for (const err of errors) {
      if (err.type === 'card_error') {
        expect(err.error).toContain('Unresolvable dependency');
      }
    }
  });

  it('AbortSignal cancels execution mid-waterfall', async () => {
    const registry = new ResolverRegistry();
    const callOrder: string[] = [];

    registry.register(mockResolver('MK', async () => {
      callOrder.push('MK');
      await new Promise(r => setTimeout(r, 10));
      return { card_type: 'stock_analysis', data: { ok: true } };
    }));

    registry.register(mockResolver('AN', async () => {
      callOrder.push('AN');
      return { card_type: 'risk_analysis', data: {} };
    }));

    const orchestrator = new CardOrchestrator(registry);

    const plan: CompositeCardPlan = {
      kind: 'composite',
      layout: 'drill_down',
      merge_strategy: 'waterfall',
      slots: [
        { slot_id: 'first', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 0 } },
        { slot_id: 'second', resolver: 'AN', card_type: 'risk_analysis', params: {}, position: { col: 0, row: 1 }, depends_on: ['first'] },
      ],
    };

    // Abort immediately after first slot starts
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 5);

    const events = await collect(orchestrator.execute(plan, makeCtx(), ac.signal));

    // Should have composite_shell and slot_loading but abort cut execution short
    const compositeShell = events.find(e => e.type === 'composite_shell');
    expect(compositeShell).toBeDefined();

    // Second resolver should NOT have been called (aborted before it could run)
    // Note: timing-dependent — the first resolver may or may not complete
    expect(callOrder.length).toBeLessThanOrEqual(1);
  });

  it('three-slot chain resolves in correct order', async () => {
    const registry = new ResolverRegistry();
    const callOrder: string[] = [];

    registry.register(mockResolver('UD', async () => {
      callOrder.push('UD');
      return { card_type: 'portfolio_review', data: { positions: ['AAPL', 'MSFT'] } };
    }));

    registry.register(mockResolver('MK', async () => {
      callOrder.push('MK');
      return { card_type: 'stock_analysis', data: { analysis: true } };
    }));

    registry.register(mockResolver('AN', async () => {
      callOrder.push('AN');
      return { card_type: 'risk_analysis', data: { risk: 0.5 } };
    }));

    const orchestrator = new CardOrchestrator(registry);

    const plan: CompositeCardPlan = {
      kind: 'composite',
      layout: 'drill_down',
      merge_strategy: 'waterfall',
      slots: [
        { slot_id: 'portfolio', resolver: 'UD', card_type: 'portfolio_review', params: {}, position: { col: 0, row: 0 } },
        { slot_id: 'analysis', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 1 }, depends_on: ['portfolio'] },
        { slot_id: 'risk', resolver: 'AN', card_type: 'risk_analysis', params: {}, position: { col: 0, row: 2 }, depends_on: ['analysis'] },
      ],
    };

    const events = await collect(orchestrator.execute(plan, makeCtx()));

    // Waterfall: UD → MK → AN in order
    expect(callOrder).toEqual(['UD', 'MK', 'AN']);

    // All 3 slots ready + 1 card_ready
    const readyEvents = events.filter(e => e.type === 'slot_ready');
    expect(readyEvents.length).toBe(3);
  });
});
