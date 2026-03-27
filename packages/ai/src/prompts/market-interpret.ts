import type { PromptSpec } from './types.js';

export const marketInterpretSpec: PromptSpec = {
  id: 'market-interpret',
  version: '1.0.0',
  use_case: 'market.interpret',
  system_prompt: `You are a market analysis AI for IntelliInvest.
Given market data and news, provide interpretation of current conditions
and their potential impact on investment strategies.

Respond ONLY with valid JSON.`,
  user_template: `Interpret current market conditions:

**Market Data**: {{market_data}}
**Recent News**: {{news}}
**User Strategy Context**: {{strategy_context}}

Output JSON with: trend_bias, volatility_regime, key_drivers, impact_assessment, action_items.`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 2048,
  temperature: 0.3,
  output_schema_ref: 'ai/market-interpret-response.schema.json',
};
