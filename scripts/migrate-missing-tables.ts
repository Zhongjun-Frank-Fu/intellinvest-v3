/**
 * Create 9 missing tables that exist in Drizzle schema but not in dev.db.
 *
 * Tables: form_cages, task_generation_runs, candidate_tasks, task_evidence_refs,
 *         constraint_violations, user_behavior_events, strategy_feature_vectors,
 *         user_preference_vectors, user_memory_profiles
 *
 * Usage: npx tsx scripts/migrate-missing-tables.ts
 */

import { createClient } from '@libsql/client';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

const STATEMENTS = [
  // ── form_cages ──
  `CREATE TABLE IF NOT EXISTS \`form_cages\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`form_type\` text NOT NULL,
    \`card_id\` text NOT NULL,
    \`session_id\` text NOT NULL,
    \`user_id\` text NOT NULL REFERENCES \`users\`(\`id\`),
    \`status\` text NOT NULL DEFAULT 'caged',
    \`ttl_ms\` integer NOT NULL DEFAULT 1800000,
    \`schema_json\` text NOT NULL,
    \`draft_json\` text NOT NULL DEFAULT '{}',
    \`history_json\` text NOT NULL DEFAULT '[]',
    \`prefilled_json\` text NOT NULL DEFAULT '{}',
    \`created_at\` text NOT NULL DEFAULT (datetime('now')),
    \`updated_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS \`form_cages_user_status_idx\` ON \`form_cages\` (\`user_id\`, \`status\`)`,
  `CREATE INDEX IF NOT EXISTS \`form_cages_session_idx\` ON \`form_cages\` (\`session_id\`)`,
  `CREATE INDEX IF NOT EXISTS \`form_cages_card_idx\` ON \`form_cages\` (\`card_id\`)`,

  // ── task_generation_runs ──
  `CREATE TABLE IF NOT EXISTS \`task_generation_runs\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`tactic_id\` text NOT NULL,
    \`trigger\` text NOT NULL,
    \`model\` text,
    \`prompt_version\` text,
    \`system_prompt_hash\` text,
    \`input_hash\` text,
    \`output_hash\` text,
    \`latency_ms\` integer,
    \`token_input\` integer,
    \`token_output\` integer,
    \`validation_result\` text,
    \`candidates_produced\` integer DEFAULT 0,
    \`candidates_valid\` integer DEFAULT 0,
    \`decomposition_depth\` integer DEFAULT 0,
    \`stopped_reason\` text,
    \`skipped_areas\` text,
    \`source\` text NOT NULL DEFAULT 'rule',
    \`parent_run_id\` text,
    \`ai_run_id\` text,
    \`created_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS \`tgr_user_id_idx\` ON \`task_generation_runs\` (\`user_id\`)`,
  `CREATE INDEX IF NOT EXISTS \`tgr_tactic_id_idx\` ON \`task_generation_runs\` (\`tactic_id\`)`,
  `CREATE INDEX IF NOT EXISTS \`tgr_created_at_idx\` ON \`task_generation_runs\` (\`created_at\`)`,

  // ── candidate_tasks ──
  `CREATE TABLE IF NOT EXISTS \`candidate_tasks\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`candidate_id\` text NOT NULL,
    \`generation_run_id\` text NOT NULL,
    \`task_type\` text NOT NULL,
    \`summary\` text NOT NULL,
    \`reasoning\` text NOT NULL,
    \`target_assets\` text NOT NULL,
    \`priority_hint\` text NOT NULL,
    \`needs_further_decomposition\` integer NOT NULL DEFAULT false,
    \`expansion_hints\` text,
    \`complexity_score\` integer,
    \`route_decision\` text,
    \`confidence\` real,
    \`supersedes_task_id\` text,
    \`validation_status\` text,
    \`validation_errors\` text,
    \`materialized_task_id\` text REFERENCES \`tasks\`(\`id\`),
    \`created_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS \`ct_generation_run_id_idx\` ON \`candidate_tasks\` (\`generation_run_id\`)`,
  `CREATE INDEX IF NOT EXISTS \`ct_materialized_task_id_idx\` ON \`candidate_tasks\` (\`materialized_task_id\`)`,

  // ── task_evidence_refs ──
  `CREATE TABLE IF NOT EXISTS \`task_evidence_refs\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`candidate_task_id\` text NOT NULL,
    \`ref_type\` text NOT NULL,
    \`ref_id\` text NOT NULL,
    \`detail\` text,
    \`created_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS \`ter_candidate_task_id_idx\` ON \`task_evidence_refs\` (\`candidate_task_id\`)`,

  // ── constraint_violations ──
  `CREATE TABLE IF NOT EXISTS \`constraint_violations\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`generation_run_id\` text NOT NULL,
    \`constraint_type\` text NOT NULL,
    \`constraint_key\` text NOT NULL,
    \`current_value\` text,
    \`threshold_value\` text,
    \`severity\` text NOT NULL,
    \`description\` text NOT NULL,
    \`created_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS \`cv_generation_run_id_idx\` ON \`constraint_violations\` (\`generation_run_id\`)`,

  // ── user_behavior_events ──
  `CREATE TABLE IF NOT EXISTS \`user_behavior_events\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`event_type\` text NOT NULL,
    \`target_type\` text NOT NULL,
    \`target_id\` text NOT NULL,
    \`metadata\` text,
    \`occurred_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,

  // ── strategy_feature_vectors ──
  `CREATE TABLE IF NOT EXISTS \`strategy_feature_vectors\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`strategy_id\` text NOT NULL,
    \`return_score\` text NOT NULL DEFAULT '0',
    \`risk_score\` text NOT NULL DEFAULT '0',
    \`consistency_score\` text NOT NULL DEFAULT '0',
    \`engagement_score\` text NOT NULL DEFAULT '0',
    \`complexity_score\` text NOT NULL DEFAULT '0',
    \`vector_data\` text,
    \`computed_at\` text NOT NULL DEFAULT (datetime('now')),
    \`updated_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`strategy_feature_vectors_strategy_id_unique\` ON \`strategy_feature_vectors\` (\`strategy_id\`)`,

  // ── user_preference_vectors ──
  `CREATE TABLE IF NOT EXISTS \`user_preference_vectors\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`risk_tolerance\` text NOT NULL DEFAULT '0.5',
    \`preferred_sectors\` text,
    \`preferred_asset_types\` text,
    \`time_horizon\` text DEFAULT 'medium',
    \`engagement_profile\` text,
    \`vector_data\` text,
    \`computed_at\` text NOT NULL DEFAULT (datetime('now')),
    \`updated_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`user_preference_vectors_user_id_unique\` ON \`user_preference_vectors\` (\`user_id\`)`,

  // ── user_memory_profiles ──
  `CREATE TABLE IF NOT EXISTS \`user_memory_profiles\` (
    \`id\` text PRIMARY KEY NOT NULL,
    \`user_id\` text NOT NULL,
    \`investment_preferences\` text,
    \`topic_interests\` text,
    \`risk_attitude\` text,
    \`communication_style\` text,
    \`literacy_level\` text DEFAULT 'intermediate',
    \`event_count\` text NOT NULL DEFAULT '0',
    \`last_aggregated_at\` text NOT NULL DEFAULT (datetime('now')),
    \`created_at\` text NOT NULL DEFAULT (datetime('now')),
    \`updated_at\` text NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS \`user_memory_profiles_user_id_unique\` ON \`user_memory_profiles\` (\`user_id\`)`,
];

async function main() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  console.log('=== Create Missing Tables ===\n');
  console.log(`DB: ${SQLITE_PATH}\n`);

  let created = 0;
  let skipped = 0;

  for (const stmt of STATEMENTS) {
    try {
      await client.execute(stmt);
      const isCreate = stmt.trimStart().startsWith('CREATE TABLE');
      const isIndex = stmt.trimStart().startsWith('CREATE');
      if (isCreate) {
        const match = stmt.match(/`(\w+)`/);
        console.log(`  ✓ Table: ${match?.[1] ?? '?'}`);
        created++;
      } else if (isIndex) {
        // index — silent
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('already exists')) {
        skipped++;
      } else {
        console.error(`  ✗ Error: ${msg}`);
        console.error(`    Statement: ${stmt.slice(0, 80)}...`);
      }
    }
  }

  // Verify
  const tables = await client.execute(`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`);
  console.log(`\n  Total tables in DB: ${tables.rows.length}`);
  console.log(`  Created: ${created}, Skipped (existed): ${skipped}`);
  console.log('\n=== Done ===');

  client.close();
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
