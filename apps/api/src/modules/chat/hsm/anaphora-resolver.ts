/**
 * Anaphora Resolver — Dialog Focus Tracker (A) + Anaphora Resolution (C).
 *
 * Resolves pronouns and referential expressions ("it", "too", "再看看", "那个")
 * by looking up the focus_stack on SessionState.
 *
 * Focus Stack: A ring buffer of recently discussed entity clusters (max depth 5).
 * Most recent entry at index 0.
 *
 * Integration point: called in semantic-evaluator.ts between confirmation detection
 * (Step 2) and message decomposition (Step 3).
 */

import type { SessionState, FocusEntry } from './types.js';
import type { EnrichedContext } from './message-decomposer.js';

// ─── Constants ──────────────────────────────────────────────────────────────

const MAX_FOCUS_DEPTH = 5;

/** Max age for focus entries to be considered relevant (10 minutes) */
const FOCUS_EXPIRY_MS = 10 * 60 * 1000;

// ─── Anaphora Pattern Detection ─────────────────────────────────────────────

/** Chinese anaphora patterns — referencing previous entities without explicit mention */
const ZH_ANAPHORA_PATTERNS = [
  /再看看/,          // "look at it again"
  /再分析/,          // "analyze it again"
  /这个/,            // "this one"
  /那个/,            // "that one"
  /那只/,            // "that (stock)"
  /它的/,            // "its"
  /它们/,            // "they / them"
  /同样的/,          // "the same"
  /也看看/,          // "also look at"
  /也分析/,          // "also analyze"
  /怎么样/,          // "how about (it)?"
  /如何/,            // "how is (it)?"
  /还有呢/,          // "what else?"
  /继续/,            // "continue"
  /刚才说的/,        // "the one we just talked about"
  /上面说的/,        // "the one mentioned above"
  /那家公司/,        // "that company"
  /这家公司/,        // "this company"
  /这支股票/,        // "this stock"
  /那支股票/,        // "that stock"
];

/** English anaphora patterns */
const EN_ANAPHORA_PATTERNS = [
  /\b(what about|how about)\s+(it|them|that|those)\b/i,
  /\b(it|its|they|them|their|the stock|the company|the sector|that one|this one)\b/i,
  /\b(too|also|as well|same|the same)\b/i,
  /\b(and|or)\s+(what about|how about|compare)\b/i,
  /\blook at (it|that|them) again\b/i,
  /\bwhat else\b/i,
  /\bcontinue\b/i,
  /\btell me more\b/i,
  /\bmore (about|on|detail)\b/i,
];

/**
 * Implicit context-carry patterns — commands that implicitly reference the
 * previously discussed ticker/sector without using explicit pronouns.
 *
 * Examples: "Switch to Heikin-Ashi", "换成日K", "Show me the RSI",
 *           "Change to weekly", "切换到周线"
 *
 * These differ from classic anaphora ("it", "that") — they are *action
 * commands* whose target entity is inferred from conversation focus.
 */
const ZH_IMPLICIT_CARRY_PATTERNS = [
  /^切换/,            // "switch to..."
  /^换成/,            // "change to..."
  /^改成/,            // "change to..."
  /^换个/,            // "switch to another..."
  /^用.*[图线]$/,     // "use ... chart/line"
  /^显示.*[图线]$/,   // "show ... chart/line"
  /^看看.*[图线]/,    // "look at ... chart"
];

const EN_IMPLICIT_CARRY_PATTERNS = [
  /\bswitch\s+to\b/i,
  /\bchange\s+to\b/i,
  /\bshow\s+(me\s+)?(the\s+)?(rsi|macd|bollinger|sma|ema|volume|chart|candlestick|heikin|renko|kagi|ohlc|footprint)\b/i,
  /\buse\s+(the\s+)?(rsi|macd|bollinger|sma|ema|heikin|renko|kagi|ohlc|footprint|daily|weekly|monthly)\b/i,
  /\boverlay\b/i,
  /\badd\s+(the\s+)?(rsi|macd|bollinger|sma|ema|volume)\b/i,
];

export interface AnaphoraResult {
  /** Whether anaphora was detected in the message */
  detected: boolean;
  /** Resolved tickers from focus stack */
  resolved_tickers: string[];
  /** Resolved sectors from focus stack */
  resolved_sectors: string[];
  /** Which focus entry was used (for debugging) */
  source_turn_id: number | null;
}

/**
 * Detect anaphora in the message and resolve entities from the focus stack.
 *
 * Only resolves if:
 * 1. The message contains an anaphora pattern (pronoun/reference)
 * 2. The message does NOT already contain explicit tickers or sectors
 * 3. There is a valid (non-expired) focus entry to resolve from
 */
export function resolveAnaphora(
  message: string,
  state: SessionState,
): AnaphoraResult {
  const noResult: AnaphoraResult = {
    detected: false,
    resolved_tickers: [],
    resolved_sectors: [],
    source_turn_id: null,
  };

  // Skip if no focus history
  if (!state.focus_stack || state.focus_stack.length === 0) {
    return noResult;
  }

  // Check if message already has explicit tickers (e.g., $AAPL, MSFT)
  const hasExplicitTicker = /\$[A-Z]{1,5}\b/.test(message) ||
    /\b(AAPL|MSFT|GOOGL|GOOG|AMZN|TSLA|META|NVDA|AMD|NFLX|SPY|QQQ|VOO|VTI|JPM|BAC|WMT|DIS|COST|INTC|ORCL|CRM|ADBE|PYPL|PLTR|SOFI|RIVN|NIO|BTC|ETH)\b/i.test(message);

  if (hasExplicitTicker) {
    return noResult; // Message already has explicit entities — no resolution needed
  }

  // Detect anaphora patterns (classic pronouns + implicit context-carry)
  const hasZhAnaphora = ZH_ANAPHORA_PATTERNS.some(p => p.test(message));
  const hasEnAnaphora = EN_ANAPHORA_PATTERNS.some(p => p.test(message));
  const hasZhImplicitCarry = ZH_IMPLICIT_CARRY_PATTERNS.some(p => p.test(message));
  const hasEnImplicitCarry = EN_IMPLICIT_CARRY_PATTERNS.some(p => p.test(message));

  if (!hasZhAnaphora && !hasEnAnaphora && !hasZhImplicitCarry && !hasEnImplicitCarry) {
    return noResult;
  }

  // Find the most recent non-expired focus entry with entities
  const now = Date.now();
  const entry = state.focus_stack.find(
    e => (now - e.ts) < FOCUS_EXPIRY_MS &&
         (e.tickers.length > 0 || e.sectors.length > 0),
  );

  if (!entry) {
    return noResult;
  }

  return {
    detected: true,
    resolved_tickers: entry.tickers,
    resolved_sectors: entry.sectors,
    source_turn_id: entry.turn_id,
  };
}

// ─── Focus Stack Management ──────────────────────────────────────────────────

/**
 * Return a new focus_stack array with the new entry prepended.
 * Does NOT mutate the original state — caller must spread-assign.
 *
 * @returns New focus_stack array, or the original if no change needed.
 */
export function updateFocusStack(
  state: SessionState,
  tickers: string[],
  sectors: string[],
  intent: string | null,
): FocusEntry[] {
  if (tickers.length === 0 && sectors.length === 0) {
    return state.focus_stack ?? [];
  }

  const currentStack = state.focus_stack ?? [];
  const top = currentStack[0];

  // Deduplicate: same tickers + sectors → update timestamp only
  if (
    top &&
    arraysEqual(top.tickers, tickers) &&
    arraysEqual(top.sectors, sectors)
  ) {
    const updatedTop: FocusEntry = {
      ...top,
      ts: Date.now(),
      intent,
      turn_id: state.turn_id,
    };
    return [updatedTop, ...currentStack.slice(1)];
  }

  const entry: FocusEntry = {
    tickers: [...tickers],
    sectors: [...sectors],
    intent,
    turn_id: state.turn_id,
    ts: Date.now(),
  };

  return [entry, ...currentStack].slice(0, MAX_FOCUS_DEPTH);
}

/**
 * Build a human-readable focus context string for AI prompt injection.
 * Returns empty string if no relevant focus entries exist.
 */
export function buildFocusContextString(state: SessionState): string {
  if (!state.focus_stack || state.focus_stack.length === 0) {
    return '';
  }

  const now = Date.now();
  const recent = state.focus_stack.filter(
    e => (now - e.ts) < FOCUS_EXPIRY_MS &&
         (e.tickers.length > 0 || e.sectors.length > 0),
  );

  if (recent.length === 0) {
    return '';
  }

  const lines: string[] = [];

  // Current focus (most recent)
  const current = recent[0]!;
  if (current.tickers.length > 0) {
    lines.push(`[CURRENT FOCUS TICKERS] ${current.tickers.join(', ')} — the user was most recently discussing these stocks.`);
  }
  if (current.sectors.length > 0) {
    lines.push(`[CURRENT FOCUS SECTORS] ${current.sectors.join(', ')} — recently discussed sectors.`);
  }

  // Previous context (up to 2 more entries)
  if (recent.length > 1) {
    const prev = recent.slice(1, 3);
    const prevTickers = [...new Set(prev.flatMap(e => e.tickers))];
    const prevSectors = [...new Set(prev.flatMap(e => e.sectors))];

    if (prevTickers.length > 0) {
      lines.push(`[PREVIOUS CONTEXT TICKERS] ${prevTickers.join(', ')} — also discussed earlier in this conversation.`);
    }
    if (prevSectors.length > 0) {
      lines.push(`[PREVIOUS CONTEXT SECTORS] ${prevSectors.join(', ')} — sectors from earlier in conversation.`);
    }
  }

  return lines.length > 0
    ? '\n[DIALOG FOCUS] The following entities have been discussed recently. If the user uses pronouns or references ("it", "that", "再看看"), they likely refer to these:\n' + lines.join('\n')
    : '';
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((v, i) => v === sortedB[i]);
}
