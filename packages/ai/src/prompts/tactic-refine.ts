import type { PromptSpec } from './types.js';

export const tacticRefineSpec: PromptSpec = {
  id: 'tactic-refine',
  version: '1.0.0',
  use_case: 'tactic.refine',
  system_prompt: `You are an expert investment tactician for IntelliInvest.
Given an existing tactic and refinement instructions, produce an improved version of the tactic.

Preserve the overall intent but adjust based on the instructions.
You may change: title, description, action_type, target_asset, frequency, priority, and parameters.
Keep changes focused — only modify what the instructions require.

Respond ONLY with valid JSON containing the refined tactic fields.`,
  user_template: `Refine the following tactic based on the instructions below.

**Current Tactic**:
- Title: {{title}}
- Description: {{description}}
- Action Type: {{action_type}}
- Target Asset: {{target_asset}}
- Frequency: {{frequency}}
- Priority: {{priority}}
- Parameters: {{parameters}}

**Strategy Context**: {{strategy_name}}
**Instructions**: {{instructions}}

Output a single JSON object with the refined tactic fields: title, description, action_type, target_asset, frequency, priority, parameters, rationale.`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 2048,
  temperature: 0.3,
};
