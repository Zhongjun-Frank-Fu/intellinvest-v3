// ⚠ DEV-ONLY script — logs PII (emails). Never run in production.
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
const c = createClient({ url: `file:${process.env.SQLITE_PATH ?? './dev.db'}` });
const db = drizzle(c);
const users = await db.all(sql`SELECT id, email, display_name, created_at FROM users ORDER BY created_at`);
console.log(`Total users: ${users.length}`);
for (const u of users as any[]) {
  console.log(`  ${u.id} | ${u.email} | ${u.display_name} | ${u.created_at}`);
}
c.close();
