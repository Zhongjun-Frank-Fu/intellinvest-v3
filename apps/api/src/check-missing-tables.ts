import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
const c = createClient({ url: `file:${process.env.SQLITE_PATH ?? './dev.db'}` });
const db = drizzle(c);
const needed = ['domain_events','feature_flags','portfolio_snapshots','embeddings','prompt_versions','intent_misses','eval_runs','eval_results'];
for (const t of needed) {
  const r = await db.all(sql.raw(`SELECT name FROM sqlite_master WHERE type='table' AND name='${t}'`));
  console.log(`${t}: ${r.length > 0 ? 'EXISTS' : 'MISSING'}`);
}
c.close();
