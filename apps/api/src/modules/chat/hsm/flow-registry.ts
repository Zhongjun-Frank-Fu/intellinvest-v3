/**
 * Flow Registry — Central registry for all HSM flow definitions.
 *
 * P02-S5-T03: Refactored from module-level Maps to DI-injectable class.
 * Backward-compatible module-level functions delegate to defaultFlowRegistry.
 */

import type { FlowDefinition } from './types.js';

// ─── Registry Class ──────────────────────────────────────────────────────────

export class FlowRegistry {
  private flows = new Map<string, FlowDefinition>();
  private intentIndex = new Map<string, string>(); // intent → flowId

  /**
   * Register a flow definition.
   * Builds an intent→flow index for fast lookup.
   */
  register(flow: FlowDefinition): void {
    if (this.flows.has(flow.id)) {
      throw new Error(`[hsm] Duplicate flow ID: ${flow.id}`);
    }
    this.flows.set(flow.id, flow);
    for (const intent of flow.intents) {
      if (this.intentIndex.has(intent)) {
        throw new Error(`[hsm] Intent "${intent}" already mapped to flow "${this.intentIndex.get(intent)}", cannot map to "${flow.id}"`);
      }
      this.intentIndex.set(intent, flow.id);
    }
  }

  /** Look up a flow by its ID. */
  getById(flowId: string): FlowDefinition | undefined {
    return this.flows.get(flowId);
  }

  /** Look up a flow by intent key. */
  getByIntent(intent: string): FlowDefinition | undefined {
    const flowId = this.intentIndex.get(intent);
    return flowId ? this.flows.get(flowId) : undefined;
  }

  /** Get all registered flow IDs. */
  getAllIds(): string[] {
    return Array.from(this.flows.keys());
  }

  /** Get all registered flows. */
  get all(): FlowDefinition[] {
    return Array.from(this.flows.values());
  }

  /** Get all registered intent→flow mappings (for debugging). */
  getIntentIndex(): ReadonlyMap<string, string> {
    return this.intentIndex;
  }

  /** Clear all registrations (for testing). */
  clear(): void {
    this.flows.clear();
    this.intentIndex.clear();
  }
}

// ─── Default Singleton + Backward-Compatible Module-Level API ────────────────

export const defaultFlowRegistry = new FlowRegistry();

/** @deprecated Use FlowRegistry instance methods. Delegates to defaultFlowRegistry. */
export function registerFlow(flow: FlowDefinition): void {
  defaultFlowRegistry.register(flow);
}

/** @deprecated Use FlowRegistry instance methods. Delegates to defaultFlowRegistry. */
export function getFlow(flowId: string): FlowDefinition | undefined {
  return defaultFlowRegistry.getById(flowId);
}

/** @deprecated Use FlowRegistry instance methods. Delegates to defaultFlowRegistry. */
export function getFlowByIntent(intent: string): FlowDefinition | undefined {
  return defaultFlowRegistry.getByIntent(intent);
}

/** @deprecated Use FlowRegistry instance methods. Delegates to defaultFlowRegistry. */
export function getAllFlowIds(): string[] {
  return defaultFlowRegistry.getAllIds();
}

/** @deprecated Use FlowRegistry instance methods. Delegates to defaultFlowRegistry. */
export function getIntentIndex(): ReadonlyMap<string, string> {
  return defaultFlowRegistry.getIntentIndex();
}

/** @deprecated Use FlowRegistry instance methods. Delegates to defaultFlowRegistry. */
export function clearRegistry(): void {
  defaultFlowRegistry.clear();
}
