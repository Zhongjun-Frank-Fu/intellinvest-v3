/**
 * Task Generation Pipeline — Schema for the LLM Decomposition Engine.
 *
 * Tables:
 *   task_generation_runs   — Per-run metadata (audit trail)
 *   candidate_tasks        — GPT output staging (before validation/scoring)
 *   task_evidence_refs     — Evidence linkage (portfolio/market/constraint refs)
 *   constraint_violations  — Pre-computed constraint state per generation run
 *
 * Design basis: GPT Prompt Contract v0.1, ADaPT decomposition, Kwon routing.
 */

import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';
import { tasks } from './tasks.js';

// ── Task Generation Runs ─────────────────────────────────

export const taskGenerationRuns = sqliteTable(
  'task_generation_runs',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    userId: text('user_id').notNull(),
    tacticId: text('tactic_id').notNull(),
    trigger: text('trigger', {
      enum: [
        'scheduled_refresh',
        'market_event',
        'portfolio_change',
        'user_open_app',
        'user_chat_request',
        'goal_changed',
        'strategy_changed',
        'manual_recompute',
      ],
    }).notNull(),

    /** LLM call metadata (Contract §11) */
    model: text('model'),
    promptVersion: text('prompt_version'),
    systemPromptHash: text('system_prompt_hash'),
    inputHash: text('input_hash'),
    outputHash: text('output_hash'),
    latencyMs: integer('latency_ms'),
    tokenInput: integer('token_input'),
    tokenOutput: integer('token_output'),

    /** Validation & routing results */
    validationResult: text('validation_result', {
      enum: ['pass', 'partial', 'fail', 'skipped'],
    }),
    candidatesProduced: integer('candidates_produced').default(0),
    candidatesValid: integer('candidates_valid').default(0),

    /** ADaPT decomposition metadata (Contract §4 decomposition_meta) */
    decompositionDepth: integer('decomposition_depth').default(0),
    stoppedReason: text('stopped_reason', {
      enum: [
        'all_terminal',
        'max_depth_reached',
        'max_candidates_reached',
        'tactic_fully_covered',
      ],
    }),
    skippedAreas: text('skipped_areas', { mode: 'json' }).$type<string[]>(),

    /** Source: which path produced the tasks */
    source: text('source', {
      enum: ['rule', 'llm', 'hybrid', 'fallback'],
    }).notNull().default('rule'),

    /** Parent run for recursive decomposition */
    parentRunId: text('parent_run_id'),

    aiRunId: text('ai_run_id'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('tgr_user_id_idx').on(table.userId),
    index('tgr_tactic_id_idx').on(table.tacticId),
    index('tgr_created_at_idx').on(table.createdAt),
  ],
);

// ── Candidate Tasks (GPT output staging) ─────────────────

export const candidateTasks = sqliteTable(
  'candidate_tasks',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    /** Format: {generation_run_id}__c{N} */
    candidateId: text('candidate_id').notNull(),
    generationRunId: text('generation_run_id').notNull(),

    /** Contract §4 task_type enum — proposal-level types */
    taskType: text('task_type', {
      enum: [
        'rebalance_review',
        'risk_alert',
        'watchlist_action',
        'research_task',
        'execution_check',
        'strategy_update_review',
      ],
    }).notNull(),

    summary: text('summary').notNull(),
    reasoning: text('reasoning').notNull(),
    targetAssets: text('target_assets', { mode: 'json' })
      .notNull()
      .$type<string[]>(),
    priorityHint: text('priority_hint', {
      enum: ['critical', 'high', 'medium', 'low'],
    }).notNull(),

    /** ADaPT decomposition flags */
    needsFurtherDecomposition: integer('needs_further_decomposition', { mode: 'boolean' })
      .notNull()
      .default(false),
    expansionHints: text('expansion_hints', { mode: 'json' }).$type<string[]>(),

    /** Kwon complexity routing */
    complexityScore: integer('complexity_score'),
    routeDecision: text('route_decision', {
      enum: ['A', 'B', 'C'],
    }),

    /** Self-assessed confidence from GPT (0.0–1.0) */
    confidence: real('confidence'),

    /** Task supersession */
    supersedesTaskId: text('supersedes_task_id'),

    /** Validation outcome for this candidate */
    validationStatus: text('validation_status', {
      enum: ['valid', 'invalid', 'partial'],
    }),
    validationErrors: text('validation_errors', { mode: 'json' }).$type<string[]>(),

    /** Materialized task ID (null until promoted to a real task) */
    materializedTaskId: text('materialized_task_id')
      .references(() => tasks.id),

    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('ct_generation_run_id_idx').on(table.generationRunId),
    index('ct_materialized_task_id_idx').on(table.materializedTaskId),
  ],
);

// ── Evidence References ──────────────────────────────────

export const taskEvidenceRefs = sqliteTable(
  'task_evidence_refs',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    candidateTaskId: text('candidate_task_id').notNull(),
    refType: text('ref_type', {
      enum: [
        'portfolio_snapshot',
        'market_snapshot',
        'signal',
        'news',
        'constraint',
        'tactic',
        'open_task',
      ],
    }).notNull(),
    refId: text('ref_id').notNull(),
    detail: text('detail'),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('ter_candidate_task_id_idx').on(table.candidateTaskId),
  ],
);

// ── Constraint Violations (pre-computed per run) ─────────

export const constraintViolations = sqliteTable(
  'constraint_violations',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    generationRunId: text('generation_run_id').notNull(),
    constraintType: text('constraint_type', {
      enum: [
        'sector_concentration',
        'single_position',
        'cash_minimum',
        'restricted_asset',
        'risk_tolerance',
        'custom',
      ],
    }).notNull(),
    constraintKey: text('constraint_key').notNull(),
    currentValue: text('current_value'),
    thresholdValue: text('threshold_value'),
    severity: text('severity', {
      enum: ['violation', 'warning', 'approaching'],
    }).notNull(),
    description: text('description').notNull(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index('cv_generation_run_id_idx').on(table.generationRunId),
  ],
);
