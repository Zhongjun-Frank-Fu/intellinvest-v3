/**
 * Evaluation Schema — Tables for storing AI quality evaluation results.
 *
 * Two tables:
 *   - eval_runs: One row per evaluation run (CI, nightly, prompt_diff)
 *   - eval_results: One row per test case × metric evaluation
 *
 * The eval_results.ai_run_id FK links to ai_runs for correlation.
 */
import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ─── Evaluation Runs ─────────────────────────────────────────────────────────

export const evalRuns = sqliteTable(
  'eval_runs',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    /** Run mode: ci | nightly | prompt_diff */
    mode: text('mode').notNull(),
    /** Status: running | completed | failed */
    status: text('status').notNull(),
    /** Dataset version identifier */
    datasetVersion: text('dataset_version'),
    /** Total test cases in this run */
    totalCases: integer('total_cases'),
    /** Cases that passed all metrics */
    passedCases: integer('passed_cases'),
    /** Cases with at least one failed metric */
    failedCases: integer('failed_cases'),
    /** Total tokens used by evaluation LLM calls (G-Eval, etc.) */
    totalEvalTokens: integer('total_eval_tokens'),
    /** Total tokens used by target AI calls */
    totalAiTokens: integer('total_ai_tokens'),
    /** Total run duration in milliseconds */
    durationMs: integer('duration_ms'),
    /** Git commit SHA */
    gitCommit: text('git_commit'),
    /** Git branch name */
    gitBranch: text('git_branch'),
    /** JSON summary blob (aggregated scores per dimension) */
    summary: text('summary'),
    createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  },
  (table) => [
    index('eval_runs_created_at_idx').on(table.createdAt),
    index('eval_runs_mode_idx').on(table.mode),
  ],
);

// ─── Evaluation Results ──────────────────────────────────────────────────────

export const evalResults = sqliteTable(
  'eval_results',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    /** FK → eval_runs.id */
    runId: text('run_id').notNull(),
    /** AI use case (e.g., chat.respond, strategy.generate) */
    useCase: text('use_case').notNull(),
    /** Golden test case ID (e.g., chat.respond.greeting.001) */
    testCaseId: text('test_case_id').notNull(),
    /** Evaluation dimension (correctness, similarity, hallucination, etc.) */
    dimension: text('dimension').notNull(),
    /** Metric name (g_eval, intent_accuracy, card_type_accuracy, etc.) */
    metricName: text('metric_name').notNull(),
    /** Score [0.0, 1.0] */
    score: real('score').notNull(),
    /** Whether this metric passed its threshold */
    passed: integer('passed', { mode: 'boolean' }).notNull(),
    /** Human-readable reason for the score */
    reason: text('reason'),
    /** Prompt ID used for this evaluation */
    promptId: text('prompt_id'),
    /** Prompt version used */
    promptVersion: text('prompt_version'),
    /** FK → ai_runs.id (links eval to production telemetry) */
    aiRunId: text('ai_run_id'),
    /** Tokens used by the evaluation itself (G-Eval call) */
    evalTokensUsed: integer('eval_tokens_used'),
    /** Evaluation metric computation latency */
    evalLatencyMs: integer('eval_latency_ms'),
    createdAt: text('created_at').notNull().default(sql`(datetime('now'))`),
  },
  (table) => [
    index('eval_results_run_id_idx').on(table.runId),
    index('eval_results_dimension_idx').on(table.dimension),
    index('eval_results_test_case_idx').on(table.testCaseId),
    index('eval_results_use_case_idx').on(table.useCase),
  ],
);
