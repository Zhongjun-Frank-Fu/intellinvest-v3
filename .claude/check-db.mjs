import { createClient } from '@libsql/client';
const c = createClient({ url: 'file:./dev.db' });
const r = await c.execute('PRAGMA table_info(stock_quotes)');
console.log('stock_quotes columns:', JSON.stringify(r.rows.map(r => r.name)));
const r2 = await c.execute('PRAGMA table_info(technical_indicators)');
console.log('technical_indicators columns:', JSON.stringify(r2.rows.map(r => r.name)));
const r3 = await c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%ohlcv%' OR name LIKE '%financial%' OR name LIKE '%company%' OR name LIKE '%analyst%' OR name LIKE '%earnings%' OR name LIKE '%economic%'");
console.log('v0.2 tables:', JSON.stringify(r3.rows.map(r => r.name)));
c.close();
