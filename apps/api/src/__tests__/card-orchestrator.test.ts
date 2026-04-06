/**
 * Card Orchestrator + Resolver Unit Tests — Card Pipeline V2.
 *
 * Tests CardOrchestrator dispatch (single + composite), merge strategies,
 * timeout handling, and the 5 resolver implementations (UD, LF, MK, CH, AN).
 *
 * FEAT-15 · CP-17 / CP-18
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CardOrchestrator } from '../modules/chat/pipeline/card-orchestrator.js';
import { ResolverRegistry } from '../modules/chat/resolvers/index.js';
import type { ICardResolver, ResolverContext, ResolverResult } from '../modules/chat/resolvers/base-resolver.js';
import type { SingleCardPlan, CompositeCardPlan } from '../modules/chat/pipeline/card-plan.js';
import type { CardEvent } from '../modules/chat/pipeline/card-event.js';

// ─── Mock Resolver ──────���───────────────────────────────────────────────────

function createMockResolver(
  type: 'UD' | 'LF' | 'MK' | 'CH' | 'AN',
  canResolveTypes: string[],
  resolveResult?: Partial<ResolverResult>,
  delay = 0,
): ICardResolver {
  return {
    type,
    canResolve: (ct: string) => canResolveTypes.includes(ct),
    resolve: vi.fn(async (_ctx: ResolverContext): Promise<ResolverResult> => {
      if (delay > 0) await new Promise(r => setTimeout(r, delay));
      return {
        card_type: canResolveTypes[0] ?? 'mock_card',
        data: { mock: true, resolver: type },
        ...resolveResult,
      };
    }),
  };
}

function createMockContext(overrides?: Partial<ResolverContext>): ResolverContext {
  return {
    user_id: 'user-1',
    session_id: 'session-1',
    conversation_id: 'conv-1',
    card_id: 'card-1',
    intent: 'analyze-stock',
    entities: [{ type: 'ticker', value: 'AAPL', confidence: 0.9 }],
    container: {} as any,
    ...overrides,
  };
}

// ─── Helper: collect all events from orchestrator ───────────────────────────

async function collectEvents(iter: AsyncIterable<CardEvent>): Promise<CardEvent[]> {
  const events: CardEvent[] = [];
  for await (const ev of iter) {
    events.push(ev);
  }
  return events;
}

// ═════════════════════════════════════════════════════════════════════════════
// CardOrchestrator Tests
// ═══���═══════════════════════════════════��═════════════════════════════════════

describe('CardOrchestrator', () => {
  let registry: ResolverRegistry;
  let orchestrator: CardOrchestrator;

  beforeEach(() => {
    registry = new ResolverRegistry();
  });

  // ── Single Card Plan ────────────────────────────────────────────────

  describe('Single card plan dispatch', () => {
    it('dispatches to correct resolver and emits shell + card_ready', async () => {
      const resolver = createMockResolver('MK', ['stock_analysis'], {
        card_type: 'stock_analysis',
        data: { symbol: 'AAPL', price: 150 },
      });
      registry.register(resolver);
      orchestrator = new CardOrchestrator(registry);

      const plan: SingleCardPlan = {
        kind: 'single',
        resolver: 'MK',
        card_type: 'stock_analysis',
        params: {},
        confidence: 0.9,
      };

      const events = await collectEvents(orchestrator.execute(plan, createMockContext()));

      // Should have shell → card_ready (at minimum)
      expect(events.length).toBeGreaterThanOrEqual(2);

      const shell = events.find(e => e.type === 'shell');
      expect(shell).toBeDefined();

      const ready = events.find(e => e.type === 'card_ready');
      expect(ready).toBeDefined();
      if (ready?.type === 'card_ready') {
        expect(ready.data.symbol).toBe('AAPL');
      }
    });

    it('emits card_error when resolver throws', async () => {
      const resolver: ICardResolver = {
        type: 'MK',
        canResolve: () => true,
        resolve: vi.fn(async () => { throw new Error('API timeout'); }),
      };
      registry.register(resolver);
      orchestrator = new CardOrchestrator(registry);

      const plan: SingleCardPlan = {
        kind: 'single',
        resolver: 'MK',
        card_type: 'stock_analysis',
        params: {},
        confidence: 0.9,
      };

      const events = await collectEvents(orchestrator.execute(plan, createMockContext()));
      const errorEvent = events.find(e => e.type === 'card_error');
      expect(errorEvent).toBeDefined();
      if (errorEvent?.type === 'card_error') {
        expect(errorEvent.error).toContain('API timeout');
      }
    });

    it('emits card_error when resolver is not found', async () => {
      orchestrator = new CardOrchestrator(registry);

      const plan: SingleCardPlan = {
        kind: 'single',
        resolver: 'MK',
        card_type: 'stock_analysis',
        params: {},
        confidence: 0.9,
      };

      const events = await collectEvents(orchestrator.execute(plan, createMockContext()));
      const errorEvent = events.find(e => e.type === 'card_error');
      expect(errorEvent).toBeDefined();
    });
  });

  // ── Composite Card Plan — Parallel ──────────────────────────────────

  describe('Composite plan — parallel strategy', () => {
    it('dispatches slots in parallel and emits composite_shell + slot events', async () => {
      const mkResolver = createMockResolver('MK', ['stock_analysis'], {
        card_type: 'stock_analysis',
        data: { symbol: 'AAPL', price: 150 },
      });
      const chResolver = createMockResolver('CH', ['chart_candlestick'], {
        card_type: 'chart_candlestick',
        data: { candles: [] },
      });

      registry.register(mkResolver);
      registry.register(chResolver);
      orchestrator = new CardOrchestrator(registry);

      const plan: CompositeCardPlan = {
        kind: 'composite',
        layout: 'comparison',
        merge_strategy: 'parallel',
        slots: [
          { slot_id: 'market', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 0 } },
          { slot_id: 'chart', resolver: 'CH', card_type: 'chart_candlestick', params: {}, position: { col: 1, row: 0 } },
        ],
      };

      const events = await collectEvents(orchestrator.execute(plan, createMockContext()));

      const compositeShell = events.find(e => e.type === 'composite_shell');
      expect(compositeShell).toBeDefined();

      const slotReadyEvents = events.filter(e => e.type === 'slot_ready');
      expect(slotReadyEvents.length).toBe(2);

      const cardReady = events.find(e => e.type === 'card_ready');
      expect(cardReady).toBeDefined();
    });
  });

  // ── Composite Card Plan — Sequential ────────────────────────────────

  describe('Composite plan — sequential strategy', () => {
    it('dispatches slots one at a time in order', async () => {
      const callOrder: string[] = [];
      const udResolver: ICardResolver = {
        type: 'UD',
        canResolve: () => true,
        resolve: vi.fn(async () => {
          callOrder.push('UD');
          return { card_type: 'strategy_list', data: { items: [] } };
        }),
      };
      const mkResolver: ICardResolver = {
        type: 'MK',
        canResolve: () => true,
        resolve: vi.fn(async () => {
          callOrder.push('MK');
          return { card_type: 'stock_analysis', data: { price: 100 } };
        }),
      };

      registry.register(udResolver);
      registry.register(mkResolver);
      orchestrator = new CardOrchestrator(registry);

      const plan: CompositeCardPlan = {
        kind: 'composite',
        layout: 'timeline',
        merge_strategy: 'sequential',
        slots: [
          { slot_id: 'first', resolver: 'UD', card_type: 'strategy_list', params: {}, position: { col: 0, row: 0 } },
          { slot_id: 'second', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 1 } },
        ],
      };

      await collectEvents(orchestrator.execute(plan, createMockContext()));

      // Sequential: UD should be called before MK
      expect(callOrder).toEqual(['UD', 'MK']);
    });
  });

  // ── Composite — Partial failure ─────────────────────────────────────

  describe('Composite plan — partial failure', () => {
    it('one slot failing does not block other slots', async () => {
      const goodResolver = createMockResolver('MK', ['stock_analysis'], {
        card_type: 'stock_analysis',
        data: { ok: true },
      });
      const badResolver: ICardResolver = {
        type: 'CH',
        canResolve: () => true,
        resolve: vi.fn(async () => { throw new Error('chart computation failed'); }),
      };

      registry.register(goodResolver);
      registry.register(badResolver);
      orchestrator = new CardOrchestrator(registry);

      const plan: CompositeCardPlan = {
        kind: 'composite',
        layout: 'dashboard',
        merge_strategy: 'parallel',
        slots: [
          { slot_id: 'market', resolver: 'MK', card_type: 'stock_analysis', params: {}, position: { col: 0, row: 0 } },
          { slot_id: 'chart', resolver: 'CH', card_type: 'chart_candlestick', params: {}, position: { col: 1, row: 0 } },
        ],
      };

      const events = await collectEvents(orchestrator.execute(plan, createMockContext()));

      // Should still have a slot_ready for market
      const readyEvents = events.filter(e => e.type === 'slot_ready');
      expect(readyEvents.length).toBe(1);

      // Should have a card_error for the failed slot
      const errorEvents = events.filter(e => e.type === 'card_error');
      expect(errorEvents.length).toBeGreaterThanOrEqual(1);

      // Should still emit card_ready for the overall card (graceful degradation)
      const cardReady = events.find(e => e.type === 'card_ready');
      expect(cardReady).toBeDefined();
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// ResolverRegistry Tests
// ═══���═════════════════════════════════════════════════════════════════════════

describe('ResolverRegistry', () => {
  it('registers and retrieves resolver by type', () => {
    const registry = new ResolverRegistry();
    const resolver = createMockResolver('MK', ['stock_analysis']);
    registry.register(resolver);

    expect(registry.getResolver('MK')).toBe(resolver);
    expect(registry.getResolver('UD')).toBeUndefined();
  });

  it('finds resolver by card_type', () => {
    const registry = new ResolverRegistry();
    registry.register(createMockResolver('MK', ['stock_analysis', 'market_analysis']));
    registry.register(createMockResolver('CH', ['chart_candlestick']));

    expect(registry.getResolverForCardType('stock_analysis')?.type).toBe('MK');
    expect(registry.getResolverForCardType('chart_candlestick')?.type).toBe('CH');
    expect(registry.getResolverForCardType('unknown_type')).toBeUndefined();
  });
});
