/**
 * Task Complexity Scorer (M5) — Kwon-style neuro-symbolic routing.
 *
 * Pure function: scores each validated candidate and assigns a route decision.
 *
 * Route A (score 0–2): Rule Planner only — simple, deterministic tasks
 * Route B (score 3–5): Rule Planner + Scoring Engine — moderate complexity
 * Route C (score 6+):  Full pipeline — LLM proposal validated + consolidated
 */

import type {
  CandidateTask,
  TaskDecompositionInput,
  ScoredCandidate,
  RouteDecision,
  VolatilityRegime,
} from '@intellinvest/domain';
import {
  COMPLEXITY_ROUTE_A_MAX,
  COMPLEXITY_ROUTE_B_MAX,
} from '@intellinvest/config';

// ── Main Scorer ─────────────────────────────────────────

export function scoreCandidates(
  candidates: CandidateTask[],
  input: TaskDecompositionInput,
): ScoredCandidate[] {
  return candidates.map(candidate => {
    const score = computeComplexity(candidate, input);
    return {
      candidate,
      complexity_score: score,
      route: scoreToRoute(score),
    };
  });
}

// ── Complexity Computation (Contract §9) ────────────────

export function computeComplexity(
  candidate: CandidateTask,
  input: TaskDecompositionInput,
): number {
  let score = 0;

  // 1. Asset scope — more assets = more complex
  score += candidate.target_assets.length;

  // 2. Constraint involvement — how many triggered constraints relate to this candidate's assets
  const triggeredConstraints = input.constraint_summary.active_constraints_triggered ?? [];
  const constraintHits = triggeredConstraints.filter(c =>
    candidate.target_assets.some(asset =>
      asset !== 'PORTFOLIO' && c.toLowerCase().includes(asset.toLowerCase()),
    ),
  ).length;
  score += constraintHits;

  // 3. Related open tasks — overlap with existing work
  const relatedOpenTasks = input.open_tasks.filter(t =>
    t.target_assets.some(a => candidate.target_assets.includes(a)),
  ).length;
  score += relatedOpenTasks;

  // 4. Market regime — elevated volatility adds complexity
  const highVolRegimes: VolatilityRegime[] = ['elevated_vol', 'high_vol', 'crisis'];
  if (input.market_summary.regime && highVolRegimes.includes(input.market_summary.regime)) {
    score += 1;
  }

  // 5. Decomposition needs — still abstract tasks are more complex
  if (candidate.needs_further_decomposition) {
    score += 1;
  }

  // 6. Expansion hints — more hints = more temporal/dependency complexity
  score += (candidate.expansion_hints?.length ?? 0);

  return score;
}

// ── Route Assignment ────────────────────────────────────

function scoreToRoute(score: number): RouteDecision {
  if (score <= COMPLEXITY_ROUTE_A_MAX) return 'A';
  if (score <= COMPLEXITY_ROUTE_B_MAX) return 'B';
  return 'C';
}

// ── Aggregate Metrics ───────────────────────────────────

export interface ScoringMetrics {
  total: number;
  route_a: number;
  route_b: number;
  route_c: number;
  avg_score: number;
  max_score: number;
}

export function computeScoringMetrics(scored: ScoredCandidate[]): ScoringMetrics {
  if (scored.length === 0) {
    return { total: 0, route_a: 0, route_b: 0, route_c: 0, avg_score: 0, max_score: 0 };
  }

  return {
    total: scored.length,
    route_a: scored.filter(s => s.route === 'A').length,
    route_b: scored.filter(s => s.route === 'B').length,
    route_c: scored.filter(s => s.route === 'C').length,
    avg_score: scored.reduce((sum, s) => sum + s.complexity_score, 0) / scored.length,
    max_score: Math.max(...scored.map(s => s.complexity_score)),
  };
}
