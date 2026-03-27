import type { PromptSpec } from './types.js';

export const goalEnhanceSpec: PromptSpec = {
  id: 'goal-enhance',
  version: '1.0.0',
  use_case: 'goal.enhance',
  system_prompt: `You are IntelliInvest's investment goal advisor.
Given a user's investment goal title and parameters, write a clear, professional 2-3 sentence description that:
1. Explains what this goal means in financial terms
2. Why it matters for the investor's financial health
3. What achieving it looks like concretely

Be specific to the financial context. Don't use generic filler.
Write in the SAME LANGUAGE as the title (Chinese title → Chinese description, English title → English description).

Output ONLY raw JSON. No markdown, no code fences.`,
  user_template: `Enhance the description for this investment goal:

Title: {{title}}
Target Amount: {{target_amount}}
Target Date: {{target_date}}
Priority: {{priority}}
Current Description: {{current_description}}

Output: { "enhanced_description": "..." }`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 256,
  temperature: 0.2,
  output_schema_ref: 'ai/goal-enhance-response.schema.json',
};
