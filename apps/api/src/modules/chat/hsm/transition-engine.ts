/**
 * Transition Engine — The heart of the HSM v2 state machine.
 *
 * Evaluates SemanticEvents against the current CoreState to determine
 * the next state, side effects, and response plan.
 *
 * Features:
 *   - 6×5 state transition table
 *   - Guard functions for conditional transitions
 *   - Retry logic for tool calls
 *   - Timeout detection
 *   - Rollback on tool failure
 *   - Interrupt stack push/pop (suspend/resume)
 *
 * Design reference: LangGraph checkpointing + Dialogflow CX transitions
 */

import { CoreState, type CoreStateType, canInterrupt, isToolTimedOut, STATE_TIMEOUTS, MAX_COLLECTING_TURNS, MIN_INTENT_CONFIDENCE, COLLECTING_TIMEOUT_MS, CONFIRMING_TIMEOUT_MS } from './core-states.js';
import type { InterruptEntry } from './core-states.js';
import {
  EventType,
  type SemanticEvent,
  type IntentPayload,
  type SlotPayload,
  type ConfirmPayload,
  type InterruptPayload,
  type ToolResultPayload,
  type ClarifyPayload,
  isIntentEvent,
  isSlotEvent,
  isConfirmEvent,
  isInterruptEvent,
  isToolResultEvent,
  isClarifyEvent,
  sortEvents,
} from './events.js';
import type { SessionState, FlowDefinition } from './types.js';
import {
  startTrail, pushPhase, closePhase, completeTrail, archiveTrail,
  classifyIntentCategory,
} from './phase-tracker.js';
import { inheritParams } from './param-inheritance.js';

// ─── Transition Result ───────────────────────────────────────────────────────

export interface TransitionResult {
  /** Updated session state after transition */
  new_state: SessionState;
  /** Whether a transition actually occurred */
  transitioned: boolean;
  /** Side effects to execute (tool calls, AI invocations) */
  side_effects: SideEffect[];
  /** Response planning directive */
  response_directive: ResponseDirective;
}

export interface SideEffect {
  type: 'tool_call' | 'ai_call' | 'db_write' | 'notification';
  name: string;
  input: Record<string, unknown>;
}

export type ResponseDirective =
  | { action: 'ask'; slot_name: string; prompt_hint?: string }
  | { action: 'clarify'; ambiguity: string }
  | { action: 'confirm'; summary: Record<string, unknown> }
  | { action: 'respond'; use_ai: boolean; dialog_act?: string; is_complex?: boolean }
  | { action: 'summarize' }
  | { action: 'wait'; reason: string }
  | { action: 'none' };

// ─── Enriched Context (passed from semantic evaluator) ──────────────────────

/** Phase 2: Enriched context for dialog act-aware routing */
export interface RoutingContext {
  dialog_act: 'command' | 'inquiry' | 'exploration' | 'comparison' | 'statement';
  is_complex: boolean;
  tickers: string[];
  sectors: string[];
  style_hints: string[];
}

// ─── Flow Resolver (injected dependency) ─────────────────────────────────────

export interface FlowResolver {
  /** Find a flow by intent key */
  findByIntent(intent: string): FlowDefinition | null;
  /** Get a flow by ID */
  getFlow(flowId: string): FlowDefinition | null;
  /** Check if a flow requires parameters (multi-step) */
  flowRequiresParams(flowId: string): boolean;
  /** Get required params for the current page of a flow */
  getMissingParams(flowId: string, pageId: string, currentParams: Record<string, unknown>): string[];
}

// ─── Transition Engine ───────────────────────────────────────────────────────

export class TransitionEngine {
  /** Phase 2: Current routing context (set per evaluate() call) */
  private routingCtx: RoutingContext | null = null;

  constructor(private readonly flowResolver: FlowResolver) {}

  /**
   * Process a batch of semantic events against the current state.
   * Events are sorted by priority (interrupts first, then tool results, etc.)
   * and processed one at a time. First successful transition wins.
   *
   * @param state - Current session state
   * @param events - Semantic events from the evaluator
   * @param routingContext - Phase 2: Enriched context for dialog act-aware routing
   */
  evaluate(state: SessionState, events: SemanticEvent[], routingContext?: RoutingContext): TransitionResult {
    this.routingCtx = routingContext ?? null;
    const sorted = sortEvents(events);
    let current = { ...state };
    let transitioned = false;
    const sideEffects: SideEffect[] = [];
    let directive: ResponseDirective = { action: 'none' };

    for (const event of sorted) {
      const result = this.processEvent(current, event);
      if (result.transitioned) {
        current = result.new_state;
        sideEffects.push(...result.side_effects);

        // SlotFilled with action:'none' is data accumulation, not a real transition.
        // Continue processing remaining events (e.g., IntentDetected after SlotFilled).
        if (result.response_directive.action === 'none') {
          continue;
        }

        transitioned = true;
        directive = result.response_directive;
        break; // First meaningful transition wins
      }
    }

    // If no meaningful transition occurred, default to AI-powered response.
    // This handles freeform messages that don't match any regex pattern.
    if (!transitioned && current.core_state === CoreState.IDLE) {
      // Create phase trail for freeform (unmatched) messages
      let trail = startTrail('freeform', 'query');
      trail = pushPhase(trail, 'classifying', CoreState.IDLE, { matched: false });
      trail = pushPhase(trail, 'executing', CoreState.RESPONDING, { use_ai: true, freeform: true });

      return {
        new_state: { ...current, core_state: CoreState.RESPONDING, turn_id: current.turn_id + 1, state_trail: trail },
        transitioned: true,
        side_effects: sideEffects,
        response_directive: { action: 'respond', use_ai: true },
      };
    }

    // P0.3: Increment collecting_turns on every evaluate() while in COLLECTING (even if no transition)
    if (current.core_state === CoreState.COLLECTING) {
      current = { ...current, collecting_turns: (current.collecting_turns ?? 0) + 1 };
      // Check max turns
      if (current.collecting_turns >= MAX_COLLECTING_TURNS) {
        return this.transition(current, CoreState.IDLE, {
          active_flow: null, active_page: null,
          parameters: {}, confirmed_params: {},
          collecting_turns: 0, state_entered_at: Date.now(),
        }, { action: 'respond', use_ai: true });
      }
    }

    // Check for timeout
    if (!transitioned) {
      const timeoutResult = this.checkTimeout(current);
      if (timeoutResult) {
        return timeoutResult;
      }
    }

    return { new_state: current, transitioned, side_effects: sideEffects, response_directive: directive };
  }

  /**
   * Process a single semantic event against the current state.
   */
  private processEvent(state: SessionState, event: SemanticEvent): TransitionResult {
    const noTransition: TransitionResult = {
      new_state: state,
      transitioned: false,
      side_effects: [],
      response_directive: { action: 'none' },
    };

    // P1.4: Confidence threshold gating — low-confidence intents skip structured flow
    if (event.type === 'IntentDetected' && event.confidence < MIN_INTENT_CONFIDENCE) {
      return noTransition;
    }

    switch (state.core_state) {
      case CoreState.IDLE:
        return this.handleIdle(state, event);
      case CoreState.LISTENING:
        return this.handleListening(state, event);
      case CoreState.COLLECTING:
        return this.handleCollecting(state, event);
      case CoreState.CONFIRMING:
        return this.handleConfirming(state, event);
      case CoreState.WAITING_TOOL:
        return this.handleWaitingTool(state, event);
      case CoreState.RESPONDING:
        return this.handleResponding(state, event);
      default:
        return noTransition;
    }
  }

  // ─── State Handlers ──────────────────────────────────────────────────

  /** Intents that don't need AI — handled with preset/static responses */
  private static META_INTENTS = new Set(['greeting', 'general-help', 'thanks']);

  /** Phase 2: Intents that are explicit commands (should not be softened by exploration dialog act) */
  private static COMMAND_INTENTS = new Set([
    'generate-strategy', 'strategy-refine', 'goal-setting', 'generate-tasks',
    'generate-report', 'rebalance', 'compliance-check', 'goal-edit',
  ]);

  private handleIdle(state: SessionState, event: SemanticEvent): TransitionResult {
    // P1.5: Handle ambiguity — ask user to clarify between candidate intents
    if (isClarifyEvent(event)) {
      const { candidates } = event.payload as ClarifyPayload;
      const ambiguity = candidates.map(c => c.intent).join(' or ');
      return this.transition(state, CoreState.IDLE, {}, { action: 'clarify', ambiguity });
    }

    if (isIntentEvent(event)) {
      const { intent } = event.payload as IntentPayload;
      const category = classifyIntentCategory(intent);
      const dialogAct = this.routingCtx?.dialog_act ?? 'statement';
      const isComplex = this.routingCtx?.is_complex ?? false;

      // Start phase trail: classifying phase
      let trail = startTrail(intent, category);
      trail = pushPhase(trail, 'classifying', CoreState.IDLE, { intent, dialog_act: dialogAct, is_complex: isComplex });

      // Meta intents (greeting, help, thanks) → classifying → delivering
      if (TransitionEngine.META_INTENTS.has(intent)) {
        trail = pushPhase(trail, 'delivering', CoreState.RESPONDING, {});
        return this.transition(state, CoreState.RESPONDING, {
          turn_id: state.turn_id + 1,
          state_trail: trail,
        }, { action: 'respond', use_ai: false });
      }

      // ── Phase 2: Dialog act-aware routing ──────────────────────────

      // Phase 2: Comparison dialog act + multiple tickers → route to comparison flow
      if (dialogAct === 'comparison' && this.routingCtx && this.routingCtx.tickers.length >= 2) {
        const comparisonFlow = this.flowResolver.findByIntent('comparison');
        if (comparisonFlow) {
          // Pre-fill tickers from enriched context
          const prefilledParams = this.prefillFromContext(state.parameters);
          trail = pushPhase(trail, 'executing', CoreState.RESPONDING, {
            use_ai: true, dialog_act: 'comparison', tickers: this.routingCtx.tickers,
          });
          return this.transition(state, CoreState.RESPONDING, {
            active_flow: comparisonFlow.id,
            active_page: comparisonFlow.entry_page,
            parameters: prefilledParams,
            turn_id: state.turn_id + 1,
            state_trail: trail,
          }, { action: 'respond', use_ai: true, dialog_act: 'comparison', is_complex: isComplex });
        }
      }

      // Phase 2: Exploration dialog act → lighter response, suggest actions instead of full execution
      if (dialogAct === 'exploration' && !TransitionEngine.COMMAND_INTENTS.has(intent)) {
        const flow = this.flowResolver.findByIntent(intent);
        const prefilledParams = this.prefillFromContext(state.parameters);
        trail = pushPhase(trail, 'executing', CoreState.RESPONDING, {
          use_ai: true, dialog_act: 'exploration',
        });
        return this.transition(state, CoreState.RESPONDING, {
          active_flow: flow?.id ?? null,
          active_page: flow?.entry_page ?? null,
          parameters: prefilledParams,
          turn_id: state.turn_id + 1,
          state_trail: trail,
        }, { action: 'respond', use_ai: true, dialog_act: 'exploration', is_complex: isComplex });
      }

      // ── Standard routing (Phase 1 behavior, now with pre-filled params) ──

      const flow = this.flowResolver.findByIntent(intent);

      if (flow && this.flowResolver.flowRequiresParams(flow.id)) {
        // Multi-step flow → classifying → collecting
        // Phase 2: Pre-fill parameters from enriched context before collecting
        const prefilledParams = this.prefillFromContext(state.parameters);
        const missing = this.flowResolver.getMissingParams(flow.id, flow.entry_page, prefilledParams);

        if (missing.length === 0) {
          // Phase 2: All required params already filled from enriched context → skip collecting, go to confirming
          trail = pushPhase(trail, 'collecting', CoreState.COLLECTING, { flow_id: flow.id, auto_filled: true });
          trail = pushPhase(trail, 'confirming', CoreState.CONFIRMING, { params_count: Object.keys(prefilledParams).length });
          return this.transition(state, CoreState.CONFIRMING, {
            active_flow: flow.id,
            active_page: 'confirming',
            parameters: { ...prefilledParams, _params_complete: true },
            turn_id: state.turn_id + 1,
            state_trail: trail,
          }, { action: 'confirm', summary: prefilledParams });
        }

        trail = pushPhase(trail, 'collecting', CoreState.COLLECTING, { flow_id: flow.id });
        return this.transition(state, CoreState.COLLECTING, {
          active_flow: flow.id,
          active_page: flow.entry_page,
          parameters: prefilledParams,
          turn_id: state.turn_id + 1,
          state_trail: trail,
        }, { action: 'ask', slot_name: missing[0] ?? 'unknown' });
      }

      // Direct execution (query) → classifying → collecting (instant) → executing
      const prefilledParams = this.prefillFromContext(state.parameters);
      trail = pushPhase(trail, 'collecting', CoreState.IDLE, { instant: true });
      trail = pushPhase(trail, 'executing', CoreState.RESPONDING, { use_ai: true, dialog_act: dialogAct });
      return this.transition(state, CoreState.RESPONDING, {
        active_flow: flow?.id ?? null,
        active_page: flow?.entry_page ?? null,
        parameters: prefilledParams,
        turn_id: state.turn_id + 1,
        state_trail: trail,
      }, { action: 'respond', use_ai: true, dialog_act: dialogAct, is_complex: isComplex });
    }

    // Slot filled while idle (e.g., "Analyze AAPL" — slot + intent together)
    if (isSlotEvent(event)) {
      const { slot_name, slot_value } = event.payload as SlotPayload;
      return this.transition(state, CoreState.IDLE, {
        parameters: { ...state.parameters, [slot_name]: slot_value },
      }, { action: 'none' });
    }

    return this.noTransition(state);
  }

  /**
   * Phase 2: Pre-fill parameters from enriched context.
   * Injects tickers[], sectors[], style_hints[] from message decomposition
   * into session parameters — saves collection turns.
   */
  private prefillFromContext(existingParams: Record<string, unknown>): Record<string, unknown> {
    if (!this.routingCtx) return { ...existingParams };

    const params = { ...existingParams };
    const ctx = this.routingCtx;

    // Pre-fill tickers (if not already set)
    if (ctx.tickers.length > 0 && !params['tickers'] && !params['ticker']) {
      params['tickers'] = ctx.tickers;
      params['ticker'] = ctx.tickers[0]; // Legacy single ticker
    }

    // Pre-fill sectors
    if (ctx.sectors.length > 0 && !params['sectors']) {
      params['sectors'] = ctx.sectors;
    }

    // Pre-fill style hints
    if (ctx.style_hints.length > 0 && !params['style_hints']) {
      params['style_hints'] = ctx.style_hints;
    }

    return params;
  }

  private handleListening(state: SessionState, event: SemanticEvent): TransitionResult {
    // Listening is reserved for voice; text input skips directly to IDLE → COLLECTING/RESPONDING
    // Forward to IDLE logic
    return this.handleIdle(state, event);
  }

  private handleCollecting(state: SessionState, event: SemanticEvent): TransitionResult {
    // P0.3: Max collecting turns guard — bail out to freeform after N turns
    const turns = (state.collecting_turns ?? 0) + 1;
    if (turns >= MAX_COLLECTING_TURNS) {
      return this.transition(state, CoreState.IDLE, {
        active_flow: null,
        active_page: null,
        parameters: {},
        confirmed_params: {},
        collecting_turns: 0,
        state_entered_at: Date.now(),
      }, { action: 'respond', use_ai: true });
    }

    // Priority 1: Interrupts
    if (isInterruptEvent(event)) {
      return this.handleInterrupt(state, event.payload as InterruptPayload);
    }

    // Priority 2: Slot fills
    if (isSlotEvent(event)) {
      const { slot_name, slot_value } = event.payload as SlotPayload;
      const newParams = { ...state.parameters, [slot_name]: slot_value };
      const missing = state.active_flow && state.active_page
        ? this.flowResolver.getMissingParams(state.active_flow, state.active_page, newParams)
        : [];

      if (missing.length === 0) {
        // All params collected → CONFIRMING (close collecting, open confirming)
        const trail = state.state_trail
          ? pushPhase(state.state_trail, 'confirming', CoreState.CONFIRMING, { params_count: Object.keys(newParams).length })
          : state.state_trail;
        return this.transition(state, CoreState.CONFIRMING, {
          parameters: newParams,
          active_page: 'confirming',
          state_trail: trail,
        }, { action: 'confirm', summary: newParams });
      }

      // More params needed → stay COLLECTING
      return this.transition(state, CoreState.COLLECTING, {
        parameters: newParams,
      }, { action: 'ask', slot_name: missing[0] ?? 'unknown' });
    }

    // Priority 3: Intent change mid-collection → push to interrupt stack
    if (isIntentEvent(event)) {
      const { intent } = event.payload as IntentPayload;
      const currentFlow = state.active_flow;
      const newFlow = this.flowResolver.findByIntent(intent);

      if (newFlow && newFlow.id !== currentFlow) {
        // Different flow → push current to stack, activate new
        return this.handleInterrupt(state, {
          interrupt_type: 'intent_change',
          new_intent: intent,
        });
      }
      // Same flow → treat as additional context, try slot extraction
      return this.noTransition(state);
    }

    return this.noTransition(state);
  }

  private handleConfirming(state: SessionState, event: SemanticEvent): TransitionResult {
    // Priority 1: Interrupts
    if (isInterruptEvent(event)) {
      return this.handleInterrupt(state, event.payload as InterruptPayload);
    }

    // Priority 2: User confirmation
    if (isConfirmEvent(event)) {
      const { affirmed } = event.payload as ConfirmPayload;

      if (affirmed) {
        // Confirmed → lock params, move to WAITING_TOOL or RESPONDING
        const needsTool = this.flowNeedsTool(state);
        const nextState = needsTool ? CoreState.WAITING_TOOL : CoreState.RESPONDING;

        // Phase: confirming → executing
        const trail = state.state_trail
          ? pushPhase(state.state_trail, 'executing', nextState, { needs_tool: needsTool })
          : state.state_trail;

        return this.transition(state, nextState, {
          confirmed_params: { ...state.confirmed_params, ...state.parameters },
          active_page: needsTool ? 'executing' : 'executing',
          turn_status: needsTool ? 'frozen' : 'open',
          state_trail: trail,
          phase_locked: true,
        }, needsTool
          ? { action: 'wait', reason: 'executing' }
          : { action: 'respond', use_ai: true }
        );
      }

      // Declined → back to COLLECTING
      return this.transition(state, CoreState.COLLECTING, {
        active_page: 'collecting',
      }, {
        action: 'ask',
        slot_name: Object.keys(state.parameters)[0] ?? 'unknown',
        prompt_hint: 'What would you like to change?',
      });
    }

    return this.noTransition(state);
  }

  private handleWaitingTool(state: SessionState, event: SemanticEvent): TransitionResult {
    // Priority 1: Tool result
    if (isToolResultEvent(event)) {
      const payload = event.payload as ToolResultPayload;

      if (payload.success) {
        // Tool succeeded → executing → delivering
        const trail = state.state_trail
          ? pushPhase(state.state_trail, 'delivering', CoreState.RESPONDING, { tool_success: true })
          : state.state_trail;
        return this.transition(state, CoreState.RESPONDING, {
          pending_tool_call: null,
          turn_status: 'open',
          state_trail: trail,
          phase_locked: false,
        }, { action: 'respond', use_ai: false });
      }

      // Tool failed → check retry
      const tool = state.pending_tool_call;
      if (tool && tool.retry_count < tool.max_retries) {
        // Retry
        return this.transition(state, CoreState.WAITING_TOOL, {
          pending_tool_call: {
            ...tool,
            retry_count: tool.retry_count + 1,
            status: 'pending',
            started_at: Date.now(),
            error: payload.error,
          },
        }, { action: 'wait', reason: 'retrying' },
        [{ type: 'tool_call', name: tool.name, input: state.confirmed_params }]);
      }

      // Max retries exhausted → rollback to COLLECTING
      return this.transition(state, CoreState.COLLECTING, {
        pending_tool_call: null,
        turn_status: 'open',
        active_page: 'collecting',
        error_stack: [...state.error_stack, {
          page: 'executing',
          error_type: payload.error ?? 'tool_failure',
          retry_count: tool?.retry_count ?? 0,
        }],
      }, { action: 'ask', slot_name: 'retry_or_modify', prompt_hint: 'The operation failed. Would you like to try again or modify your parameters?' });
    }

    // Priority 2: Interrupt (only if not frozen)
    if (isInterruptEvent(event) && canInterrupt(CoreState.WAITING_TOOL, state.turn_status)) {
      return this.handleInterrupt(state, event.payload as InterruptPayload);
    }

    return this.noTransition(state);
  }

  private handleResponding(state: SessionState, event: SemanticEvent): TransitionResult {
    // Responding → Idle on stream completion is handled externally (SSE done event)
    // Here we only handle barge-in interrupts

    if (isInterruptEvent(event)) {
      // Barge-in: stop streaming, go to IDLE
      return this.transition(state, CoreState.IDLE, {
        active_flow: null,
        active_page: null,
        turn_status: 'open',
      }, { action: 'none' });
    }

    return this.noTransition(state);
  }

  // ─── Interrupt Handling (stack-based) ─────────────────────────────────

  private handleInterrupt(state: SessionState, payload: InterruptPayload): TransitionResult {
    switch (payload.interrupt_type) {
      case 'abort': {
        // Clear everything, go to IDLE
        return this.transition(state, CoreState.IDLE, {
          active_flow: null,
          active_page: null,
          parameters: {},
          confirmed_params: {},
          interrupt_stack: [],
          pending_tool_call: null,
          turn_status: 'open',
        }, { action: 'respond', use_ai: false });
      }

      case 'backtrack': {
        // If interrupt stack has entries, pop and restore
        if (state.interrupt_stack.length > 0) {
          const top = state.interrupt_stack[state.interrupt_stack.length - 1]!;
          return this.transition(state, top.saved_core_state, {
            active_flow: top.saved_flow,
            active_page: top.saved_page,
            parameters: top.saved_parameters,
            confirmed_params: top.saved_confirmed_params,
            interrupt_stack: state.interrupt_stack.slice(0, -1),
          }, { action: 'ask', slot_name: 'resumed', prompt_hint: 'Resuming previous conversation...' });
        }

        // No stack → go back to COLLECTING within current flow
        if (state.active_flow) {
          return this.transition(state, CoreState.COLLECTING, {
            active_page: 'collecting',
            confirmed_params: {}, // Unlock params for re-editing
          }, { action: 'ask', slot_name: Object.keys(state.parameters)[0] ?? 'unknown' });
        }

        // No flow → just go to IDLE
        return this.transition(state, CoreState.IDLE, {}, { action: 'none' });
      }

      case 'intent_change': {
        // Push current state to interrupt stack
        const entry: InterruptEntry = {
          saved_flow: state.active_flow,
          saved_page: state.active_page,
          saved_parameters: { ...state.parameters },
          saved_confirmed_params: { ...state.confirmed_params },
          saved_core_state: state.core_state,
          interrupt_reason: 'intent_change',
          timestamp: Date.now(),
        };

        // Activate new flow
        const newFlow = payload.new_intent
          ? this.flowResolver.findByIntent(payload.new_intent)
          : null;

        // Proposal F: Cross-flow parameter inheritance
        const inherited = newFlow
          ? inheritParams(state.active_flow, newFlow.id, state.parameters)
          : {};

        if (newFlow && this.flowResolver.flowRequiresParams(newFlow.id)) {
          const missing = this.flowResolver.getMissingParams(newFlow.id, newFlow.entry_page, inherited);
          return this.transition(state, CoreState.COLLECTING, {
            active_flow: newFlow.id,
            active_page: newFlow.entry_page,
            parameters: inherited,
            confirmed_params: {},
            interrupt_stack: [...state.interrupt_stack, entry],
          }, { action: 'ask', slot_name: missing[0] ?? 'unknown' });
        }

        return this.transition(state, CoreState.RESPONDING, {
          active_flow: newFlow?.id ?? null,
          active_page: newFlow?.entry_page ?? null,
          parameters: inherited,
          confirmed_params: {},
          interrupt_stack: [...state.interrupt_stack, entry],
        }, { action: 'respond', use_ai: true });
      }

      default:
        return this.noTransition(state);
    }
  }

  // ─── Timeout Check ───────────────────────────────────────────────────

  private checkTimeout(state: SessionState): TransitionResult | null {
    const now = Date.now();
    const stateAge = now - (state.state_entered_at || now);

    // P0.2: COLLECTING timeout — stale collection resets to IDLE
    if (state.core_state === CoreState.COLLECTING && stateAge > COLLECTING_TIMEOUT_MS) {
      return this.transition(state, CoreState.IDLE, {
        active_flow: null,
        active_page: null,
        parameters: {},
        confirmed_params: {},
        collecting_turns: 0,
        state_entered_at: now,
      }, { action: 'respond', use_ai: true });
    }

    // P0.2: CONFIRMING timeout — rolls back to COLLECTING
    if (state.core_state === CoreState.CONFIRMING && stateAge > CONFIRMING_TIMEOUT_MS) {
      return this.transition(state, CoreState.COLLECTING, {
        active_page: 'collecting',
        state_entered_at: now,
      }, { action: 'ask', slot_name: 'retry_or_modify', prompt_hint: 'Confirmation timed out. Would you like to continue or start over?' });
    }

    // Check tool call timeout
    if (state.core_state === CoreState.WAITING_TOOL && state.pending_tool_call) {
      if (isToolTimedOut(state.pending_tool_call)) {
        const tool = state.pending_tool_call;
        if (tool.retry_count < tool.max_retries) {
          return this.transition(state, CoreState.WAITING_TOOL, {
            pending_tool_call: {
              ...tool,
              retry_count: tool.retry_count + 1,
              status: 'pending',
              started_at: Date.now(),
            },
          }, { action: 'wait', reason: 'retrying after timeout' },
          [{ type: 'tool_call', name: tool.name, input: state.confirmed_params }]);
        }
        return this.transition(state, CoreState.COLLECTING, {
          pending_tool_call: null,
          turn_status: 'open',
          active_page: 'collecting',
          state_entered_at: now,
        }, { action: 'ask', slot_name: 'retry_or_modify', prompt_hint: 'Operation timed out. Would you like to try again?' });
      }
    }

    return null;
  }

  // ─── Stream Completion (called externally when SSE stream finishes) ──

  /**
   * Called when the response stream completes. Transitions from RESPONDING to IDLE.
   */
  completeResponse(state: SessionState): SessionState {
    if (state.core_state !== CoreState.RESPONDING) return state;

    // Phase trail: close delivering → push completed → archive
    let trail = state.state_trail;
    if (trail) {
      trail = pushPhase(trail, 'completed', CoreState.IDLE, {});
      trail = completeTrail(trail);
    }

    const completedTrails = archiveTrail(state.completed_trails ?? [], trail);

    // Check if we should pop the interrupt stack
    if (state.interrupt_stack.length > 0) {
      return {
        ...state,
        core_state: CoreState.IDLE,
        active_flow: null,
        active_page: null,
        state_trail: null,
        completed_trails: completedTrails,
        phase_locked: false,
      };
    }

    return {
      ...state,
      core_state: CoreState.IDLE,
      active_flow: null,
      active_page: null,
      parameters: {},
      confirmed_params: {},
      turn_id: state.turn_id + 1,
      state_trail: null,
      completed_trails: completedTrails,
      phase_locked: false,
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────────

  private transition(
    state: SessionState,
    newCoreState: CoreStateType,
    updates: Partial<SessionState>,
    directive: ResponseDirective,
    sideEffects: SideEffect[] = [],
  ): TransitionResult {
    // Track collecting turns and state entry timestamp
    const stateChanged = newCoreState !== state.core_state;
    const collectingTurns = newCoreState === CoreState.COLLECTING
      ? (stateChanged ? 1 : (state.collecting_turns ?? 0) + 1)
      : 0;
    const stateEnteredAt = stateChanged ? Date.now() : (state.state_entered_at ?? Date.now());

    return {
      new_state: {
        ...state,
        ...updates,
        core_state: newCoreState,
        collecting_turns: collectingTurns,
        state_entered_at: stateEnteredAt,
      },
      transitioned: true,
      side_effects: sideEffects,
      response_directive: directive,
    };
  }

  private noTransition(state: SessionState): TransitionResult {
    return {
      new_state: state,
      transitioned: false,
      side_effects: [],
      response_directive: { action: 'none' },
    };
  }

  private flowNeedsTool(state: SessionState): boolean {
    // Flows that require tool calls (strategy generation, report generation, etc.)
    const toolFlows = ['strategy-generation', 'report-generation', 'portfolio-operation'];
    return toolFlows.includes(state.active_flow ?? '');
  }
}
