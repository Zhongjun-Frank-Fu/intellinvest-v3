import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { users } from './users.js';
import { strategies } from './strategies.js';

/** A strategy published to the community marketplace. */
export const publishedStrategies = sqliteTable('published_strategies', {
  id: text('id').primaryKey().$defaultFn(createId),
  strategyId: text('strategy_id')
    .notNull()
    .references(() => strategies.id),
  authorId: text('author_id')
    .notNull()
    .references(() => users.id),
  title: text('title').notNull(),
  description: text('description'),
  tags: text('tags', { mode: 'json' })
    .notNull()
    .$type<string[]>()
    .default([]),
  riskLevel: text('risk_level', {
    enum: ['conservative', 'moderate', 'aggressive'],
  }).notNull(),
  expectedReturn: text('expected_return'),
  status: text('status', {
    enum: ['published', 'unlisted', 'archived'],
  })
    .notNull()
    .default('published'),
  cloneCount: integer('clone_count').notNull().default(0),
  avgRating: text('avg_rating').notNull().default('0'),
  reviewCount: integer('review_count').notNull().default(0),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text('updated_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

/** User reviews on a published strategy. */
export const strategyReviews = sqliteTable('strategy_reviews', {
  id: text('id').primaryKey().$defaultFn(createId),
  publishedStrategyId: text('published_strategy_id')
    .notNull()
    .references(() => publishedStrategies.id),
  authorId: text('author_id')
    .notNull()
    .references(() => users.id),
  rating: integer('rating').notNull(), // 1-5
  comment: text('comment'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});

/** Tracks when a user clones a published strategy. */
export const strategyClones = sqliteTable('strategy_clones', {
  id: text('id').primaryKey().$defaultFn(createId),
  publishedStrategyId: text('published_strategy_id')
    .notNull()
    .references(() => publishedStrategies.id),
  userId: text('user_id')
    .notNull()
    .references(() => users.id),
  clonedStrategyId: text('cloned_strategy_id')
    .notNull()
    .references(() => strategies.id),
  createdAt: text('created_at')
    .notNull()
    .default(sql`(datetime('now'))`),
});
