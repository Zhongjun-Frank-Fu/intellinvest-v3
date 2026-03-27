import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

for (const path of ['./dev.db', './apps/api/dev.db', './packages/domain/dev.db']) {
  try {
    const c = createClient({ url: `file:${path}` });
    const db = drizzle(c);
    const users = await db.all(sql`SELECT id, email FROM users LIMIT 3`);
    console.log(`\n${path}: ${users.length} users`);
    for (const u of users as any[]) console.log(`  ${u.id} ${u.email}`);
    c.close();
  } catch (e: any) {
    console.log(`\n${path}: ERROR - ${e.message?.substring(0, 60)}`);
  }
}
