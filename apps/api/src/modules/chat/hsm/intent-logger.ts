/**
 * Intent Logger — Records intent detection misses and low-confidence detections.
 *
 * Feeds the continuous improvement loop:
 *   1. Log miss → intent_misses table
 *   2. Weekly aggregation → top missed patterns
 *   3. Pattern suggestion → new regex rules
 *   4. Eval verification → CI gate
 *
 * Non-blocking: logging failures don't affect the chat response.
 */

import type { DatabaseClient } from '@intellinvest/domain';
import { intentMisses } from '@intellinvest/domain/schema';
import { gte, isNull, sql, desc } from 'drizzle-orm';

export interface IntentLogEntry {
  message: string;
  detectedIntent: string | null;
  confidence: number;
  actualIntent?: string;
  coreState?: string;
  aiFallbackUsed: boolean;
  aiConfirmUsed?: boolean;
  language: string;
  conversationId?: string;
  userId?: string;
}

export class IntentLogger {
  private tableReady = false;

  constructor(private db: DatabaseClient) {}

  /** Ensure the intent_misses table exists (run once) */
  private async ensureTable(): Promise<void> {
    if (this.tableReady) return;
    try {
      await (this.db as unknown as { run: (q: unknown) => Promise<void> }).run(sql`
        CREATE TABLE IF NOT EXISTS intent_misses (
          id TEXT PRIMARY KEY,
          message TEXT NOT NULL,
          detected_intent TEXT,
          confidence REAL NOT NULL DEFAULT 0,
          actual_intent TEXT,
          core_state TEXT,
          ai_fallback_used INTEGER NOT NULL DEFAULT 0,
          ai_confirm_used INTEGER NOT NULL DEFAULT 0,
          user_feedback TEXT,
          user_correct_intent TEXT,
          user_comment TEXT,
          language TEXT NOT NULL DEFAULT 'en',
          conversation_id TEXT,
          user_id TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `);
      this.tableReady = true;
    } catch {
      // Table might already exist or db doesn't support run
      this.tableReady = true;
    }
  }

  /**
   * Log an intent detection event (non-blocking, fire-and-forget).
   * Only logs misses (null intent) and low-confidence detections (< 0.6).
   */
  log(entry: IntentLogEntry): void {
    // Only log interesting cases — don't log every successful high-confidence match
    if (entry.detectedIntent && entry.confidence >= 0.6 && !entry.aiFallbackUsed) {
      return; // High confidence hit — no need to log
    }

    // Fire-and-forget: ensure table then insert
    this.ensureTable().then(() =>
    this.db
      .insert(intentMisses)
      .values({
        message: entry.message.slice(0, 500), // Truncate long messages
        detectedIntent: entry.detectedIntent,
        confidence: entry.confidence,
        actualIntent: entry.actualIntent ?? null,
        coreState: entry.coreState ?? null,
        aiFallbackUsed: entry.aiFallbackUsed,
        aiConfirmUsed: entry.aiConfirmUsed ?? false,
        language: entry.language,
        conversationId: entry.conversationId ?? null,
        userId: entry.userId ?? null,
      })
      .catch((err: unknown) => { console.warn('[IntentLogger] non-critical: intent miss insert failed', err); })
    ).catch((err: unknown) => { console.warn('[IntentLogger] non-critical: intent miss table setup failed', err); });
  }

  /**
   * Record user feedback for a previous miss.
   */
  async recordFeedback(
    conversationId: string,
    messageText: string,
    feedback: 'helpful' | 'wrong_intent' | 'irrelevant',
    correctIntent?: string,
    comment?: string,
  ): Promise<void> {
    // Find the most recent miss for this conversation + message
    const existing = await this.db
      .select()
      .from(intentMisses)
      .where(sql`${intentMisses.conversationId} = ${conversationId} AND ${intentMisses.message} = ${messageText.slice(0, 500)}`)
      .limit(1);

    if (existing.length > 0) {
      await this.db
        .update(intentMisses)
        .set({
          userFeedback: feedback,
          userCorrectIntent: correctIntent ?? null,
          userComment: comment ?? null,
        })
        .where(sql`${intentMisses.id} = ${existing[0]!.id}`);
    } else {
      // No existing miss — create a new feedback-only entry
      await this.db.insert(intentMisses).values({
        message: messageText.slice(0, 500),
        detectedIntent: null,
        confidence: 0,
        aiFallbackUsed: false,
        language: 'en',
        conversationId,
        userFeedback: feedback,
        userCorrectIntent: correctIntent ?? null,
        userComment: comment ?? null,
      });
    }
  }

  /**
   * Get aggregated miss report for the health endpoint.
   */
  async getMissReport(days = 7): Promise<{
    period: string;
    total_logged: number;
    total_misses: number;
    total_low_confidence: number;
    total_feedback: number;
    miss_rate_pct: number;
    top_patterns: Array<{ message_preview: string; count: number; detected_intent: string | null }>;
    language_breakdown: Record<string, number>;
  }> {
    const since = new Date();
    since.setDate(since.getDate() - days);
    const sinceStr = since.toISOString().slice(0, 10);

    // All logged entries (misses + low confidence)
    const allEntries = await this.db
      .select()
      .from(intentMisses)
      .where(gte(intentMisses.createdAt, sinceStr));

    const totalLogged = allEntries.length;
    const totalMisses = allEntries.filter(e => !e.detectedIntent).length;
    const totalLowConf = allEntries.filter(e => e.detectedIntent && e.confidence < 0.6).length;
    const totalFeedback = allEntries.filter(e => e.userFeedback).length;

    // Top repeated patterns (group by first 50 chars of message)
    const patternMap = new Map<string, { count: number; intent: string | null }>();
    for (const e of allEntries) {
      const preview = e.message.slice(0, 50).toLowerCase();
      const entry = patternMap.get(preview) ?? { count: 0, intent: e.detectedIntent };
      entry.count++;
      patternMap.set(preview, entry);
    }
    const topPatterns = Array.from(patternMap.entries())
      .map(([msg, data]) => ({ message_preview: msg, count: data.count, detected_intent: data.intent }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Language breakdown
    const langMap: Record<string, number> = {};
    for (const e of allEntries) {
      langMap[e.language] = (langMap[e.language] ?? 0) + 1;
    }

    return {
      period: `${days}d`,
      total_logged: totalLogged,
      total_misses: totalMisses,
      total_low_confidence: totalLowConf,
      total_feedback: totalFeedback,
      miss_rate_pct: totalLogged > 0 ? Math.round((totalMisses / totalLogged) * 100) : 0,
      top_patterns: topPatterns,
      language_breakdown: langMap,
    };
  }
}
