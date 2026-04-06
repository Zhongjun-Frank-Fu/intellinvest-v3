import type { PromptSpec } from './types.js';

export const strategyRefineSpec: PromptSpec = {
  id: 'strategy-refine',
  version: '3.0.0',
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

## Backtest Config Refinement

If the current strategy has a backtest_config, you MAY adjust its parameters based on the refinement instructions.
For example, if the user asks to "be more conservative", you might widen RSI periods or increase stop losses.
If the user asks to "switch to momentum", you should change the strategy_type and all associated params.

You MUST output the updated backtest_config in full, even if unchanged.
Every parameter for the chosen strategy_type MUST be explicitly specified (no relying on defaults).

## Tactic Regeneration Awareness

The predicted_tactics you output will be used to auto-regenerate the real tactics for this strategy.
Each predicted tactic with action_type buy/sell/monitor MUST have a specific target_asset ticker symbol.

Respond ONLY with valid JSON. No markdown, no explanation outside JSON.`,
  user_template: `Refine the following strategy based on the instructions below.

**Strategy Name**: {{strategy_name}}
**Goal**: {{goal}}
**Current Methodology**: {{current_methodology}}
**Current Asset Allocation**: {{current_allocation}}
**Current Risk Parameters**: {{current_risk}}
**Current Constraints**: {{current_constraints}}
**Current Backtest Config**: {{current_backtest_config}}

**Instructions**: {{instructions}}
**Risk Tolerance**: {{risk_tolerance}}
**Market Context**: {{market_context}}

Output a JSON object with these fields:
- "methodology": string — updated strategy methodology description
- "asset_allocation": object — must contain "allocations" array with objects: { asset_class, target_pct, symbols: string[], rationale }
- "risk_parameters": object with "risk_level", "stop_loss", "rebalance_frequency", plus numeric fields "max_position_pct", "stop_loss_pct", "max_drawdown_pct", "rebalance_threshold_pct"
- "constraints": object or null — any portfolio constraints
- "backtest_config": object with "strategy_type", "primary_ticker", and "params" (all params for the chosen type explicitly set)
- "rationale": string — 1-2 sentence summary of changes
- "rationale_detailed": string — detailed paragraph explaining WHY each specific change was made
- "predicted_tactics": array of objects, each with "title", "action_type" (buy/sell/hold/rebalance/monitor/research), "target_asset" (specific ticker or null for rebalance), "frequency", "parameters" (indicator-specific config)
- "risk_assessment": string — brief assessment of how the risk profile changed`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 4096,
  temperature: 0.3,
};
