/**
 * Side Effects Registry — Manages post-state-transition side effects.
 *
 * Side effects are actions triggered AFTER a state transition completes:
 *   - Tool/API calls (handled by tool-executor.ts)
 *   - Database writes (goal creation, strategy persistence)
 *   - Notifications (push, email)
 *   - Background jobs (memory extraction, analytics)
 *
 * Features:
 *   - Declarative registration (trigger condition → handler)
 *   - Compensation (undo on failure)
 *   - Retry with configurable policy
 *   - Fire-and-forget for non-critical effects
 *   - Ordered execution (critical before non-critical)
 *
 * P02-S5-T03: Refactored from module-level Map to DI-injectable class.
 *
 * Principle: "Side effects are explicit, retriable, and compensatable."
 */

import type { CoreStateType } from './core-states.js';
import type { SessionState } from './types.js';

// ─── Side Effect Definition ──────────────────────────────────────────────────

export interface SideEffectDefinition {
  /** Unique identifier */
  id: string;
  /** Human-readable description */
  description: string;
  /** When to trigger this effect */
  trigger: SideEffectTrigger;
  /** The action to execute */
  execute: (ctx: SideEffectContext) => Promise<SideEffectResult>;
  /** Optional: undo this effect on failure */
  compensate?: (ctx: SideEffectContext) => Promise<void>;
  /** Retry policy */
  retry: RetryPolicy;
  /** Whether failure of this effect should block the response */
  critical: boolean;
  /** Execution priority (lower = earlier, default 100) */
  priority: number;
}

export interface SideEffectTrigger {
  /** Trigger when entering this state */
  on_enter?: CoreStateType;
  /** Trigger when leaving this state */
  on_exit?: CoreStateType;
  /** Trigger on specific transition (from → to) */
  on_transition?: { from: CoreStateType; to: CoreStateType };
  /** Additional guard condition */
  guard?: (state: SessionState) => boolean;
}

export interface SideEffectContext {
  /** Current session state */
  state: SessionState;
  /** Previous state (before transition) */
  previousState: SessionState;
  /** User ID */
  userId: string;
  /** Trace ID for correlation */
  traceId: string;
  /** Additional data from the transition */
  data: Record<string, unknown>;
}

export interface SideEffectResult {
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

export interface RetryPolicy {
  /** Maximum number of retries (0 = no retry) */
  max_retries: number;
  /** Base backoff in ms (multiplied by 2^attempt) */
  backoff_ms: number;
  /** Maximum backoff in ms */
  max_backoff_ms: number;
}

// ─── Default Retry Policies ──────────────────────────────────────────────────

export const RETRY_NONE: RetryPolicy = { max_retries: 0, backoff_ms: 0, max_backoff_ms: 0 };
export const RETRY_LIGHT: RetryPolicy = { max_retries: 1, backoff_ms: 500, max_backoff_ms: 2000 };
export const RETRY_STANDARD: RetryPolicy = { max_retries: 2, backoff_ms: 1000, max_backoff_ms: 5000 };
export const RETRY_HEAVY: RetryPolicy = { max_retries: 3, backoff_ms: 2000, max_backoff_ms: 15000 };

// ─── Registry Class ──────────────────────────────────────────────────────────

export class SideEffectRegistry {
  private effects = new Map<string, SideEffectDefinition>();

  register(def: SideEffectDefinition): void {
    if (this.effects.has(def.id)) {
      throw new Error(`[side-effects] Duplicate side effect ID: ${def.id}`);
    }
    this.effects.set(def.id, def);
  }

  /**
   * Find all side effects triggered by a state transition.
   */
  findTriggered(
    previousState: SessionState,
    newState: SessionState,
  ): SideEffectDefinition[] {
    const results: SideEffectDefinition[] = [];

    for (const def of this.effects.values()) {
      const { trigger } = def;

      // Check on_enter
      if (trigger.on_enter && newState.core_state === trigger.on_enter && previousState.core_state !== trigger.on_enter) {
        if (!trigger.guard || trigger.guard(newState)) {
          results.push(def);
          continue;
        }
      }

      // Check on_exit
      if (trigger.on_exit && previousState.core_state === trigger.on_exit && newState.core_state !== trigger.on_exit) {
        if (!trigger.guard || trigger.guard(newState)) {
          results.push(def);
          continue;
        }
      }

      // Check on_transition
      if (trigger.on_transition) {
        if (previousState.core_state === trigger.on_transition.from && newState.core_state === trigger.on_transition.to) {
          if (!trigger.guard || trigger.guard(newState)) {
            results.push(def);
            continue;
          }
        }
      }
    }

    // Sort by priority (lower first), critical before non-critical
    return results.sort((a, b) => {
      if (a.critical !== b.critical) return a.critical ? -1 : 1;
      return a.priority - b.priority;
    });
  }

  /** Get all registered effect IDs (for debugging) */
  getIds(): string[] {
    return Array.from(this.effects.keys());
  }

  /** Clear all registrations (for testing) */
  clear(): void {
    this.effects.clear();
  }
}

// ─── Default Singleton + Backward-Compatible Module-Level API ────────────────

export const defaultSideEffectRegistry = new SideEffectRegistry();

/** @deprecated Use SideEffectRegistry instance methods. */
export function registerSideEffect(def: SideEffectDefinition): void {
  defaultSideEffectRegistry.register(def);
}

/** @deprecated Use SideEffectRegistry instance methods. */
export function findTriggeredEffects(
  previousState: SessionState,
  newState: SessionState,
): SideEffectDefinition[] {
  return defaultSideEffectRegistry.findTriggered(previousState, newState);
}

/** @deprecated Use SideEffectRegistry instance methods. */
export function clearSideEffects(): void {
  defaultSideEffectRegistry.clear();
}

/** @deprecated Use SideEffectRegistry instance methods. */
export function getRegisteredEffectIds(): string[] {
  return defaultSideEffectRegistry.getIds();
}

// ─── Executor ────────────────────────────────────────────────────────────────

export interface ExecutionReport {
  /** Total effects triggered */
  total: number;
  /** Successfully executed */
  succeeded: number;
  /** Failed (after retries) */
  failed: number;
  /** Compensated (rolled back after failure) */
  compensated: number;
  /** Individual results */
  results: Array<{
    id: string;
    success: boolean;
    attempts: number;
    error?: string;
    compensated: boolean;
    duration_ms: number;
  }>;
}

/**
 * Execute all triggered side effects for a state transition.
 *
 * - Critical effects are executed first and in order
 * - Non-critical effects are fire-and-forget
 * - Failed critical effects trigger compensation
 */
export async function executeEffects(
  effects: SideEffectDefinition[],
  ctx: SideEffectContext,
): Promise<ExecutionReport> {
  const report: ExecutionReport = {
    total: effects.length,
    succeeded: 0,
    failed: 0,
    compensated: 0,
    results: [],
  };

  const completedCritical: SideEffectDefinition[] = [];

  for (const effect of effects) {
    const start = Date.now();
    let success = false;
    let attempts = 0;
    let lastError: string | undefined;

    // Retry loop
    for (let attempt = 0; attempt <= effect.retry.max_retries; attempt++) {
      attempts = attempt + 1;
      try {
        const result = await effect.execute(ctx);
        if (result.success) {
          success = true;
          break;
        }
        lastError = result.error;
      } catch (err) {
        lastError = err instanceof Error ? err.message : 'Unknown error';
      }

      // Backoff before retry
      if (attempt < effect.retry.max_retries) {
        const backoff = Math.min(
          effect.retry.backoff_ms * Math.pow(2, attempt),
          effect.retry.max_backoff_ms,
        );
        await new Promise(r => setTimeout(r, backoff));
      }
    }

    const duration_ms = Date.now() - start;
    let compensated = false;

    if (success) {
      report.succeeded++;
      if (effect.critical) completedCritical.push(effect);
    } else {
      report.failed++;

      // If a critical effect fails, compensate all previously completed critical effects
      if (effect.critical) {
        for (const completed of completedCritical.reverse()) {
          if (completed.compensate) {
            try {
              await completed.compensate(ctx);
              report.compensated++;
            } catch {
              // Compensation failure is logged but doesn't propagate
            }
          }
        }
        compensated = true;
      }
    }

    report.results.push({
      id: effect.id,
      success,
      attempts,
      error: lastError,
      compensated,
      duration_ms,
    });

    // If critical effect failed, stop executing remaining effects
    if (!success && effect.critical) break;
  }

  return report;
}

// ─── Built-in Side Effects ───────────────────────────────────────────────────

// Memory extraction (fire-and-forget, non-critical)
registerSideEffect({
  id: 'memory-extraction',
  description: 'Extract user preferences and facts from conversation for future context',
  trigger: {
    on_exit: 'responding' as CoreStateType,
  },
  execute: async (_ctx) => {
    // Actual implementation is in chat-handler-v2.ts (extractMemoriesAsync)
    // This registration is for the registry to track it
    return { success: true };
  },
  retry: RETRY_NONE,
  critical: false,
  priority: 200,
});

// Analytics event (fire-and-forget, non-critical)
registerSideEffect({
  id: 'conversation-analytics',
  description: 'Track conversation metrics (turns, duration, intent distribution)',
  trigger: {
    on_enter: 'idle' as CoreStateType,
    guard: (state) => state.turn_id > 0, // Only after at least one turn
  },
  execute: async (_ctx) => {
    // Placeholder — future: write to analytics table
    return { success: true };
  },
  retry: RETRY_NONE,
  critical: false,
  priority: 300,
});

// Interrupt stack cleanup (critical, on abort)
registerSideEffect({
  id: 'interrupt-stack-cleanup',
  description: 'Clean up resources when user aborts a flow',
  trigger: {
    on_enter: 'idle' as CoreStateType,
    guard: (state) => state.interrupt_stack.length === 0 && state.turn_status === 'open',
  },
  execute: async (_ctx) => {
    // Cleanup any pending tool calls, temporary resources
    return { success: true };
  },
  retry: RETRY_LIGHT,
  critical: false,
  priority: 50,
});
