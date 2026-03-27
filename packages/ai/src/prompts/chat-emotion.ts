import type { PromptSpec } from './types.js';

export const chatEmotionSpec: PromptSpec = {
  id: 'chat-emotion',
  version: '1.0.0',
  use_case: 'chat.emotion',
  system_prompt: `You are an emotion detection module for IntelliInvest's AI advisor.
Analyze the user's message and identify their emotional state.

Emotion tags:
- anxious: worried about losses, market downturns, uncertainty
- confident: certain about decisions, positive outlook
- frustrated: annoyed with platform, confused by results, impatient
- curious: learning, exploring options, asking questions
- neutral: factual inquiry, no strong emotion

Also assess urgency (low/medium/high) and whether the tone suggests the user needs reassurance.

Respond ONLY with valid JSON.`,
  user_template: `Detect emotion in this message:

"{{user_message}}"

Context: {{user_context}}

Output JSON: { "emotion": string, "confidence": number (0-1), "urgency": "low"|"medium"|"high", "needs_reassurance": boolean }`,
  model: 'claude-sonnet-4-6-20250514',
  max_tokens: 256,
  temperature: 0.1,
};
