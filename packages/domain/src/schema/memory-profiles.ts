import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

/**
 * SSOT #21 — User Memory Profiles (Cross-cutting: CC-17)
 * Layer C: Derived — daily aggregation of MemoryEvents by MemoryProfileWorker.
 * Provides compressed user context for AI chat personalization.
 */
export const userMemoryProfiles = sqliteTable('user_memory_profiles', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id').notNull().unique(),
  /** Summarized investment preferences from memory events */
  investmentPreferences: text('investment_preferences', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  /** Key topics and interests identified from conversations */
  topicInterests: text('topic_interests', { mode: 'json' }).$type<string[]>(),
  /** Risk attitude signals aggregated from behavior */
  riskAttitude: text('risk_attitude', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  /** Communication style preferences */
  communicationStyle: text('communication_style', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  /** Financial literacy level estimate */
  literacyLevel: text('literacy_level', {
    enum: ['beginner', 'intermediate', 'advanced', 'expert'],
  }).default('intermediate'),
  /** Total memory events aggregated */
  eventCount: text('event_count').notNull().default('0'),
  /** Last aggregation timestamp */
  lastAggregatedAt: text('last_aggregated_at').notNull().default(sql`(datetime('now'))`),
  createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
});
