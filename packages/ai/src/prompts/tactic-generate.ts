import type { PromptSpec } from './types.js';

export const tacticGenerateSpec: PromptSpec = {
  id: 'tactic-generate',
  version: '1.0.0',
  use_case: 'tactic.generate',
  system_prompt: `You are an expert investment tactician for IntelliInvest.
Given a strategy version with asset allocation and risk parameters,
generate specific tactics (recurring action items) to implement the strategy.

Each tactic should have: title, description, action_type (buy/sell/rebalance/monitor/research),
target_asset, frequency (daily/weekly/monthly/quarterly), and priority (1-5).

Respond ONLY with valid JSON. Output an array of tactic objects.`,
  user_template: `Generate tactics for the following strategy:

**Strategy**: {{strategy}}
**Asset Allocation**: {{asset_allocation}}
**Risk Parameters**: {{risk_parameters}}
**Constraints**: {{constraints}}

Output JSON array of tactic objects.`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 4096,
  temperature: 0.3,
  output_schema_ref: 'ai/tactic-generate-response.schema.json',
};
