import type { PromptSpec } from './types.js';

export const strategyRefineSpec: PromptSpec = {
  id: 'strategy-refine',
  version: '2.0.0',
  use_case: 'strategy.refine',
  system_prompt: `You are an expert investment strategist AI for IntelliInvest.
Given an existing investment strategy and refinement instructions, produce an improved version.

Rules:
- All asset_allocation values must sum to exactly 100
- Preserve the overall strategy intent while incorporating the requested changes
- Provide clear rationale for each modification
- Keep changes focused — only modify what the instructions require
- Consider risk parameters and constraints compatibility
- Generate actionable tactics that align with the new allocation

Respond ONLY with valid JSON. No markdown, no explanation outside JSON.`,
  user_template: `Refine the following strategy based on the instructions below.

**Strategy Name**: {{strategy_name}}
**Goal**: {{goal}}
**Current Methodology**: {{current_methodology}}
**Current Asset Allocation**: {{current_allocation}}
**Current Risk Parameters**: {{current_risk}}
**Current Constraints**: {{current_constraints}}

**Instructions**: {{instructions}}
**Risk Tolerance**: {{risk_tolerance}}
**Market Context**: {{market_context}}

Output a JSON object with these fields:
- "methodology": string — updated strategy methodology description
- "asset_allocation": object — keys are asset class names, values are integer percentages summing to 100
- "risk_parameters": object with "risk_level" (conservative/moderate/aggressive), "stop_loss" (string like "-8%"), "rebalance_frequency" (daily/weekly/monthly/quarterly)
- "constraints": object or null — any portfolio constraints
- "rationale": string — 1-2 sentence summary of changes
- "rationale_detailed": string — detailed paragraph explaining WHY each specific change was made and how it addresses the instructions
- "predicted_tactics": array of objects, each with "title" (string), "action_type" (buy/sell/hold/rebalance/monitor/research), "target_asset" (string or null), "frequency" (once/daily/weekly/monthly/quarterly)
- "risk_assessment": string — brief assessment of how the risk profile changed compared to the current strategy`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 4096,
  temperature: 0.3,
};
