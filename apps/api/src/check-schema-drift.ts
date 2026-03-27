/**
 * Compare actual SQLite columns vs Drizzle schema expectations.
 * Run: npx tsx apps/api/src/check-schema-drift.ts
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const dbPath = process.env.SQLITE_PATH ?? './dev.db';
const client = createClient({ url: `file:${dbPath}` });
const db = drizzle(client);

// Get all tables
const tables = await db.all(sql`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`);

console.log('=== All Tables & Columns ===\n');
for (const t of tables) {
  const name = (t as any).name;
  if (name.startsWith('sqlite_') || name === '_litestream') continue;
  const cols = await db.all(sql.raw(`PRAGMA table_info(${name})`));
  const colNames = (cols as any[]).map(c => c.name);
  console.log(`${name}: ${colNames.join(', ')}`);
}

client.close();
