import type { PromptSpec } from '../prompts/types.js';

// Rough estimation: 1 token ≈ 4 chars for English, ≈ 2 chars for CJK
const CHARS_PER_TOKEN_LATIN = 4;
const CHARS_PER_TOKEN_CJK = 2;

// Match CJK Unified Ideographs, CJK symbols, Kana, Hangul
const CJK_REGEX = /[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/g;

export function estimateTokens(text: string): number {
  const cjkChars = (text.match(CJK_REGEX) || []).length;
  const latinChars = text.length - cjkChars;
  return Math.ceil(latinChars / CHARS_PER_TOKEN_LATIN) + Math.ceil(cjkChars / CHARS_PER_TOKEN_CJK);
}

export function estimateChainCost(
  spec: PromptSpec,
  inputVariables: Record<string, unknown>,
): number {
  const systemTokens = estimateTokens(spec.system_prompt);
  const templateTokens = estimateTokens(spec.user_template);
  const variableTokens = estimateTokens(JSON.stringify(inputVariables));

  const inputEstimate = systemTokens + templateTokens + variableTokens;
  const outputEstimate = spec.max_tokens;

  return inputEstimate + outputEstimate;
}
