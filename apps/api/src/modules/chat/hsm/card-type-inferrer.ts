/**
 * Card Type Inference Engine (CTIE) — Multi-Signal Card Type Prediction.
 *
 * Replaces the naive intent → card_type 1:1 lookup with a weighted
 * multi-signal scoring system that uses ALL semantic extraction signals:
 *
 *   Score(card_type) = W_intent × S_intent
 *                    + W_entity × S_entity
 *                    + W_dialog × S_dialog
 *                    + W_complexity × S_complexity
 *
 * Priority rules (R1–R11) handle deterministic overrides first;
 * the weighted scorer handles ambiguous / fallback cases.
 *
 * All operations are rule-based (zero AI tokens).
 */

import { INFERENCE_CONFIDENCE_HIGH, INFERENCE_CONFIDENCE_LOW } from '@intellinvest/config';
import type { EnrichedContext, EntityAnnotation, DialogSubType, ComplexityAssessment } from './message-decomposer.js';
import { INTENT_CARD_EXPECTATIONS, type CardExpectation } from './card-expectations.js';
import type { CardPlan, SingleCardPlan, CompositeCardPlan } from '../pipeline/card-plan.js';
import { CompositeInferrer, type CompositeInferContext } from '../pipeline/composite-inferrer.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CardInference {
  /** Inferred card type (null = text-only response) */
  card_type: string | null;
  /** Confidence score 0–1 */
  confidence: number;
  /** Alternative card types that are also acceptable */
  alternatives: string[];
  /** Human-readable reasoning chain (for logging / debugging) */
  reasoning: string;
  /** Whether this intent can legitimately produce no card */
  allow_no_card: boolean;
  /** Whether the inference overrode the raw intent-based prediction */
  override_intent_hint: boolean;
}

// ─── Signal Weights ──────────────────────────────────────────────────────────

const W_INTENT     = 0.35;
const W_ENTITY     = 0.30;
const W_DIALOG     = 0.20;
const W_COMPLEXITY = 0.15;

// ─── Dialog Sub-Type → Card Affinity ─────────────────────────────────────────

/**
 * Maps dialog sub-types to their natural card affinity.
 * Each entry: [preferred_card_type, affinity_score].
 * null means the sub-type doesn't favor any specific card.
 */
const DIALOG_CARD_AFFINITY: Partial<Record<NonNullable<DialogSubType>, [string | null, number]>> = {
  analyze_request:      ['stock_analysis',    0.8],
  execute_action:       [null, 0],               // Handled by command flows
  generate_request:     [null, 0],               // Handled by command flows
  sequential_request:   [null, 0],               // Complex — no single card
  fact_lookup:          ['stock_analysis',    0.7],
  opinion_seeking:      ['stock_analysis',    0.6],
  how_to:               [null, 0],               // Education — text-only
  interest_signal:      ['sector_analysis',   0.5],
  what_if:              ['risk_analysis',     0.6],
  rank_request:         ['comparison_table',  0.9],
  tradeoff_analysis:    ['comparison_table',  0.9],
  observation:          [null, 0],               // Statement — text-only
  sentiment_expression: ['risk_analysis',     0.6],
  context_update:       [null, 0],               // Statement — text-only
};

// ─── Entity Signal Scoring ───────────────────────────────────────────────────

interface EntitySignal {
  /** Suggested card type based on entity composition */
  suggested_card: string | null;
  /** Score 0–1 */
  score: number;
  /** Brief reason */
  reason: string;
}

/**
 * Compute entity-based card type signal.
 *
 * Uses ticker count, entity roles/relations, implicit entities, and sectors
 * to suggest the most appropriate card type.
 */
function computeEntitySignal(ec: EnrichedContext): EntitySignal {
  const tickerAnnotations = ec.entity_annotations.filter(a => a.entity_type === 'ticker');
  const sectorAnnotations = ec.entity_annotations.filter(a => a.entity_type === 'sector');
  const indexAnnotations  = ec.entity_annotations.filter(a => a.entity_type === 'index');
  const hasCompareRelation = ec.entity_annotations.some(a => a.relation?.type === 'compare_with');
  const hasBenchmarkRelation = ec.entity_annotations.some(a => a.relation?.type === 'benchmark_against');
  const hasImplicit = ec.entity_annotations.some(a => a.source.startsWith('implicit:'));

  // Multi-ticker with comparison relation → comparison_table
  if (tickerAnnotations.length >= 2 && hasCompareRelation) {
    return { suggested_card: 'comparison_table', score: 0.95, reason: `${tickerAnnotations.length} tickers with compare_with relation` };
  }

  // Multi-ticker with benchmark → stock_analysis (primary) with benchmark context
  if (tickerAnnotations.length >= 2 && hasBenchmarkRelation) {
    return { suggested_card: 'stock_analysis', score: 0.8, reason: `${tickerAnnotations.length} tickers with benchmark relation` };
  }

  // Multi-ticker (no explicit relation) — moderate comparison signal
  if (tickerAnnotations.length >= 2) {
    return { suggested_card: 'comparison_table', score: 0.6, reason: `${tickerAnnotations.length} tickers without explicit relation marker` };
  }

  // Single ticker → stock analysis
  if (tickerAnnotations.length === 1) {
    return { suggested_card: 'stock_analysis', score: 0.8, reason: 'single ticker entity' };
  }

  // Only implicit index entities (大盘, 纳指, etc.) → market analysis
  if (indexAnnotations.length > 0 && tickerAnnotations.length === 0) {
    return { suggested_card: 'market_analysis', score: 0.75, reason: `implicit index entities: ${indexAnnotations.map(a => a.value).join(', ')}` };
  }

  // Only sectors, no tickers → sector analysis
  if (sectorAnnotations.length > 0 && tickerAnnotations.length === 0 && indexAnnotations.length === 0) {
    return { suggested_card: 'sector_analysis', score: 0.7, reason: `sector entities: ${sectorAnnotations.map(a => a.value).join(', ')}` };
  }

  // Implicit asset class (黄金, 原油) → stock analysis for the ETF proxy
  const assetAnnotations = ec.entity_annotations.filter(a => a.entity_type === 'asset_class');
  if (assetAnnotations.length > 0 && tickerAnnotations.length === 0) {
    return { suggested_card: 'stock_analysis', score: 0.65, reason: `asset class entities: ${assetAnnotations.map(a => a.value).join(', ')}` };
  }

  // No entities at all
  return { suggested_card: null, score: 0, reason: 'no entities detected' };
}

// ─── Dialog Signal Scoring ───────────────────────────────────────────────────

interface DialogSignal {
  suggested_card: string | null;
  score: number;
  reason: string;
}

function computeDialogSignal(ec: EnrichedContext): DialogSignal {
  const subType = ec.dialog_sub_type;
  if (!subType) {
    return { suggested_card: null, score: 0, reason: 'no dialog sub-type' };
  }

  const affinity = DIALOG_CARD_AFFINITY[subType];
  if (!affinity || !affinity[0]) {
    return { suggested_card: null, score: 0.1, reason: `sub-type "${subType}" has no card affinity` };
  }

  return {
    suggested_card: affinity[0],
    score: affinity[1],
    reason: `dialog sub-type "${subType}" → ${affinity[0]}`,
  };
}

// ─── Complexity Signal Scoring ───────────────────────────────────────────────

interface ComplexitySignal {
  /** Whether the card should be a composite/detailed type */
  prefer_composite: boolean;
  /** Score modifier: 0 = simple, positive = complex */
  score: number;
  reason: string;
}

function computeComplexitySignal(ec: EnrichedContext): ComplexitySignal {
  const c = ec.complexity;
  if (!c || c.complexity_level === 'simple') {
    return { prefer_composite: false, score: 0, reason: 'simple query' };
  }

  if (c.complexity_level === 'multi_step') {
    return { prefer_composite: true, score: 0.9, reason: `multi-step (score: ${c.complexity_score}, factors: ${c.factors.join(', ')})` };
  }

  if (c.complexity_level === 'complex') {
    return { prefer_composite: true, score: 0.7, reason: `complex (score: ${c.complexity_score}, factors: ${c.factors.join(', ')})` };
  }

  // moderate
  return { prefer_composite: false, score: 0.4, reason: `moderate (score: ${c.complexity_score})` };
}

// ─── Priority Rules (Deterministic Overrides) ────────────────────────────────

/**
 * Priority rules that deterministically override the weighted scorer.
 * Evaluated top-down; first match wins.
 *
 * Returns null if no rule matches (fall through to weighted scorer).
 */
function applyPriorityRules(
  intent: string | null,
  intentConfidence: number,
  ec: EnrichedContext,
): CardInference | null {
  const tickerAnnotations = ec.entity_annotations.filter(a => a.entity_type === 'ticker');
  const hasCompareRelation = ec.entity_annotations.some(a => a.relation?.type === 'compare_with');
  const subType = ec.dialog_sub_type;

  // ─── R8: Chart intents → direct pass-through (HIGHEST priority) ──
  if (intent?.startsWith('chart-')) {
    const expectation = INTENT_CARD_EXPECTATIONS[intent];
    return {
      card_type: expectation?.primary ?? `chart_${intent.replace('chart-', '').replace(/-/g, '_')}`,
      confidence: 0.95,
      alternatives: [],
      reasoning: `R8: chart intent "${intent}" → direct pass-through`,
      allow_no_card: false,
      override_intent_hint: false,
    };
  }

  // ─── R11: Command flows + specific-card intents → direct pass-through ──
  const COMMAND_INTENTS = [
    'generate-strategy', 'strategy-refine', 'goal-setting', 'goal-edit',
    'goal-progress', 'generate-tasks', 'today-tasks', 'generate-report',
    'report-list', 'rebalance', 'compliance-check',
    // Step 1+2: Split intents need pass-through to avoid weighted-scorer override
    'dividend-analysis', 'etf-analysis', 'allocation-review', 'macro-overview', 'watchlist',
    // Group B intents — direct pass-through to dedicated card_types
    'goal-list', 'goal-advice', 'tactic-list', 'tactic-detail',
    'task-summary', 'report-comparison',
  ];
  if (intent && COMMAND_INTENTS.includes(intent)) {
    const expectation = INTENT_CARD_EXPECTATIONS[intent];
    if (expectation) {
      return {
        card_type: expectation.primary || null,
        confidence: 0.9,
        alternatives: expectation.alternatives ?? [],
        reasoning: `R11: command intent "${intent}" → direct pass-through to "${expectation.primary}"`,
        allow_no_card: expectation.allow_no_card,
        override_intent_hint: false,
      };
    }
  }

  // ─── R9: Pure text-only scenarios ──
  const TEXT_ONLY_INTENTS = ['greeting', 'general-help', 'thanks'];
  if (intent && TEXT_ONLY_INTENTS.includes(intent)) {
    return {
      card_type: null,
      confidence: 0.95,
      alternatives: [],
      reasoning: `R9: meta intent "${intent}" → text-only`,
      allow_no_card: true,
      override_intent_hint: false,
    };
  }

  // context_update with no question → text-only
  if (subType === 'context_update' && ec.dialog_act === 'statement') {
    return {
      card_type: null,
      confidence: 0.75,
      alternatives: ['stock_analysis'],
      reasoning: 'R9: context_update statement → text-only (user sharing info, not requesting analysis)',
      allow_no_card: true,
      override_intent_hint: true,
    };
  }

  // observation with no question mark → text-only (but low confidence — might need card)
  if (subType === 'observation' && ec.dialog_act === 'statement' && tickerAnnotations.length === 0) {
    return {
      card_type: null,
      confidence: 0.6,
      alternatives: ['market_analysis'],
      reasoning: 'R9: observation statement without entities → text-only',
      allow_no_card: true,
      override_intent_hint: true,
    };
  }

  // ─── R1: Multi-entity comparison (HIGH priority) ──
  if (
    tickerAnnotations.length >= 2 &&
    (hasCompareRelation || subType === 'rank_request' || subType === 'tradeoff_analysis' ||
     ec.dialog_act === 'comparison' || intent === 'comparison')
  ) {
    return {
      card_type: 'comparison_table',
      confidence: 0.92,
      alternatives: ['stock_analysis'],
      reasoning: `R1: ${tickerAnnotations.length} tickers + ${hasCompareRelation ? 'compare_with relation' : `dialog "${subType}"`} → comparison_table`,
      allow_no_card: false,
      override_intent_hint: intent !== 'comparison', // Override if intent didn't detect comparison
    };
  }

  // ─── R10: Rank request with sectors → momentum_scan ──
  if (subType === 'rank_request' && ec.sectors.length > 0 && tickerAnnotations.length === 0) {
    return {
      card_type: 'momentum_scan',
      confidence: 0.8,
      alternatives: ['sector_analysis'],
      reasoning: `R10: rank_request + ${ec.sectors.length} sectors → momentum_scan`,
      allow_no_card: false,
      override_intent_hint: true,
    };
  }

  // ─── R7: Fear/sentiment → risk_analysis ──
  if (subType === 'sentiment_expression' && ec.dialog_act === 'statement') {
    // Check if fear/worry related (look for risk_preference or known fear patterns)
    const isFearful = ec.risk_preference === 'conservative' ||
      ec.entity_annotations.some(a => a.entity_type === 'index'); // worried about "大盘" etc
    if (isFearful || intent === 'fear-concern') {
      return {
        card_type: 'risk_analysis',
        confidence: 0.75,
        alternatives: ['market_analysis'],
        reasoning: 'R7: sentiment_expression with fear/concern indicators → risk_analysis',
        allow_no_card: true,
        override_intent_hint: false,
      };
    }
  }

  // ─── R6: Implicit index only → market_analysis ──
  const indexAnnotations = ec.entity_annotations.filter(a => a.entity_type === 'index');
  if (indexAnnotations.length > 0 && tickerAnnotations.length === 0) {
    return {
      card_type: 'market_analysis',
      confidence: 0.8,
      alternatives: ['stock_analysis'],
      reasoning: `R6: implicit index entities (${indexAnnotations.map(a => a.value).join(', ')}) → market_analysis`,
      allow_no_card: false,
      override_intent_hint: intent !== 'market-analysis',
    };
  }

  // No priority rule matched
  return null;
}

// ─── Weighted Scorer (Fallback) ──────────────────────────────────────────────

/**
 * Collect all card type candidates and score them using weighted signals.
 * Returns the highest-scoring candidate.
 */
function weightedScore(
  intent: string | null,
  intentConfidence: number,
  ec: EnrichedContext,
): CardInference {
  // Compute individual signals
  const entitySig = computeEntitySignal(ec);
  const dialogSig = computeDialogSignal(ec);
  const complexSig = computeComplexitySignal(ec);

  // Build candidate set (deduplicated)
  const candidateMap = new Map<string, { score: number; reasons: string[] }>();

  const addCandidate = (cardType: string | null, weight: number, signalScore: number, reason: string) => {
    if (!cardType) return;
    const existing = candidateMap.get(cardType);
    const contribution = weight * signalScore;
    if (existing) {
      existing.score += contribution;
      existing.reasons.push(reason);
    } else {
      candidateMap.set(cardType, { score: contribution, reasons: [reason] });
    }
  };

  // Intent signal
  const expectation = intent ? INTENT_CARD_EXPECTATIONS[intent] : null;
  if (expectation?.primary) {
    addCandidate(expectation.primary, W_INTENT, intentConfidence, `intent "${intent}" → ${expectation.primary}`);
    // Also add alternatives at lower weight
    for (const alt of expectation.alternatives ?? []) {
      addCandidate(alt, W_INTENT * 0.5, intentConfidence * 0.7, `intent alt: ${alt}`);
    }
  }

  // Entity signal
  addCandidate(entitySig.suggested_card, W_ENTITY, entitySig.score, entitySig.reason);

  // Dialog signal
  addCandidate(dialogSig.suggested_card, W_DIALOG, dialogSig.score, dialogSig.reason);

  // Complexity boost: if complex, boost composite-category cards
  if (complexSig.prefer_composite) {
    // Boost comparison_table and market_analysis (composite types)
    const compositeTypes = ['comparison_table', 'market_analysis', 'portfolio_review', 'strategy_report'];
    for (const ct of compositeTypes) {
      if (candidateMap.has(ct)) {
        const existing = candidateMap.get(ct)!;
        existing.score += W_COMPLEXITY * complexSig.score * 0.5;
        existing.reasons.push(complexSig.reason);
      }
    }
  }

  // Pick the winner
  if (candidateMap.size === 0) {
    return {
      card_type: expectation?.primary || null,
      confidence: intent ? intentConfidence * 0.5 : 0.3,
      alternatives: [],
      reasoning: 'no candidates from any signal — falling back to raw intent',
      allow_no_card: expectation?.allow_no_card ?? true,
      override_intent_hint: false,
    };
  }

  const sorted = [...candidateMap.entries()].sort((a, b) => b[1].score - a[1].score);
  const [winnerType, winnerData] = sorted[0]!;
  const alternatives = sorted.slice(1, 3).map(([type]) => type);

  // Normalize confidence to 0–1 range
  const maxPossibleScore = W_INTENT + W_ENTITY + W_DIALOG + W_COMPLEXITY;
  const normalizedConfidence = Math.min(winnerData.score / maxPossibleScore, 1);

  const intentPrimary = expectation?.primary;
  const isOverride = !!intentPrimary && intentPrimary !== winnerType;

  return {
    card_type: winnerType,
    confidence: Math.round(normalizedConfidence * 100) / 100,
    alternatives,
    reasoning: `weighted: ${winnerData.reasons.join(' + ')} (score: ${winnerData.score.toFixed(3)})`,
    allow_no_card: expectation?.allow_no_card ?? false,
    override_intent_hint: isOverride,
  };
}

// ─── Main Entry Point ────────────────────────────────────────────────────────

/**
 * Infer the most appropriate card type using all available semantic signals.
 *
 * Pipeline:
 *   1. Apply priority rules (deterministic overrides) — first match wins
 *   2. If no rule matches, run weighted multi-signal scorer
 *
 * @param intent - Detected intent (may be null)
 * @param intentConfidence - Intent detection confidence (0–1)
 * @param ec - Enriched context from message decomposer
 * @returns CardInference with card_type, confidence, and reasoning
 */
export function inferCardType(
  intent: string | null,
  intentConfidence: number,
  ec: EnrichedContext,
): CardInference {
  // Phase 1: Priority rules (deterministic)
  const ruleResult = applyPriorityRules(intent, intentConfidence, ec);
  if (ruleResult) {
    return ruleResult;
  }

  // Phase 2: Weighted multi-signal scoring
  return weightedScore(intent, intentConfidence, ec);
}

// ─── Helper: Format inference for AI prompt ──────────────────────────────────

/**
 * Format a CardInference into an AI prompt hint string.
 *
 * Replaces the simple `getExpectedCardTypeHint()` with a richer hint
 * that includes alternatives and reasoning context.
 */
export function formatCardHint(inference: CardInference): string | null {
  if (!inference.card_type) return null;

  let hint = inference.card_type;

  if (inference.alternatives.length > 0) {
    hint += ` (alternatives: ${inference.alternatives.join(', ')})`;
  }

  // Add confidence qualifier for the AI
  if (inference.confidence >= INFERENCE_CONFIDENCE_HIGH) {
    hint += ' [HIGH CONFIDENCE]';
  } else if (inference.confidence < INFERENCE_CONFIDENCE_LOW) {
    hint += ' [LOW CONFIDENCE — use your judgment]';
  }

  return hint;
}

// ─── CTIE v2: CardPlan Inference (CP-14) ────────────────────────────────────

/** Shared CompositeInferrer instance */
const compositeInferrer = new CompositeInferrer();

/** Map intent → ResolverType for single-card plans */
const INTENT_RESOLVER_MAP: Record<string, import('@intellinvest/config').ResolverType> = {
  // UD resolvers — user-owned data
  'list-strategies': 'UD', 'view-strategy': 'UD', 'list-tasks': 'UD',
  'today-tasks': 'UD', 'show-tactics': 'UD', 'goal-progress': 'UD',
  'list-goals': 'UD', 'portfolio-review': 'UD', 'portfolio-overview': 'UD',
  'allocation-review': 'UD', 'generate-tasks': 'UD', 'report-list': 'UD',
  // Group B intents → UD
  'goal-list': 'UD', 'goal-advice': 'UD',
  'tactic-list': 'UD', 'tactic-detail': 'UD',
  'task-summary': 'UD', 'report-comparison': 'UD',
  // LF resolvers — interactive forms
  'generate-strategy': 'LF', 'goal-setting': 'LF', 'goal-edit': 'LF',
  'strategy-refine': 'LF',
  // MK resolvers — market data
  'analyze-stock': 'MK', 'market-analysis': 'MK', 'market-news': 'MK',
  'analyze-news': 'MK', 'earnings-analysis': 'MK', 'momentum-scan': 'MK',
  'sector-analysis': 'MK', 'comparison': 'MK', 'macro-overview': 'MK',
  'dividend-analysis': 'MK', 'generate-report': 'MK', 'watchlist': 'MK',
  'etf-analysis': 'MK',
  // CH resolvers — charts
  'chart-candlestick': 'CH', 'chart-ohlc': 'CH', 'chart-renko': 'CH',
  'chart-heikin-ashi': 'CH', 'chart-footprint': 'CH', 'chart-kagi': 'CH',
  // AN resolvers — analytics
  'backtest': 'AN', 'risk-analysis': 'AN', 'rebalance': 'AN',
  'compliance-check': 'AN',
};

/**
 * CTIE v2 entry point — infer a full CardPlan (single or composite).
 *
 * Pipeline:
 *   1. Build CompositeInferContext from enriched context
 *   2. Try CompositeInferrer → if matched, return CompositeCardPlan
 *   3. Fallback: run existing inferCardType() → wrap as SingleCardPlan
 */
export function inferCardPlan(
  intent: string | null,
  intentConfidence: number,
  ec: EnrichedContext,
): { plan: CardPlan; inference: CardInference } {
  // Always run single-card inference (needed for fallback and metadata)
  const inference = inferCardType(intent, intentConfidence, ec);

  // Build composite context
  const compositeCtx: CompositeInferContext = {
    intent: intent ?? '',
    intent_confidence: intentConfidence,
    tickers: ec.entity_annotations
      .filter(a => a.entity_type === 'ticker')
      .map(a => a.value),
    sectors: ec.sectors.map(s => s.code),
    timeframe: ec.time_horizon ?? undefined,
    indicators: [],  // Indicators extracted at resolver level, not entity annotations
    has_backtest: intent === 'backtest' || ec.entity_annotations.some(a => a.value === 'backtest'),
    has_risk_analysis: intent === 'risk-analysis' || ec.entity_annotations.some(a => a.value === 'risk'),
    has_comparison: intent === 'comparison' || ec.entity_annotations.some(a => a.relation?.type === 'compare_with'),
    complexity_level: ec.complexity?.complexity_level ?? 'simple',
    entity_count: ec.entity_annotations.length,
  };

  // Try composite inference
  const compositePlan = compositeInferrer.infer(compositeCtx);
  if (compositePlan) {
    return { plan: compositePlan, inference };
  }

  // Fallback: single card plan
  const resolver = intent ? (INTENT_RESOLVER_MAP[intent] ?? 'MK') : 'MK';
  const singlePlan: SingleCardPlan = {
    kind: 'single',
    resolver,
    card_type: inference.card_type ?? 'stock_analysis',
    params: {},
    confidence: inference.confidence,
  };

  return { plan: singlePlan, inference };
}
