/**
 * P01-S4-T03: HSM regression tests — focus_stack immutability + AI fallback
 */

import { describe, it, expect } from 'vitest';
import { updateFocusStack } from '../modules/chat/hsm/anaphora-resolver.js';
import type { SessionState, FocusEntry } from '../modules/chat/hsm/types.js';
import { createInitialState } from '../modules/chat/hsm/types.js';

function makeState(focusStack: FocusEntry[] = []): SessionState {
  return { ...createInitialState('user'), focus_stack: focusStack, turn_id: 1 };
}

describe('updateFocusStack (immutable)', () => {
  it('returns new array without mutating original', () => {
    const original: FocusEntry[] = [
      { tickers: ['MSFT'], sectors: [], intent: 'analyze-stock', turn_id: 0, ts: Date.now() },
    ];
    const state = makeState([...original]);

    const result = updateFocusStack(state, ['AAPL'], [], 'analyze-stock');

    // Original state.focus_stack unchanged
    expect(state.focus_stack).toHaveLength(1);
    expect(state.focus_stack[0].tickers).toEqual(['MSFT']);
    // Result has new entry prepended
    expect(result).toHaveLength(2);
    expect(result[0].tickers).toEqual(['AAPL']);
    expect(result[1].tickers).toEqual(['MSFT']);
  });

  it('returns original array reference when no tickers/sectors', () => {
    const stack: FocusEntry[] = [
      { tickers: ['AAPL'], sectors: [], intent: null, turn_id: 0, ts: Date.now() },
    ];
    const state = makeState(stack);

    const result = updateFocusStack(state, [], [], null);
    expect(result).toBe(stack);
  });

  it('deduplicates same tickers/sectors by updating timestamp', () => {
    const oldTs = Date.now() - 5000;
    const state = makeState([
      { tickers: ['AAPL'], sectors: ['tech'], intent: 'old', turn_id: 0, ts: oldTs },
    ]);

    const result = updateFocusStack(state, ['AAPL'], ['tech'], 'new-intent');

    expect(result).toHaveLength(1);
    expect(result[0].intent).toBe('new-intent');
    expect(result[0].ts).toBeGreaterThan(oldTs);
    // Original unchanged
    expect(state.focus_stack[0].intent).toBe('old');
  });

  it('caps at MAX_FOCUS_DEPTH (5)', () => {
    const entries: FocusEntry[] = Array.from({ length: 5 }, (_, i) => ({
      tickers: [`T${i}`], sectors: [], intent: null, turn_id: i, ts: Date.now(),
    }));
    const state = makeState(entries);

    const result = updateFocusStack(state, ['NEW'], [], 'test');

    expect(result).toHaveLength(5);
    expect(result[0].tickers).toEqual(['NEW']);
    expect(result[4].tickers).toEqual(['T3']); // T4 dropped
  });

  it('handles null/undefined focus_stack', () => {
    const state = makeState();
    // @ts-expect-error — simulate legacy state without focus_stack
    state.focus_stack = undefined as unknown as FocusEntry[];

    const result = updateFocusStack(state, ['TSLA'], [], 'analyze-stock');

    expect(result).toHaveLength(1);
    expect(result[0].tickers).toEqual(['TSLA']);
  });
});
