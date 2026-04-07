/**
 * Import key US macroeconomic indicators from FRED (Federal Reserve Economic Data).
 *
 * Uses FRED's public CSV export endpoint — NO API key required.
 * Downloads 15 key indicators with full historical depth.
 *
 * Target table: economic_indicators
 *   { id, indicator_name, value, period, released_at, source, created_at }
 *
 * Usage: pnpm seed:fred
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';

/** Only import data from this date onward to keep DB lean. */
const MIN_DATE = '2000-01-01';

/** Batch size for DB inserts. */
const BATCH_SIZE = 500;

/**
 * FRED series definitions.
 * Each maps to one row-per-observation in economic_indicators.
 *
 * indicator_name in DB will be the human-readable name.
 * period will be the observation date (YYYY-MM-DD).
 */
const FRED_SERIES: Array<{
  id: string;
  name: string;
  category: string;
  frequency: string;
}> = [
  // ── Growth ──
  { id: 'GDPC1', name: 'Real GDP', category: 'growth', frequency: 'quarterly' },
  { id: 'A191RL1Q225SBEA', name: 'Real GDP Growth Rate', category: 'growth', frequency: 'quarterly' },

  // ── Inflation ──
  { id: 'CPIAUCSL', name: 'CPI All Urban Consumers', category: 'inflation', frequency: 'monthly' },
  { id: 'CPILFESL', name: 'Core CPI (ex Food & Energy)', category: 'inflation', frequency: 'monthly' },
  { id: 'PCEPI', name: 'PCE Price Index', category: 'inflation', frequency: 'monthly' },
  { id: 'T10YIE', name: '10-Year Breakeven Inflation', category: 'inflation', frequency: 'daily' },

  // ── Employment ──
  { id: 'UNRATE', name: 'Unemployment Rate', category: 'employment', frequency: 'monthly' },
  { id: 'PAYEMS', name: 'Nonfarm Payrolls', category: 'employment', frequency: 'monthly' },
  { id: 'ICSA', name: 'Initial Jobless Claims', category: 'employment', frequency: 'weekly' },

  // ── Interest Rates ──
  { id: 'FEDFUNDS', name: 'Federal Funds Rate', category: 'rates', frequency: 'monthly' },
  { id: 'DGS10', name: '10-Year Treasury Yield', category: 'rates', frequency: 'daily' },
  { id: 'DGS2', name: '2-Year Treasury Yield', category: 'rates', frequency: 'daily' },
  { id: 'T10Y2Y', name: '10Y-2Y Treasury Spread', category: 'rates', frequency: 'daily' },

  // ── Consumer ──
  { id: 'UMCSENT', name: 'Consumer Sentiment (UMich)', category: 'consumer', frequency: 'monthly' },
  { id: 'RSAFS', name: 'Retail Sales', category: 'consumer', frequency: 'monthly' },
];

/**
 * Download CSV from FRED's public endpoint (no API key needed).
 * URL pattern: https://fred.stlouisfed.org/graph/fredgraph.csv?id=SERIES_ID
 */
async function fetchFredCsv(seriesId: string): Promise<string> {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${seriesId}`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'IntelliInvest-DataSeed/1.0',
    },
  });
  if (!resp.ok) {
    throw new Error(`FRED HTTP ${resp.status} for ${seriesId}`);
  }
  return resp.text();
}

/**
 * Parse FRED CSV into rows.
 * Format: DATE,VALUE (header row + data rows)
 * Missing values are represented as "."
 */
function parseFredCsv(csv: string, seriesName: string): Array<{
  indicatorName: string;
  value: string;
  period: string;
  releasedAt: string;
}> {
  const lines = csv.trim().split('\n');
  const rows: Array<{
    indicatorName: string;
    value: string;
    period: string;
    releasedAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line) continue;

    const commaIdx = line.indexOf(',');
    if (commaIdx === -1) continue;

    const date = line.slice(0, commaIdx).trim();
    const value = line.slice(commaIdx + 1).trim();

    // Skip missing values and dates before MIN_DATE
    if (value === '.' || value === '' || value === '#N/A') continue;
    if (date < MIN_DATE) continue;
    if (isNaN(Number(value))) continue;

    rows.push({
      indicatorName: seriesName,
      value,
      period: date,
      releasedAt: date,
    });
  }

  return rows;
}

async function flushBatch(
  db: ReturnType<typeof drizzle>,
  batch: Array<{
    indicatorName: string;
    value: string;
    period: string;
    releasedAt: string;
  }>,
): Promise<void> {
  if (batch.length === 0) return;

  const values = batch
    .map(
      (b) =>
        `('ei_' || hex(randomblob(8)), '${b.indicatorName.replace(/'/g, "''")}', '${b.value}', '${b.period}', '${b.releasedAt}', 'fred', datetime('now'))`,
    )
    .join(',\n');

  await db.run(sql.raw(`
    INSERT OR IGNORE INTO economic_indicators
      (id, indicator_name, value, period, released_at, source, created_at)
    VALUES ${values}
  `));
}

async function main() {
  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client);

  console.log('=== FRED Economic Indicators Import ===\n');
  console.log(`DB: ${SQLITE_PATH}`);
  console.log(`Min date: ${MIN_DATE}`);
  console.log(`Series: ${FRED_SERIES.length}\n`);

  // Create unique index to prevent duplicates (indicator_name + period)
  try {
    await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS econ_ind_name_period_unique
      ON economic_indicators (indicator_name, period)`);
    console.log('  Created unique index on (indicator_name, period)\n');
  } catch {
    // Index already exists
  }

  let totalImported = 0;
  const totalSkipped = 0;
  const errors: string[] = [];

  for (const series of FRED_SERIES) {
    process.stdout.write(`  ${series.name} (${series.id})... `);

    try {
      const csv = await fetchFredCsv(series.id);
      const rows = parseFredCsv(csv, series.name);

      if (rows.length === 0) {
        console.log('no data');
        continue;
      }

      // Batch insert
      let imported = 0;
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const batch = rows.slice(i, i + BATCH_SIZE);
        await flushBatch(db, batch);
        imported += batch.length;
      }

      totalImported += imported;
      console.log(`${imported} rows (${series.frequency}, ${rows[0]!.period} ~ ${rows[rows.length - 1]!.period})`);

      // Small delay to be polite to FRED servers
      await new Promise(r => setTimeout(r, 300));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${series.name}: ${msg}`);
      console.log(`ERROR: ${msg}`);
    }
  }

  // ── Summary ──
  const countResult = await db.all<{ cnt: number }>(sql`
    SELECT COUNT(*) as cnt FROM economic_indicators
  `);
  const distinctResult = await db.all<{ cnt: number }>(sql`
    SELECT COUNT(DISTINCT indicator_name) as cnt FROM economic_indicators
  `);

  console.log('\n=== Import Summary ===');
  console.log(`  New rows imported: ${totalImported.toLocaleString()}`);
  console.log(`  Total rows in table: ${countResult[0]?.cnt?.toLocaleString() ?? '?'}`);
  console.log(`  Distinct indicators: ${distinctResult[0]?.cnt ?? '?'}`);
  if (errors.length > 0) {
    console.log(`  Errors: ${errors.length}`);
    errors.forEach(e => console.log(`    - ${e}`));
  }

  // Show sample data
  const sample = await db.all<{ indicator_name: string; cnt: number; min_date: string; max_date: string }>(sql`
    SELECT indicator_name, COUNT(*) as cnt, MIN(period) as min_date, MAX(period) as max_date
    FROM economic_indicators
    GROUP BY indicator_name
    ORDER BY indicator_name
  `);
  console.log('\n  Per-indicator coverage:');
  for (const row of sample) {
    console.log(`    ${row.indicator_name}: ${row.cnt} rows (${row.min_date} ~ ${row.max_date})`);
  }

  console.log('\n=== Done ===\n');
  client.close();
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
