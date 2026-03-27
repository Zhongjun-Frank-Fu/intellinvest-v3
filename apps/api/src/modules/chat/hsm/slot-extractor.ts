/**
 * Slot Extractor — Centralized entity/parameter extraction for HSM v2 Layer 3.
 *
 * Principle: "Semantic understanding and flow control are separated."
 * This module handles UNDERSTANDING only — no state transitions.
 *
 * Consolidates extraction logic from:
 *   - chat-intents.ts (client): extractTicker(), extractAmount()
 *   - strategy-generation.flow.ts: extractParamsFromMessage()
 *
 * All extractions are rule-based (zero AI tokens).
 * AI fallback is optional and budget-guarded.
 */

import { slotFilled, type SemanticEvent } from './events.js';
import { COMPANY_NAMES_ZH } from './entity-knowledge.js';

// ─── Slot Definitions ────────────────────────────────────────────────────────

export interface SlotDefinition {
  name: string;
  type: 'ticker' | 'amount' | 'risk_level' | 'time_horizon' | 'date' | 'goal_title' | 'text' | 'boolean';
  /** Regex patterns for rule-based extraction */
  patterns: RegExp[];
  /** Post-processing: normalize the matched value */
  normalize?: (match: string, fullMessage: string) => unknown;
  /** Confidence when matched by rule */
  rule_confidence: number;
}

// ─── Ticker Data ─────────────────────────────────────────────────────────────

const AMBIGUOUS_TICKERS = new Set(['META', 'AMD', 'COST', 'V', 'MA', 'DIS', 'PG', 'KO', 'SQ', 'SHOP', 'COIN', 'NIO', 'SOL']);

const TICKER_LIST = [
  'AAPL', 'MSFT', 'GOOGL', 'GOOG', 'AMZN', 'TSLA', 'META', 'NVDA', 'AMD',
  'NFLX', 'SPY', 'QQQ', 'VOO', 'VTI', 'JPM', 'BAC', 'WMT', 'DIS', 'COST',
  'V', 'MA', 'UNH', 'JNJ', 'PG', 'KO', 'PEP', 'INTC', 'CSCO', 'ORCL',
  'CRM', 'ADBE', 'PYPL', 'SQ', 'SHOP', 'COIN', 'PLTR', 'SOFI', 'RIVN',
  'LCID', 'NIO', 'BTC', 'ETH', 'XRP', 'SOL', 'DOGE',
];

const COMPANY_NAMES: Record<string, string> = {
  'google': 'GOOGL', 'alphabet': 'GOOGL', 'amazon': 'AMZN', 'apple': 'AAPL',
  'microsoft': 'MSFT', 'tesla': 'TSLA', 'nvidia': 'NVDA', 'netflix': 'NFLX',
  'facebook': 'META', 'paypal': 'PYPL', 'palantir': 'PLTR', 'coinbase': 'COIN',
  'shopify': 'SHOP', 'walmart': 'WMT', 'disney': 'DIS', 'intel': 'INTC',
  'oracle': 'ORCL', 'salesforce': 'CRM', 'adobe': 'ADBE', 'rivian': 'RIVN',
  'bitcoin': 'BTC', 'ethereum': 'ETH', 'ripple': 'XRP', 'dogecoin': 'DOGE',
};

// ─── Core Extraction Functions ───────────────────────────────────────────────

/**
 * Extract a stock ticker from a message (returns first match).
 * Checks: Chinese names → English names → known tickers → $TICKER pattern
 */
export function extractTicker(msg: string): { value: string; confidence: number } | null {
  const lower = msg.toLowerCase();

  // 0. Chinese company names (highest confidence)
  for (const [name, ticker] of Object.entries(COMPANY_NAMES_ZH)) {
    if (msg.includes(name)) {
      return { value: ticker, confidence: 0.95 };
    }
  }

  // 1. English company names (highest confidence — unambiguous)
  for (const [name, ticker] of Object.entries(COMPANY_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) {
      return { value: ticker, confidence: 0.95 };
    }
  }

  // 2. Known tickers
  for (const t of TICKER_LIST) {
    const re = new RegExp(`\\b${t}\\b`);
    if (AMBIGUOUS_TICKERS.has(t)) {
      // Must appear uppercase in original text
      if (re.test(msg)) return { value: t, confidence: 0.85 };
    } else {
      if (re.test(msg.toUpperCase())) return { value: t, confidence: 0.9 };
    }
  }

  // 3. $TICKER pattern
  const dollarMatch = msg.match(/\$([A-Z]{1,5})\b/);
  if (dollarMatch) return { value: dollarMatch[1]!, confidence: 0.92 };

  return null;
}

/**
 * Extract ALL stock tickers from a message (not just the first).
 * Returns deduplicated array sorted by confidence.
 */
export function extractAllTickers(msg: string): Array<{ value: string; confidence: number; source: string }> {
  const results: Array<{ value: string; confidence: number; source: string }> = [];
  const seen = new Set<string>();

  const add = (ticker: string, confidence: number, source: string) => {
    if (!seen.has(ticker)) {
      seen.add(ticker);
      results.push({ value: ticker, confidence, source });
    }
  };

  // Chinese company names
  for (const [name, ticker] of Object.entries(COMPANY_NAMES_ZH)) {
    if (msg.includes(name)) add(ticker, 0.95, `zh:${name}`);
  }

  // English company names
  const lower = msg.toLowerCase();
  for (const [name, ticker] of Object.entries(COMPANY_NAMES)) {
    if (new RegExp(`\\b${name}\\b`).test(lower)) add(ticker, 0.95, `en:${name}`);
  }

  // Known tickers
  for (const t of TICKER_LIST) {
    if (seen.has(t)) continue;
    const re = new RegExp(`\\b${t}\\b`);
    if (AMBIGUOUS_TICKERS.has(t)) {
      if (re.test(msg)) add(t, 0.85, 'ticker_exact');
    } else {
      if (re.test(msg.toUpperCase())) add(t, 0.9, 'ticker_ci');
    }
  }

  // $TICKER patterns
  const dollarMatches = msg.matchAll(/\$([A-Z]{1,5})\b/g);
  for (const m of dollarMatches) add(m[1]!, 0.92, 'dollar_sign');

  results.sort((a, b) => b.confidence - a.confidence);
  return results;
}

/**
 * Extract a monetary amount from a message.
 * Supports: $X,XXX / X万 / Xk / X百万 / X million
 */
export function extractAmount(msg: string): { value: number; raw: string; confidence: number } | null {
  // Pattern: $1,234.56 or 1,234 or 50k or 100万 or 5百万
  const patterns: Array<{ re: RegExp; transform: (m: RegExpMatchArray) => number }> = [
    { re: /\$?([\d,]+(?:\.\d+)?)\s*(?:million|百万)/i, transform: m => parseFloat(m[1]!.replace(/,/g, '')) * 1_000_000 },
    { re: /\$?([\d,]+(?:\.\d+)?)\s*(?:k|千)/i, transform: m => parseFloat(m[1]!.replace(/,/g, '')) * 1_000 },
    { re: /\$?([\d,]+(?:\.\d+)?)\s*万/i, transform: m => parseFloat(m[1]!.replace(/,/g, '')) * 10_000 },
    { re: /\$([\d,]+(?:\.\d+)?)/, transform: m => parseFloat(m[1]!.replace(/,/g, '')) },
    { re: /\b(\d{1,3}(?:,\d{3})+(?:\.\d+)?)\b/, transform: m => parseFloat(m[1]!.replace(/,/g, '')) },
  ];

  for (const { re, transform } of patterns) {
    const match = msg.match(re);
    if (match) {
      const value = transform(match);
      if (value >= 1) return { value, raw: match[0], confidence: 0.9 };
    }
  }

  return null;
}

/**
 * Extract risk tolerance level.
 * Returns: 'conservative' | 'moderate' | 'aggressive'
 */
export function extractRiskLevel(msg: string): { value: string; confidence: number } | null {
  const m = msg.toLowerCase();
  if (/(?:\b|^)(conservative|cautious)(?:\b|$)/.test(m) || /(?:保守|低风险|稳健型)/.test(msg)) return { value: 'conservative', confidence: 0.9 };
  if (/(?:\b|^)(moderate|balanced)(?:\b|$)/.test(m) || /(?:稳健|中等|平衡)/.test(msg)) return { value: 'moderate', confidence: 0.9 };
  if (/(?:\b|^)(aggressive|growth)(?:\b|$)/.test(m) || /(?:激进|高风险|进取)/.test(msg)) return { value: 'aggressive', confidence: 0.85 };
  return null;
}

/**
 * Extract investment time horizon.
 * Returns: 'short' | 'medium' | 'long'
 */
export function extractTimeHorizon(msg: string): { value: string; confidence: number } | null {
  const m = msg.toLowerCase();
  if (/(?:\b|^)(short|1-3)(?:\b|$)/.test(m) || /(?:短期|一到三|1.?3年)/.test(msg)) return { value: 'short', confidence: 0.9 };
  if (/(?:\b|^)(medium|3-7)(?:\b|$)/.test(m) || /(?:中期|三到七|中长期|3.?7年)/.test(msg)) return { value: 'medium', confidence: 0.9 };
  if (/(?:\b|^)(long|long.?term|10\+)(?:\b|$)/.test(m) || /(?:长期|七年|十年|退休)/.test(msg)) return { value: 'long', confidence: 0.85 };
  return null;
}

/**
 * Extract a goal title from a message.
 * Looks for patterns like "goal is X", "目标是X", or common goal names.
 */
export function extractGoalTitle(msg: string): { value: string; confidence: number } | null {
  // Explicit patterns
  const explicitPatterns = [
    /(?:目标是|goal is|目标叫|for)\s*[：:"]?\s*(.+?)(?:[，。,.\n]|$)/i,
  ];
  for (const p of explicitPatterns) {
    const match = msg.match(p);
    if (match?.[1]?.trim()) return { value: match[1].trim(), confidence: 0.85 };
  }

  // Known goal type keywords
  const goalKeywords: Record<string, string> = {
    '退休': 'Retirement Fund', 'retirement': 'Retirement Fund',
    '买房': 'House Down Payment', 'house': 'House Down Payment',
    '教育': 'Education Fund', 'education': 'Education Fund',
    '应急': 'Emergency Fund', 'emergency': 'Emergency Fund',
    '储蓄': 'Savings', 'savings': 'Savings',
    '养老': 'Retirement Fund', '创业': 'Business Fund',
    '旅行': 'Travel Fund', 'travel': 'Travel Fund',
  };
  const lower = msg.toLowerCase();
  for (const [keyword, title] of Object.entries(goalKeywords)) {
    if (lower.includes(keyword)) return { value: title, confidence: 0.75 };
  }

  return null;
}

/**
 * Extract a date from a message.
 * Supports: YYYY-MM-DD, "3 years", "5年后", "2030"
 */
export function extractDate(msg: string): { value: string; confidence: number } | null {
  // ISO date
  const isoMatch = msg.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return { value: isoMatch[1]!, confidence: 0.95 };

  // Year only
  const yearMatch = msg.match(/\b(20[2-9]\d)\b/);
  if (yearMatch) return { value: `${yearMatch[1]}-12-31`, confidence: 0.8 };

  // Relative: "N years" / "N年"
  const relMatch = msg.match(/(\d+)\s*(?:years?|年)/i);
  if (relMatch) {
    const years = parseInt(relMatch[1]!, 10);
    const target = new Date();
    target.setFullYear(target.getFullYear() + years);
    return { value: target.toISOString().split('T')[0]!, confidence: 0.75 };
  }

  return null;
}

/**
 * Detect confirmation/negation from user input.
 * Returns: { affirmed: boolean, confidence: number } or null
 */
export function extractConfirmation(msg: string): { affirmed: boolean; confidence: number } | null {
  const m = msg.toLowerCase().trim();

  // Affirmative patterns (English with \b, Chinese without \b since \b doesn't support CJK)
  if (/^(yes|yeah|yep|sure|ok|okay|confirm|go ahead|do it|proceed|y)\b/.test(m) ||
      /^(是的?|好的?|可以|没问题|确认|继续|对的?|嗯|行)/.test(m)) {
    return { affirmed: true, confidence: 0.95 };
  }

  // Negative patterns
  if (/^(no|nope|nah|cancel|don'?t|stop|n)\b/.test(m) ||
      /^(不|不要|不是|取消|别|算了)/.test(m)) {
    return { affirmed: false, confidence: 0.9 };
  }

  return null;
}

// ─── Unified Slot Extraction Pipeline ────────────────────────────────────────

export interface SlotExtractionResult {
  /** Extracted slots with confidence */
  slots: Record<string, { value: unknown; confidence: number; source: 'rule' }>;
  /** SemanticEvents produced */
  events: SemanticEvent[];
}

/**
 * Run the full slot extraction pipeline on a user message.
 * Tries all extractors, returns slots that matched.
 * Zero AI tokens consumed.
 *
 * Phase 1 upgrade: Multi-ticker extraction + sector/style enrichment.
 *
 * @param message - Raw user message
 * @param existingParams - Already-filled parameters (to skip redundant extraction)
 * @param targetSlots - If provided, only extract these specific slots
 */
export function extractSlots(
  message: string,
  existingParams: Record<string, unknown> = {},
  targetSlots?: string[],
): SlotExtractionResult {
  const slots: SlotExtractionResult['slots'] = {};
  const events: SemanticEvent[] = [];

  // ── Phase 1: Multi-ticker extraction ──
  // Always extract tickers as an array (tickers[]), and also populate legacy single ticker slot
  if (!targetSlots || targetSlots.includes('ticker') || targetSlots.includes('tickers')) {
    const allTickers = extractAllTickers(message);

    if (allTickers.length > 0) {
      // New: tickers array slot (all matched tickers)
      const tickerValues = allTickers.map((t) => t.value);
      slots['tickers'] = { value: tickerValues, confidence: allTickers[0]!.confidence, source: 'rule' };
      events.push(slotFilled('tickers', tickerValues, allTickers[0]!.confidence, 'rule', true));

      // Legacy: single ticker slot (first/highest confidence)
      if (existingParams['ticker'] === undefined || existingParams['ticker'] === null) {
        slots['ticker'] = { value: allTickers[0]!.value, confidence: allTickers[0]!.confidence, source: 'rule' };
        events.push(slotFilled('ticker', allTickers[0]!.value, allTickers[0]!.confidence, 'rule', true));
      }
    }
  }

  // ── Standard single-value extractors ──
  const extractors: Array<{ name: string; fn: (msg: string) => { value: unknown; confidence: number } | null }> = [
    { name: 'amount', fn: (m) => { const r = extractAmount(m); return r ? { value: r.value, confidence: r.confidence } : null; } },
    { name: 'risk_tolerance', fn: extractRiskLevel },
    { name: 'investment_horizon', fn: extractTimeHorizon },
    { name: 'goal_title', fn: extractGoalTitle },
    { name: 'target_date', fn: extractDate },
  ];

  for (const { name, fn } of extractors) {
    if (targetSlots && !targetSlots.includes(name)) continue;
    if (existingParams[name] !== undefined && existingParams[name] !== null) continue;

    const result = fn(message);
    if (result) {
      slots[name] = { value: result.value, confidence: result.confidence, source: 'rule' };
      events.push(slotFilled(name, result.value, result.confidence, 'rule', true));
    }
  }

  return { slots, events };
}

/**
 * Extract parameters specifically for strategy generation.
 * Backward-compatible with the old extractParamsFromMessage() in strategy-generation.flow.ts.
 */
export function extractStrategyParams(
  message: string,
  existingParams: Record<string, unknown>,
): Record<string, unknown> {
  const { slots } = extractSlots(message, existingParams, [
    'goal_title', 'risk_tolerance', 'investment_horizon', 'target_amount', 'amount',
  ]);

  const updates: Record<string, unknown> = {};
  for (const [name, { value }] of Object.entries(slots)) {
    if (name === 'amount') {
      updates.target_amount = String(value);
    } else {
      updates[name] = value;
    }
  }

  return updates;
}
