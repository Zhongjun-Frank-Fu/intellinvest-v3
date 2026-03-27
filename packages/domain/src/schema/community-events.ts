import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

/**
 * SSOT #17 — User Behavior Events (Community Module)
 * Layer B: Event Log — append-only user interaction tracking.
 * Used by LeaderboardScheduler to compute engagement metrics.
 */
export const userBehaviorEvents = sqliteTable('user_behavior_events', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id').notNull(),
  eventType: text('event_type', {
    enum: ['view', 'clone', 'review', 'follow', 'share', 'like', 'comment'],
  }).notNull(),
  targetType: text('target_type', {
    enum: ['strategy', 'post', 'user', 'report'],
  }).notNull(),
  targetId: text('target_id').notNull(),
  metadata: text('metadata', { mode: 'json' }).$type<Record<string, unknown> | null>(),
  occurredAt: text('occurred_at').notNull().default(sql`(datetime('now'))`),
});

/**
 * SSOT #18 — Strategy Feature Vectors (Community Module)
 * Layer C: Derived — computed daily by LeaderboardScheduler.
 * Multi-dimensional feature representation for ranking/recommendation.
 */
export const strategyFeatureVectors = sqliteTable('strategy_feature_vectors', {
  id: text('id').primaryKey().$defaultFn(createId),
  strategyId: text('strategy_id').notNull().unique(),
  returnScore: text('return_score').notNull().default('0'),
  riskScore: text('risk_score').notNull().default('0'),
  consistencyScore: text('consistency_score').notNull().default('0'),
  engagementScore: text('engagement_score').notNull().default('0'),
  complexityScore: text('complexity_score').notNull().default('0'),
  vectorData: text('vector_data', { mode: 'json' }).$type<number[]>(),
  computedAt: text('computed_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
});

/**
 * SSOT #19 — User Preference Vectors (Cross-cutting: Identity + Community)
 * Layer C: Derived — aggregated from explicit preferences + implicit behavior.
 */
export const userPreferenceVectors = sqliteTable('user_preference_vectors', {
  id: text('id').primaryKey().$defaultFn(createId),
  userId: text('user_id').notNull().unique(),
  riskTolerance: text('risk_tolerance').notNull().default('0.5'),
  preferredSectors: text('preferred_sectors', { mode: 'json' }).$type<string[]>(),
  preferredAssetTypes: text('preferred_asset_types', { mode: 'json' }).$type<string[]>(),
  timeHorizon: text('time_horizon').default('medium'),
  engagementProfile: text('engagement_profile', { mode: 'json' }).$type<Record<string, number>>(),
  vectorData: text('vector_data', { mode: 'json' }).$type<number[]>(),
  computedAt: text('computed_at').notNull().default(sql`(datetime('now'))`),
  updatedAt: text('updated_at').notNull().default(sql`(datetime('now'))`),
});
