/**
 * Reset demo data and re-seed. Run from intellinvest-v3/ root:
 *   npx tsx packages/domain/src/seed/reset-and-seed.ts
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';
const client = createClient({ url: `file:${SQLITE_PATH}` });
const db = drizzle(client);

// Delete data in reverse dependency order
const tables = [
  'conversation_messages', 'conversations',
  'order_results', 'order_requests', 'execution_intents',
  'audit_events', 'notifications',
  'daily_tasks', 'tasks', 'tactics', 'strategy_versions', 'strategies',
  'positions', 'portfolios',
  'user_settings', 'user_memories', 'user_goals',
  'users',
];

console.log(`[reset] Clearing ${tables.length} tables...`);
for (const t of tables) {
  await db.run(sql.raw(`DELETE FROM ${t}`));
}
console.log('[reset] Done. Running seed...\n');
client.close();

// Now run the seed
await import('./seed-demo.js');
