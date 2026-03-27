/**
 * Card Field Collector — Extracts structured card field data from user text.
 *
 * Sits between the Card Type Inference Engine (CTIE) and downstream consumers:
 *   - AI prompt injection (structured field hints → more accurate AI card output)
 *   - Form pre-fill (strategy_setup_form, goal_setup_form, etc.)
 *   - Fallback card builder (enriched skeleton when AI fails)
 *
 * Algorithm:
 *   1. Look up card_type in CARD_FIELD_EXTRACTORS registry
 *   2. Run each field extractor against EnrichedContext + slots + raw message
 *   3. Validate against CardExpectation required/optional fields
 *   4. Return CollectedCardFields with fill_ratio and missing_required list
 *
 * All operations are rule-based (zero AI tokens).
 */

import type { EnrichedContext, EntityAnnotation } from './message-decomposer.js';
import { extractSlots } from './slot-extractor.js';
import { INTENT_CARD_EXPECTATIONS } from './card-expectations.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CollectedField {
  /** Extracted value */
  value: unknown;
  /** Confidence of extraction (0–1) */
  confidence: number;
  /** Source of the extraction */
  source: 'entity_annotation' | 'enriched_context' | 'slot_extractor' | 'inferred';
}

export interface CollectedCardFields {
  /** The card_type these fields are collected for */
  card_type: string;
  /** Extracted field name → value with provenance */
  fields: Record<string, CollectedField>;
  /** Required fields (per card-expectations) that could NOT be filled */
  missing_required: string[];
  /** Optional fields that WERE filled */
  filled_optional: string[];
  /** fill_ratio = filled_required / total_required (1.0 when all filled) */
  fill_ratio: number;
}

// ─── Field Extractor Function Type ───────────────────────────────────────────

type FieldExtractor = (
  ec: EnrichedContext,
  slots: Record<string, { value: unknown; confidence: number }>,
  rawMessage: string,
) => CollectedField | null;

// ─── Shared Extractors ──────────────────────────────────────────────────────

/** Get the primary ticker (role=subject, or first ticker) */
function primaryTicker(ec: EnrichedContext): CollectedField | null {
  // Prefer annotated subject
  const subject = ec.entity_annotations.find(
    a => a.entity_type === 'ticker' && a.role === 'subject',
  );
  if (subject) {
    return { value: subject.value, confidence: subject.confidence, source: 'entity_annotation' };
  }
  // Fallback: first ticker
  if (ec.tickers.length > 0) {
    const t = ec.tickers[0]!;
    return { value: t.ticker, confidence: t.confidence, source: 'enriched_context' };
  }
  return null;
}

/** Get all tickers as string array */
function allTickers(ec: EnrichedContext): CollectedField | null {
  if (ec.tickers.length === 0) return null;
  return {
    value: ec.tickers.map(t => t.ticker),
    confidence: Math.min(...ec.tickers.map(t => t.confidence)),
    source: 'enriched_context',
  };
}

/** Get primary sector code */
function primarySector(ec: EnrichedContext): CollectedField | null {
  if (ec.sectors.length === 0) return null;
  const s = ec.sectors[0]!;
  return { value: s.code, confidence: s.confidence, source: 'enriched_context' };
}

/** Get all sector codes */
function allSectors(ec: EnrichedContext): CollectedField | null {
  if (ec.sectors.length === 0) return null;
  return {
    value: ec.sectors.map(s => s.code),
    confidence: Math.min(...ec.sectors.map(s => s.confidence)),
    source: 'enriched_context',
  };
}

/** Map time_horizon to chart period */
function timeHorizonToPeriod(ec: EnrichedContext): CollectedField | null {
  if (!ec.time_horizon) return null;
  const map: Record<string, string> = { short: '1M', medium: '6M', long: '1Y' };
  const period = map[ec.time_horizon];
  if (!period) return null;
  return { value: period, confidence: 0.7, source: 'inferred' };
}

/** Infer analysis focus from dialog sub-type */
function analysisTypeFromDialog(ec: EnrichedContext): CollectedField | null {
  if (!ec.dialog_sub_type) return null;
  const map: Record<string, string> = {
    fact_lookup: 'fundamental',
    opinion_seeking: 'assessment',
    how_to: 'guide',
    what_if: 'scenario',
    rank_request: 'comparative',
    tradeoff_analysis: 'comparative',
    sentiment_expression: 'sentiment',
  };
  const type = map[ec.dialog_sub_type];
  if (!type) return null;
  return { value: type, confidence: 0.65, source: 'inferred' };
}

// ─── Card-Specific Extractor Registries ──────────────────────────────────────

const CARD_FIELD_EXTRACTORS: Record<string, Record<string, FieldExtractor>> = {
  // ── Display Cards ─────────────────────────────────────────────

  stock_analysis: {
    symbol: (ec) => primaryTicker(ec),
    analysis_type: (ec) => analysisTypeFromDialog(ec),
    indicators: (ec) => {
      const techs = ec.style_hints.filter(s =>
        ['technical', 'momentum', 'trend'].includes(s.code),
      );
      if (techs.length === 0) return null;
      return { value: techs.map(s => s.code), confidence: 0.7, source: 'enriched_context' };
    },
  },

  comparison_table: {
    symbols: (ec) => allTickers(ec),
    metrics: (ec) => {
      if (!ec.dialog_sub_type) return null;
      if (ec.dialog_sub_type === 'rank_request') {
        return { value: ['performance', 'valuation'], confidence: 0.6, source: 'inferred' };
      }
      if (ec.dialog_sub_type === 'tradeoff_analysis') {
        return { value: ['fundamentals', 'risk', 'growth'], confidence: 0.6, source: 'inferred' };
      }
      return null;
    },
  },

  market_analysis: {
    key_movers: (ec) => allTickers(ec),
    sector_performance: (ec) => allSectors(ec),
  },

  risk_analysis: {
    symbols: (ec) => allTickers(ec),
  },

  sector_analysis: {
    sector: (ec) => primarySector(ec),
    etf: (ec) => {
      if (ec.sectors.length === 0 || !ec.sectors[0]!.etf) return null;
      return { value: ec.sectors[0]!.etf, confidence: 0.8, source: 'enriched_context' };
    },
    top_stocks: (ec) => {
      if (ec.sectors.length === 0) return null;
      const tops = ec.sectors[0]!.top_tickers;
      if (!tops || tops.length === 0) return null;
      return { value: tops, confidence: 0.7, source: 'enriched_context' };
    },
  },

  earnings_analysis: {
    symbol: (ec) => primaryTicker(ec),
  },

  momentum_scan: {
    sector_momentum: (ec) => allSectors(ec),
  },

  news_impact: {
    tickers: (ec) => allTickers(ec),
    affected_sectors: (ec) => allSectors(ec),
  },

  portfolio_review: {
    // Portfolio review fields require live data — can't extract from text
    // but we can hint which tickers user is interested in
    tickers_of_interest: (ec) => allTickers(ec),
  },

  rebalance_analysis: {
    // Rebalance needs live portfolio — minimal text extraction
  },

  compliance_check: {
    // Compliance needs live portfolio — minimal text extraction
  },

  // ── Chart Cards ───────────────────────────────────────────────

  chart_candlestick: {
    symbol: (ec) => primaryTicker(ec),
    period: (ec) => timeHorizonToPeriod(ec),
  },
  chart_ohlc: {
    symbol: (ec) => primaryTicker(ec),
    period: (ec) => timeHorizonToPeriod(ec),
  },
  chart_renko: {
    symbol: (ec) => primaryTicker(ec),
  },
  chart_heikin_ashi: {
    symbol: (ec) => primaryTicker(ec),
    period: (ec) => timeHorizonToPeriod(ec),
  },
  chart_footprint: {
    symbol: (ec) => primaryTicker(ec),
  },
  chart_kagi: {
    symbol: (ec) => primaryTicker(ec),
  },

  // ── Form Cards ────────────────────────────────────────────────

  strategy_setup_form: {
    risk_tolerance: (ec) => {
      if (!ec.risk_preference) return null;
      return { value: ec.risk_preference, confidence: 0.9, source: 'enriched_context' };
    },
    investment_horizon: (ec) => {
      if (!ec.time_horizon) return null;
      return { value: ec.time_horizon, confidence: 0.9, source: 'enriched_context' };
    },
    target_amount: (_ec, slots) => {
      const amt = slots['amount'];
      if (!amt) return null;
      return { value: String(amt.value), confidence: amt.confidence, source: 'slot_extractor' };
    },
    tickers: (ec) => allTickers(ec),
    sectors: (ec) => allSectors(ec),
    goal_title: (_ec, slots) => {
      const title = slots['goal_title'];
      if (!title) return null;
      return { value: title.value, confidence: title.confidence, source: 'slot_extractor' };
    },
    style_hints: (ec) => {
      if (ec.style_hints.length === 0) return null;
      return {
        value: ec.style_hints.map(s => s.code),
        confidence: Math.min(...ec.style_hints.map(s => s.confidence)),
        source: 'enriched_context',
      };
    },
  },

  goal_setup_form: {
    goal_title: (_ec, slots) => {
      const title = slots['goal_title'];
      if (!title) return null;
      return { value: title.value, confidence: title.confidence, source: 'slot_extractor' };
    },
    target_amount: (_ec, slots) => {
      const amt = slots['amount'];
      if (!amt) return null;
      return { value: String(amt.value), confidence: amt.confidence, source: 'slot_extractor' };
    },
    target_date: (_ec, slots) => {
      const date = slots['target_date'];
      if (!date) return null;
      return { value: date.value, confidence: date.confidence, source: 'slot_extractor' };
    },
    risk_tolerance: (ec) => {
      if (!ec.risk_preference) return null;
      return { value: ec.risk_preference, confidence: 0.9, source: 'enriched_context' };
    },
  },

  task_create_form: {
    tickers: (ec) => allTickers(ec),
    sectors: (ec) => allSectors(ec),
  },

  task_plan: {
    tickers: (ec) => allTickers(ec),
    sectors: (ec) => allSectors(ec),
  },
};

// ─── Core Collection Function ────────────────────────────────────────────────

/**
 * Collect structured card field values from semantic signals.
 *
 * @param cardType  - Inferred card type (from CTIE)
 * @param ec        - Full EnrichedContext from message decomposer
 * @param rawMessage - Original user message (for slot extraction)
 * @returns CollectedCardFields with provenance and fill metrics
 */
export function collectCardFields(
  cardType: string,
  ec: EnrichedContext,
  rawMessage: string,
): CollectedCardFields {
  // Step 1: Run slot extraction for structured values (amount, date, goal_title, etc.)
  const { slots } = extractSlots(rawMessage);
  const slotValues: Record<string, { value: unknown; confidence: number }> = {};
  for (const [key, slot] of Object.entries(slots)) {
    slotValues[key] = { value: slot.value, confidence: slot.confidence };
  }

  // Step 2: Look up card-specific extractors
  const extractors = CARD_FIELD_EXTRACTORS[cardType];
  const fields: Record<string, CollectedField> = {};

  if (extractors) {
    for (const [fieldName, extractor] of Object.entries(extractors)) {
      const result = extractor(ec, slotValues, rawMessage);
      if (result && result.value !== null && result.value !== undefined) {
        fields[fieldName] = result;
      }
    }
  }

  // Step 3: Generic fallback — map common signals to common field names
  // if the card-specific extractors didn't handle them
  if (!fields['symbol'] && !fields['symbols']) {
    const ticker = primaryTicker(ec);
    if (ticker) {
      // Use 'symbol' for single-ticker cards, 'symbols' for multi-ticker
      if (ec.tickers.length === 1) {
        fields['symbol'] = ticker;
      } else if (ec.tickers.length > 1) {
        fields['symbols'] = allTickers(ec)!;
      }
    }
  }

  // Step 4: Validate against CardExpectation
  const cardExpectation = findExpectationByCardType(cardType);

  const requiredFields = cardExpectation?.required_fields ?? [];
  const optionalFields = cardExpectation?.optional_fields ?? [];

  const missingRequired: string[] = [];
  for (const field of requiredFields) {
    if (!fields[field]) {
      missingRequired.push(field);
    }
  }

  const filledOptional: string[] = [];
  for (const field of optionalFields) {
    if (fields[field]) {
      filledOptional.push(field);
    }
  }

  const totalRequired = requiredFields.length;
  const filledRequired = totalRequired - missingRequired.length;
  const fillRatio = totalRequired === 0 ? 1.0 : filledRequired / totalRequired;

  return {
    card_type: cardType,
    fields,
    missing_required: missingRequired,
    filled_optional: filledOptional,
    fill_ratio: fillRatio,
  };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Find a CardExpectation entry by card_type (reverse lookup from intent map).
 * Returns the first match where primary === cardType.
 */
function findExpectationByCardType(cardType: string): { required_fields: string[]; optional_fields?: string[] } | null {
  for (const exp of Object.values(INTENT_CARD_EXPECTATIONS)) {
    if (exp.primary === cardType) {
      return { required_fields: exp.required_fields, optional_fields: exp.optional_fields };
    }
  }
  return null;
}

// ─── AI Prompt Formatting ───────────────────────────────────────────────────

/**
 * Format collected fields as a structured AI prompt hint.
 *
 * Returns a string like:
 *   "[PRE-COLLECTED FIELDS] symbol: "AAPL", analysis_type: "fundamental""
 *
 * Only includes fields with confidence ≥ threshold.
 *
 * @param collected - CollectedCardFields from collectCardFields
 * @param confidenceThreshold - Minimum confidence to include (default 0.65)
 * @returns Formatted string or null if no fields qualify
 */
export function formatFieldHints(
  collected: CollectedCardFields,
  confidenceThreshold = 0.65,
): string | null {
  const qualifiedFields = Object.entries(collected.fields)
    .filter(([_, f]) => f.confidence >= confidenceThreshold);

  if (qualifiedFields.length === 0) return null;

  const fieldStr = qualifiedFields
    .map(([name, f]) => `${name}: ${JSON.stringify(f.value)}`)
    .join(', ');

  const strength = collected.fill_ratio >= 0.8
    ? 'MUST'
    : collected.fill_ratio >= 0.5
    ? 'SHOULD'
    : 'may';

  return (
    `[PRE-COLLECTED CARD FIELDS] Based on semantic extraction, ` +
    `your card_data.data ${strength} include these fields: { ${fieldStr} }. ` +
    `Do not omit or contradict these values unless you have more accurate live data.` +
    (collected.missing_required.length > 0
      ? ` Missing required fields you must provide: [${collected.missing_required.join(', ')}].`
      : '')
  );
}

/**
 * Convert collected fields to a flat Record for form pre-fill.
 * Only includes fields above the confidence threshold.
 */
export function toFormPrefill(
  collected: CollectedCardFields,
  confidenceThreshold = 0.7,
): Record<string, unknown> {
  const prefill: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(collected.fields)) {
    if (field.confidence >= confidenceThreshold) {
      prefill[name] = field.value;
    }
  }
  return prefill;
}
