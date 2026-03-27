/**
 * Param Inheritance — Cross-Flow Parameter Inheritance (Proposal F).
 *
 * When the user switches between flows (e.g., strategy → task management),
 * reusable parameters are automatically carried over via a mapping table.
 *
 * This prevents losing already-collected parameters like goal_title, risk_tolerance,
 * tickers, etc. when a flow switch (intent_change interrupt) occurs.
 *
 * Design: mapping-table-driven, easy to extend with new flow pairs.
 */

// ─── Inheritance Mapping Table ──────────────────────────────────────────────

/**
 * Maps `sourceFlow → targetFlow → { sourceParam: targetParam }`.
 *
 * When transitioning from sourceFlow to targetFlow, each sourceParam
 * in the current session is copied to the targetParam in the new flow.
 * Only copies if the target param is not already set.
 */
const PARAM_INHERITANCE: Record<string, Record<string, Record<string, string>>> = {
  'strategy-generation': {
    'task-management': {
      goal_title: 'strategy_name',
      risk_tolerance: 'risk_context',
      tickers: 'tickers',
      sectors: 'sectors',
    },
    'report-generation': {
      goal_title: 'report_scope',
      risk_tolerance: 'risk_context',
      tickers: 'tickers',
      sectors: 'sectors',
    },
    'portfolio-operation': {
      tickers: 'tickers',
      sectors: 'sectors',
    },
  },

  'goal-management': {
    'strategy-generation': {
      goal_title: 'goal_title',
      target_amount: 'target_amount',
      risk_tolerance: 'risk_tolerance',
      target_date: 'investment_horizon',
    },
    'task-management': {
      goal_title: 'goal_name',
    },
    'report-generation': {
      goal_title: 'report_scope',
    },
  },

  'task-management': {
    'strategy-generation': {
      tickers: 'tickers',
      sectors: 'sectors',
    },
    'report-generation': {
      tickers: 'tickers',
    },
  },

  'report-generation': {
    'strategy-generation': {
      tickers: 'tickers',
      sectors: 'sectors',
    },
    'task-management': {
      tickers: 'tickers',
    },
  },

  'portfolio-operation': {
    'strategy-generation': {
      tickers: 'tickers',
      sectors: 'sectors',
    },
    'report-generation': {
      tickers: 'tickers',
      sectors: 'sectors',
    },
  },
};

/**
 * Universal params that are always inherited regardless of flow pair,
 * as long as they exist in the source and are missing in the target.
 * These are domain-agnostic parameters useful across all flows.
 */
const UNIVERSAL_INHERIT = ['tickers', 'sectors', 'ticker'];

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Compute inherited parameters when switching from one flow to another.
 *
 * @param sourceFlowId - The flow being suspended/left
 * @param targetFlowId - The flow being activated
 * @param sourceParams - Current parameters from the source flow
 * @param targetParams - Already-set parameters on the target flow (if any)
 * @returns Parameters to merge into the target flow (only missing ones)
 */
export function inheritParams(
  sourceFlowId: string | null,
  targetFlowId: string,
  sourceParams: Record<string, unknown>,
  targetParams: Record<string, unknown> = {},
): Record<string, unknown> {
  if (!sourceFlowId) return {};

  const inherited: Record<string, unknown> = {};

  // 1. Apply flow-specific mappings
  const flowMap = PARAM_INHERITANCE[sourceFlowId]?.[targetFlowId];
  if (flowMap) {
    for (const [sourceKey, targetKey] of Object.entries(flowMap)) {
      const value = sourceParams[sourceKey];
      if (value != null && targetParams[targetKey] == null) {
        inherited[targetKey] = value;
      }
    }
  }

  // 2. Apply universal inheritance (same-name params)
  for (const key of UNIVERSAL_INHERIT) {
    const value = sourceParams[key];
    if (value != null && targetParams[key] == null && inherited[key] == null) {
      inherited[key] = value;
    }
  }

  return inherited;
}

/**
 * Check if a flow pair has any inheritance mappings defined.
 * Useful for logging/debugging.
 */
export function hasInheritanceMapping(sourceFlowId: string, targetFlowId: string): boolean {
  return PARAM_INHERITANCE[sourceFlowId]?.[targetFlowId] != null;
}
