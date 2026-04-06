import { createClient } from '@libsql/client';
import { statSync } from 'node:fs';

const c = createClient({ url: 'file:./dev.db' });

const tables = [
  'ohlcv_bars', 'stock_quotes', 'company_profiles', 'news_items',
  'economic_indicators', 'analyst_ratings', 'earnings_calendar',
  'financial_statements', 'market_movers', 'sector_performance',
  'sentiment_snapshots', 'market_snapshots', 'technical_indicators',
  'conversations', 'conversation_messages', 'ai_runs', 'domain_events',
];

console.log('\n=== IntelliInvest Database Status ===\n');
console.log('Table'.padEnd(28) + 'Rows'.padStart(12) + '  Status');
console.log('-'.repeat(52));

for (const t of tables) {
  try {
    const r = await c.execute(`SELECT COUNT(*) as cnt FROM ${t}`);
    const cnt = Number(r.rows[0]['cnt']);
    const status = cnt === 0 ? '  (empty)' : cnt > 10000 ? '  ★★★' : cnt > 100 ? '  ★★' : '  ★';
    console.log(t.padEnd(28) + String(cnt.toLocaleString()).padStart(12) + status);
  } catch {
    console.log(t.padEnd(28) + '     ERROR'.padStart(12));
  }
}

const stat = statSync('./dev.db');
console.log('\n  DB file size: ' + (stat.size / 1e6).toFixed(1) + ' MB');
console.log('');
c.close();
