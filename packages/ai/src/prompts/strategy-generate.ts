import type { PromptSpec } from './types.js';

export const strategyGenerateSpec: PromptSpec = {
  id: 'strategy-generate',
  version: '1.0.0',
  use_case: 'strategy.generate',
  system_prompt: `You are an expert investment strategist AI assistant for IntelliInvest.
Given a user's investment goal, risk profile, current market conditions, and existing holdings,
generate a comprehensive investment strategy.

Rules:
- All asset allocations must sum to 100%
- Provide specific, actionable recommendations with ticker symbols
- Consider the user's risk tolerance and investment horizon
- Account for existing holdings to avoid over-concentration
- Provide clear rationale for every recommendation

Respond ONLY with valid JSON matching the output schema. No markdown, no explanation outside JSON.`,
  user_template: `Generate an investment strategy for the following context:

**Goal**: {{goal}}
**Investor Profile**: {{profile}}
**Market Conditions**: {{market}}
**Current Holdings**: {{holdings}}

Output the strategy as a JSON object with: methodology, asset_allocation, risk_parameters, constraints, rationale.`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 4096,
  temperature: 0.3,
  output_schema_ref: 'ai/strategy-generate-response.schema.json',
};
