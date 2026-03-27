/**
 * Semantic Context Service — EC Snapshot Persistence + Cross-Session Reuse + Feedback Loop.
 *
 * Phase 4+5 of the Semantic Pipeline Deepening Plan.
 *
 * Three responsibilities:
 *   1. Persist meaningful EnrichedContext snapshots after each chat message
 *   2. Augment sparse current-message EC with aggregated recent preferences
 *   3. Adjust augmentation confidence based on feedback quality scores (Phase 5)
 */
import type { Container } from '../container.js';
import type { EnrichedContext } from '../modules/chat/hsm/message-decomposer.js';
import type { AggregatedPreferences, FeedbackScores } from '@intellinvest/domain/repositories';

/** Baseline confidence for historical tickers (before feedback adjustment) */
const HISTORY_TICKER_BASE_CONFIDENCE = 0.6;
/** Baseline confidence for historical sectors/styles (before feedback adjustment) */
const HISTORY_SECTOR_BASE_CONFIDENCE = 0.5;
/** Minimum confidence after feedback penalty (never goes below this) */
const MIN_FEEDBACK_CONFIDENCE = 0.2;
/** Maximum confidence boost from positive feedback */
const MAX_FEEDBACK_CONFIDENCE = 0.85;

/**
 * Persist an EnrichedContext snapshot (fire-and-forget).
 *
 * Only stores snapshots with meaningful signals (tickers, sectors, risk, etc.).
 * Called after user message processing in chat routes.
 */
export function persistECSnapshotAsync(
  ec: EnrichedContext | null | undefined,
  userId: string,
  conversationId: string | null,
  container: Container,
): void {
  if (!ec) return;

  // Fire-and-forget — same pattern as extractMemoriesAsync
  container.semanticContextRepo
    .create({
      userId,
      conversationId,
      tickers: ec.tickers,
      sectors: ec.sectors,
      styleHints: ec.style_hints,
      riskPreference: ec.risk_preference,
      timeHorizon: ec.time_horizon,
      dialogAct: ec.dialog_act,
      isComplex: ec.is_complex,
    })
    .catch((err) => {
      // Non-critical — don't fail the chat response
      console.warn('[semantic-context] Failed to persist EC snapshot:', err instanceof Error ? err.message : err);
    });
}

/**
 * Augment an EnrichedContext with aggregated recent preferences,
 * adjusted by feedback quality scores (Phase 5).
 *
 * Proposal E (Enhanced EC History Augmentation):
 * Always loads history and fills missing dimensions — even when the current EC
 * has some signals. Only dimensions already present in the current EC are skipped.
 * This ensures risk/horizon/style from history supplement partial messages.
 *
 * Returns a new EC object (never mutates the input).
 */
export async function augmentWithHistory(
  ec: EnrichedContext,
  userId: string,
  container: Container,
): Promise<EnrichedContext> {
  const hasTickers = ec.tickers.length > 0;
  const hasSectors = ec.sectors.length > 0;
  const hasRisk = ec.risk_preference != null;
  const hasHorizon = ec.time_horizon != null;
  const hasStyles = ec.style_hints.length > 0;

  // Proposal E: Always load history — only skip if ALL dimensions are already filled
  if (hasTickers && hasSectors && hasRisk && hasHorizon && hasStyles) return ec;

  // Load aggregated preferences + feedback scores in parallel
  let prefs: AggregatedPreferences;
  let feedback: FeedbackScores;
  try {
    [prefs, feedback] = await Promise.all([
      container.semanticContextRepo.aggregatePreferences(userId, 20),
      container.semanticContextRepo.computeFeedbackScores(userId),
    ]);
  } catch (err) {
    console.warn('[semantic-context] Failed to load preferences/feedback:', err instanceof Error ? err.message : err);
    return ec;
  }

  // No history — nothing to augment with
  if (prefs.snapshotCount === 0) return ec;

  // Build augmented copy
  const augmented: EnrichedContext = {
    ...ec,
    tickers: [...ec.tickers],
    sectors: [...ec.sectors],
    style_hints: [...ec.style_hints],
  };

  // Fill missing risk preference from history
  if (!hasRisk && prefs.riskPreference) {
    augmented.risk_preference = prefs.riskPreference;
  }

  // Fill missing time horizon from history
  if (!hasHorizon && prefs.timeHorizon) {
    augmented.time_horizon = prefs.timeHorizon;
  }

  // Add historical style hints if current message has none
  if (!hasStyles && prefs.recentStyles.length > 0) {
    augmented.style_hints = prefs.recentStyles.map(s => ({
      code: s.code,
      name_en: s.name_en,
      name_zh: s.name_zh,
      confidence: HISTORY_SECTOR_BASE_CONFIDENCE,
    }));
  }

  // Add historical top tickers with feedback-adjusted confidence
  if (!hasTickers && prefs.topTickers.length > 0) {
    augmented.tickers = prefs.topTickers.slice(0, 5).map(ticker => ({
      ticker,
      confidence: adjustConfidence(
        HISTORY_TICKER_BASE_CONFIDENCE,
        feedback.tickerScores[ticker],
      ),
      source: 'history',
    }))
    // Sort by confidence desc, filter out very low confidence
    .filter(t => t.confidence >= MIN_FEEDBACK_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
  }

  // Add historical sectors with feedback-adjusted confidence
  if (!hasSectors && prefs.topSectors.length > 0) {
    augmented.sectors = prefs.topSectors.slice(0, 5).map(s => ({
      code: s.code,
      name_en: s.name_en,
      name_zh: s.name_zh,
      confidence: adjustConfidence(
        HISTORY_SECTOR_BASE_CONFIDENCE,
        feedback.sectorScores[s.code],
      ),
      top_tickers: [],
    }))
    .filter(s => s.confidence >= MIN_FEEDBACK_CONFIDENCE)
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
  }

  return augmented;
}

/**
 * Adjust a base confidence score using a feedback success rate.
 *
 * - No feedback data (undefined) → return base unchanged
 * - Success rate > 0.6 → boost confidence (up to MAX_FEEDBACK_CONFIDENCE)
 * - Success rate < 0.4 → penalize confidence (down to MIN_FEEDBACK_CONFIDENCE)
 * - Success rate 0.4–0.6 → roughly neutral, slight adjustment
 */
function adjustConfidence(base: number, feedbackRate: number | undefined): number {
  if (feedbackRate === undefined) return base;

  // Linear interpolation: feedbackRate 0→1 maps to penalty→boost
  // Neutral point is 0.5 (no change)
  const delta = (feedbackRate - 0.5) * 0.5; // max ±0.25 adjustment
  const adjusted = base + delta;

  return Math.max(MIN_FEEDBACK_CONFIDENCE, Math.min(MAX_FEEDBACK_CONFIDENCE, adjusted));
}
