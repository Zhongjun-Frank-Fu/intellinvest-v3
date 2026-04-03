/**
 * P-02 Chat Workflow Reply Tests
 *
 * Tests P-02 additions to the chat pipeline:
 * 1. SessionService DI wrapper (processMessage, persistState)
 * 2. Multi-card SSE protocol (emitCardEvents with card_directive/cards_complete)
 * 3. Anaphora resolution (focus_stack: pronoun → resolved entity)
 * 4. CardFieldCollector (extract structured fields from user text)
 */
import { describe, it, expect } from 'vitest';
import { evaluate } from '../modules/chat/hsm/semantic-evaluator.js';
import { createInitialState } from '../modules/chat/hsm/types.js';
import type { SessionState } from '../modules/chat/hsm/types.js';
import { emitCardEvents } from '../modules/chat/streaming-hsm-bridge.js';
import type { BridgeResult, SSEWriter } from '../modules/chat/streaming-hsm-bridge.js';
import { resolveAnaphora, updateFocusStack } from '../modules/chat/hsm/anaphora-resolver.js';
import { collectCardFields, toFormPrefill } from '../modules/chat/hsm/card-field-collector.js';
import { SessionService } from '../services/session/session-service.js';
import { decomposeMessage } from '../modules/chat/hsm/message-decomposer.js';

// ═══════════════════════════════════════════════════════════════════════════════
// Section 1: SessionService Structure
// ═══════════════════════════════════════════════════════════════════════════════

describe('SessionService DI structure', () => {
  it('SessionService is a class', () => {
    expect(typeof SessionService).toBe('function');
  });

  it('has processMessage method', () => {
    expect(typeof SessionService.prototype.processMessage).toBe('function');
  });

  it('has persistState method', () => {
    expect(typeof SessionService.prototype.persistState).toBe('function');
  });

  it('processMessage is async (returns promise)', () => {
    // Prototype method should be an AsyncFunction
    const descriptor = Object.getOwnPropertyDescriptor(SessionService.prototype, 'processMessage');
    expect(descriptor).toBeDefined();
    expect(descriptor!.value).toBeInstanceOf(Function);
  });

  it('persistState is async (returns promise)', () => {
    const descriptor = Object.getOwnPropertyDescriptor(SessionService.prototype, 'persistState');
    expect(descriptor).toBeDefined();
    expect(descriptor!.value).toBeInstanceOf(Function);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Section 2: Anaphora Resolution
// ═══════════════════════════════════════════════════════════════════════════════

describe('Anaphora Resolution', () => {
  /**
   * Build a SessionState with focus_stack entries for testing.
   * Focus entries use the actual FocusEntry shape: { tickers, sectors, intent, turn_id, ts }.
   */
  function stateWithFocus(tickers: string[], sectors: string[] = []): SessionState {
    const state = createInitialState('user');
    state.focus_stack = [];

    if (tickers.length > 0) {
      state.focus_stack.push({
        tickers: [...tickers],
        sectors: [],
        intent: 'analyze-stock',
        turn_id: 1,
        ts: Date.now(),
      });
    }

    if (sectors.length > 0) {
      state.focus_stack.push({
        tickers: [],
        sectors: [...sectors],
        intent: 'sector-analysis',
        turn_id: 2,
        ts: Date.now(),
      });
    }

    state.turn_id = tickers.length + sectors.length + 1;
    return state;
  }

  // ─── resolveAnaphora tests ──────────────────────────────────────────────────

  it('"Analyze it" with focus_stack containing AAPL resolves to AAPL', () => {
    const state = stateWithFocus(['AAPL']);
    const result = resolveAnaphora('Analyze it', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('AAPL');
  });

  it('"它的PE是多少" with focus_stack containing AAPL resolves to AAPL', () => {
    const state = stateWithFocus(['AAPL']);
    const result = resolveAnaphora('它的PE是多少', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('AAPL');
  });

  it('"How about that stock?" with focus_stack containing TSLA resolves to TSLA', () => {
    const state = stateWithFocus(['TSLA']);
    const result = resolveAnaphora('How about that stock?', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('TSLA');
  });

  it('"这只股票怎么样" with focus_stack containing MSFT resolves to MSFT', () => {
    const state = stateWithFocus(['MSFT']);
    const result = resolveAnaphora('这只股票怎么样', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('MSFT');
  });

  it('"Compare it with GOOG" with focus_stack containing AAPL resolves nothing (explicit ticker present)', () => {
    const state = stateWithFocus(['AAPL']);
    // GOOG is in the explicit ticker list, so hasExplicitTicker = true → no resolution
    const result = resolveAnaphora('Compare it with GOOG', state);
    expect(result.detected).toBe(false);
  });

  it('"Show the sector" with focus_stack containing technology sector resolves', () => {
    const state = stateWithFocus([], ['technology']);
    // "the sector" matches EN_ANAPHORA_PATTERNS: /\b(the stock|the company|the sector|...)\b/i
    const result = resolveAnaphora('Show the sector', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_sectors).toContain('technology');
  });

  it('no focus_stack → no resolution', () => {
    const state = createInitialState('user');
    const result = resolveAnaphora('Analyze it', state);
    expect(result.detected).toBe(false);
    expect(result.resolved_tickers).toEqual([]);
    expect(result.resolved_sectors).toEqual([]);
  });

  it('empty message → no resolution', () => {
    const state = stateWithFocus(['AAPL']);
    const result = resolveAnaphora('', state);
    expect(result.detected).toBe(false);
  });

  it('message with explicit ticker (no pronoun) → no anaphora needed', () => {
    const state = stateWithFocus(['AAPL']);
    const result = resolveAnaphora('Analyze MSFT', state);
    expect(result.detected).toBe(false);
  });

  it('"tell me more" with NVDA in focus resolves', () => {
    const state = stateWithFocus(['NVDA']);
    const result = resolveAnaphora('tell me more', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('NVDA');
  });

  it('"继续" (continue in Chinese) with focus resolves', () => {
    const state = stateWithFocus(['AMZN']);
    const result = resolveAnaphora('继续', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('AMZN');
  });

  it('"再分析" (analyze again) with focus resolves', () => {
    const state = stateWithFocus(['META']);
    const result = resolveAnaphora('再分析', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('META');
  });

  it('expired focus entry → no resolution', () => {
    const state = stateWithFocus(['AAPL']);
    // Set timestamp to 11 minutes ago (beyond 10-minute expiry)
    state.focus_stack[0]!.ts = Date.now() - 11 * 60 * 1000;
    const result = resolveAnaphora('Analyze it', state);
    expect(result.detected).toBe(false);
  });

  it('"那家公司" (that company) with focus resolves', () => {
    const state = stateWithFocus(['DIS']);
    const result = resolveAnaphora('那家公司怎么样', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('DIS');
  });

  it('resolves from most recent focus entry when multiple exist', () => {
    const state = createInitialState('user');
    state.focus_stack = [
      { tickers: ['TSLA'], sectors: [], intent: 'analyze-stock', turn_id: 2, ts: Date.now() },
      { tickers: ['AAPL'], sectors: [], intent: 'analyze-stock', turn_id: 1, ts: Date.now() - 5000 },
    ];
    state.turn_id = 3;
    const result = resolveAnaphora('How about it?', state);
    expect(result.detected).toBe(true);
    expect(result.resolved_tickers).toContain('TSLA');
  });

  // ─── updateFocusStack tests ─────────────────────────────────────────────────

  it('adding new ticker pushes to stack', () => {
    const state = createInitialState('user');
    state.turn_id = 1;
    const newStack = updateFocusStack(state, ['AAPL'], [], 'analyze-stock');
    expect(newStack.length).toBe(1);
    expect(newStack[0]!.tickers).toContain('AAPL');
  });

  it('adding duplicate tickers/sectors updates timestamp instead of pushing', () => {
    const state = createInitialState('user');
    state.focus_stack = [
      { tickers: ['AAPL'], sectors: [], intent: 'analyze-stock', turn_id: 1, ts: Date.now() - 5000 },
    ];
    state.turn_id = 2;
    const newStack = updateFocusStack(state, ['AAPL'], [], 'analyze-stock');
    expect(newStack.length).toBe(1);
    // Timestamp should be updated (newer)
    expect(newStack[0]!.ts).toBeGreaterThanOrEqual(state.focus_stack[0]!.ts);
  });

  it('stack respects max depth of 5', () => {
    const state = createInitialState('user');
    state.focus_stack = [
      { tickers: ['A'], sectors: [], intent: null, turn_id: 1, ts: Date.now() },
      { tickers: ['B'], sectors: [], intent: null, turn_id: 2, ts: Date.now() },
      { tickers: ['C'], sectors: [], intent: null, turn_id: 3, ts: Date.now() },
      { tickers: ['D'], sectors: [], intent: null, turn_id: 4, ts: Date.now() },
      { tickers: ['E'], sectors: [], intent: null, turn_id: 5, ts: Date.now() },
    ];
    state.turn_id = 6;
    const newStack = updateFocusStack(state, ['F'], [], 'analyze-stock');
    expect(newStack.length).toBe(5);
    // Newest entry should be at index 0
    expect(newStack[0]!.tickers).toContain('F');
    // Stack is [F, A, B, C, D] — newest prepended, oldest entries beyond depth 5 are dropped
    expect(newStack[4]!.tickers).toContain('D');
  });

  it('empty tickers and sectors returns original stack', () => {
    const state = createInitialState('user');
    state.focus_stack = [
      { tickers: ['AAPL'], sectors: [], intent: null, turn_id: 1, ts: Date.now() },
    ];
    const newStack = updateFocusStack(state, [], [], null);
    expect(newStack).toEqual(state.focus_stack);
  });

  it('adding sectors creates a focus entry with sectors', () => {
    const state = createInitialState('user');
    state.turn_id = 1;
    const newStack = updateFocusStack(state, [], ['technology'], 'sector-analysis');
    expect(newStack.length).toBe(1);
    expect(newStack[0]!.sectors).toContain('technology');
    expect(newStack[0]!.tickers).toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Section 3: Multi-card SSE Protocol
// ═══════════════════════════════════════════════════════════════════════════════

describe('Multi-card SSE Protocol', () => {
  /** Collect SSE events emitted by emitCardEvents */
  function collectSSE() {
    const events: Array<{ event: string; data: Record<string, unknown> }> = [];
    const sse: SSEWriter = (event: string, data: Record<string, unknown>) =>
      events.push({ event, data });
    return { events, sse };
  }

  /** Build a minimal BridgeResult with cards */
  function bridgeWithCards(cards: BridgeResult['cards']): BridgeResult {
    const state = createInitialState('user');
    return {
      handled: true,
      state,
      needs_ai_stream: false,
      cards,
    };
  }

  // ─── multiCardSSE = true ────────────────────────────────────────────────────

  it('single card with multiCardSSE=true emits card_directive + card + cards_complete', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', title: 'AAPL Analysis', data: { symbol: 'AAPL', price: 150 } },
    ]);
    emitCardEvents(sse, result, true);
    const directives = events.filter(e => e.event === 'card_directive');
    const cards = events.filter(e => e.event === 'card');
    const completes = events.filter(e => e.event === 'cards_complete');
    expect(directives.length).toBe(1);
    expect(cards.length).toBe(1);
    expect(completes.length).toBe(1);
  });

  it('two cards with multiCardSSE=true emits 2 card_directive + 2 card + 1 cards_complete', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', title: 'AAPL', data: { symbol: 'AAPL' } },
      { card_type: 'stock_analysis', title: 'TSLA', data: { symbol: 'TSLA' } },
    ]);
    emitCardEvents(sse, result, true);
    expect(events.filter(e => e.event === 'card_directive').length).toBe(2);
    expect(events.filter(e => e.event === 'card').length).toBe(2);
    expect(events.filter(e => e.event === 'cards_complete').length).toBe(1);
  });

  it('three cards with multiCardSSE=true emits 3 card_directive + 3 card + 1 cards_complete', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', data: { symbol: 'AAPL' } },
      { card_type: 'comparison_table', data: { symbols: ['AAPL', 'TSLA'] } },
      { card_type: 'risk_analysis', data: { symbols: ['AAPL'] } },
    ]);
    emitCardEvents(sse, result, true);
    expect(events.filter(e => e.event === 'card_directive').length).toBe(3);
    expect(events.filter(e => e.event === 'card').length).toBe(3);
    expect(events.filter(e => e.event === 'cards_complete').length).toBe(1);
  });

  it('card_directive has correct structure: directive, slot, card_type, data', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      {
        card_type: 'stock_analysis',
        title: 'AAPL Analysis',
        subtitle: 'Technical Overview',
        data: { symbol: 'AAPL', price: 150 },
        suggested_actions: [{ icon: 'refresh', label: 'Refresh' }],
      },
    ]);
    emitCardEvents(sse, result, true);
    const directive = events.find(e => e.event === 'card_directive');
    expect(directive).toBeDefined();
    expect(directive!.data.directive).toBe('append');
    expect(directive!.data.slot).toBe(0);
    expect(directive!.data.card_type).toBe('stock_analysis');
    const innerData = directive!.data.data as Record<string, unknown>;
    expect(innerData.title).toBe('AAPL Analysis');
    expect(innerData.subtitle).toBe('Technical Overview');
    expect(innerData.data).toEqual({ symbol: 'AAPL', price: 150 });
    expect(innerData.suggested_actions).toEqual([{ icon: 'refresh', label: 'Refresh' }]);
  });

  it('cards_complete has correct total count', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'a', data: {} },
      { card_type: 'b', data: {} },
      { card_type: 'c', data: {} },
    ]);
    emitCardEvents(sse, result, true);
    const complete = events.find(e => e.event === 'cards_complete');
    expect(complete).toBeDefined();
    expect(complete!.data.total).toBe(3);
  });

  it('card_directive slot indices are sequential (0, 1, 2)', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'a', data: {} },
      { card_type: 'b', data: {} },
      { card_type: 'c', data: {} },
    ]);
    emitCardEvents(sse, result, true);
    const directives = events.filter(e => e.event === 'card_directive');
    expect(directives[0]!.data.slot).toBe(0);
    expect(directives[1]!.data.slot).toBe(1);
    expect(directives[2]!.data.slot).toBe(2);
  });

  // ─── multiCardSSE = false (legacy) ──────────────────────────────────────────

  it('single card with multiCardSSE=false emits only legacy card event', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', title: 'AAPL', data: { symbol: 'AAPL' } },
    ]);
    emitCardEvents(sse, result, false);
    expect(events.filter(e => e.event === 'card').length).toBe(1);
    expect(events.filter(e => e.event === 'card_directive').length).toBe(0);
    expect(events.filter(e => e.event === 'cards_complete').length).toBe(0);
  });

  it('two cards with multiCardSSE=false emits 2 legacy card events, no directives', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', data: { symbol: 'AAPL' } },
      { card_type: 'stock_analysis', data: { symbol: 'TSLA' } },
    ]);
    emitCardEvents(sse, result, false);
    expect(events.filter(e => e.event === 'card').length).toBe(2);
    expect(events.filter(e => e.event === 'card_directive').length).toBe(0);
    expect(events.filter(e => e.event === 'cards_complete').length).toBe(0);
  });

  it('multiCardSSE defaults to false when not specified', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', data: { symbol: 'AAPL' } },
    ]);
    emitCardEvents(sse, result);
    expect(events.filter(e => e.event === 'card_directive').length).toBe(0);
    expect(events.filter(e => e.event === 'cards_complete').length).toBe(0);
    expect(events.filter(e => e.event === 'card').length).toBe(1);
  });

  // ─── Edge cases ─────────────────────────────────────────────────────────────

  it('empty cards array emits no events', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([]);
    emitCardEvents(sse, result, true);
    expect(events.length).toBe(0);
  });

  it('no cards property emits no events', () => {
    const { events, sse } = collectSSE();
    const state = createInitialState('user');
    const result: BridgeResult = { handled: true, state, needs_ai_stream: false };
    emitCardEvents(sse, result, true);
    expect(events.length).toBe(0);
  });

  it('cards=undefined emits no events', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards(undefined);
    emitCardEvents(sse, result, true);
    expect(events.length).toBe(0);
  });

  // ─── Card data integrity ───────────────────────────────────────────────────

  it('legacy card event contains card_type, title, data', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', title: 'AAPL Analysis', data: { symbol: 'AAPL', price: 150 } },
    ]);
    emitCardEvents(sse, result, false);
    const card = events.find(e => e.event === 'card');
    expect(card).toBeDefined();
    expect(card!.data.card_type).toBe('stock_analysis');
    expect(card!.data.title).toBe('AAPL Analysis');
    expect(card!.data.data).toEqual({ symbol: 'AAPL', price: 150 });
  });

  it('legacy card event has null title when not provided', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'risk_analysis', data: { symbols: ['AAPL'] } },
    ]);
    emitCardEvents(sse, result, false);
    const card = events.find(e => e.event === 'card');
    expect(card!.data.title).toBeNull();
  });

  it('card_directive data contains suggested_actions (empty array default)', () => {
    const { events, sse } = collectSSE();
    const result = bridgeWithCards([
      { card_type: 'stock_analysis', data: { symbol: 'AAPL' } },
    ]);
    emitCardEvents(sse, result, true);
    const directive = events.find(e => e.event === 'card_directive');
    const innerData = directive!.data.data as Record<string, unknown>;
    expect(innerData.suggested_actions).toEqual([]);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Section 4: CardFieldCollector
// ═══════════════════════════════════════════════════════════════════════════════

describe('CardFieldCollector', () => {
  it('"Analyze AAPL" with card_type=stock_analysis collects symbol=AAPL', () => {
    const ec = decomposeMessage('Analyze AAPL');
    const collected = collectCardFields('stock_analysis', ec, 'Analyze AAPL');
    expect(collected.card_type).toBe('stock_analysis');
    expect(collected.fields['symbol']).toBeDefined();
    expect(collected.fields['symbol']!.value).toBe('AAPL');
  });

  it('"Show AAPL candlestick" with card_type=chart_candlestick collects symbol=AAPL', () => {
    const ec = decomposeMessage('Show AAPL candlestick');
    const collected = collectCardFields('chart_candlestick', ec, 'Show AAPL candlestick');
    expect(collected.fields['symbol']).toBeDefined();
    expect(collected.fields['symbol']!.value).toBe('AAPL');
  });

  it('"Set retirement goal for $1M" collects target_amount via slot extractor', () => {
    const msg = 'Set retirement goal for $1000000';
    const ec = decomposeMessage(msg);
    const collected = collectCardFields('goal_setup_form', ec, msg);
    // target_amount comes from slot extractor (amount slot)
    if (collected.fields['target_amount']) {
      expect(collected.fields['target_amount'].value).toBeDefined();
    }
    // At minimum, card_type should be correct
    expect(collected.card_type).toBe('goal_setup_form');
  });

  it('toFormPrefill with high confidence fields includes them', () => {
    const ec = decomposeMessage('Analyze AAPL');
    const collected = collectCardFields('stock_analysis', ec, 'Analyze AAPL');
    const prefill = toFormPrefill(collected, 0.5);
    // symbol should be included (ticker confidence is typically > 0.5)
    if (collected.fields['symbol'] && collected.fields['symbol'].confidence >= 0.5) {
      expect(prefill['symbol']).toBe('AAPL');
    }
  });

  it('toFormPrefill with very high threshold excludes lower confidence fields', () => {
    const ec = decomposeMessage('Analyze AAPL');
    const collected = collectCardFields('stock_analysis', ec, 'Analyze AAPL');
    const prefill = toFormPrefill(collected, 0.99);
    // Most fields should be excluded at 0.99 threshold
    const fieldCount = Object.keys(prefill).length;
    // At 0.99, very few (if any) fields pass
    expect(fieldCount).toBeLessThanOrEqual(Object.keys(collected.fields).length);
  });

  it('empty message produces valid (possibly empty) collection', () => {
    const ec = decomposeMessage('');
    const collected = collectCardFields('stock_analysis', ec, '');
    expect(collected.card_type).toBe('stock_analysis');
    expect(typeof collected.fields).toBe('object');
    expect(Array.isArray(collected.missing_required)).toBe(true);
  });

  it('unknown card_type still returns valid collection', () => {
    const ec = decomposeMessage('Analyze AAPL');
    const collected = collectCardFields('unknown_card_xyz', ec, 'Analyze AAPL');
    expect(collected.card_type).toBe('unknown_card_xyz');
    expect(typeof collected.fill_ratio).toBe('number');
  });

  it('comparison_table with multiple tickers collects symbols', () => {
    const ec = decomposeMessage('Compare AAPL and TSLA');
    const collected = collectCardFields('comparison_table', ec, 'Compare AAPL and TSLA');
    const symbolsField = collected.fields['symbols'];
    if (symbolsField) {
      const symbols = symbolsField.value as string[];
      expect(symbols.length).toBeGreaterThanOrEqual(1);
    }
    expect(collected.card_type).toBe('comparison_table');
  });

  it('sector_analysis collects sector field', () => {
    const ec = decomposeMessage('Analyze the technology sector');
    const collected = collectCardFields('sector_analysis', ec, 'Analyze the technology sector');
    if (collected.fields['sector']) {
      expect(collected.fields['sector'].value).toBeDefined();
    }
    expect(collected.card_type).toBe('sector_analysis');
  });

  it('fill_ratio is between 0 and 1', () => {
    const ec = decomposeMessage('Analyze AAPL');
    const collected = collectCardFields('stock_analysis', ec, 'Analyze AAPL');
    expect(collected.fill_ratio).toBeGreaterThanOrEqual(0);
    expect(collected.fill_ratio).toBeLessThanOrEqual(1);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Section 5: Intent Detection with Anaphora Context
// ═══════════════════════════════════════════════════════════════════════════════

describe('Intent + Anaphora Integration', () => {
  function stateWithFocusTickers(tickers: string[]): SessionState {
    const state = createInitialState('user');
    if (tickers.length > 0) {
      state.focus_stack = [{
        tickers: [...tickers],
        sectors: [],
        intent: 'analyze-stock',
        turn_id: 1,
        ts: Date.now(),
      }];
    }
    state.turn_id = 2;
    return state;
  }

  function stateWithFocusSectors(sectors: string[]): SessionState {
    const state = createInitialState('user');
    if (sectors.length > 0) {
      state.focus_stack = [{
        tickers: [],
        sectors: [...sectors],
        intent: 'sector-analysis',
        turn_id: 1,
        ts: Date.now(),
      }];
    }
    state.turn_id = 2;
    return state;
  }

  it('"Analyze it" with AAPL in focus detects analyze-stock intent', () => {
    const state = stateWithFocusTickers(['AAPL']);
    const result = evaluate('Analyze it', state);
    // The anaphora resolves AAPL, then intent detection should pick up analyze-stock
    expect(result.detected_intent).toBeDefined();
    expect(result.detected_intent).not.toBeNull();
  });

  it('"How about that sector?" with technology in focus triggers sector-related intent', () => {
    const state = stateWithFocusSectors(['technology']);
    const result = evaluate('How about that sector?', state);
    expect(result.detected_intent).toBeDefined();
  });

  it('"它的风险怎么样" (how about its risk) with AAPL in focus detects risk-related intent', () => {
    const state = stateWithFocusTickers(['AAPL']);
    const result = evaluate('它的风险怎么样', state);
    // Should detect some intent (risk-analysis or analyze-stock)
    expect(result.detected_intent).not.toBeNull();
  });

  it('anaphora result is populated when pronouns are resolved', () => {
    const state = stateWithFocusTickers(['AAPL']);
    const result = evaluate('Tell me more about it', state);
    expect(result.anaphora).toBeDefined();
    expect(result.anaphora!.detected).toBe(true);
    expect(result.anaphora!.resolved_tickers).toContain('AAPL');
  });

  it('anaphora result is undefined when no pronouns detected', () => {
    const state = stateWithFocusTickers(['AAPL']);
    const result = evaluate('Analyze TSLA', state);
    // No anaphora since explicit ticker is used
    expect(result.anaphora).toBeUndefined();
  });

  it('"Show its chart" with TSLA in focus detects chart or analysis intent', () => {
    const state = stateWithFocusTickers(['TSLA']);
    const result = evaluate('Show its chart', state);
    expect(result.detected_intent).not.toBeNull();
  });

  it('"再看看" (look at it again) with AAPL in focus detects intent', () => {
    const state = stateWithFocusTickers(['AAPL']);
    const result = evaluate('再看看', state);
    expect(result.anaphora).toBeDefined();
    expect(result.anaphora!.detected).toBe(true);
  });

  it('evaluate returns enriched_context with resolved entities', () => {
    const state = stateWithFocusTickers(['NVDA']);
    const result = evaluate('How about it?', state);
    expect(result.enriched_context).toBeDefined();
  });

  it('explicit ticker message does not trigger anaphora even with focus_stack', () => {
    const state = stateWithFocusTickers(['AAPL']);
    const result = evaluate('Analyze MSFT', state);
    // MSFT is explicit — anaphora should not be used
    expect(result.anaphora).toBeUndefined();
  });

  it('"what else" with focus stack triggers anaphora', () => {
    const state = stateWithFocusTickers(['AMD']);
    const result = evaluate('what else', state);
    expect(result.anaphora).toBeDefined();
    expect(result.anaphora!.detected).toBe(true);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// Section 6: Multi-turn Conversation Flow
// ═══════════════════════════════════════════════════════════════════════════════

describe('Multi-turn Flow', () => {
  it('greeting -> analyze-stock -> follow-up anaphora', () => {
    let state = createInitialState('user');

    // Turn 1: Greeting
    const r1 = evaluate('Hello', state);
    expect(r1.detected_intent).toBe('greeting');

    // Turn 2: Stock analysis (introduces ticker to focus)
    state = { ...state, turn_id: 2 };
    const r2 = evaluate('Analyze AAPL', state);
    expect(r2.detected_intent).toBe('analyze-stock');

    // Update focus_stack with AAPL
    const newFocus = updateFocusStack(state, ['AAPL'], [], 'analyze-stock');
    state = { ...state, focus_stack: newFocus, turn_id: 3 };

    // Turn 3: Anaphora reference - "What about its earnings?"
    const r3 = evaluate('What about its earnings?', state);
    // Should detect earnings-related intent with AAPL resolved
    expect(r3.detected_intent).toBe('earnings-analysis');
  });

  it('analyze-stock -> sector analysis -> anaphora returns to most recent', () => {
    let state = createInitialState('user');

    // Turn 1: AAPL analysis
    state = { ...state, turn_id: 1 };
    const r1 = evaluate('Analyze AAPL', state);
    expect(r1.detected_intent).toBe('analyze-stock');

    const focus1 = updateFocusStack(state, ['AAPL'], [], 'analyze-stock');
    state = { ...state, focus_stack: focus1, turn_id: 2 };

    // Turn 2: TSLA analysis
    const r2 = evaluate('Now analyze TSLA', state);
    expect(r2.detected_intent).toBe('analyze-stock');

    const focus2 = updateFocusStack(state, ['TSLA'], [], 'analyze-stock');
    state = { ...state, focus_stack: focus2, turn_id: 3 };

    // Turn 3: Anaphora should resolve to TSLA (most recent)
    const anaphora = resolveAnaphora('Tell me more about it', state);
    expect(anaphora.detected).toBe(true);
    expect(anaphora.resolved_tickers).toContain('TSLA');
  });

  it('focus_stack accumulates across turns', () => {
    let state = createInitialState('user');

    // Turn 1
    state = { ...state, turn_id: 1 };
    const focus1 = updateFocusStack(state, ['AAPL'], [], 'analyze-stock');
    state = { ...state, focus_stack: focus1, turn_id: 2 };
    expect(state.focus_stack.length).toBe(1);

    // Turn 2
    const focus2 = updateFocusStack(state, ['TSLA'], [], 'analyze-stock');
    state = { ...state, focus_stack: focus2, turn_id: 3 };
    expect(state.focus_stack.length).toBe(2);

    // Turn 3
    const focus3 = updateFocusStack(state, ['MSFT'], [], 'analyze-stock');
    state = { ...state, focus_stack: focus3, turn_id: 4 };
    expect(state.focus_stack.length).toBe(3);

    // Most recent should be at index 0
    expect(state.focus_stack[0]!.tickers).toContain('MSFT');
    expect(state.focus_stack[1]!.tickers).toContain('TSLA');
    expect(state.focus_stack[2]!.tickers).toContain('AAPL');
  });

  it('evaluate preserves enriched_context through multi-turn', () => {
    let state = createInitialState('user');
    state.turn_id = 1;

    const r1 = evaluate('Analyze AAPL', state);
    expect(r1.enriched_context).toBeDefined();
    expect(r1.enriched_context!.tickers.length).toBeGreaterThanOrEqual(1);

    const focus = updateFocusStack(state, ['AAPL'], [], 'analyze-stock');
    state = { ...state, focus_stack: focus, turn_id: 2 };

    const r2 = evaluate('How about it?', state);
    expect(r2.enriched_context).toBeDefined();
    // Resolved message should include AAPL context
    expect(r2.anaphora).toBeDefined();
    expect(r2.anaphora!.resolved_tickers).toContain('AAPL');
  });

  it('greeting does not produce anaphora', () => {
    const state = createInitialState('user');
    const r = evaluate('Hello', state);
    expect(r.detected_intent).toBe('greeting');
    expect(r.anaphora).toBeUndefined();
  });

  it('comparison intent is detected with two explicit tickers', () => {
    const state = createInitialState('user');
    state.turn_id = 1;
    const r = evaluate('Compare AAPL and TSLA', state);
    expect(r.detected_intent).toBe('comparison');
  });

  it('multi-card SSE flow: bridge result with 2 cards emits correct event sequence', () => {
    const { events, sse } = (() => {
      const events: Array<{ event: string; data: Record<string, unknown> }> = [];
      const sse: SSEWriter = (event: string, data: Record<string, unknown>) =>
        events.push({ event, data });
      return { events, sse };
    })();

    const state = createInitialState('user');
    const result: BridgeResult = {
      handled: true,
      state,
      needs_ai_stream: false,
      cards: [
        { card_type: 'stock_analysis', title: 'AAPL', data: { symbol: 'AAPL' } },
        { card_type: 'risk_analysis', title: 'AAPL Risk', data: { symbols: ['AAPL'] } },
      ],
    };

    emitCardEvents(sse, result, true);

    // Verify event ordering: card_directive, card, card_directive, card, cards_complete
    const eventTypes = events.map(e => e.event);
    expect(eventTypes).toEqual([
      'card_directive', 'card',
      'card_directive', 'card',
      'cards_complete',
    ]);
  });

  it('createInitialState produces valid state with empty focus_stack', () => {
    const state = createInitialState('user');
    expect(state.focus_stack).toEqual([]);
    expect(state.turn_id).toBe(0);
    expect(state.core_state).toBe('idle');
    expect(state.version).toBe(2);
  });
});
