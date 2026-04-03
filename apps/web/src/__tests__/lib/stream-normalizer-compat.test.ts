/**
 * T06: SSE Forward Compatibility + Multi-card Protocol Test
 *
 * Verifies:
 * - New multi-card events (card_directive, card_patch, cards_complete) emit correctly
 * - Arbitrary future events are silently ignored
 * - Subsequent chunk/done events continue working normally
 */

import { describe, it, expect } from 'vitest';
import { StreamNormalizer, type NormalizedEvent } from '../../lib/stream-normalizer.js';

/**
 * Helper to invoke the private handleSSEEvent method.
 */
function callHandleSSEEvent(
  normalizer: StreamNormalizer,
  eventType: string,
  data: Record<string, unknown>,
): void {
  (normalizer as any).handleSSEEvent(eventType, data);
}

describe('StreamNormalizer SSE Forward Compatibility', () => {
  it('card_directive event emits stream.card_directive', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    expect(() => {
      callHandleSSEEvent(normalizer, 'card_directive', {
        directive: 'append',
        card_type: 'strategy_summary',
        slot: 0,
        data: { title: 'Test Strategy' },
      });
    }).not.toThrow();

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('stream.card_directive');
    const evt = events[0] as any;
    expect(evt.directive).toBe('append');
    expect(evt.slot).toBe(0);
    expect(evt.card_type).toBe('strategy_summary');
  });

  it('card_patch event emits stream.card_patch', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    expect(() => {
      callHandleSSEEvent(normalizer, 'card_patch', {
        slot: 0,
        patch: { 'data.progress': 75 },
      });
    }).not.toThrow();

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('stream.card_patch');
    const evt = events[0] as any;
    expect(evt.slot).toBe(0);
    expect(evt.patch).toEqual({ 'data.progress': 75 });
  });

  it('cards_complete event emits stream.cards_complete', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    expect(() => {
      callHandleSSEEvent(normalizer, 'cards_complete', { total: 3 });
    }).not.toThrow();

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('stream.cards_complete');
    expect((events[0] as any).total).toBe(3);
  });

  it('arbitrary future_event is silently ignored', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    expect(() => {
      callHandleSSEEvent(normalizer, 'future_event', {
        any: 'data',
        nested: { deep: true },
      });
    }).not.toThrow();

    expect(events).toHaveLength(0);
  });

  it('subsequent chunk events work after multi-card events', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    // Send multi-card events first
    callHandleSSEEvent(normalizer, 'card_directive', { directive: 'append', slot: 0, card_type: 'test', data: {} });
    callHandleSSEEvent(normalizer, 'card_patch', { slot: 0, patch: {} });
    callHandleSSEEvent(normalizer, 'cards_complete', { total: 1 });
    callHandleSSEEvent(normalizer, 'future_event', {}); // truly unknown

    // 3 known events emitted (card_directive + card_patch + cards_complete)
    expect(events.filter((e) => e.type.startsWith('stream.card'))).toHaveLength(3);

    // Now send a normal chunk
    callHandleSSEEvent(normalizer, 'chunk', { text: 'Hello ' });
    const textEvents = events.filter((e) => e.type === 'stream.text');
    expect(textEvents).toHaveLength(1);
    expect((textEvents[0] as any).text).toBe('Hello ');
    expect((textEvents[0] as any).accumulated).toBe('Hello ');

    // Another chunk
    callHandleSSEEvent(normalizer, 'chunk', { text: 'World' });
    const textEvents2 = events.filter((e) => e.type === 'stream.text');
    expect(textEvents2).toHaveLength(2);
    expect((textEvents2[1] as any).accumulated).toBe('Hello World');
  });

  it('subsequent done event works after multi-card events', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'card_directive', { directive: 'replace', slot: 0, card_type: 'x', data: {} });
    callHandleSSEEvent(normalizer, 'future_event', { version: 99 });

    // Send chunk then done
    callHandleSSEEvent(normalizer, 'chunk', { text: 'Analysis complete.' });
    callHandleSSEEvent(normalizer, 'done', {
      usage: { prompt_tokens: 100, completion_tokens: 50 },
      conversation_id: 'conv-123',
    });

    const doneEvents = events.filter((e) => e.type === 'stream.done');
    expect(doneEvents).toHaveLength(1);
    expect((doneEvents[0] as any).fullText).toBe('Analysis complete.');
    expect((doneEvents[0] as any).conversation_id).toBe('conv-123');
  });

  it('interleaving multi-card events between chunks does not corrupt accumulation', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'chunk', { text: 'Part 1 ' });
    callHandleSSEEvent(normalizer, 'card_directive', { directive: 'append', slot: 0, card_type: 'x', data: {} });
    callHandleSSEEvent(normalizer, 'chunk', { text: 'Part 2 ' });
    callHandleSSEEvent(normalizer, 'card_patch', { slot: 0, patch: { x: 42 } });
    callHandleSSEEvent(normalizer, 'chunk', { text: 'Part 3' });
    callHandleSSEEvent(normalizer, 'cards_complete', { total: 1 });

    // Only 3 stream.text events
    const textEvents = events.filter((e) => e.type === 'stream.text');
    expect(textEvents).toHaveLength(3);

    // Accumulation is correct
    expect(normalizer.getAccumulated()).toBe('Part 1 Part 2 Part 3');
  });

  it('existing card event still works alongside multi-card events', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    // Multi-card event
    callHandleSSEEvent(normalizer, 'card_directive', { directive: 'append', slot: 0, card_type: 'other', data: {} });

    // Known card event
    callHandleSSEEvent(normalizer, 'card', {
      card_type: 'strategy_summary',
      title: 'My Strategy',
      data: { allocation: [{ ticker: 'AAPL', weight: 0.5 }] },
    });

    // Both events should emit
    const cardDirectives = events.filter((e) => e.type === 'stream.card_directive');
    const legacyCards = events.filter((e) => e.type === 'stream.card');
    expect(cardDirectives).toHaveLength(1);
    expect(legacyCards).toHaveLength(1);
    expect((legacyCards[0] as any).card_type).toBe('strategy_summary');
    expect((legacyCards[0] as any).title).toBe('My Strategy');
  });

  it('reset() clears state, events before reset do not affect next stream', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    // First stream with multi-card events
    callHandleSSEEvent(normalizer, 'chunk', { text: 'Old text' });
    callHandleSSEEvent(normalizer, 'card_directive', { directive: 'append', slot: 0, card_type: 'x', data: {} });

    expect(normalizer.getAccumulated()).toBe('Old text');

    // Reset
    normalizer.reset();
    events.length = 0;

    // New stream starts fresh
    callHandleSSEEvent(normalizer, 'chunk', { text: 'New text' });
    expect(events).toHaveLength(1);
    expect(normalizer.getAccumulated()).toBe('New text');
  });
});

describe('StreamNormalizer — Extended Edge Cases', () => {
  it('emotion event emits stream.emotion', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'emotion', { emotion: 'curious', confidence: 0.85 });

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('stream.emotion');
  });

  it('state event emits state.update', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'state', {
      core_state: 'active',
      active_flow: 'portfolio_analysis',
      turn_id: 1,
    });

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('state.update');
  });

  it('error event emits stream.error', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'error', { message: 'AI provider unavailable', error_code: 'PROVIDER_ERROR' });

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('stream.error');
  });

  it('done event without usage still emits stream.done', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'done', { conversation_id: 'conv-1' });

    const doneEvents = events.filter((e) => e.type === 'stream.done');
    expect(doneEvents).toHaveLength(1);
    expect((doneEvents[0] as any).fullText).toBe('');
  });

  it('multiple card events accumulate', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'card', { card_type: 'stock', title: 'AAPL', data: {} });
    callHandleSSEEvent(normalizer, 'card', { card_type: 'market', title: 'SPY', data: {} });

    const cardEvents = events.filter((e) => e.type === 'stream.card');
    expect(cardEvents).toHaveLength(2);
  });

  it('tool_start event emits tool.status with start', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'tool_start', { tool_name: 'search', request_id: 'req-1' });

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('tool.status');
    expect((events[0] as any).status).toBe('start');
  });

  it('tool_done event emits tool.status with done', () => {
    const events: NormalizedEvent[] = [];
    const normalizer = new StreamNormalizer((e) => events.push(e));

    callHandleSSEEvent(normalizer, 'tool_done', { tool_name: 'search', request_id: 'req-1', success: true });

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('tool.status');
    expect((events[0] as any).status).toBe('done');
  });

  it('getAccumulated returns empty string initially', () => {
    const normalizer = new StreamNormalizer(() => {});
    expect(normalizer.getAccumulated()).toBe('');
  });

  it('getAccumulated returns accumulated text after chunks', () => {
    const normalizer = new StreamNormalizer(() => {});
    callHandleSSEEvent(normalizer, 'chunk', { text: 'Hello ' });
    callHandleSSEEvent(normalizer, 'chunk', { text: 'World' });
    expect(normalizer.getAccumulated()).toBe('Hello World');
  });

  it('reset clears accumulated text', () => {
    const normalizer = new StreamNormalizer(() => {});
    callHandleSSEEvent(normalizer, 'chunk', { text: 'Old text' });
    normalizer.reset();
    expect(normalizer.getAccumulated()).toBe('');
  });
});
