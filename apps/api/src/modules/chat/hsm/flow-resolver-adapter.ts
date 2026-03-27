/**
 * FlowResolver Adapter — Bridges the existing FlowRegistry to the TransitionEngine.
 *
 * The TransitionEngine requires a FlowResolver interface for flow lookups.
 * This adapter implements that interface using the existing flow-registry.ts functions.
 */

import type { FlowResolver } from './transition-engine.js';
import type { FlowDefinition } from './types.js';
import { getFlow, getFlowByIntent } from './flow-registry.js';
import { PAGE } from './types.js';

/**
 * Flows that are multi-step (require parameter collection).
 * Direct execution flows skip straight to RESPONDING.
 */
const MULTI_STEP_FLOWS = new Set([
  'strategy-generation',
  'goal-management',
  'portfolio-operation',
  'task-management',
]);

export class FlowResolverAdapter implements FlowResolver {
  findByIntent(intent: string): FlowDefinition | null {
    return getFlowByIntent(intent) ?? null;
  }

  getFlow(flowId: string): FlowDefinition | null {
    return getFlow(flowId) ?? null;
  }

  flowRequiresParams(flowId: string): boolean {
    // Check the known multi-step set first
    if (MULTI_STEP_FLOWS.has(flowId)) return true;

    // Fallback: check if the flow has a COLLECTING page
    const flow = getFlow(flowId);
    if (!flow) return false;
    return flow.pages[PAGE.COLLECTING] !== undefined;
  }

  getMissingParams(flowId: string, pageId: string, currentParams: Record<string, unknown>): string[] {
    const flow = getFlow(flowId);
    if (!flow) return [];

    const page = flow.pages[pageId];
    if (!page?.required_params) return [];

    return page.required_params.filter(
      (p) => currentParams[p] === undefined || currentParams[p] === null,
    );
  }
}

/** Singleton instance */
export const flowResolver = new FlowResolverAdapter();
