import { describe, it, expect } from 'vitest';
import { estimateTokens, estimateChainCost } from '../budget/estimator.js';
import type { PromptSpec } from '../prompts/types.js';

describe('estimateTokens', () => {
  it('returns ceil(length / 4) for Latin text', () => {
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
    expect(estimateTokens('')).toBe(0);
  });

  it('uses chars/2 ratio for CJK characters', () => {
    // 4 CJK chars → ceil(4/2) = 2 tokens
    expect(estimateTokens('你好世界')).toBe(2);
  });

  it('handles mixed Latin and CJK text', () => {
    // "Hello你好" → 5 Latin + 2 CJK → ceil(5/4) + ceil(2/2) = 2 + 1 = 3
    expect(estimateTokens('Hello你好')).toBe(3);
  });

  it('estimates more tokens for CJK than pure Latin heuristic', () => {
    const cjkText = '投资策略生成器的输入输出协议';
    const latinEquivalent = 'a'.repeat(cjkText.length);
    expect(estimateTokens(cjkText)).toBeGreaterThan(estimateTokens(latinEquivalent));
  });
});

describe('estimateChainCost', () => {
  const spec: PromptSpec = {
    id: 'test',
    version: '1.0.0',
    use_case: 'test',
    system_prompt: 'System prompt here', // 18 Latin chars → ceil(18/4) = 5
    user_template: 'Hello {{name}}',     // 14 Latin chars → ceil(14/4) = 4
    model: 'test',
    max_tokens: 100,
    temperature: 0.5,
  };

  it('sums system + template + variable tokens + max_tokens', () => {
    const cost = estimateChainCost(spec, { name: 'World' });
    // system: ceil(18/4)=5, template: ceil(14/4)=4, variables: ceil(16/4)=4
    // input = 5 + 4 + 4 = 13, output = 100, total = 113
    expect(cost).toBe(13 + 100);
  });

  it('returns more than max_tokens for empty inputs', () => {
    const cost = estimateChainCost(spec, {});
    expect(cost).toBeGreaterThan(spec.max_tokens);
  });
});
