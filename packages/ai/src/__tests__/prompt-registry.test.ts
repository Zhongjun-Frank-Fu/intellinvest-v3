import { describe, it, expect } from 'vitest';
import { PromptRegistry } from '../prompts/registry.js';
import { renderTemplate, type PromptSpec } from '../prompts/types.js';

const testSpec: PromptSpec = {
  id: 'test-spec',
  version: '1.0.0',
  use_case: 'test.case',
  system_prompt: 'You are a test assistant.',
  user_template: 'Hello {{name}}, your goal is {{goal}}.',
  model: 'test-model',
  max_tokens: 1000,
  temperature: 0.5,
};

describe('PromptRegistry', () => {
  it('registers and retrieves a spec by use_case', () => {
    const reg = new PromptRegistry();
    reg.register(testSpec);
    expect(reg.get('test.case')).toEqual(testSpec);
  });

  it('throws for unregistered use_case', () => {
    const reg = new PromptRegistry();
    expect(() => reg.get('nope')).toThrow('No PromptSpec registered for use_case: nope');
  });

  it('has() returns true/false correctly', () => {
    const reg = new PromptRegistry();
    reg.register(testSpec);
    expect(reg.has('test.case')).toBe(true);
    expect(reg.has('nope')).toBe(false);
  });

  it('list() returns all registered specs', () => {
    const reg = new PromptRegistry();
    reg.register(testSpec);
    reg.register({ ...testSpec, id: 'spec2', use_case: 'test.case2' });
    expect(reg.list().length).toBe(2);
  });
});

describe('renderTemplate', () => {
  it('replaces {{variables}} with string values', () => {
    const result = renderTemplate('Hello {{name}}!', { name: 'World' });
    expect(result).toBe('Hello World!');
  });

  it('replaces with JSON.stringify for non-string values', () => {
    const result = renderTemplate('Data: {{obj}}', { obj: { a: 1 } });
    expect(result).toBe('Data: {"a":1}');
  });

  it('leaves unknown variables as-is', () => {
    const result = renderTemplate('Hello {{unknown}}!', {});
    expect(result).toBe('Hello {{unknown}}!');
  });

  it('handles multiple variables', () => {
    const result = renderTemplate('{{a}} and {{b}}', { a: 'X', b: 'Y' });
    expect(result).toBe('X and Y');
  });
});
