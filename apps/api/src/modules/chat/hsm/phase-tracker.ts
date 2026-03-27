/**
 * Phase Tracker — ISA-88 Phase Gate helpers for state trail tracking.
 *
 * Pure functions, zero side effects, sub-millisecond overhead.
 * Each intent procedure is tracked as a sequence of phases:
 *   classifying → collecting → confirming → executing → delivering → completed
 */

import type { PhaseId, PhaseSnapshot, StateTrail } from './types.js';
import type { CoreStateType } from './core-states.js';

const MAX_COMPLETED_TRAILS = 5;

// ─── Trail Lifecycle ────────────────────────────────────────────────────────

/** Start a new state trail for an intent procedure */
export function startTrail(intent: string, intentCategory: string): StateTrail {
  return {
    intent,
    intent_category: intentCategory,
    phases: [],
    completed: false,
    total_duration_ms: 0,
  };
}

/** Push a new phase onto the trail. Auto-closes the previous phase if open. */
export function pushPhase(
  trail: StateTrail | null,
  phase: PhaseId,
  coreState: CoreStateType,
  metadata: Record<string, unknown> = {},
): StateTrail {
  if (!trail) return startTrailWithPhase(phase, coreState, metadata);

  const now = Date.now();

  // Auto-close the last open phase
  const phases = trail.phases.map((p, i) => {
    if (i === trail.phases.length - 1 && p.exited_at === null) {
      return { ...p, exited_at: now, duration_ms: now - p.entered_at };
    }
    return p;
  });

  // Push new phase
  phases.push({
    phase,
    entered_at: now,
    exited_at: null,
    duration_ms: 0,
    core_state: coreState,
    metadata,
  });

  return { ...trail, phases };
}

/** Close a specific phase by ID (the last matching open phase) */
export function closePhase(trail: StateTrail | null, phase: PhaseId): StateTrail | null {
  if (!trail) return null;

  const now = Date.now();
  let closed = false;

  const phases = trail.phases.map((p) => {
    if (!closed && p.phase === phase && p.exited_at === null) {
      closed = true;
      return { ...p, exited_at: now, duration_ms: now - p.entered_at };
    }
    return p;
  });

  return { ...trail, phases };
}

/** Mark trail as completed and compute total duration */
export function completeTrail(trail: StateTrail | null): StateTrail | null {
  if (!trail || trail.phases.length === 0) return trail;

  const now = Date.now();

  // Close any open phases
  const phases = trail.phases.map((p) => {
    if (p.exited_at === null) {
      return { ...p, exited_at: now, duration_ms: now - p.entered_at };
    }
    return p;
  });

  const firstEnter = phases[0]!.entered_at;
  const lastExit = phases[phases.length - 1]!.exited_at ?? now;

  return {
    ...trail,
    phases,
    completed: true,
    total_duration_ms: lastExit - firstEnter,
  };
}

/** Archive a completed trail to the ring buffer (max 5) */
export function archiveTrail(
  completedTrails: StateTrail[],
  trail: StateTrail | null,
): StateTrail[] {
  if (!trail) return completedTrails;

  const result = [...completedTrails, trail];
  if (result.length > MAX_COMPLETED_TRAILS) {
    return result.slice(result.length - MAX_COMPLETED_TRAILS);
  }
  return result;
}

// ─── Query Helpers ──────────────────────────────────────────────────────────

/** Get the currently active (open) phase */
export function getActivePhase(trail: StateTrail | null): PhaseSnapshot | null {
  if (!trail || trail.phases.length === 0) return null;
  const last = trail.phases[trail.phases.length - 1]!;
  return last.exited_at === null ? last : null;
}

/** Get phase count for a trail */
export function getPhaseCount(trail: StateTrail | null): number {
  return trail?.phases.length ?? 0;
}

/** Check if a trail has a specific phase */
export function hasPhase(trail: StateTrail | null, phase: PhaseId): boolean {
  return trail?.phases.some(p => p.phase === phase) ?? false;
}

// ─── Intent Category Detection ──────────────────────────────────────────────

const META_INTENTS = new Set(['greeting', 'general-help', 'thanks']);
const COMMAND_INTENTS = new Set([
  'generate-strategy', 'strategy-refine', 'goal-setting',
  'generate-tasks', 'generate-report', 'rebalance', 'compliance-check',
]);
const CHART_INTENTS = new Set([
  'chart-candlestick', 'chart-ohlc', 'chart-renko',
  'chart-heikin-ashi', 'chart-footprint', 'chart-kagi',
]);

/** Classify an intent into a category for the state trail */
export function classifyIntentCategory(intent: string): string {
  if (META_INTENTS.has(intent)) return 'meta';
  if (COMMAND_INTENTS.has(intent)) return 'command';
  if (CHART_INTENTS.has(intent)) return 'chart';
  if (intent === 'fear-concern') return 'emotion';
  return 'query';
}

// ─── Internal Helpers ───────────────────────────────────────────────────────

function startTrailWithPhase(
  phase: PhaseId,
  coreState: CoreStateType,
  metadata: Record<string, unknown>,
): StateTrail {
  const now = Date.now();
  return {
    intent: 'unknown',
    intent_category: 'unknown',
    phases: [{
      phase,
      entered_at: now,
      exited_at: null,
      duration_ms: 0,
      core_state: coreState,
      metadata,
    }],
    completed: false,
    total_duration_ms: 0,
  };
}
