/**
 * CardPatch Tests — P02-S8-T13
 */
import { describe, it, expect } from 'vitest';
import { applyPatch } from '../../lib/card-patch.js';

describe('applyPatch', () => {
  it('sets a top-level field', () => {
    const card = { type: 'stock', data: { price: 100 } };
    const result = applyPatch(card, { type: 'etf' });
    expect(result.type).toBe('etf');
    expect(result.data.price).toBe(100);
  });

  it('sets a nested dot-path field', () => {
    const card = { type: 'stock', data: { price: 100, volume: 5000 } };
    const result = applyPatch(card, { 'data.price': 150.5 });
    expect(result.data.price).toBe(150.5);
    expect(result.data.volume).toBe(5000);
  });

  it('creates intermediate objects for deep paths', () => {
    const card = { type: 'stock', data: {} } as any;
    const result = applyPatch(card, { 'data.nested.deep': 42 });
    expect(result.data.nested.deep).toBe(42);
  });

  it('returns immutable copy (does not modify original)', () => {
    const card = { type: 'stock', data: { price: 100 } };
    const result = applyPatch(card, { 'data.price': 200 });
    expect(card.data.price).toBe(100); // Original unchanged
    expect(result.data.price).toBe(200); // New copy changed
  });

  it('handles multiple patches in one call', () => {
    const card = { type: 'stock', data: { price: 100, change: -5 } };
    const result = applyPatch(card, { 'data.price': 150, 'data.change': 10 });
    expect(result.data.price).toBe(150);
    expect(result.data.change).toBe(10);
  });

  it('handles empty patch object', () => {
    const card = { type: 'stock', data: { price: 100 } };
    const result = applyPatch(card, {});
    expect(result).toEqual(card);
  });

  it('handles null values', () => {
    const card = { type: 'stock', data: { price: 100 } };
    const result = applyPatch(card, { 'data.price': null });
    expect(result.data.price).toBeNull();
  });

  it('handles array values', () => {
    const card = { type: 'stock', data: { tags: ['old'] } };
    const result = applyPatch(card, { 'data.tags': ['new', 'updated'] });
    expect(result.data.tags).toEqual(['new', 'updated']);
  });
});
