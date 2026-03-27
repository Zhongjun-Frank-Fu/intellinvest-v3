import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const c = createClient({ url: `file:${process.env.SQLITE_PATH ?? './dev.db'}` });
const db = drizzle(c);
const r = await db.all(sql`SELECT email, display_name, substring(password_hash, 1, 30) as hash_prefix FROM users`);
console.log('Existing users:', JSON.stringify(r, null, 2));
c.close();
