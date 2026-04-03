/**
 * HSM (Hierarchical State Machine) — Chat Workflow Engine
 *
 * Barrel export for the entire HSM module.
 */

// Types
export type {
  SessionState,
  FlowContext,
  PageResult,
  CardDirective,
  ActionButton,
  FlowDefinition,
  PageDefinition,
  TransitionRule,
  TransitionCondition,
  InterruptType,
  PresetTextEntry,
  ErrorEntry,
} from './types.js';
export { createInitialState, PAGE } from './types.js';

// Flow Registry
export {
  FlowRegistry,
  defaultFlowRegistry,
  registerFlow,
  getFlow,
  getFlowByIntent,
  getAllFlowIds,
  clearRegistry,
} from './flow-registry.js';

// Session Router
export {
  handleSystemEntry,
  handleInFlowMessage,
  activateFlow,
} from './session-router.js';

// Page Engine
export { executePage, getPreviousPage } from './page-engine.js';

// Interrupt Handler
export { detectInterrupt } from './interrupt-handler.js';

// Preset Texts
export {
  getPresetText,
  getFlowStatusText,
  getPresetIntents,
  PRESET_TEXTS,
} from './preset-texts.js';

// ── HSM v2 Exports ──

// Core States (v2)
export { CoreState, STATE_POLICIES, STATE_TIMEOUTS, canInterrupt, isToolTimedOut, createToolCall } from './core-states.js';
export type { CoreStateType, PolicyFlags, ToolCallState, InterruptEntry } from './core-states.js';

// Semantic Events (v2)
export { EventType, intentDetected, slotFilled, userConfirmed, userInterrupted, toolResult, sortEvents } from './events.js';
export type { SemanticEvent, EventTypeValue } from './events.js';

// Flow Resolver Interface (P02-S5-T04)
export type { IFlowResolver, FlowMatchResult } from './flow-resolver.js';

// Transition Engine (v2)
export { TransitionEngine } from './transition-engine.js';
export type { TransitionResult, SideEffect, ResponseDirective, FlowResolver, RoutingContext } from './transition-engine.js';

// Slot Extractor (v2)
export { extractSlots, extractTicker, extractAllTickers, extractAmount, extractRiskLevel, extractTimeHorizon, extractGoalTitle, extractDate, extractConfirmation, extractStrategyParams } from './slot-extractor.js';
export type { SlotExtractionResult } from './slot-extractor.js';

// Semantic Evaluator (v2)
export { evaluate as semanticEvaluate } from './semantic-evaluator.js';
export type { EvaluationResult } from './semantic-evaluator.js';

// Message Decomposer (Phase 1: Semantic Precision)
export { decomposeMessage, segmentMessage } from './message-decomposer.js';
export type { EnrichedContext, MessageSegment } from './message-decomposer.js';

// Entity Knowledge (Phase 1: Semantic Precision)
export { extractSectors, extractStyleHints, resolveCompanyName, COMPANY_NAMES_ZH, SECTOR_VOCAB, STYLE_VOCAB } from './entity-knowledge.js';
export type { SectorMapping, StyleHint } from './entity-knowledge.js';

// Flow Resolver Adapter (v2)
export { FlowResolverAdapter, flowResolver } from './flow-resolver-adapter.js';

// Tool Execution Backend (P02-S5-T01)
export { LocalToolBackend } from './tool-execution-backend.js';
export type { IToolExecutionBackend, ToolExecutionInput, ToolExecutionOutput } from './tool-execution-backend.js';

// Tool Executor (v2)
export { ToolHandlerRegistry, defaultToolHandlerRegistry, executeTool, registerToolHandler, getToolForFlow, hasToolHandler } from './tool-executor.js';
export type { ToolHandler, ToolContext, ToolOutput, ProgressCallback, ExecuteToolOptions, ExecuteToolResult } from './tool-executor.js';

// Output Planner (v2)
export { planResponse, SLOT_PROMPTS, PARAM_DISPLAY_NAMES } from './output-planner.js';
export type { ResponsePlan } from './output-planner.js';

// Side Effects (v2)
export { SideEffectRegistry, defaultSideEffectRegistry, registerSideEffect, findTriggeredEffects, executeEffects, clearSideEffects, getRegisteredEffectIds, RETRY_NONE, RETRY_LIGHT, RETRY_STANDARD, RETRY_HEAVY } from './side-effects.js';
export type { SideEffectDefinition, SideEffectTrigger, SideEffectContext, SideEffectResult, RetryPolicy, ExecutionReport } from './side-effects.js';

// AI Intent Fallback (Phase 3)
export { confirmIntentWithAI, AI_CONFIRM_THRESHOLD, AI_CONFIRMED_CONFIDENCE } from './ai-intent-fallback.js';
export type { AIFallbackResult } from './ai-intent-fallback.js';

// Anaphora Resolver + Dialog Focus Tracker (A+C)
export { resolveAnaphora, updateFocusStack, buildFocusContextString } from './anaphora-resolver.js';
export type { AnaphoraResult } from './anaphora-resolver.js';
export type { FocusEntry } from './types.js';

// Cross-Flow Parameter Inheritance (F)
export { inheritParams, hasInheritanceMapping } from './param-inheritance.js';

// Context-Aware Intent Re-ranking (B)
export { rerankIntents } from './intent-reranker.js';
export type { IntentCandidate, RerankContext } from './intent-reranker.js';

// State Migration (v2)
export { migrateState } from './types.js';
export type { SessionStateV1 } from './types.js';
