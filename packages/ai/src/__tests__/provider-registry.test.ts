import { describe, it, expect } from 'vitest';
import { ProviderRegistry } from '../providers/registry.js';
import type { AIProvider } from '../providers/types.js';

function mockProvider(id: string): AIProvider {
  return {
    id,
    async send() {
      return { content: '{}', usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 }, model: 'test', provider: id };
    },
    async *stream() {
      yield { type: 'text' as const, text: 'hi' };
      yield { type: 'done' as const, usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } };
    },
    async healthCheck() { return true; },
  };
}

describe('ProviderRegistry', () => {
  it('returns the first registered provider as primary', () => {
    const reg = new ProviderRegistry();
    const p1 = mockProvider('anthropic');
    const p2 = mockProvider('openai');
    reg.register(p1);
    reg.register(p2);
    expect(reg.primary.id).toBe('anthropic');
  });

  it('returns remaining providers as fallbacks', () => {
    const reg = new ProviderRegistry();
    reg.register(mockProvider('anthropic'));
    reg.register(mockProvider('openai'));
    expect(reg.fallbacks.length).toBe(1);
    expect(reg.fallbacks[0]!.id).toBe('openai');
  });

  it('throws when no providers registered', () => {
    const reg = new ProviderRegistry();
    expect(() => reg.primary).toThrow('No AI providers registered');
  });

  it('finds provider by id', () => {
    const reg = new ProviderRegistry();
    reg.register(mockProvider('anthropic'));
    expect(reg.getById('anthropic')?.id).toBe('anthropic');
    expect(reg.getById('unknown')).toBeUndefined();
  });

  it('all returns a copy of the providers array', () => {
    const reg = new ProviderRegistry();
    reg.register(mockProvider('a'));
    const all = reg.all;
    all.push(mockProvider('b'));
    expect(reg.all.length).toBe(1);
  });
});
