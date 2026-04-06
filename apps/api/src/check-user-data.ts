/**
 * Check which users have data in the database.
 * Run: npx tsx apps/api/src/check-user-data.ts
 *
 * ⚠ DEV-ONLY script — logs PII (emails). Never run in production.
 */
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const dbPath = process.env.SQLITE_PATH ?? './dev.db';
const client = createClient({ url: `file:${dbPath}` });
const db = drizzle(client);

// All users
const users = await db.all(sql`SELECT id, email, display_name, onboarding_status FROM users ORDER BY created_at`);
console.log('\n=== Users ===');
for (const u of users) {
  console.log(`  ${(u as any).display_name} (${(u as any).email}) — id: ${(u as any).id}, onboarding: ${(u as any).onboarding_status}`);
}

// Per-user data counts
const tables = [
  { name: 'Goals', query: 'SELECT user_id, COUNT(*) as cnt FROM user_goals GROUP BY user_id' },
  { name: 'Strategies', query: 'SELECT user_id, COUNT(*) as cnt FROM strategies GROUP BY user_id' },
  { name: 'Portfolios', query: 'SELECT user_id, COUNT(*) as cnt FROM portfolios GROUP BY user_id' },
  { name: 'Notifications', query: 'SELECT user_id, COUNT(*) as cnt FROM notifications GROUP BY user_id' },
  { name: 'Conversations', query: 'SELECT user_id, COUNT(*) as cnt FROM conversations GROUP BY user_id' },
  { name: 'Execution Intents', query: 'SELECT user_id, COUNT(*) as cnt FROM execution_intents GROUP BY user_id' },
];

console.log('\n=== User Data Ownership ===');
for (const t of tables) {
  const rows = await db.all(sql.raw(t.query));
  if (rows.length === 0) {
    console.log(`  ${t.name}: (empty)`);
  } else {
    for (const r of rows) {
      const user = users.find((u: any) => u.id === (r as any).user_id);
      console.log(`  ${t.name}: ${(user as any)?.display_name ?? (r as any).user_id} → ${(r as any).cnt} records`);
    }
  }
}

// Global (non-user-scoped) tables
const globalTables = [
  { name: 'Market Snapshots', query: 'SELECT COUNT(*) as cnt FROM market_snapshots' },
  { name: 'News Items', query: 'SELECT COUNT(*) as cnt FROM news_items' },
  { name: 'Stock Quotes', query: 'SELECT COUNT(*) as cnt FROM stock_quotes' },
  { name: 'Sector Performance', query: 'SELECT COUNT(*) as cnt FROM sector_performance' },
  { name: 'Market Movers', query: 'SELECT COUNT(*) as cnt FROM market_movers' },
  { name: 'Tasks', query: 'SELECT COUNT(*) as cnt FROM tasks' },
  { name: 'Positions', query: 'SELECT COUNT(*) as cnt FROM positions' },
];

console.log('\n=== Global / Market Data ===');
for (const t of globalTables) {
  const [row] = await db.all(sql.raw(t.query));
  console.log(`  ${t.name}: ${(row as any).cnt} records`);
}

client.close();
