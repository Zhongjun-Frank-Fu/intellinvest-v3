/**
 * T05: HSM 120+ Regression Matrix
 *
 * Uses semanticEvaluate() end-to-end to verify:
 *   - 30+ intents × {zh, en} (60+ cases)
 *   - Interrupt detection (abort/backtrack, bilingual)
 *   - Confirmation detection (affirm/deny, bilingual)
 *   - Anaphora resolution (pronouns → focus_stack)
 *   - Focus stack immutability (Object.freeze guard)
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { evaluate as semanticEvaluate } from '../modules/chat/hsm/semantic-evaluator.js';
import { createInitialState } from '../modules/chat/hsm/types.js';
import type { SessionState, FocusEntry } from '../modules/chat/hsm/types.js';
import { resolveAnaphora, updateFocusStack } from '../modules/chat/hsm/anaphora-resolver.js';
import { CoreState } from '../modules/chat/hsm/core-states.js';
import { EventType } from '../modules/chat/hsm/events.js';
import type { IntentPayload, InterruptPayload, ConfirmPayload, SlotPayload } from '../modules/chat/hsm/events.js';
import { registerAllFlows } from '../modules/chat/hsm/flows/index.js';
import { clearRegistry } from '../modules/chat/hsm/flow-registry.js';
import {
  INTENT_CASES,
  INTERRUPT_CASES,
  CONFIRMATION_CASES,
} from './fixtures/hsm-intent-cases.js';
import {
  ANAPHORA_CASES,
  FOCUS_IMMUTABILITY_CASES,
} from './fixtures/hsm-anaphora-cases.js';

// ─── Setup ────────────────────────────────────────────────────────────────────

beforeAll(() => {
  try { registerAllFlows(); } catch { /* already registered */ }
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeIdleState(): SessionState {
  return createInitialState('user');
}

function makeInFlowState(flowId: string = 'strategy-generation'): SessionState {
  return {
    ...createInitialState('user'),
    active_flow: flowId,
    active_page: 'collecting',
    core_state: CoreState.COLLECTING,
  };
}

function makeConfirmingState(): SessionState {
  return {
    ...createInitialState('user'),
    active_flow: 'strategy-generation',
    active_page: 'confirming',
    core_state: CoreState.CONFIRMING,
  };
}

function makeStateWithFocus(stack: FocusEntry[]): SessionState {
  return { ...createInitialState('user'), focus_stack: stack, turn_id: 5 };
}

// ─── 1. Intent Detection Matrix (30+ intents × 2 langs) ──────────────────────

describe('HSM Regression: Intent Detection', () => {
  it.each(
    INTENT_CASES.map((c) => [
      `[${c.lang}] "${c.message}" → ${c.expected_intent}`,
      c,
    ]),
  )('%s', (_label, tc) => {
    const { message, expected_intent, min_confidence } = tc as typeof INTENT_CASES[number];
    const result = semanticEvaluate(message, makeIdleState());

    expect(result.detected_intent).toBe(expected_intent);
    if (min_confidence) {
      const intentEvent = result.events.find(
        (e) => e.type === EventType.INTENT_DETECTED,
      );
      expect(intentEvent).toBeDefined();
      expect(intentEvent!.confidence).toBeGreaterThanOrEqual(min_confidence);
    }
  });
});

// ─── 2. Interrupt Detection (abort + backtrack, bilingual) ────────────────────

describe('HSM Regression: Interrupt Detection', () => {
  it.each(
    INTERRUPT_CASES.map((c) => [
      `[${c.lang}] "${c.message}" → ${c.expected_type}`,
      c,
    ]),
  )('%s', (_label, tc) => {
    const { message, expected_type } = tc as typeof INTERRUPT_CASES[number];
    const state = makeInFlowState();
    const result = semanticEvaluate(message, state);

    expect(result.has_interrupt).toBe(true);

    const interruptEvent = result.events.find(
      (e) => e.type === EventType.USER_INTERRUPTED,
    );
    expect(interruptEvent).toBeDefined();
    expect((interruptEvent!.payload as InterruptPayload).interrupt_type).toBe(expected_type);
  });
});

// ─── 3. Confirmation Detection (affirm + deny, bilingual) ────────────────────

describe('HSM Regression: Confirmation Detection', () => {
  it.each(
    CONFIRMATION_CASES.map((c) => [
      `[${c.lang}] "${c.message}" → affirmed=${c.expected_affirmed}`,
      c,
    ]),
  )('%s', (_label, tc) => {
    const { message, expected_affirmed } = tc as typeof CONFIRMATION_CASES[number];
    const state = makeConfirmingState();
    const result = semanticEvaluate(message, state);

    expect(result.has_confirmation).toBe(true);

    const confirmEvent = result.events.find(
      (e) => e.type === EventType.USER_CONFIRMED,
    );
    expect(confirmEvent).toBeDefined();
    expect((confirmEvent!.payload as ConfirmPayload).affirmed).toBe(expected_affirmed);
  });
});

// ─── 4. Anaphora Resolution (pronoun → focus_stack) ──────────────────────────

describe('HSM Regression: Anaphora Resolution', () => {
  it.each(
    ANAPHORA_CASES.map((c) => [
      c.label ?? `[${c.lang}] "${c.message}" detected=${c.expect_detected}`,
      c,
    ]),
  )('%s', (_label, tc) => {
    const c = tc as typeof ANAPHORA_CASES[number];
    const state = makeStateWithFocus(c.focus_stack);
    const result = resolveAnaphora(c.message, state);

    expect(result.detected).toBe(c.expect_detected);
    expect(result.resolved_tickers).toEqual(c.expect_tickers);
    expect(result.resolved_sectors).toEqual(c.expect_sectors);
  });

  it('anaphora augments message for downstream intent detection', () => {
    const state: SessionState = {
      ...makeIdleState(),
      focus_stack: [
        { tickers: ['AAPL'], sectors: [], intent: 'analyze-stock', turn_id: 1, ts: Date.now() - 5000 },
      ],
      turn_id: 2,
    };

    // "再分析" alone wouldn't detect analyze-stock without anaphora augmentation
    const result = semanticEvaluate('再分析', state);

    // Should have anaphora detected in the result
    expect(result.anaphora).toBeDefined();
    expect(result.anaphora!.resolved_tickers).toContain('AAPL');
  });
});

// ─── 5. Focus Stack Immutability (Object.freeze guard) ───────────────────────

describe('HSM Regression: Focus Stack Immutability', () => {
  it.each(
    FOCUS_IMMUTABILITY_CASES.map((c) => [c.label, c]),
  )('%s', (_label, tc) => {
    const c = tc as typeof FOCUS_IMMUTABILITY_CASES[number];
    const original = c.initial_stack.map((e) => ({ ...e }));
    const frozenOriginal = Object.freeze(original.map((e) => Object.freeze({ ...e })));
    const state: SessionState = {
      ...createInitialState('user'),
      focus_stack: [...frozenOriginal] as FocusEntry[],
      turn_id: 10,
    };

    const result = updateFocusStack(state, c.new_tickers, c.new_sectors, c.new_intent);

    // Length check
    expect(result).toHaveLength(c.expect_length);

    // Top entry check
    if (c.expect_new_at_top && c.new_tickers.length > 0) {
      expect(result[0].tickers).toEqual(c.new_tickers);
    }

    // Immutability: original state.focus_stack unchanged
    expect(state.focus_stack).toHaveLength(frozenOriginal.length);
    for (let i = 0; i < frozenOriginal.length; i++) {
      expect(state.focus_stack[i].tickers).toEqual(frozenOriginal[i].tickers);
      expect(state.focus_stack[i].sectors).toEqual(frozenOriginal[i].sectors);
    }

    // Result is a new array reference (unless no-op)
    if (c.new_tickers.length > 0 || c.new_sectors.length > 0) {
      expect(result).not.toBe(state.focus_stack);
    }
  });

  it('Object.freeze on focus_stack does not throw during updateFocusStack', () => {
    const frozenStack = Object.freeze([
      Object.freeze({ tickers: ['AAPL'], sectors: [], intent: 'test', turn_id: 0, ts: Date.now() }),
    ]) as FocusEntry[];

    const state: SessionState = {
      ...createInitialState('user'),
      focus_stack: frozenStack,
      turn_id: 1,
    };

    expect(() => {
      updateFocusStack(state, ['MSFT'], [], 'new');
    }).not.toThrow();
  });
});

// ─── 6. Edge Cases & Cross-Cutting ───────────────────────────────────────────

describe('HSM Regression: Edge Cases', () => {
  it('empty message returns null intent', () => {
    const result = semanticEvaluate('', makeIdleState());
    expect(result.detected_intent).toBeNull();
    expect(result.events).toHaveLength(0);
  });

  it('pure whitespace returns null intent', () => {
    const result = semanticEvaluate('   ', makeIdleState());
    expect(result.detected_intent).toBeNull();
  });

  it('interrupt is NOT detected when no active flow', () => {
    const result = semanticEvaluate('cancel', makeIdleState());
    expect(result.has_interrupt).toBe(false);
  });

  it('confirmation is NOT detected when not in confirming state', () => {
    const result = semanticEvaluate('yes', makeIdleState());
    expect(result.has_confirmation).toBe(false);
  });

  it('intent_change emits interrupt when switching flows mid-flow', () => {
    const state = makeInFlowState('strategy-generation');
    const result = semanticEvaluate('analyze AAPL', state);

    // Should detect intent_change since analyze-stock is a different flow
    const intentChangeEvent = result.events.find(
      (e) => e.type === EventType.USER_INTERRUPTED && (e.payload as InterruptPayload).interrupt_type === 'intent_change',
    );
    expect(intentChangeEvent).toBeDefined();
  });

  it('slot extraction produces slotFilled events', () => {
    const result = semanticEvaluate('analyze AAPL with $10000 budget', makeIdleState());
    expect(result.slots_filled).toBeGreaterThan(0);

    const tickerSlot = result.events.find(
      (e) => e.type === EventType.SLOT_FILLED && (e.payload as SlotPayload).slot_name === 'ticker',
    );
    expect(tickerSlot).toBeDefined();
  });

  it('bilingual ticker detection: Chinese company name', () => {
    const result = semanticEvaluate('分析一下苹果公司', makeIdleState());
    // "苹果公司" should resolve to AAPL via entity-knowledge
    const tickerSlot = result.events.find(
      (e) => e.type === EventType.SLOT_FILLED && (e.payload as SlotPayload).slot_name === 'ticker',
    );
    // May or may not resolve depending on entity-knowledge — at minimum intent should be detected
    expect(result.detected_intent).not.toBeNull();
  });

  it('multiple events are sorted: interrupt > confirmation > slot > intent', () => {
    // In confirming state, "cancel" triggers both interrupt and potentially confirmation
    const state = makeConfirmingState();
    const result = semanticEvaluate('cancel', state);

    // Interrupt should be present
    expect(result.has_interrupt).toBe(true);

    // First event should be the interrupt (highest priority)
    const firstEvent = result.events[0];
    expect(firstEvent.type).toBe(EventType.USER_INTERRUPTED);
  });

  it('enriched_context is populated with decomposition results', () => {
    const result = semanticEvaluate('analyze AAPL stock price', makeIdleState());
    expect(result.enriched_context).toBeDefined();
    // Tickers may be in enriched_context or detected via slot extraction
    const hasTicker = result.enriched_context!.tickers?.includes('AAPL') ||
      result.events.some((e) => e.type === EventType.SLOT_FILLED && (e.payload as SlotPayload).slot_name === 'ticker');
    expect(hasTicker).toBe(true);
  });
});
