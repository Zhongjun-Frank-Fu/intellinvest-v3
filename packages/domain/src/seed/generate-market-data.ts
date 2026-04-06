/**
 * Generate updated demo-market-data.ts from the database
 *
 * Reads company_profiles + ohlcv_bars + stock_quotes to produce
 * a comprehensive DEMO_MARKET_DATA map covering all S&P 500 symbols.
 *
 * Usage: pnpm seed:gen-market
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import * as schema from '../schema/index.js';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

async function generateMarketData() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client, { schema });

  console.log('=== Generating demo-market-data.ts from database ===\n');

  // Get all company profiles with their latest quotes
  const rows = (await db.all(sql`
    SELECT
      cp.symbol,
      cp.name,
      cp.sector,
      cp.market_cap,
      sq.price,
      sq.change AS change_1d,
      sq.change_pct AS change_1d_pct,
      sq.pe_ratio,
      sq.volume
    FROM company_profiles cp
    LEFT JOIN stock_quotes sq ON cp.symbol = sq.symbol
    WHERE cp.source LIKE 'kaggle:%'
    ORDER BY
      CASE
        WHEN sq.price IS NOT NULL THEN 0
        ELSE 1
      END,
      cp.symbol
  `)) as Array<{
    symbol: string;
    name: string;
    sector: string | null;
    market_cap: string | null;
    price: string | null;
    change_1d: string | null;
    change_1d_pct: string | null;
    pe_ratio: string | null;
    volume: number | null;
  }>;

  console.log(`  Found ${rows.length} companies in database`);

  // Build the TypeScript map
  const entries: string[] = [];

  // Keep existing ETFs and special entries that won't be in Kaggle
  const PRESERVED_ENTRIES = `
  // ── Fixed Income ─────────────────────────────────
  BND: { price: 72.35, change_1d: 0.22, change_1d_pct: 0.30, name: 'Vanguard Bond ETF', sector: 'Fixed Income' },

  // ── Sector ETFs ──────────────────────────────────
  XLK: { price: 218.50, change_1d: 5.24, change_1d_pct: 2.46, name: 'Technology Select', sector: 'Technology' },
  XLV: { price: 141.30, change_1d: 2.54, change_1d_pct: 1.83, name: 'Healthcare Select', sector: 'Healthcare' },
  XLF: { price: 42.80, change_1d: 0.51, change_1d_pct: 1.21, name: 'Financial Select', sector: 'Financials' },
  XLY: { price: 187.60, change_1d: -0.94, change_1d_pct: -0.50, name: 'Consumer Discret.', sector: 'Consumer Discretionary' },
  XLI: { price: 118.40, change_1d: 0.83, change_1d_pct: 0.71, name: 'Industrial Select', sector: 'Industrials' },
  XLC: { price: 82.90, change_1d: 1.16, change_1d_pct: 1.42, name: 'Communication Svcs', sector: 'Communication Services' },
  XLU: { price: 68.50, change_1d: -0.48, change_1d_pct: -0.70, name: 'Utilities Select', sector: 'Utilities' },
  XLRE: { price: 38.20, change_1d: -0.57, change_1d_pct: -1.47, name: 'Real Estate Select', sector: 'Real Estate' },
  XLE: { price: 88.40, change_1d: 0.71, change_1d_pct: 0.81, name: 'Energy Select', sector: 'Energy' },

  // ── Cloud & Cyber ETFs ───────────────────────────
  CLOU: { price: 24.80, change_1d: 0.50, change_1d_pct: 2.06, name: 'Cloud Computing ETF', sector: 'Technology' },
  SKYY: { price: 72.10, change_1d: 1.44, change_1d_pct: 2.04, name: 'Cloud Computing ETF', sector: 'Technology' },
  CIBR: { price: 52.30, change_1d: 0.78, change_1d_pct: 1.52, name: 'Cybersecurity ETF', sector: 'Technology' },

  // ── Index ETFs ───────────────────────────────────
  SPY: { price: 512.40, change_1d: 5.12, change_1d_pct: 1.01, name: 'S&P 500 ETF', sector: 'Broad Market' },
  QQQ: { price: 438.20, change_1d: 8.76, change_1d_pct: 2.04, name: 'Nasdaq 100 ETF', sector: 'Technology' },
  VOO: { price: 471.80, change_1d: 4.72, change_1d_pct: 1.01, name: 'Vanguard S&P 500', sector: 'Broad Market' },

  // ── Cash placeholder ─────────────────────────────
  CASH: { price: 1.00, change_1d: 0, change_1d_pct: 0, name: 'Cash & Equivalents', sector: 'Cash' },`;

  // Group by sector
  const bySector = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.price) continue; // skip companies without quote data
    const sector = row.sector || 'Other';
    if (!bySector.has(sector)) bySector.set(sector, []);
    bySector.get(sector)!.push(row);
  }

  for (const [sector, companies] of bySector) {
    entries.push(`\n  // ── ${sector} ${'─'.repeat(Math.max(1, 45 - sector.length))}`);
    for (const c of companies) {
      const price = Math.round(parseFloat(c.price!) * 100) / 100;
      const change = Math.round(parseFloat(c.change_1d || '0') * 100) / 100;
      const changePct = Math.round(parseFloat(c.change_1d_pct || '0') * 100) / 100;
      const name = c.name.replace(/'/g, "\\'");
      let line = `  ${c.symbol}: { price: ${price}, change_1d: ${change}, change_1d_pct: ${changePct}, name: '${name}', sector: '${sector}'`;
      if (c.market_cap) line += `, market_cap: '${c.market_cap}'`;
      if (c.pe_ratio) line += `, pe_ratio: ${parseFloat(c.pe_ratio)}`;
      line += ' },';
      entries.push(line);
    }
  }

  const output = `export interface MarketDataPoint {
  price: number;
  change_1d: number;
  change_1d_pct: number;
  name: string;
  sector: string;
  market_cap?: string;
  pe_ratio?: number;
  volume_avg?: string;
}

/**
 * Static demo market data — auto-generated from Kaggle datasets.
 *
 * Contains ${rows.filter((r) => r.price).length} S&P 500 + NYSE stocks
 * plus ETFs and special entries for complete coverage.
 *
 * Regenerate: pnpm seed:gen-market
 * Source: kaggle:sp500 + kaggle:nyse
 */
export const DEMO_MARKET_DATA: Record<string, MarketDataPoint> = {
  // ── S&P 500 & NYSE Stocks (from Kaggle) ──────────
${entries.join('\n')}
${PRESERVED_ENTRIES}
};
`;

  const outPath = resolve(
    import.meta.dirname ?? process.cwd(),
    'demo-market-data.ts',
  );
  writeFileSync(outPath, output);

  console.log(`\n  Written to: ${outPath}`);
  console.log(
    `  Total entries: ${rows.filter((r) => r.price).length} stocks + 16 ETFs/special`,
  );
  console.log('\n=== Generation complete ===\n');

  client.close();
}

generateMarketData().catch((err) => {
  console.error('Generation failed:', err);
  process.exit(1);
});
