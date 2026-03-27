/**
 * Intent Misses Schema — Tracks messages where intent detection failed or had low confidence.
 *
 * Used by the Intent Logger to accumulate data for:
 *   - Pattern supplementation (weekly review)
 *   - User feedback collection ("Not what I meant")
 *   - AI Intent Confirm accuracy tracking
 *   - Eval dataset auto-generation
 */
import { sqliteTable, text, real, integer, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

export const intentMisses = sqliteTable(
  'intent_misses',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    /** Raw user message */
    message: text('message').notNull(),
    /** Intent detected by regex (null = complete miss) */
    detectedIntent: text('detected_intent'),
    /** Confidence score of the regex detection [0, 1] */
    confidence: real('confidence').notNull().default(0),
    /** Corrected intent (from AI confirm or user feedback) */
    actualIntent: text('actual_intent'),
    /** Core state at the time of detection */
    coreState: text('core_state'),
    /** Whether the request fell through to full AI */
    aiFallbackUsed: integer('ai_fallback_used', { mode: 'boolean' }).notNull().default(false),
    /** Whether AI intent confirm was used */
    aiConfirmUsed: integer('ai_confirm_used', { mode: 'boolean' }).notNull().default(false),
    /** User feedback type: null | 'helpful' | 'wrong_intent' | 'irrelevant' */
    userFeedback: text('user_feedback'),
    /** User-provided correct intent (from "Not what I meant" UI) */
    userCorrectIntent: text('user_correct_intent'),
    /** User comment */
    userComment: text('user_comment'),
    /** Detected language: 'en' | 'zh' */
    language: text('language').notNull().default('en'),
    /** Conversation ID for context */
    conversationId: text('conversation_id'),
    /** User ID */
    userId: text('user_id'),
    createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  },
  (table) => [
    index('intent_misses_created_at_idx').on(table.createdAt),
    index('intent_misses_detected_idx').on(table.detectedIntent),
    index('intent_misses_feedback_idx').on(table.userFeedback),
  ],
);
