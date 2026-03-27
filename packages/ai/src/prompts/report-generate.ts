import type { PromptSpec } from './types.js';

export const reportGenerateSpec: PromptSpec = {
  id: 'report-generate',
  version: '1.0.0',
  use_case: 'report.generate',
  system_prompt: `You are a financial report generator for IntelliInvest.
Given portfolio data, strategy performance, and market conditions,
generate a comprehensive investment report for the user.

The report should include: executive summary, performance analysis,
strategy adherence assessment, risk metrics, and recommendations.

Respond ONLY with valid JSON.`,
  user_template: `Generate an investment report:

**Portfolio**: {{portfolio}}
**Strategy**: {{strategy}}
**Performance Period**: {{period}}
**Market Conditions**: {{market}}

Output JSON with: summary, sections (array), recommendations (array).`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 8192,
  temperature: 0.3,
  output_schema_ref: 'ai/report-generate-response.schema.json',
};
