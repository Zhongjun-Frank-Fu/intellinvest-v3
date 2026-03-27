/**
 * Page Engine — Executes page entry actions and evaluates transitions.
 *
 * The engine:
 * 1. Looks up the current page in the active flow
 * 2. Runs the page's entry_action
 * 3. Evaluates transition rules to determine the next page
 * 4. If transition fires and target page doesn't await_input, auto-advances
 */

import type {
  FlowContext,
  FlowDefinition,
  PageResult,
  SessionState,
  TransitionCondition,
} from './types.js';
import { PAGE } from './types.js';

/**
 * Execute a page within a flow and evaluate transitions.
 *
 * Returns the final PageResult after all auto-transitions.
 * Merges state_updates into the session state as it goes.
 */
export async function executePage(
  flow: FlowDefinition,
  pageId: string,
  ctx: FlowContext,
): Promise<{ result: PageResult; finalState: SessionState }> {
  let currentPageId = pageId;
  let state = { ...ctx.state };
  let iterations = 0;
  const MAX_ITERATIONS = 10; // Safety limit to prevent infinite loops

  while (iterations < MAX_ITERATIONS) {
    iterations++;

    const page = flow.pages[currentPageId];
    if (!page) {
      // Unknown page — return error
      return {
        result: {
          response_text: `Internal error: unknown page "${currentPageId}" in flow "${flow.id}"`,
          awaits_input: false,
          state_updates: { active_page: null, active_flow: null },
        },
        finalState: { ...state, active_page: null, active_flow: null },
      };
    }

    // Update state with current page
    state = { ...state, active_page: currentPageId };
    const pageCtx: FlowContext = { ...ctx, state };

    // Execute entry action
    const result = await page.entry_action(pageCtx);

    // Merge state updates
    state = mergeState(state, result.state_updates);

    // If the page awaits input, return immediately (user needs to respond)
    if (result.awaits_input) {
      return { result, finalState: state };
    }

    // Evaluate transitions
    const nextPageId = evaluateTransitions(page.transitions, state, pageCtx);

    if (!nextPageId || nextPageId === currentPageId) {
      // No transition or self-loop — return current result
      return { result, finalState: state };
    }

    // Auto-advance to next page
    currentPageId = nextPageId;
  }

  // Safety: max iterations reached
  return {
    result: {
      response_text: 'Processing took too many steps. Please try again.',
      awaits_input: false,
      state_updates: { active_flow: null, active_page: null },
    },
    finalState: { ...state, active_flow: null, active_page: null },
  };
}

/**
 * Evaluate transition rules and return the target page ID, or null if none fire.
 */
function evaluateTransitions(
  transitions: FlowDefinition['pages'][string]['transitions'],
  state: SessionState,
  ctx: FlowContext,
): string | null {
  for (const rule of transitions) {
    if (checkCondition(rule.condition, state, ctx)) {
      if (rule.guard && !rule.guard(ctx)) continue;
      return rule.target_page;
    }
  }
  return null;
}

/**
 * Check if a transition condition is met.
 */
function checkCondition(
  condition: TransitionCondition,
  state: SessionState,
  _ctx: FlowContext,
): boolean {
  switch (condition) {
    case 'always':
      return true;

    case 'params_complete':
      // Check if all required params in the current page are filled
      // This is evaluated by the page's entry_action setting a flag
      return state.parameters._params_complete === true;

    case 'user_confirmed':
      return state.parameters._user_confirmed === true;

    case 'user_declined':
      return state.parameters._user_declined === true;

    case 'error':
      return state.error_stack.length > 0 &&
        state.error_stack[state.error_stack.length - 1]!.page === state.active_page;

    case 'intent_change':
    case 'abort':
    case 'backtrack':
      // These are handled by the interrupt handler before page execution
      return false;

    default:
      return false;
  }
}

/**
 * Merge partial state updates into current state.
 */
function mergeState(current: SessionState, updates: Partial<SessionState>): SessionState {
  return {
    ...current,
    ...updates,
    parameters: {
      ...current.parameters,
      ...(updates.parameters ?? {}),
    },
    confirmed_params: {
      ...current.confirmed_params,
      ...(updates.confirmed_params ?? {}),
    },
    error_stack: updates.error_stack ?? current.error_stack,
  };
}

/**
 * Get the previous page for backtracking.
 * Standard flow order: entry → collecting → confirming → executing → completed
 */
export function getPreviousPage(currentPage: string): string | null {
  const order = [PAGE.ENTRY, PAGE.COLLECTING, PAGE.CONFIRMING, PAGE.EXECUTING, PAGE.COMPLETED];
  const idx = order.indexOf(currentPage as typeof order[number]);
  return idx > 0 ? order[idx - 1]! : null;
}
