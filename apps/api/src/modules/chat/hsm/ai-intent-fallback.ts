/**
 * AI Intent Fallback — Phase 3: Lightweight AI-powered intent disambiguation.
 *
 * Invoked when rule-based intent detection confidence < AI_CONFIRM_THRESHOLD.
 * Uses the 'chat.intent_confirm' prompt spec (~155 tokens, gpt-4o-mini).
 *
 * Decision flow:
 *   1. Rule-based detection returns low confidence (<0.55) or null
 *   2. AI fallback confirms/corrects the intent
 *   3. If AI returns a valid intent → upgrade confidence, re-emit IntentDetected
 *   4. If AI returns 'freeform' → keep freeform routing
 *
 * Budget guard: max AI_CONFIRM_MAX_PER_MINUTE calls per user per minute.
 * Total budget: ~30K tokens/day (~200 calls/day) allocated in budget/checker.ts
 */

import type { SemanticEvent } from './events.js';
import { intentDetected } from './events.js';
import type { EnrichedContext } from './message-decomposer.js';
import type { IRateLimiter } from '../../../utils/rate-limiter.js';

// ─── Constants ──────────────────────────────────────────────────────────────

/** Confidence threshold below which AI fallback is triggered */
export const AI_CONFIRM_THRESHOLD = 0.55;

/** Confidence assigned to AI-confirmed intents */
export const AI_CONFIRMED_CONFIDENCE = 0.8;

/** Max AI confirm calls per user per minute (rate guard) */
export const AI_CONFIRM_MAX_PER_MINUTE = 5;

/** Valid intents the AI can return */
const VALID_INTENTS = new Set([
  'greeting', 'general-help', 'thanks', 'education',
  'analyze-stock', 'market-analysis', 'analyze-news', 'earnings-analysis',
  'generate-strategy', 'strategy-refine', 'goal-setting',
  'portfolio-review', 'rebalance', 'risk-analysis',
  'generate-tasks', 'generate-report', 'compliance-check',
  'comparison', 'fear-concern', 'momentum-scan', 'sector-analysis',
  'chart-candlestick', 'chart-ohlc', 'chart-renko', 'chart-heikin-ashi',
  'chart-footprint', 'chart-kagi',
  'today-tasks', 'goal-progress', 'goal-edit', 'report-list',
  'dividend-analysis', 'etf-analysis', 'allocation-review',
  'backtest', 'watchlist', 'macro-overview',
  'market-news', 'news-analysis',
  // Group B intents
  'goal-list', 'goal-advice', 'tactic-list', 'tactic-detail',
  'task-summary', 'report-comparison',
]);

// ─── Per-User Rate Limiter (uses IRateLimiter from container DI) ────────────

async function checkRateLimit(rateLimiter: IRateLimiter, userId: string): Promise<boolean> {
  return rateLimiter.check(`ai-fallback:${userId}`);
}

// ─── AI Orchestrator Interface (subset for type safety) ─────────────────────

interface AIExecutor {
  execute<TInput extends Record<string, unknown>, TOutput>(params: {
    use_case: string;
    input: TInput;
    user_id: string;
    trace_id: string;
    options?: { timeout_ms?: number };
  }): Promise<{ output: TOutput }>;
}

// ─── Core Fallback Function ─────────────────────────────────────────────────

export interface AIFallbackResult {
  /** The AI-confirmed intent (or null if freeform/failed) */
  intent: string | null;
  /** Confidence level */
  confidence: number;
  /** Whether AI was actually called */
  ai_called: boolean;
  /** Whether the call succeeded */
  ai_succeeded: boolean;
  /** SemanticEvent to inject (if intent confirmed) */
  event: SemanticEvent | null;
  /** Reason AI was not called (if ai_called=false) */
  skip_reason?: 'rate_limited' | 'no_orchestrator' | 'high_confidence' | 'disabled';
}

/**
 * Attempt AI intent confirmation when rule-based confidence is low.
 *
 * @param message - Raw user message
 * @param ruleIntent - Rule-based detected intent (may be null)
 * @param ruleConfidence - Rule-based confidence (0-1)
 * @param enrichedContext - Enriched context from Phase 1 decomposition
 * @param orchestrator - AI orchestrator (nullable — no AI if not configured)
 * @param userId - For rate limiting
 * @param traceId - For logging
 */
export async function confirmIntentWithAI(
  message: string,
  ruleIntent: string | null,
  ruleConfidence: number,
  enrichedContext: EnrichedContext | undefined,
  orchestrator: AIExecutor | null,
  userId: string,
  traceId: string,
  rateLimiter?: IRateLimiter,
): Promise<AIFallbackResult> {
  // Gate 1: High confidence — no AI needed
  if (ruleConfidence >= AI_CONFIRM_THRESHOLD && ruleIntent !== null) {
    return {
      intent: ruleIntent,
      confidence: ruleConfidence,
      ai_called: false,
      ai_succeeded: false,
      event: null,
      skip_reason: 'high_confidence',
    };
  }

  // Gate 2: No orchestrator
  if (!orchestrator) {
    return {
      intent: ruleIntent,
      confidence: ruleConfidence,
      ai_called: false,
      ai_succeeded: false,
      event: null,
      skip_reason: 'no_orchestrator',
    };
  }

  // Gate 3: Rate limit (uses DI-injected IRateLimiter when available)
  const rateLimited = rateLimiter ? !(await checkRateLimit(rateLimiter, userId)) : false;
  if (rateLimited) {
    return {
      intent: ruleIntent,
      confidence: ruleConfidence,
      ai_called: false,
      ai_succeeded: false,
      event: null,
      skip_reason: 'rate_limited',
    };
  }

  // ── Call AI for intent confirmation ──
  try {
    // Build enriched prompt with context hints
    let contextHint = '';
    if (enrichedContext) {
      const hints: string[] = [];
      if (enrichedContext.tickers.length > 0) {
        hints.push(`tickers: ${enrichedContext.tickers.map(t => t.ticker).join(', ')}`);
      }
      if (enrichedContext.sectors.length > 0) {
        hints.push(`sectors: ${enrichedContext.sectors.map(s => s.code).join(', ')}`);
      }
      if (enrichedContext.dialog_act !== 'statement') {
        hints.push(`dialog_type: ${enrichedContext.dialog_act}`);
      }
      if (hints.length > 0) {
        contextHint = `\n[Context: ${hints.join(', ')}]`;
      }
    }

    const result = await orchestrator.execute<Record<string, unknown>, unknown>({
      use_case: 'chat.intent_confirm',
      input: {
        user_message: message + contextHint,
      },
      user_id: userId,
      trace_id: traceId,
      options: { timeout_ms: 3_000 }, // 3s timeout — fast path
    });

    // Parse AI response — should be a single intent key
    const rawOutput = typeof result.output === 'string'
      ? result.output.trim().toLowerCase()
      : typeof result.output === 'object' && result.output !== null
        ? String((result.output as Record<string, unknown>).intent ?? (result.output as Record<string, unknown>).response_text ?? '').trim().toLowerCase()
        : '';

    // Clean up: remove quotes, punctuation, whitespace
    const cleanIntent = rawOutput.replace(/['".\s]/g, '').trim();

    if (cleanIntent === 'freeform' || cleanIntent === '') {
      // AI says it's freeform — no structured intent
      return {
        intent: null,
        confidence: 0,
        ai_called: true,
        ai_succeeded: true,
        event: null,
      };
    }

    if (VALID_INTENTS.has(cleanIntent)) {
      // AI confirmed a valid intent
      return {
        intent: cleanIntent,
        confidence: AI_CONFIRMED_CONFIDENCE,
        ai_called: true,
        ai_succeeded: true,
        event: intentDetected(cleanIntent, AI_CONFIRMED_CONFIDENCE, 'ai'),
      };
    }

    // AI returned something unexpected — fall back to rule result
    return {
      intent: ruleIntent,
      confidence: ruleConfidence,
      ai_called: true,
      ai_succeeded: false,
      event: null,
    };
  } catch {
    // AI call failed (timeout, budget exceeded, etc.) — non-blocking, use rule result
    return {
      intent: ruleIntent,
      confidence: ruleConfidence,
      ai_called: true,
      ai_succeeded: false,
      event: null,
    };
  }
}

