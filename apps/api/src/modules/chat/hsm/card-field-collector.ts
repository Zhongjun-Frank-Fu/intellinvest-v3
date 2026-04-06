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
  // Fallback: implicit entity (asset_class like 黄金→GLD, or index like 纳指→QQQ)
  const implicitEntity = ec.entity_annotations.find(
    a => (a.entity_type === 'asset_class' || a.entity_type === 'index') && a.role === 'subject',
  );
  if (implicitEntity) {
    return { value: implicitEntity.value, confidence: implicitEntity.confidence, source: 'entity_annotation' };
  }
  return null;
}

/** Get all tickers as string array */
function allTickers(ec: EnrichedContext): CollectedField | null {
  if (ec.tickers.length === 0) return null;
  const confs = ec.tickers.map(t => t.confidence);
  return {
    value: ec.tickers.map(t => t.ticker),
    confidence: confs.length > 0 ? Math.min(...confs) : 0.5,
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
  const confs = ec.sectors.map(s => s.confidence);
  return {
    value: ec.sectors.map(s => s.code),
    confidence: confs.length > 0 ? Math.min(...confs) : 0.5,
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

  market_news: {
    symbol: (ec) => primaryTicker(ec),
  },

  news_analysis: {
    // News analysis is mostly AI-generated; we can hint tickers/sectors from context
    tickers_of_interest: (ec) => allTickers(ec),
    sectors_of_interest: (ec) => allSectors(ec),
  },

  backtest_result: {
    // Backtest is AI-generated; we can extract symbol and period hints from context
    symbol: (ec) => primaryTicker(ec),
    period: (ec) => timeHorizonToPeriod(ec),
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
    target_date: (_ec, slots) => {
      const date = slots['target_date'];
      if (!date) return null;
      return { value: date.value, confidence: date.confidence, source: 'slot_extractor' };
    },
    tickers: (ec) => allTickers(ec),
    sectors: (ec) => allSectors(ec),
    goal_title: (_ec, slots) => {
      const title = slots['goal_title'];
      if (!title) return null;
      return { value: title.value, confidence: title.confidence, source: 'slot_extractor' };
    },
    experience_level: (_ec, _slots, rawMessage) => {
      const expMap: Record<string, string> = {
        '新手': 'beginner', '初学': 'beginner', '入门': 'beginner', 'beginner': 'beginner', 'novice': 'beginner',
        '有经验': 'intermediate', '中级': 'intermediate', 'intermediate': 'intermediate',
        '资深': 'advanced', '高级': 'advanced', '专业': 'advanced', 'advanced': 'advanced', 'expert': 'advanced', 'professional': 'advanced',
      };
      const lower = rawMessage.toLowerCase();
      for (const [keyword, value] of Object.entries(expMap)) {
        if (lower.includes(keyword)) {
          return { value, confidence: 0.75, source: 'inferred' };
        }
      }
      return null;
    },
    preferred_assets: (_ec, _slots, rawMessage) => {
      const assetPatterns = [
        /(?:偏好|喜欢|倾向|preferred?|focus(?:ed)?\s+on|invest\s+in)[：:\s]+(.{3,60}?)(?:[。.\n]|$)/i,
      ];
      for (const p of assetPatterns) {
        const m = rawMessage.match(p);
        if (m?.[1]?.trim()) return { value: m[1].trim(), confidence: 0.7, source: 'inferred' };
      }
      return null;
    },
    style_hints: (ec) => {
      if (ec.style_hints.length === 0) return null;
      const confs = ec.style_hints.map(s => s.confidence);
      return {
        value: ec.style_hints.map(s => s.code),
        confidence: confs.length > 0 ? Math.min(...confs) : 0.5,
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
    priority: (_ec, slots, rawMessage) => {
      // Goal priority (P1-P5): extract from patterns like "高优先", "priority high", "P1"
      const priorityMap: Record<string, string> = {
        '最高': '1', '紧急': '1', 'highest': '1', 'critical': '1', 'p1': '1',
        '高': '2', 'high': '2', 'p2': '2',
        '中': '3', '中等': '3', 'medium': '3', 'normal': '3', 'p3': '3',
        '低': '4', 'low': '4', 'p4': '4',
        '最低': '5', 'lowest': '5', 'p5': '5',
      };
      const lower = rawMessage.toLowerCase();
      for (const [keyword, value] of Object.entries(priorityMap)) {
        if (lower.includes(keyword)) {
          return { value, confidence: 0.75, source: 'inferred' };
        }
      }
      return null;
    },
    description: (_ec, _slots, rawMessage) => {
      // Extract description from patterns like "描述: ...", "description: ..."
      // or from the tail part of the message after goal parameters
      const descPatterns = [
        /(?:描述|说明|备注|description|note|details?)[：:\s]+(.{5,100}?)(?:[。.\n]|$)/i,
      ];
      for (const p of descPatterns) {
        const m = rawMessage.match(p);
        if (m?.[1]?.trim()) return { value: m[1].trim(), confidence: 0.7, source: 'inferred' };
      }
      return null;
    },
  },

  task_create_form: {
    tickers: (ec) => allTickers(ec),
    sectors: (ec) => allSectors(ec),
    task_title: (_ec, slots) => {
      const title = slots['goal_title'];  // reuse goal_title extractor as general title
      if (!title) return null;
      return { value: title.value, confidence: title.confidence, source: 'slot_extractor' };
    },
    target_asset: (ec) => primaryTicker(ec),
    target_quantity: (_ec, _slots, rawMessage) => {
      // "买10股", "buy 10 shares", "购买100股"
      const m = rawMessage.match(/(?:买|购买|buy|sell|卖)\s*(\d+)\s*(?:股|shares?|units?|份)/i)
             ?? rawMessage.match(/(\d+)\s*(?:股|shares?|units?|份)\s*(?:of)?/i);
      if (m?.[1]) return { value: m[1], confidence: 0.75, source: 'inferred' };
      return null;
    },
    deadline: (_ec, slots) => {
      const date = slots['target_date'];
      if (!date) return null;
      return { value: date.value, confidence: date.confidence, source: 'slot_extractor' };
    },
    priority: (_ec, _slots, rawMessage) => {
      const priorityMap: Record<string, string> = {
        '紧急': 'high', 'urgent': 'high', 'critical': 'high', '最高': 'high',
        '高': 'high', 'high': 'high',
        '中': 'medium', '中等': 'medium', 'medium': 'medium', 'normal': 'medium',
        '低': 'low', 'low': 'low',
      };
      const lower = rawMessage.toLowerCase();
      for (const [keyword, value] of Object.entries(priorityMap)) {
        if (lower.includes(keyword)) {
          return { value, confidence: 0.75, source: 'inferred' };
        }
      }
      return null;
    },
    action_type: (_ec, _slots, rawMessage) => {
      const actionMap: Record<string, string> = {
        '买入': 'buy', '购买': 'buy', '买': 'buy', 'buy': 'buy', 'purchase': 'buy',
        '卖出': 'sell', '卖': 'sell', 'sell': 'sell',
        '持有': 'hold', '观望': 'hold', 'hold': 'hold', 'monitor': 'monitor', '监控': 'monitor',
        '再平衡': 'rebalance', 'rebalance': 'rebalance',
        '研究': 'research', 'research': 'research', 'analyze': 'research',
        '设置提醒': 'alert', 'alert': 'alert', '提醒': 'alert',
      };
      const lower = rawMessage.toLowerCase();
      for (const [keyword, value] of Object.entries(actionMap)) {
        if (lower.includes(keyword)) {
          return { value, confidence: 0.8, source: 'inferred' };
        }
      }
      return null;
    },
    description: (_ec, _slots, rawMessage) => {
      const descPatterns = [
        /(?:描述|说明|备注|原因|理由|description|note|reason|rationale)[：:\s]+(.{5,100}?)(?:[。.\n]|$)/i,
      ];
      for (const p of descPatterns) {
        const m = rawMessage.match(p);
        if (m?.[1]?.trim()) return { value: m[1].trim(), confidence: 0.7, source: 'inferred' };
      }
      return null;
    },
  },

  task_plan: {
    tickers: (ec) => allTickers(ec),
    sectors: (ec) => allSectors(ec),
  },

  // ── Sprint 1+2 Split Cards ────────────────────────────────────

  dividend_analysis: {
    symbol: (ec) => primaryTicker(ec),
  },

  etf_analysis: {
    symbol: (ec) => primaryTicker(ec),
  },

  watchlist_view: {
    symbols: (ec) => allTickers(ec),
  },

  macro_dashboard: {
    // Macro overview is mostly AI-generated; hint sectors for context
    sectors: (ec) => allSectors(ec),
  },

  allocation_review: {
    // Allocation needs live portfolio — hint tickers for context
    tickers_of_interest: (ec) => allTickers(ec),
  },

  performance_report: {
    // Performance report is AI-generated; hint time horizon
    period: (ec) => timeHorizonToPeriod(ec),
  },

  strategy_refine: {
    // Strategy refine needs strategy_id from entity; hint tickers/sectors + refinement context
    strategy_id: (_ec, slots) => {
      const sid = slots['strategy_id'];
      if (!sid) return null;
      return { value: sid.value, confidence: sid.confidence, source: 'slot_extractor' };
    },
    tickers: (ec) => allTickers(ec),
    sectors: (ec) => allSectors(ec),
    risk_tolerance: (ec) => {
      if (!ec.risk_preference) return null;
      return { value: ec.risk_preference, confidence: 0.9, source: 'enriched_context' };
    },
    adjustment_type: (_ec, _slots, rawMessage) => {
      const lower = rawMessage.toLowerCase();
      const typeMap: Record<string, string> = {
        'allocation': 'allocation', '配置': 'allocation', '仓位': 'allocation',
        'risk': 'risk', '风险': 'risk',
        'sector': 'sector', '板块': 'sector', '行业': 'sector',
        'rebalance': 'rebalance', '再平衡': 'rebalance',
        'diversify': 'diversification', '分散': 'diversification',
      };
      for (const [keyword, value] of Object.entries(typeMap)) {
        if (lower.includes(keyword)) {
          return { value, confidence: 0.75, source: 'inferred' };
        }
      }
      return null;
    },
    style_hints: (ec) => {
      if (ec.style_hints.length === 0) return null;
      const confs = ec.style_hints.map(s => s.confidence);
      return {
        value: ec.style_hints.map(s => s.code),
        confidence: confs.length > 0 ? Math.min(...confs) : 0.5,
        source: 'enriched_context',
      };
    },
  },

  // ── Group B User Data Cards ───────────────────────────────────

  goal_list: {
    // List card — no text-extractable fields
  },

  goal_advice: {
    // Advice is AI-generated; hint risk preference for context
    risk_tolerance: (ec) => {
      if (!ec.risk_preference) return null;
      return { value: ec.risk_preference, confidence: 0.9, source: 'enriched_context' };
    },
  },

  goal_progress: {
    // Progress is data-driven — no text extraction needed
  },

  goal_edit_form: {
    // Reuse goal_setup_form extractors for editable fields + edit-specific fields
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
    priority: (_ec, slots) => {
      const p = slots['priority'];
      if (!p) return null;
      return { value: p.value, confidence: p.confidence, source: 'slot_extractor' };
    },
    description: (_ec, slots) => {
      const desc = slots['description'] ?? slots['notes'];
      if (!desc) return null;
      return { value: desc.value, confidence: desc.confidence, source: 'slot_extractor' };
    },
    status: (_ec, slots) => {
      const s = slots['status'];
      if (!s) return null;
      return { value: s.value, confidence: s.confidence, source: 'slot_extractor' };
    },
  },

  task_today: {
    // Today tasks — date is implicit (today), no extraction needed
  },

  task_summary: {
    // Summary is data-driven — hint period
    period: (ec) => timeHorizonToPeriod(ec),
  },

  tactic_list: {
    // Tactic list needs strategy context — no text extraction
  },

  tactic_detail: {
    // Tactic detail needs tactic_id from entity — no text extraction
  },

  report_list: {
    // Report list — no text-extractable fields
  },

  report_comparison: {
    // Report comparison — hint period for context
    period: (ec) => timeHorizonToPeriod(ec),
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
 *
 * Exported for reuse by card-entity.ts and other modules that need
 * CardExpectation lookup without duplicating the logic.
 */
export function findExpectationByCardType(cardType: string): { required_fields: string[]; optional_fields?: string[] } | null {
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

// ─── CFC Phase 2: Response Text Extraction ──────────────────────────────────

type ResponseFieldExtractor = (text: string) => CollectedField | null;

/** Match a numeric pattern and return as CollectedField */
function matchPattern(text: string, re: RegExp, confidence = 0.75): CollectedField | null {
  const m = text.match(re);
  if (!m?.[1]) return null;
  const num = parseFloat(m[1]);
  if (isNaN(num)) return null;
  return { value: num, confidence, source: 'inferred' };
}

/** Match a keyword from a list in the text */
function matchKeyword(text: string, keywords: string[], confidence = 0.7): CollectedField | null {
  const lower = text.toLowerCase();
  for (const kw of keywords) {
    if (lower.includes(kw.toLowerCase())) {
      return { value: kw, confidence, source: 'inferred' };
    }
  }
  return null;
}

/**
 * Response text extractors: regex-based field extraction from AI response text.
 * Used when AI does not return structured card_data JSON.
 */
const RESPONSE_TEXT_EXTRACTORS: Record<string, Record<string, ResponseFieldExtractor>> = {
  stock_analysis: {
    price: (text) => matchPattern(text, /\$(\d+(?:\.\d{1,2})?)/),
    change_pct: (text) => matchPattern(text, /([+-]?\d+(?:\.\d{1,2})?)%/),
    recommendation: (text) => matchKeyword(text, ['buy', 'sell', 'hold', 'overweight', 'underweight', 'strong buy', 'strong sell']),
    support: (text) => matchPattern(text, /support[:\s]*\$?(\d+(?:\.\d{1,2})?)/i),
    resistance: (text) => matchPattern(text, /resistance[:\s]*\$?(\d+(?:\.\d{1,2})?)/i),
  },
  risk_analysis: {
    sharpe: (text) => matchPattern(text, /Sharpe(?:\s+ratio)?[:\s]*(\d+(?:\.\d+)?)/i),
    beta: (text) => matchPattern(text, /beta[:\s]*(\d+(?:\.\d+)?)/i),
    max_drawdown: (text) => matchPattern(text, /(?:max(?:imum)?\s+)?drawdown[:\s]*-?(\d+(?:\.\d+)?)%/i),
    volatility: (text) => matchPattern(text, /volatility[:\s]*(\d+(?:\.\d+)?)%/i),
  },
  earnings_analysis: {
    eps: (text) => matchPattern(text, /EPS[:\s]*\$?(\d+(?:\.\d+)?)/i),
    revenue: (text) => matchPattern(text, /revenue[:\s]*\$?([\d.]+)\s*[BMT]/i),
    surprise_pct: (text) => matchPattern(text, /surprise[:\s]*([+-]?\d+(?:\.\d+)?)%/i),
  },
  market_analysis: {
    fear_greed: (text) => matchPattern(text, /(?:fear\s*(?:&|and)\s*greed|F&G)[:\s]*(\d+)/i),
    trend_bias: (text) => matchKeyword(text, ['bullish', 'bearish', 'neutral', 'mixed']),
  },
  sector_analysis: {
    performance: (text) => matchPattern(text, /([+-]?\d+(?:\.\d+)?)%/),
  },
  portfolio_review: {
    total_value: (text) => matchPattern(text, /(?:total|portfolio)\s*(?:value)?[:\s]*\$?([\d,]+(?:\.\d{2})?)/i),
    daily_change: (text) => matchPattern(text, /daily\s*change[:\s]*([+-]?\d+(?:\.\d+)?)%/i),
  },
  comparison_table: {
    // Comparison data is inherently structured — regex extraction has low value
  },
  momentum_scan: {
    top_gainer: (text) => matchPattern(text, /top\s+gainer[:\s]*([+-]?\d+(?:\.\d+)?)%/i),
    top_loser: (text) => matchPattern(text, /top\s+loser[:\s]*([+-]?\d+(?:\.\d+)?)%/i),
    trend_bias: (text) => matchKeyword(text, ['bullish', 'bearish', 'neutral', 'mixed']),
  },
  news_impact: {
    sentiment: (text) => matchKeyword(text, ['positive', 'negative', 'neutral', 'mixed']),
    impact_level: (text) => matchKeyword(text, ['high', 'medium', 'low']),
  },
  rebalance_analysis: {
    drift_pct: (text) => matchPattern(text, /drift[:\s]*(\d+(?:\.\d+)?)%/i),
    rebalance_urgency: (text) => matchKeyword(text, ['urgent', 'recommended', 'optional', 'none']),
  },
  compliance_check: {
    status: (text) => matchKeyword(text, ['compliant', 'non-compliant', 'warning', 'pass', 'fail']),
    violations: (text) => matchPattern(text, /(\d+)\s*violation/i),
  },
  portfolio_optimize: {
    expected_return: (text) => matchPattern(text, /expected\s+return[:\s]*([+-]?\d+(?:\.\d+)?)%/i),
    risk_reduction: (text) => matchPattern(text, /risk\s+reduction[:\s]*(\d+(?:\.\d+)?)%/i),
  },
  goal_progress: {
    progress_pct: (text) => matchPattern(text, /progress[:\s]*(\d+(?:\.\d+)?)%/i),
    on_track: (text) => matchKeyword(text, ['on track', 'behind', 'ahead', 'at risk']),
  },
  performance_report: {
    total_return: (text) => matchPattern(text, /total\s+return[:\s]*([+-]?\d+(?:\.\d+)?)%/i),
    benchmark_return: (text) => matchPattern(text, /benchmark[:\s]*([+-]?\d+(?:\.\d+)?)%/i),
  },

  // ── Form Cards — Phase 2 extracts from AI response to pre-fill form fields ──

  strategy_setup_form: {
    risk_tolerance: (text) => matchKeyword(text, ['conservative', 'moderate', 'aggressive', 'balanced'], 0.8),
    investment_horizon: (text) => {
      // Match "short-term", "medium-term", "long-term" or specific periods like "3-5 years"
      const horizonKw = matchKeyword(text, ['short-term', 'short term', 'medium-term', 'medium term', 'long-term', 'long term'], 0.8);
      if (horizonKw) {
        const val = String(horizonKw.value).replace(/[- ]term/i, '');
        return { value: val, confidence: horizonKw.confidence, source: 'inferred' as const };
      }
      // Try specific year pattern: "3-5 years", "10 years"
      const yearMatch = text.match(/(\d+)(?:\s*[-–]\s*\d+)?\s*years?/i);
      if (yearMatch?.[1]) {
        const yrs = parseInt(yearMatch[1]);
        const horizon = yrs <= 2 ? 'short' : yrs <= 7 ? 'medium' : 'long';
        return { value: horizon, confidence: 0.7, source: 'inferred' as const };
      }
      return null;
    },
    target_amount: (text) => {
      // Match "$50,000", "$100K", "$1M", "50000 dollars"
      const m = text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)\s*([KMBkmb])?/);
      if (m?.[1]) {
        let val = parseFloat(m[1].replace(/,/g, ''));
        const suffix = m[2]?.toUpperCase();
        if (suffix === 'K') val *= 1_000;
        else if (suffix === 'M') val *= 1_000_000;
        else if (suffix === 'B') val *= 1_000_000_000;
        return { value: String(val), confidence: 0.85, source: 'inferred' as const };
      }
      return null;
    },
    sectors: (text) => {
      const sectorKeywords = ['technology', 'healthcare', 'financials', 'energy', 'consumer', 'industrials', 'utilities', 'materials', 'real estate', 'telecom', 'communication'];
      const found = sectorKeywords.filter(s => text.toLowerCase().includes(s));
      if (found.length === 0) return null;
      return { value: found, confidence: 0.7, source: 'inferred' as const };
    },
    goal_title: (text) => {
      const m = text.match(/(?:goal|target|objective|purpose|目标|投资目标)[:\s]+[""]?([^"""\n.]{3,40})[""]?/i);
      if (m?.[1]) return { value: m[1].trim(), confidence: 0.75, source: 'inferred' as const };
      return null;
    },
    target_date: (text) => {
      // Same priority-ordered date extraction as goal_setup_form Phase 2
      const isoM = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoM) return { value: isoM[1], confidence: 0.9, source: 'inferred' as const };
      const zhFull = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
      if (zhFull) return { value: `${zhFull[1]}-${zhFull[2]!.padStart(2, '0')}-${zhFull[3]!.padStart(2, '0')}`, confidence: 0.9, source: 'inferred' as const };
      const zhYm = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月(?!\s*\d)/);
      if (zhYm) return { value: `${zhYm[1]}-${zhYm[2]!.padStart(2, '0')}-01`, confidence: 0.85, source: 'inferred' as const };
      const usDate = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
      if (usDate) {
        const mo = parseInt(usDate[1]!, 10);
        const dy = parseInt(usDate[2]!, 10);
        if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
          return { value: `${usDate[3]}-${usDate[1]!.padStart(2, '0')}-${usDate[2]!.padStart(2, '0')}`, confidence: 0.85, source: 'inferred' as const };
        }
      }
      const m2 = text.match(/(?:by|before|until|deadline|到)\s*(\d{4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?/i);
      if (m2?.[1]) {
        const date = m2[3] ? `${m2[1]}-${m2[2]!.padStart(2, '0')}-${m2[3].padStart(2, '0')}` :
                    m2[2] ? `${m2[1]}-${m2[2].padStart(2, '0')}-01` : `${m2[1]}-12-31`;
        return { value: date, confidence: 0.8, source: 'inferred' as const };
      }
      return null;
    },
    experience_level: (text) => {
      const expMap: Record<string, string> = {
        'beginner': 'beginner', 'novice': 'beginner', '新手': 'beginner', '初学': 'beginner',
        'intermediate': 'intermediate', '有经验': 'intermediate', '中级': 'intermediate',
        'advanced': 'advanced', 'expert': 'advanced', 'professional': 'advanced', '资深': 'advanced', '专业': 'advanced', '高级': 'advanced',
      };
      const lower = text.toLowerCase();
      const expMatch = lower.match(/(?:experience|经验|水平|level)[:\s]*(\S+)/);
      if (expMatch) {
        const val = expMap[expMatch[1]!];
        if (val) return { value: val, confidence: 0.8, source: 'inferred' as const };
      }
      // Fallback: keyword scan
      for (const [keyword, value] of Object.entries(expMap)) {
        if (lower.includes(keyword)) {
          return { value, confidence: 0.7, source: 'inferred' as const };
        }
      }
      return null;
    },
    preferred_assets: (text) => {
      const m = text.match(/(?:preferred?\s*assets?|focus(?:ed)?\s+on|invest\s+in|recommend|建议|偏好|配置)[:\s]+(.{3,80}?)(?:[。.\n]|$)/i);
      if (m?.[1]) return { value: m[1].trim(), confidence: 0.7, source: 'inferred' as const };
      return null;
    },
  },

  goal_setup_form: {
    goal_title: (text) => {
      // Match "goal: XXX", "target: XXX", "目标: XXX"
      const m = text.match(/(?:goal|target|objective|目标)[:\s]+[""]?([^"""\n.]{3,40})[""]?/i);
      if (m?.[1]) return { value: m[1].trim(), confidence: 0.75, source: 'inferred' as const };
      return null;
    },
    target_amount: (text) => {
      const m = text.match(/\$\s*([\d,]+(?:\.\d{1,2})?)\s*([KMBkmb])?/);
      if (m?.[1]) {
        let val = parseFloat(m[1].replace(/,/g, ''));
        const suffix = m[2]?.toUpperCase();
        if (suffix === 'K') val *= 1_000;
        else if (suffix === 'M') val *= 1_000_000;
        return { value: String(val), confidence: 0.85, source: 'inferred' as const };
      }
      // Chinese: "5万", "10万元", "100万"
      const zhMatch = text.match(/([\d.]+)\s*万\s*(?:元|美元|块)?/);
      if (zhMatch?.[1]) {
        const val = parseFloat(zhMatch[1]) * 10_000;
        return { value: String(val), confidence: 0.8, source: 'inferred' as const };
      }
      return null;
    },
    target_date: (text) => {
      // 1. ISO date: 2027-05-01
      const isoM = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoM) return { value: isoM[1], confidence: 0.9, source: 'inferred' as const };

      // 2. Chinese full date: 2027年5月1日
      const zhFull = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
      if (zhFull) {
        return { value: `${zhFull[1]}-${zhFull[2]!.padStart(2, '0')}-${zhFull[3]!.padStart(2, '0')}`, confidence: 0.9, source: 'inferred' as const };
      }

      // 3. Chinese year-month: 2027年5月
      const zhYm = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月(?!\s*\d)/);
      if (zhYm) {
        return { value: `${zhYm[1]}-${zhYm[2]!.padStart(2, '0')}-01`, confidence: 0.85, source: 'inferred' as const };
      }

      // 4. US date: 05/01/2027
      const usDate = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
      if (usDate) {
        const mo = parseInt(usDate[1]!, 10);
        const dy = parseInt(usDate[2]!, 10);
        if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
          return { value: `${usDate[3]}-${usDate[1]!.padStart(2, '0')}-${usDate[2]!.padStart(2, '0')}`, confidence: 0.85, source: 'inferred' as const };
        }
      }

      // 5. "by 2027", "before 2030-06", "before 2027-05-01"
      const m = text.match(/(?:by|before|until|deadline|到)\s*(\d{4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?/i);
      if (m?.[1]) {
        const date = m[3] ? `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3].padStart(2, '0')}` :
                    m[2] ? `${m[1]}-${m[2].padStart(2, '0')}-01` :
                    `${m[1]}-12-31`;
        return { value: date, confidence: 0.8, source: 'inferred' as const };
      }

      // 6. Chinese year only: 2027年
      const zhYear = text.match(/(\d{4})\s*年(?!\s*\d)/);
      if (zhYear) {
        return { value: `${zhYear[1]}-12-31`, confidence: 0.75, source: 'inferred' as const };
      }

      return null;
    },
    risk_tolerance: (text) => matchKeyword(text, ['conservative', 'moderate', 'aggressive', 'balanced', '保守', '稳健', '激进'], 0.8),
    monthly_contribution: (text) => {
      // Match "contribute $500/month", "每月投入500"
      const m = text.match(/(?:monthly|per\s+month|每月|月投)\s*(?:contribute|invest|save|投入|存)?\s*\$?\s*([\d,]+)/i)
             ?? text.match(/\$?\s*([\d,]+)\s*(?:per\s+month|\/month|每月|\/mo)/i);
      if (m?.[1]) {
        return { value: String(parseFloat(m[1].replace(/,/g, ''))), confidence: 0.8, source: 'inferred' as const };
      }
      return null;
    },
    priority: (text) => {
      // Goal priority P1-P5 from AI response
      const priorityMap: Record<string, string> = {
        '最高': '1', 'highest': '1', 'critical': '1', 'p1': '1', '紧急': '1',
        '高': '2', 'high': '2', 'p2': '2',
        '中': '3', '中等': '3', 'medium': '3', 'normal': '3', 'p3': '3',
        '低': '4', 'low': '4', 'p4': '4',
        '最低': '5', 'lowest': '5', 'p5': '5',
      };
      const lower = text.toLowerCase();
      // Match "priority: high", "优先级: 高"
      const prioMatch = lower.match(/(?:priority|优先级)[:\s]*(\S+)/);
      if (prioMatch) {
        const val = priorityMap[prioMatch[1]!];
        if (val) return { value: val, confidence: 0.8, source: 'inferred' as const };
      }
      return null;
    },
    description: (text) => {
      // Extract description from AI response
      const m = text.match(/(?:description|描述|说明|备注|note)[:\s]+(.{5,120}?)(?:[。.\n]|$)/i);
      if (m?.[1]?.trim()) return { value: m[1].trim(), confidence: 0.7, source: 'inferred' as const };
      return null;
    },
  },

  task_create_form: {
    priority: (text) => matchKeyword(text, ['high', 'medium', 'low', 'urgent', 'critical', '高', '中', '低', '紧急'], 0.75),
    task_title: (text) => {
      const m = text.match(/(?:task|todo|任务)[:\s]+[""]?([^"""\n.]{3,50})[""]?/i);
      if (m?.[1]) return { value: m[1].trim(), confidence: 0.7, source: 'inferred' as const };
      return null;
    },
    deadline: (text) => {
      // Priority-ordered date extraction from AI response
      const isoM = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
      if (isoM) return { value: isoM[1], confidence: 0.9, source: 'inferred' as const };
      const zhFull = text.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/);
      if (zhFull) return { value: `${zhFull[1]}-${zhFull[2]!.padStart(2, '0')}-${zhFull[3]!.padStart(2, '0')}`, confidence: 0.9, source: 'inferred' as const };
      const usDate = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
      if (usDate) {
        const mo = parseInt(usDate[1]!, 10);
        const dy = parseInt(usDate[2]!, 10);
        if (mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
          return { value: `${usDate[3]}-${usDate[1]!.padStart(2, '0')}-${usDate[2]!.padStart(2, '0')}`, confidence: 0.85, source: 'inferred' as const };
        }
      }
      const m = text.match(/(?:due|deadline|by|before|截止|完成)\s*(?:date)?[:\s]*(\d{4}[-/]\d{1,2}[-/]\d{1,2})/i);
      if (m?.[1]) return { value: m[1], confidence: 0.8, source: 'inferred' as const };
      return null;
    },
    action_type: (text) => {
      const actionMap: Record<string, string> = {
        'buy': 'buy', 'purchase': 'buy', '买入': 'buy', '购买': 'buy',
        'sell': 'sell', '卖出': 'sell', '卖': 'sell',
        'hold': 'hold', 'monitor': 'monitor', '持有': 'hold', '监控': 'monitor', '观望': 'hold',
        'rebalance': 'rebalance', '再平衡': 'rebalance',
        'research': 'research', 'analyze': 'research', '研究': 'research', '分析': 'research',
        'alert': 'alert', '提醒': 'alert', '设置提醒': 'alert',
      };
      const lower = text.toLowerCase();
      // Match "action: buy", "操作类型: 买入"
      const actionMatch = lower.match(/(?:action|action\s*type|操作|操作类型|任务类型)[:\s]*(\S+)/);
      if (actionMatch) {
        const val = actionMap[actionMatch[1]!];
        if (val) return { value: val, confidence: 0.85, source: 'inferred' as const };
      }
      // Fallback keyword scan
      for (const [keyword, value] of Object.entries(actionMap)) {
        if (lower.includes(keyword)) {
          return { value, confidence: 0.7, source: 'inferred' as const };
        }
      }
      return null;
    },
    target_asset: (text) => {
      // Match ticker symbols from AI response: "AAPL", "MSFT"
      const m = text.match(/\b([A-Z]{1,5})\b(?=\s|,|。|\.|\)|$)/);
      if (m?.[1] && m[1].length >= 2) return { value: m[1], confidence: 0.7, source: 'inferred' as const };
      return null;
    },
    target_quantity: (text) => {
      const m = text.match(/(\d+)\s*(?:股|shares?|units?|份)/i)
             ?? text.match(/(?:quantity|数量|买|卖)\s*[:：]?\s*(\d+)/i);
      if (m?.[1]) return { value: m[1], confidence: 0.75, source: 'inferred' as const };
      return null;
    },
    description: (text) => {
      const m = text.match(/(?:description|描述|说明|备注|rationale|reason|原因|理由)[:\s]+(.{5,120}?)(?:[。.\n]|$)/i);
      if (m?.[1]?.trim()) return { value: m[1].trim(), confidence: 0.7, source: 'inferred' as const };
      return null;
    },
  },

  task_plan: {
    task_count: (text) => matchPattern(text, /(\d+)\s*(?:tasks?|个任务|项任务)/i),
    priority: (text) => matchKeyword(text, ['high priority', 'medium priority', 'low priority', '高优先', '中优先', '低优先'], 0.7),
  },

  // ── Goal Cards — Phase 2 extracts progress & status from AI response ──

  goal_advice: {
    advice_type: (text) => matchKeyword(text, ['increase contribution', 'reduce risk', 'extend timeline', 'diversify', 'rebalance', '增加投入', '降低风险', '延长期限', '分散投资'], 0.7),
    suggested_amount: (text) => {
      const m = text.match(/(?:increase|raise|add|boost|增加|提高)\s*(?:to|by)?\s*\$?\s*([\d,]+)/i);
      if (m?.[1]) return { value: String(parseFloat(m[1].replace(/,/g, ''))), confidence: 0.7, source: 'inferred' as const };
      return null;
    },
    confidence_level: (text) => matchKeyword(text, ['high confidence', 'medium confidence', 'low confidence', 'likely', 'unlikely'], 0.65),
  },

  goal_refine_preview: {
    adjustment_type: (text) => matchKeyword(text, ['amount', 'timeline', 'risk', 'contribution', '金额', '时间', '风险', '投入'], 0.7),
    new_target: (text) => {
      const m = text.match(/(?:new|adjusted|revised|updated|新)\s*(?:target|goal|目标)[:\s]*\$?\s*([\d,]+)/i);
      if (m?.[1]) return { value: String(parseFloat(m[1].replace(/,/g, ''))), confidence: 0.75, source: 'inferred' as const };
      return null;
    },
    new_date: (text) => {
      const m = text.match(/(?:new|adjusted|revised|推荐)\s*(?:date|deadline|timeline|日期)[:\s]*(\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?)/i);
      if (m?.[1]) return { value: m[1], confidence: 0.75, source: 'inferred' as const };
      return null;
    },
  },

  // ── Strategy Cards — Phase 2 extracts refinement data ──

  strategy_refine: {
    adjustment_type: (text) => matchKeyword(text, ['allocation', 'risk', 'sector', 'rebalance', 'diversify', '配置', '风险', '板块', '再平衡', '分散'], 0.7),
    risk_change: (text) => matchKeyword(text, ['increase risk', 'decrease risk', 'maintain risk', 'more aggressive', 'more conservative', '提高风险', '降低风险'], 0.7),
    sector_focus: (text) => {
      const sectorKeywords = ['technology', 'healthcare', 'financials', 'energy', 'consumer', 'industrials', 'utilities', '科技', '医疗', '金融', '能源', '消费', '工业'];
      const found = sectorKeywords.filter(s => text.toLowerCase().includes(s.toLowerCase()));
      if (found.length === 0) return null;
      return { value: found, confidence: 0.65, source: 'inferred' as const };
    },
  },
};

/**
 * CFC Phase 2: Extract structured card field values from AI response.
 *
 * Runs AFTER the AI stream completes. Merges with Phase 1 results.
 *
 * Priority (highest → lowest):
 * 1. AI JSON card_data fields (confidence: 0.95)
 * 2. Response text regex extractors (confidence: ~0.75)
 * 3. Phase 1 fields from user text (carried over)
 *
 * @param cardType     - Inferred card type
 * @param aiCardData   - Parsed AI JSON card_data (may be null if AI returned no card)
 * @param responseText - AI display text
 * @param phase1       - CFC Phase 1 results from user text
 * @returns Merged CollectedCardFields with combined provenance
 */
export function collectFieldsFromResponse(
  cardType: string,
  aiCardData: Record<string, unknown> | null,
  responseText: string,
  phase1: CollectedCardFields,
): CollectedCardFields {
  // Start with Phase 1 fields as base
  const fields: Record<string, CollectedField> = { ...phase1.fields };

  // Layer 2: Response text regex extraction
  const extractors = RESPONSE_TEXT_EXTRACTORS[cardType];
  if (extractors && responseText) {
    for (const [fieldName, extractor] of Object.entries(extractors)) {
      const result = extractor(responseText);
      if (result && result.value !== null && result.value !== undefined) {
        // Only override Phase 1 if Phase 1 didn't have this field or had lower confidence
        const existing = fields[fieldName];
        if (!existing || existing.confidence < result.confidence) {
          fields[fieldName] = result;
        }
      }
    }
  }

  // Layer 3 (highest priority): AI JSON card_data fields
  if (aiCardData) {
    const aiData = (aiCardData.data && typeof aiCardData.data === 'object'
      ? aiCardData.data
      : aiCardData) as Record<string, unknown>;

    for (const [key, value] of Object.entries(aiData)) {
      if (value !== null && value !== undefined
        && key !== 'card_type' && key !== 'title' && key !== 'subtitle'
        && key !== 'suggested_actions') {
        fields[key] = {
          value,
          confidence: 0.95,
          source: 'inferred', // AI-generated data, highest priority
        };
      }
    }
  }

  // Recompute fill metrics
  const cardExpectation = findExpectationByCardType(cardType);
  const requiredFields = cardExpectation?.required_fields ?? [];
  const optionalFields = cardExpectation?.optional_fields ?? [];

  const missingRequired: string[] = [];
  for (const field of requiredFields) {
    if (!fields[field]) missingRequired.push(field);
  }

  const filledOptional: string[] = [];
  for (const field of optionalFields) {
    if (fields[field]) filledOptional.push(field);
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
