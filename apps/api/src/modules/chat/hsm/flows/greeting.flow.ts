/**
 * Greeting Flow — Handles greetings, thanks, and general help.
 *
 * Simplest flow: entry → completed (no parameter collection).
 * Zero AI token cost — pure template responses.
 */

import type { FlowDefinition } from '../types.js';
import { PAGE } from '../types.js';
import { getPresetText } from '../preset-texts.js';

/** @i18n Subject to Translation Dictionary */
const GREETING_RESPONSES: Record<string, string> = {
  /** @i18n */ greeting: "Hello! I'm your AI investment advisor. I can help you set goals, analyze stocks, build strategies, review your portfolio, and more. What would you like to explore?",
  /** @i18n */ thanks: "You're welcome! Let me know if there's anything else I can help with — whether it's analyzing a stock, adjusting your strategy, or exploring market opportunities.",
  /** @i18n */ 'general-help': getPresetText('general-help').ai_response,
};

export const greetingFlow: FlowDefinition = {
  id: 'greeting',
  display_name: 'Greeting',
  intents: ['greeting', 'thanks', 'general-help'],
  entry_page: PAGE.COMPLETED,

  pages: {
    [PAGE.COMPLETED]: {
      id: PAGE.COMPLETED,
      entry_action: async (ctx) => {
        // Determine which greeting sub-intent by checking the preset_intent or detecting from message
        const intent = ctx.state.preset_intent ?? 'greeting';
        const text = GREETING_RESPONSES[intent] ?? GREETING_RESPONSES.greeting!;

        return {
          response_text: text,
          card_data: null,
          awaits_input: false,
          state_updates: {
            active_flow: null,
            active_page: null,
          },
        };
      },
      transitions: [],
    },
  },
};
