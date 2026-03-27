/**
 * Interrupt Handler — Detects conversation interrupts within an active flow.
 *
 * When a user is mid-flow (e.g., collecting strategy parameters), they may:
 *   - Change topic (intent_change)
 *   - Want to go back (backtrack)
 *   - Cancel entirely (abort)
 *
 * This module detects these patterns and returns the interrupt type.
 */

import type { InterruptType, SessionState } from './types.js';
import { getFlowByIntent } from './flow-registry.js';

/** @i18n Subject to Translation Dictionary — Interrupt detection patterns */
const ABORT_PATTERNS = [
  /\b(cancel|abort|stop|nevermind|forget it|quit)\b/i,
  /\b(取消|算了|不要了|退出|不做了|停止)\b/,
];

const BACKTRACK_PATTERNS = [
  /\b(go back|previous|undo|change that|wait|修改|上一步|返回|重新|改一下|等等)\b/i,
];

/**
 * Detect if the user's message is an interrupt to the current flow.
 *
 * @param message - The user's raw message
 * @param state - Current session state
 * @param detectedIntent - Intent detected from the message (if any)
 * @returns The type of interrupt, or 'none' if no interrupt
 */
export function detectInterrupt(
  message: string,
  state: SessionState,
  detectedIntent: string | null,
): InterruptType {
  // No active flow → no interrupt possible
  if (!state.active_flow) return 'none';

  // Check abort patterns first (highest priority)
  for (const pattern of ABORT_PATTERNS) {
    if (pattern.test(message)) return 'abort';
  }

  // Check backtrack patterns
  for (const pattern of BACKTRACK_PATTERNS) {
    if (pattern.test(message)) return 'backtrack';
  }

  // Check if the detected intent belongs to a different flow
  if (detectedIntent) {
    const targetFlow = getFlowByIntent(detectedIntent);
    if (targetFlow && targetFlow.id !== state.active_flow) {
      return 'intent_change';
    }
  }

  return 'none';
}
