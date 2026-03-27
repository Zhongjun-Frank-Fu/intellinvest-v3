/**
 * Session Router — L0 routing layer for the chat HSM.
 *
 * Responsibilities:
 * 1. Distinguish system-initiated vs user-initiated messages
 * 2. For system entries: skip AI, return preset text + initialize flow
 * 3. For user entries: detect intent → route to flow or freeform AI
 * 4. For in-flow messages: detect interrupts → delegate to page engine
 */

import type { FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../../../container.js';
import type { SessionState, FlowContext, PageResult } from './types.js';
import { createInitialState } from './types.js';
import { getFlow, getFlowByIntent } from './flow-registry.js';
import { executePage, getPreviousPage } from './page-engine.js';
import { detectInterrupt } from './interrupt-handler.js';
import { getPresetText, getFlowStatusText } from './preset-texts.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface RouterResult {
  response_text: string;
  conversation_id?: string;
  card_data?: Record<string, unknown> | null;
  suggested_actions?: Array<{ icon: string; label: string; href?: string; action_type?: string; primary?: boolean }>;
  emotion?: string;
  session_state: SessionState;
  /** Whether AI was invoked (for token tracking) */
  ai_invoked: boolean;
  /** AI run ID (if AI was used) */
  ai_run_id?: string;
  /** Usage stats (if AI was used) */
  usage?: { input_tokens: number; output_tokens: number };
}

// ─── System Entry ───────────────────────────────────────────────────────────

/**
 * Handle a system-initiated chat entry (button click → /chat?intent=xxx&source=system).
 *
 * Zero AI token consumption. Returns preset template text + initialized flow state.
 */
/**
 * Map system-entry intents to interactive form cards.
 * When present, the system-entry returns a form card instead of plain text,
 * enabling the user to fill in structured data directly in the chat.
 */
const INTENT_FORM_CARDS: Record<string, { card_type: string; title: string; subtitle?: string; data: Record<string, unknown> }> = {
  'set-goal': {
    card_type: 'goal_setup_form',
    title: 'Set Investment Goal',
    subtitle: 'Define your investment target',
    data: { collected: {}, missing: ['title', 'target_amount', 'target_date'] },
  },
  'goal-update': {
    card_type: 'goal_edit_form',
    title: 'Edit Investment Goal',
    subtitle: 'Update your goal details',
    data: { current: {} },
  },
  'generate-strategy': {
    card_type: 'strategy_setup_form',
    title: 'Create Investment Strategy',
    subtitle: 'Build a personalized strategy',
    data: { collected: {}, missing: ['goal_title', 'risk_tolerance'] },
  },
  'strategy-refine': {
    card_type: 'strategy_edit_form',
    title: 'Refine Strategy',
    subtitle: 'Optimize your investment approach',
    data: { current: {} },
  },
  'generate-tasks': {
    card_type: 'task_create_form',
    title: 'Create Investment Task',
    subtitle: 'Add a new action item',
    data: { collected: {} },
  },
};

export function handleSystemEntry(
  intent: string,
  params: Record<string, string>,
): RouterResult {
  const preset = getPresetText(intent);

  // Initialize session state with system source + preset
  const state = createInitialState('system');
  state.preset_intent = intent;
  state.preset_params = params;

  // Look up the flow for this intent
  const flow = getFlowByIntent(intent);
  if (flow) {
    state.active_flow = flow.id;
    state.active_page = flow.entry_page;

    // Pre-populate parameters from URL params if flow has preset_mappings
    if (flow.preset_mappings) {
      const mappedParams = flow.preset_mappings(params);
      state.parameters = { ...state.parameters, ...mappedParams };
    }
  }

  // Check if this intent has an interactive form card
  const formCard = INTENT_FORM_CARDS[intent];

  return {
    response_text: preset.ai_response,
    card_data: formCard ?? null,
    suggested_actions: [],
    session_state: state,
    ai_invoked: false,
  };
}

// ─── In-Flow Message ────────────────────────────────────────────────────────

/**
 * Handle a user message when a flow is already active.
 *
 * Checks for interrupts first, then delegates to the page engine.
 */
export async function handleInFlowMessage(
  state: SessionState,
  userMessage: string,
  detectedIntent: string | null,
  request: FastifyRequest,
  reply: FastifyReply,
  container: Container,
): Promise<RouterResult> {
  const flow = getFlow(state.active_flow!);
  if (!flow) {
    // Flow not found — reset state
    return {
      response_text: getFlowStatusText('error', { error_message: 'Flow not found. Starting fresh.' }),
      session_state: createInitialState('user'),
      ai_invoked: false,
    };
  }

  // ── Interrupt detection ──
  const interrupt = detectInterrupt(userMessage, state, detectedIntent);

  switch (interrupt) {
    case 'abort': {
      const resetState = createInitialState('user');
      return {
        response_text: getFlowStatusText('abort', { flow_name: flow.display_name }),
        session_state: resetState,
        ai_invoked: false,
      };
    }

    case 'backtrack': {
      const prevPage = getPreviousPage(state.active_page ?? '');
      if (prevPage) {
        const backState: SessionState = {
          ...state,
          active_page: prevPage,
          // Clear completion flags so the page re-collects
          parameters: {
            ...state.parameters,
            _params_complete: false,
            _user_confirmed: false,
            _user_declined: false,
          },
        };
        return {
          response_text: getFlowStatusText('backtrack', { page_name: prevPage }),
          session_state: backState,
          ai_invoked: false,
        };
      }
      // Already at first page — treat as abort
      return {
        response_text: getFlowStatusText('abort', { flow_name: flow.display_name }),
        session_state: createInitialState('user'),
        ai_invoked: false,
      };
    }

    case 'intent_change': {
      // Ask user if they want to switch
      return {
        response_text: getFlowStatusText('interrupt_confirm', { flow_name: flow.display_name }),
        session_state: {
          ...state,
          parameters: { ...state.parameters, _pending_intent_change: detectedIntent },
        },
        ai_invoked: false,
      };
    }

    case 'none':
    default:
      break;
  }

  // ── Check if user is confirming a pending intent change ──
  if (state.parameters._pending_intent_change) {
    const isConfirm = /\b(yes|yeah|确认|是的|好的|ok|sure)\b/i.test(userMessage);
    if (isConfirm) {
      // Switch to the new intent
      const newIntent = state.parameters._pending_intent_change as string;
      const newFlow = getFlowByIntent(newIntent);
      if (newFlow) {
        const newState = createInitialState('user');
        newState.active_flow = newFlow.id;
        newState.active_page = newFlow.entry_page;
        // Execute the new flow's entry page
        const ctx: FlowContext = {
          state: newState,
          userMessage,
          request,
          reply,
          container,
          userId: request.user.sub,
          traceId: request.traceId,
        };
        const { result, finalState } = await executePage(newFlow, newFlow.entry_page, ctx);
        return {
          response_text: result.response_text,
          card_data: result.card_data,
          suggested_actions: result.suggested_actions,
          session_state: finalState,
          ai_invoked: false,
          emotion: result.emotion,
        };
      }
    }
    // User declined or unclear — continue current flow
    const cleanState = {
      ...state,
      parameters: { ...state.parameters, _pending_intent_change: undefined },
    };
    // Fall through to normal page execution
    state = cleanState;
  }

  // ── Normal page execution ──
  const ctx: FlowContext = {
    state,
    userMessage,
    request,
    reply,
    container,
    userId: request.user.sub,
    traceId: request.traceId,
  };

  const currentPage = state.active_page ?? flow.entry_page;
  const { result, finalState } = await executePage(flow, currentPage, ctx);

  return {
    response_text: result.response_text,
    card_data: result.card_data,
    suggested_actions: result.suggested_actions,
    session_state: finalState,
    ai_invoked: false, // Page engine controls AI calls internally
    emotion: result.emotion,
  };
}

// ─── Flow Activation (from user intent detection) ───────────────────────────

/**
 * Activate a flow from a detected user intent.
 * Creates initial state and executes the entry page.
 */
export async function activateFlow(
  intent: string,
  userMessage: string,
  request: FastifyRequest,
  reply: FastifyReply,
  container: Container,
): Promise<RouterResult | null> {
  const flow = getFlowByIntent(intent);
  if (!flow) return null;

  const state = createInitialState('user');
  state.active_flow = flow.id;
  state.active_page = flow.entry_page;

  const ctx: FlowContext = {
    state,
    userMessage,
    request,
    reply,
    container,
    userId: request.user.sub,
    traceId: request.traceId,
  };

  const { result, finalState } = await executePage(flow, flow.entry_page, ctx);

  return {
    response_text: result.response_text,
    card_data: result.card_data,
    suggested_actions: result.suggested_actions,
    session_state: finalState,
    ai_invoked: false,
    emotion: result.emotion,
  };
}
