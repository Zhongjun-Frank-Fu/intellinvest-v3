/**
 * FlowResolver Adapter — Bridges FlowRegistry to TransitionEngine's IFlowResolver.
 *
 * P02-S5-T04: Now accepts FlowRegistry via constructor for DI.
 * Falls back to defaultFlowRegistry for backward compatibility.
 */

import type { IFlowResolver } from './flow-resolver.js';
import type { FlowDefinition } from './types.js';
import { type FlowRegistry, defaultFlowRegistry } from './flow-registry.js';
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

export class FlowResolverAdapter implements IFlowResolver {
  private registry: FlowRegistry;

  constructor(registry?: FlowRegistry) {
    this.registry = registry ?? defaultFlowRegistry;
  }

  findByIntent(intent: string): FlowDefinition | null {
    return this.registry.getByIntent(intent) ?? null;
  }

  getFlow(flowId: string): FlowDefinition | null {
    return this.registry.getById(flowId) ?? null;
  }

  flowRequiresParams(flowId: string): boolean {
    // Check the known multi-step set first
    if (MULTI_STEP_FLOWS.has(flowId)) return true;

    // Fallback: check if the flow has a COLLECTING page
    const flow = this.registry.getById(flowId);
    if (!flow) return false;
    return flow.pages[PAGE.COLLECTING] !== undefined;
  }

  getMissingParams(flowId: string, pageId: string, currentParams: Record<string, unknown>): string[] {
    const flow = this.registry.getById(flowId);
    if (!flow) return [];

    const page = flow.pages[pageId];
    if (!page?.required_params) return [];

    return page.required_params.filter(
      (p) => currentParams[p] === undefined || currentParams[p] === null,
    );
  }
}

/** Singleton instance (uses defaultFlowRegistry) */
export const flowResolver = new FlowResolverAdapter();
