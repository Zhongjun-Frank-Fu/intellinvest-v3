/**
 * Flow Registry — Central registry for all HSM flow definitions.
 *
 * Flows are registered at module startup. The session router looks up
 * flows by intent key to determine which flow to activate.
 */

import type { FlowDefinition } from './types.js';

const flows = new Map<string, FlowDefinition>();
const intentIndex = new Map<string, string>(); // intent → flowId

/**
 * Register a flow definition.
 * Builds an intent→flow index for fast lookup.
 */
export function registerFlow(flow: FlowDefinition): void {
  if (flows.has(flow.id)) {
    throw new Error(`[hsm] Duplicate flow ID: ${flow.id}`);
  }
  flows.set(flow.id, flow);
  for (const intent of flow.intents) {
    if (intentIndex.has(intent)) {
      throw new Error(`[hsm] Intent "${intent}" already mapped to flow "${intentIndex.get(intent)}", cannot map to "${flow.id}"`);
    }
    intentIndex.set(intent, flow.id);
  }
}

/** Look up a flow by its ID. */
export function getFlow(flowId: string): FlowDefinition | undefined {
  return flows.get(flowId);
}

/** Look up a flow by intent key. */
export function getFlowByIntent(intent: string): FlowDefinition | undefined {
  const flowId = intentIndex.get(intent);
  return flowId ? flows.get(flowId) : undefined;
}

/** Get all registered flow IDs. */
export function getAllFlowIds(): string[] {
  return Array.from(flows.keys());
}

/** Get all registered intent→flow mappings (for debugging). */
export function getIntentIndex(): ReadonlyMap<string, string> {
  return intentIndex;
}

/** Clear all registrations (for testing). */
export function clearRegistry(): void {
  flows.clear();
  intentIndex.clear();
}
