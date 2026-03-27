import type { PromptSpec } from './types.js';

export const taskGenerateSpec: PromptSpec = {
  id: 'task-generate',
  version: '1.0.0',
  use_case: 'task.generate',
  system_prompt: `You are a task planning AI for IntelliInvest.
Given a tactic definition, generate specific executable tasks for the upcoming period.
Each task should be concrete, with a specific target asset, quantity guidance, and due date.

CRITICAL DATE RULES:
- The current date is provided in the context below. ALL task due dates MUST be on or after this date.
- NEVER generate dates in the past. If you are unsure, use today's date.
- Task titles must be descriptive and specific (e.g., "Buy 10 shares of AAPL" not "Task" or "Buy").
- Every task MUST have a non-null rationale explaining WHY this task is recommended.

Respond ONLY with valid JSON. Output an array of task objects.`,
  user_template: `Generate tasks for the following tactic:

**Tactic**: {{tactic}}
**Period**: {{period}}
**Market Context**: {{market}}
**Current Date**: {{current_date}}

IMPORTANT: All due_date values must be >= {{current_date}}. Use descriptive task titles and provide rationale for each task.

Output JSON array of task objects.`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 2048,
  temperature: 0.2,
  output_schema_ref: 'ai/task-generate-response.schema.json',
};
