/**
 * IFlowResolver — Interface for flow lookup, extracted for DI.
 *
 * P02-S5-T04: Extracted from transition-engine.ts to its own file.
 * TransitionEngine depends on this interface, not the concrete adapter.
 */

import type { FlowDefinition } from './types.js';

export interface FlowMatchResult {
  flow: FlowDefinition;
  confidence: number;
  match_type: 'exact' | 'fuzzy' | 'ai';
}

export interface IFlowResolver {
  /** Find a flow by intent key */
  findByIntent(intent: string): FlowDefinition | null;
  /** Get a flow by ID */
  getFlow(flowId: string): FlowDefinition | null;
  /** Check if a flow requires parameters (multi-step) */
  flowRequiresParams(flowId: string): boolean;
  /** Get required params for the current page of a flow */
  getMissingParams(flowId: string, pageId: string, currentParams: Record<string, unknown>): string[];
}
