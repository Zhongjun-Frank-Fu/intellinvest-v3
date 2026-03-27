/**
 * Intent Re-ranker — Context-Aware Intent Re-ranking (Proposal B).
 *
 * After rule-based intent detection produces candidate(s), this module
 * applies secondary re-ranking using dialog context signals:
 *
 *   1. Focus continuation: +0.15 if candidate matches recent focus entities/intent
 *   2. Flow coherence: +0.10 if currently in COLLECTING and candidate is same flow
 *   3. Conversation momentum: +0.08 if recent turns favor this intent category
 *   4. Entity anchoring: +0.12 if message has tickers and intent is analysis-type
 *   5. Repetition penalty: -0.10 if same intent as immediately previous turn
 *
 * Design: stateless function, all context passed in. Zero AI tokens.
 */

import type { SessionState, FocusEntry } from './types.js';
import { CoreState } from './core-states.js';
import { getFlowByIntent } from './flow-registry.js';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface IntentCandidate {
  intent: string;
  confidence: number;
}

export interface RerankContext {
  /** Current session state */
  state: SessionState;
  /** Whether the message contains explicit tickers */
  has_tickers: boolean;
  /** Number of tickers in the message */
  ticker_count: number;
}

// ─── Re-ranking Weights ──────────────────────────────────────────────────────

const WEIGHT_FOCUS_CONTINUATION = 0.15;
const WEIGHT_FLOW_COHERENCE = 0.10;
const WEIGHT_CONVERSATION_MOMENTUM = 0.08;
const WEIGHT_ENTITY_ANCHORING = 0.12;
const WEIGHT_REPETITION_PENALTY = -0.10;

/** Max confidence after re-ranking (prevents over-boosting) */
const MAX_RERANKED_CONFIDENCE = 0.98;
/** Min confidence floor */
const MIN_RERANKED_CONFIDENCE = 0.05;

// ─── Intent Category Groupings ───────────────────────────────────────────────

const ANALYSIS_INTENTS = new Set([
  'analyze-stock', 'market-analysis', 'analyze-news', 'earnings-analysis',
  'portfolio-review', 'risk-analysis', 'momentum-scan', 'sector-analysis',
  'comparison', 'dividend-analysis', 'etf-analysis', 'allocation-review',
  'macro-overview', 'backtest',
]);

const COMMAND_INTENTS = new Set([
  'generate-strategy', 'strategy-refine', 'goal-setting', 'generate-tasks',
  'generate-report', 'rebalance', 'compliance-check', 'goal-edit',
]);

const QUERY_INTENTS = new Set([
  ...ANALYSIS_INTENTS,
  'today-tasks', 'goal-progress', 'report-list', 'watchlist', 'education',
]);

function getIntentCategory(intent: string): 'analysis' | 'command' | 'query' | 'meta' | 'other' {
  if (ANALYSIS_INTENTS.has(intent)) return 'analysis';
  if (COMMAND_INTENTS.has(intent)) return 'command';
  if (QUERY_INTENTS.has(intent)) return 'query';
  if (['greeting', 'general-help', 'thanks'].includes(intent)) return 'meta';
  return 'other';
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Re-rank a list of intent candidates using dialog context signals.
 *
 * If only one candidate, still applies adjustments (boost or penalty).
 * Returns candidates sorted by adjusted confidence (highest first).
 */
export function rerankIntents(
  candidates: IntentCandidate[],
  ctx: RerankContext,
): IntentCandidate[] {
  if (candidates.length === 0) return [];

  const { state } = ctx;
  const focusStack = state.focus_stack ?? [];
  const completedTrails = state.completed_trails ?? [];

  return candidates
    .map(c => {
      let adjustment = 0;

      // 1. Focus continuation: boost if intent matches recent focus intent/entity type
      adjustment += scoreFocusContinuation(c.intent, focusStack);

      // 2. Flow coherence: boost if we're collecting and this intent is the same flow
      adjustment += scoreFlowCoherence(c.intent, state);

      // 3. Conversation momentum: boost if recent trails share the same category
      adjustment += scoreConversationMomentum(c.intent, completedTrails);

      // 4. Entity anchoring: boost analysis intents when tickers are present
      adjustment += scoreEntityAnchoring(c.intent, ctx.has_tickers, ctx.ticker_count);

      // 5. Repetition penalty: penalize if same as last turn's intent
      adjustment += scoreRepetitionPenalty(c.intent, focusStack);

      const adjusted = Math.max(
        MIN_RERANKED_CONFIDENCE,
        Math.min(MAX_RERANKED_CONFIDENCE, c.confidence + adjustment),
      );

      return { intent: c.intent, confidence: adjusted };
    })
    .sort((a, b) => b.confidence - a.confidence);
}

// ─── Scoring Functions ───────────────────────────────────────────────────────

/**
 * Factor 1: Focus continuation.
 * If the candidate intent matches the most recent focus entry's intent
 * or relates to the same entity type (same tickers/sectors discussed).
 */
function scoreFocusContinuation(intent: string, focusStack: FocusEntry[]): number {
  if (focusStack.length === 0) return 0;

  const recent = focusStack[0]!;

  // Direct intent match — strong continuation signal
  if (recent.intent === intent) return WEIGHT_FOCUS_CONTINUATION;

  // Same category match — moderate continuation signal
  if (recent.intent) {
    const recentCat = getIntentCategory(recent.intent);
    const candidateCat = getIntentCategory(intent);
    if (recentCat === candidateCat && recentCat !== 'other') {
      return WEIGHT_FOCUS_CONTINUATION * 0.6;
    }
  }

  // Entity type relevance — if recent focus has tickers and intent is analysis
  if (recent.tickers.length > 0 && ANALYSIS_INTENTS.has(intent)) {
    return WEIGHT_FOCUS_CONTINUATION * 0.4;
  }

  return 0;
}

/**
 * Factor 2: Flow coherence.
 * If currently in COLLECTING state and the candidate intent belongs to the
 * same active flow → boost (user is likely providing more info for the same flow).
 */
function scoreFlowCoherence(intent: string, state: SessionState): number {
  if (state.core_state !== CoreState.COLLECTING || !state.active_flow) return 0;

  const flow = getFlowByIntent(intent);
  if (flow && flow.id === state.active_flow) {
    return WEIGHT_FLOW_COHERENCE;
  }

  return 0;
}

/**
 * Factor 3: Conversation momentum.
 * If the last 2-3 completed trails share the same intent category as the
 * candidate → boost (user is in a "mode" — e.g., analysis mode).
 */
function scoreConversationMomentum(
  intent: string,
  completedTrails: Array<{ intent: string; intent_category: string }>,
): number {
  if (completedTrails.length < 2) return 0;

  const candidateCategory = getIntentCategory(intent);
  if (candidateCategory === 'other' || candidateCategory === 'meta') return 0;

  // Check last 3 trails
  const recent = completedTrails.slice(0, 3);
  const matchCount = recent.filter(t => {
    const trailCat = t.intent_category || getIntentCategory(t.intent);
    return trailCat === candidateCategory;
  }).length;

  // Need at least 2 out of 3 to indicate momentum
  if (matchCount >= 2) {
    return WEIGHT_CONVERSATION_MOMENTUM;
  }

  return 0;
}

/**
 * Factor 4: Entity anchoring.
 * If the message contains tickers → bias toward analysis-type intents.
 * More tickers = stronger bias (comparison likely).
 */
function scoreEntityAnchoring(intent: string, hasTickers: boolean, tickerCount: number): number {
  if (!hasTickers) return 0;

  if (ANALYSIS_INTENTS.has(intent)) {
    // Multiple tickers strongly favor comparison
    if (intent === 'comparison' && tickerCount >= 2) {
      return WEIGHT_ENTITY_ANCHORING * 1.2;
    }
    return WEIGHT_ENTITY_ANCHORING;
  }

  return 0;
}

/**
 * Factor 5: Repetition penalty.
 * If the candidate intent is exactly the same as the immediately previous
 * turn's intent → slight penalty to encourage exploration.
 * (Only applies to consecutive repetition, not re-visits.)
 */
function scoreRepetitionPenalty(intent: string, focusStack: FocusEntry[]): number {
  if (focusStack.length === 0) return 0;

  const lastIntent = focusStack[0]!.intent;
  if (lastIntent === intent) {
    return WEIGHT_REPETITION_PENALTY;
  }

  return 0;
}
