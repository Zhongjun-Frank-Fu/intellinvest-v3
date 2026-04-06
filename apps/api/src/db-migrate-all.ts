/**
 * Comprehensive migration: align ALL tables with Drizzle schema.
 * Adds missing columns + creates missing tables.
 * Run: npx tsx apps/api/src/db-migrate-all.ts
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const dbPath = process.env.SQLITE_PATH ?? './dev.db';
console.log(`[migrate-all] Target: ${dbPath}`);
const client = createClient({ url: `file:${dbPath}` });
const db = drizzle(client);

const statements = [
  // ── Missing columns on existing tables ──
  `ALTER TABLE portfolios ADD COLUMN initial_cash TEXT DEFAULT '100000'`,
  `ALTER TABLE portfolios ADD COLUMN linked_strategy_id TEXT`,
  `ALTER TABLE portfolios ADD COLUMN linked_goal_id TEXT`,
  `ALTER TABLE reports ADD COLUMN content TEXT`,
  `ALTER TABLE reports ADD COLUMN strategy_id TEXT`,
  `ALTER TABLE strategy_versions ADD COLUMN backtest_config TEXT`,

  // ── Missing tables ──
  `CREATE TABLE IF NOT EXISTS domain_events (id TEXT PRIMARY KEY NOT NULL, event_type TEXT NOT NULL, trace_id TEXT NOT NULL, actor_id TEXT NOT NULL, actor_type TEXT NOT NULL, source_module TEXT NOT NULL, payload TEXT NOT NULL, schema_version TEXT NOT NULL, occurred_at TEXT NOT NULL, recorded_at TEXT NOT NULL DEFAULT (datetime('now')), processed_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS de_event_type_occurred_idx ON domain_events(event_type, occurred_at)`,
  `CREATE INDEX IF NOT EXISTS de_trace_id_idx ON domain_events(trace_id)`,
  `CREATE INDEX IF NOT EXISTS de_actor_id_idx ON domain_events(actor_id)`,

  `CREATE TABLE IF NOT EXISTS feature_flags (id TEXT PRIMARY KEY NOT NULL, flag_key TEXT NOT NULL UNIQUE, enabled INTEGER NOT NULL DEFAULT 0, description TEXT, scope TEXT NOT NULL DEFAULT 'global', metadata TEXT, updated_by TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')))`,

  `CREATE TABLE IF NOT EXISTS portfolio_snapshots (id TEXT PRIMARY KEY NOT NULL, portfolio_id TEXT NOT NULL, snapshot_date TEXT NOT NULL, total_value TEXT NOT NULL, cash_balance TEXT NOT NULL, invested_value TEXT NOT NULL, day_pnl TEXT, day_pnl_pct TEXT, total_pnl TEXT, total_pnl_pct TEXT, positions_data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ps_portfolio_date_idx ON portfolio_snapshots(portfolio_id, snapshot_date)`,

  `CREATE TABLE IF NOT EXISTS embeddings (id TEXT PRIMARY KEY NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, chunk_index INTEGER NOT NULL DEFAULT 0, content_hash TEXT NOT NULL, embedding_model TEXT NOT NULL, dimensions INTEGER NOT NULL, vector TEXT NOT NULL, metadata TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS emb_entity_chunk_model_idx ON embeddings(entity_type, entity_id, chunk_index, embedding_model)`,

  `CREATE TABLE IF NOT EXISTS prompt_versions (id TEXT PRIMARY KEY NOT NULL, prompt_id TEXT NOT NULL, version TEXT NOT NULL, use_case TEXT NOT NULL, system_prompt TEXT NOT NULL, user_template TEXT NOT NULL, model TEXT NOT NULL, max_tokens INTEGER NOT NULL, temperature TEXT NOT NULL, output_schema_ref TEXT, is_active INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS pv_prompt_version_idx ON prompt_versions(prompt_id, version)`,
  `CREATE INDEX IF NOT EXISTS pv_use_case_idx ON prompt_versions(use_case)`,

  `CREATE TABLE IF NOT EXISTS intent_misses (id TEXT PRIMARY KEY NOT NULL, message TEXT NOT NULL, detected_intent TEXT, confidence REAL NOT NULL DEFAULT 0, actual_intent TEXT, core_state TEXT, ai_fallback_used INTEGER NOT NULL DEFAULT 0, ai_confirm_used INTEGER NOT NULL DEFAULT 0, user_feedback TEXT, user_correct_intent TEXT, user_comment TEXT, language TEXT NOT NULL DEFAULT 'en', conversation_id TEXT, user_id TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS intent_misses_created_at_idx ON intent_misses(created_at)`,
  `CREATE INDEX IF NOT EXISTS intent_misses_detected_idx ON intent_misses(detected_intent)`,
  `CREATE INDEX IF NOT EXISTS intent_misses_feedback_idx ON intent_misses(user_feedback)`,

  `CREATE TABLE IF NOT EXISTS eval_runs (id TEXT PRIMARY KEY NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL, dataset_version TEXT, total_cases INTEGER, passed_cases INTEGER, failed_cases INTEGER, total_eval_tokens INTEGER, total_ai_tokens INTEGER, duration_ms INTEGER, git_commit TEXT, git_branch TEXT, summary TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS eval_runs_created_at_idx ON eval_runs(created_at)`,
  `CREATE INDEX IF NOT EXISTS eval_runs_mode_idx ON eval_runs(mode)`,

  `CREATE TABLE IF NOT EXISTS eval_results (id TEXT PRIMARY KEY NOT NULL, run_id TEXT NOT NULL, use_case TEXT NOT NULL, test_case_id TEXT NOT NULL, dimension TEXT NOT NULL, metric_name TEXT NOT NULL, score REAL NOT NULL, passed INTEGER NOT NULL, reason TEXT, prompt_id TEXT, prompt_version TEXT, ai_run_id TEXT, eval_tokens_used INTEGER, eval_latency_ms INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
  `CREATE INDEX IF NOT EXISTS eval_results_run_id_idx ON eval_results(run_id)`,
  `CREATE INDEX IF NOT EXISTS eval_results_dimension_idx ON eval_results(dimension)`,
  `CREATE INDEX IF NOT EXISTS eval_results_test_case_idx ON eval_results(test_case_id)`,
  `CREATE INDEX IF NOT EXISTS eval_results_use_case_idx ON eval_results(use_case)`,
];

let ok = 0, skip = 0;
for (const stmt of statements) {
  try {
    await db.run(sql.raw(stmt));
    ok++;
  } catch (e: any) {
    if (e.message?.includes('duplicate column') || e.message?.includes('already exists')) {
      skip++;
    } else {
      console.error(`[err] ${stmt.substring(0, 60)}...:`, e.message);
    }
  }
}

console.log(`[migrate-all] Done: ${ok} applied, ${skip} skipped (already exist)`);
client.close();
