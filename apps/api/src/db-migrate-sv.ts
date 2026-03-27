/**
 * Migration: Add missing columns to strategy_versions.
 * Run: npx tsx apps/api/src/db-migrate-sv.ts
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const dbPath = process.env.SQLITE_PATH ?? './dev.db';
const client = createClient({ url: `file:${dbPath}` });
const db = drizzle(client);

const stmts = [
  `ALTER TABLE strategy_versions ADD COLUMN fitness_score INTEGER`,
  `ALTER TABLE strategy_versions ADD COLUMN fitness_evaluated_at TEXT`,
];

for (const s of stmts) {
  try {
    await db.run(sql.raw(s));
    console.log(`[ok] ${s}`);
  } catch (e: any) {
    if (e.message?.includes('duplicate column')) {
      console.log(`[skip] Column already exists: ${s}`);
    } else {
      console.error(`[err] ${s}:`, e.message);
    }
  }
}

console.log('[migrate] strategy_versions columns aligned');
client.close();
