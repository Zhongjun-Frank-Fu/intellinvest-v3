import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';

// ── Semantic Context Snapshots (Layer C — Derived / Materialized) ──
// Persists EnrichedContext computed by message-decomposer.ts per chat message.
// Enables cross-session reuse: when current message has sparse signals,
// recent snapshots augment the EC with previously expressed preferences.

export const semanticContextSnapshots = sqliteTable(
  'semantic_context_snapshots',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    conversationId: text('conversation_id'),
    /** JSON array of { ticker, confidence, source } */
    tickers: text('tickers', { mode: 'json' })
      .notNull()
      .$type<Array<{ ticker: string; confidence: number; source: string }>>()
      .default([]),
    /** JSON array of { code, name_en, name_zh, confidence, etf?, top_tickers } */
    sectors: text('sectors', { mode: 'json' })
      .notNull()
      .$type<Array<{ code: string; name_en: string; name_zh: string; confidence: number; etf?: string; top_tickers: string[] }>>()
      .default([]),
    /** JSON array of { code, name_en, name_zh, confidence, implied_risk? } */
    styleHints: text('style_hints', { mode: 'json' })
      .notNull()
      .$type<Array<{ code: string; name_en: string; name_zh: string; confidence: number; implied_risk?: string }>>()
      .default([]),
    riskPreference: text('risk_preference'),
    timeHorizon: text('time_horizon'),
    dialogAct: text('dialog_act').notNull().default('inquiry'),
    isComplex: integer('is_complex', { mode: 'boolean' }).notNull().default(false),
    /** Schema version for forward compatibility */
    version: integer('version').notNull().default(1),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('scs_user_id_idx').on(table.userId),
    index('scs_user_created_idx').on(table.userId, table.createdAt),
  ],
);

// ── Semantic Feedback Signals (Phase 5 — Feedback Loop) ──
// Records user action outcomes (task completed/skipped, strategy accepted, etc.)
// linked to the tickers/sectors that were in context at the time.
// Used to compute quality scores for EC augmentation confidence adjustment.

export const semanticFeedbackSignals = sqliteTable(
  'semantic_feedback_signals',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    /** What happened: task_completed, task_skipped, strategy_activated, execution_approved, execution_rejected */
    signalType: text('signal_type', {
      enum: ['task_completed', 'task_skipped', 'strategy_activated', 'execution_approved', 'execution_rejected'],
    }).notNull(),
    /** Positive = user accepted/completed, Negative = user rejected/skipped */
    outcome: text('outcome', { enum: ['positive', 'negative'] }).notNull(),
    /** Tickers involved in this action (e.g., the target_asset of a completed task) */
    tickers: text('tickers', { mode: 'json' })
      .notNull()
      .$type<string[]>()
      .default([]),
    /** Sectors involved (if derivable from tickers or strategy context) */
    sectors: text('sectors', { mode: 'json' })
      .notNull()
      .$type<string[]>()
      .default([]),
    /** Optional reference to the source entity (task_id, strategy_id, etc.) */
    sourceEntityId: text('source_entity_id'),
    /** Trace ID for correlation with the originating event */
    traceId: text('trace_id'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('sfs_user_id_idx').on(table.userId),
    index('sfs_user_ticker_idx').on(table.userId, table.signalType),
  ],
);
