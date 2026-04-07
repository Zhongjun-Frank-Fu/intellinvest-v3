/**
 * Import Benzinga financial news + analyst ratings from Kaggle dataset.
 *
 * Dataset: miguelaenlle/massive-stock-news-analysis-db-for-nlpbacktests
 * Size: ~4M news articles + analyst ratings sub-file (2009-2020)
 *
 * Downloads are expected at:
 *   data/kaggle/benzinga/analyst_ratings_processed.csv
 *   data/kaggle/benzinga/raw_analyst_ratings.csv (alternative)
 *   data/kaggle/benzinga/raw_partner_headlines.csv
 *
 * Auto-downloads via Kaggle API if files not present (requires ~/.kaggle/kaggle.json).
 *
 * Target tables:
 *   news_items     { id, title, summary, source_name, source_url, published_at, relevance_score, symbols, sentiment, created_at }
 *   analyst_ratings { id, symbol, analyst_name, firm, rating, target_price, published_at, source, created_at }
 *
 * Usage: pnpm seed:benzinga [--news-only] [--ratings-only] [--limit=N]
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';
const DATA_DIR = resolve(
  import.meta.dirname ?? process.cwd(),
  '../../../../data/kaggle/benzinga',
);

const BATCH_SIZE = 1000;

// ── Parse CLI flags ──
const args = process.argv.slice(2);
const newsOnly = args.includes('--news-only');
const ratingsOnly = args.includes('--ratings-only');
const limitMatch = args.find(a => a.startsWith('--limit='));
const LIMIT = limitMatch ? parseInt(limitMatch.split('=')[1]!, 10) : Infinity;

// ── Kaggle auto-download ──
function ensureKaggleData(): boolean {
  const headlinesFile = resolve(DATA_DIR, 'raw_partner_headlines.csv');
  const ratingsFile = resolve(DATA_DIR, 'analyst_ratings_processed.csv');

  if (existsSync(headlinesFile) || existsSync(ratingsFile)) {
    console.log('  Kaggle data already present.\n');
    return true;
  }

  console.log('  Kaggle data not found. Attempting download...');
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    execSync(
      `kaggle datasets download -d miguelaenlle/massive-stock-news-analysis-db-for-nlpbacktests --path "${DATA_DIR}" --unzip`,
      { stdio: 'inherit', timeout: 300_000 },
    );
    return true;
  } catch (err) {
    console.error('  Failed to download Kaggle dataset.');
    console.error('  Please download manually:');
    console.error('    kaggle datasets download -d miguelaenlle/massive-stock-news-analysis-db-for-nlpbacktests');
    console.error(`  Extract to: ${DATA_DIR}`);
    console.error('');
    console.error('  Or download from: https://www.kaggle.com/datasets/miguelaenlle/massive-stock-news-analysis-db-for-nlpbacktests');
    return false;
  }
}

// ── CSV line parser (handles quoted fields with commas) ──
function parseCSVLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') {
        current += '"';
        i++; // skip escaped quote
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === ',' && !inQuote) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

// ── News import ──
async function importNews(db: ReturnType<typeof drizzle>): Promise<number> {
  const file = resolve(DATA_DIR, 'raw_partner_headlines.csv');
  if (!existsSync(file)) {
    console.log('  raw_partner_headlines.csv not found, skipping news import.');
    return 0;
  }

  console.log('Phase 1: Importing news headlines...');
  console.log(`  File: ${file}`);

  const rl = createInterface({
    input: createReadStream(file, { encoding: 'utf-8' }),
    crlfDelay: Infinity,
  });

  let lineNum = 0;
  const headerMap: Record<string, number> = {};
  let imported = 0;
  let skipped = 0;
  const batch: Array<string> = [];

  for await (const line of rl) {
    lineNum++;

    if (lineNum === 1) {
      // Parse header
      const headers = parseCSVLine(line).map(h => h.toLowerCase().replace(/[^a-z0-9_]/g, '_'));
      headers.forEach((h, i) => { headerMap[h] = i; });
      console.log(`  Headers: ${headers.join(', ')}`);
      continue;
    }

    if (imported >= LIMIT) break;

    const fields = parseCSVLine(line);
    const getField = (name: string) => fields[headerMap[name] ?? -1]?.trim() ?? '';

    // Extract fields — Benzinga format: stock, title, date, ...
    const ticker = getField('stock') || getField('ticker') || getField('symbol');
    const title = getField('title') || getField('headline');
    const date = getField('date') || getField('published_at') || getField('created');

    if (!title || !date) {
      skipped++;
      continue;
    }

    // Determine sentiment from title keywords (basic heuristic)
    const lowerTitle = title.toLowerCase();
    let sentiment: 'positive' | 'neutral' | 'negative' = 'neutral';
    if (/\b(surge|rally|gain|jump|beat|upgrade|bull|record high|soar|boom)\b/.test(lowerTitle)) {
      sentiment = 'positive';
    } else if (/\b(crash|plunge|fall|drop|miss|downgrade|bear|loss|decline|slump|cut)\b/.test(lowerTitle)) {
      sentiment = 'negative';
    }

    // Normalize date to YYYY-MM-DD format
    const normalizedDate = date.slice(0, 10);
    if (normalizedDate.length !== 10) {
      skipped++;
      continue;
    }

    const symbols = ticker ? JSON.stringify([ticker.toUpperCase()]) : '[]';
    const escapedTitle = title.replace(/'/g, "''").slice(0, 500);

    batch.push(
      `('n_' || hex(randomblob(8)), '${escapedTitle}', NULL, 'Benzinga', 'https://benzinga.com', '${normalizedDate}', '0.5', '${symbols}', '${sentiment}', datetime('now'))`,
    );

    if (batch.length >= BATCH_SIZE) {
      await db.run(sql.raw(`
        INSERT OR IGNORE INTO news_items
          (id, title, summary, source_name, source_url, published_at, relevance_score, symbols, sentiment, created_at)
        VALUES ${batch.join(',\n')}
      `));
      imported += batch.length;
      batch.length = 0;

      if (imported % 50000 === 0) {
        process.stdout.write(`\r  Imported: ${imported.toLocaleString()} headlines...`);
      }
    }
  }

  // Flush remaining
  if (batch.length > 0) {
    await db.run(sql.raw(`
      INSERT OR IGNORE INTO news_items
        (id, title, summary, source_name, source_url, published_at, relevance_score, symbols, sentiment, created_at)
      VALUES ${batch.join(',\n')}
    `));
    imported += batch.length;
  }

  console.log(`\n  News imported: ${imported.toLocaleString()}, skipped: ${skipped.toLocaleString()}`);
  return imported;
}

// ── Analyst Ratings import ──
async function importRatings(db: ReturnType<typeof drizzle>): Promise<number> {
  const file = resolve(DATA_DIR, 'analyst_ratings_processed.csv');
  const altFile = resolve(DATA_DIR, 'raw_analyst_ratings.csv');
  const actualFile = existsSync(file) ? file : existsSync(altFile) ? altFile : null;

  if (!actualFile) {
    console.log('  analyst_ratings_processed.csv not found, skipping ratings import.');
    return 0;
  }

  console.log('Phase 2: Importing analyst ratings...');
  console.log(`  File: ${actualFile}`);

  const rl = createInterface({
    input: createReadStream(actualFile, { encoding: 'utf-8' }),
    crlfDelay: Infinity,
  });

  let lineNum = 0;
  const headerMap: Record<string, number> = {};
  let imported = 0;
  let skipped = 0;
  const batch: Array<string> = [];

  // Rating normalization map
  const normalizeRating = (raw: string): 'strong_buy' | 'buy' | 'hold' | 'sell' | 'strong_sell' => {
    const lower = raw.toLowerCase().trim();
    if (/strong.?buy|overweight|outperform|top.?pick/i.test(lower)) return 'strong_buy';
    if (/\bbuy\b|accumulate|positive|market.?outperform/i.test(lower)) return 'buy';
    if (/\bsell\b|reduce|negative|underweight/i.test(lower)) return 'sell';
    if (/strong.?sell|avoid/i.test(lower)) return 'strong_sell';
    return 'hold'; // neutral, hold, market perform, peer perform, equal-weight, etc.
  };

  for await (const line of rl) {
    lineNum++;

    if (lineNum === 1) {
      const headers = parseCSVLine(line).map(h => h.toLowerCase().replace(/[^a-z0-9_]/g, '_'));
      headers.forEach((h, i) => { headerMap[h] = i; });
      console.log(`  Headers: ${headers.join(', ')}`);
      continue;
    }

    if (imported >= LIMIT) break;

    const fields = parseCSVLine(line);
    const getField = (name: string) => fields[headerMap[name] ?? -1]?.trim() ?? '';

    // Common Benzinga analyst_ratings columns
    const ticker = getField('ticker') || getField('stock') || getField('symbol');
    const firm = getField('analyst') || getField('firm') || getField('analyst_name');
    const ratingRaw = getField('rating') || getField('action') || getField('rating_current');
    const targetPriceRaw = getField('pt') || getField('target_price') || getField('price_target');
    const date = getField('date') || getField('published_at') || getField('time');

    if (!ticker || !date) {
      skipped++;
      continue;
    }

    const rating = normalizeRating(ratingRaw || 'hold');
    const normalizedDate = date.slice(0, 10);
    if (normalizedDate.length !== 10) {
      skipped++;
      continue;
    }

    const escapedFirm = (firm || 'Unknown').replace(/'/g, "''").slice(0, 200);
    const targetPrice = targetPriceRaw && !isNaN(Number(targetPriceRaw)) ? targetPriceRaw : 'NULL';

    batch.push(
      `('ar_' || hex(randomblob(8)), '${ticker.toUpperCase()}', NULL, '${escapedFirm}', '${rating}', ${targetPrice === 'NULL' ? 'NULL' : `'${targetPrice}'`}, '${normalizedDate}', 'kaggle:benzinga', datetime('now'))`,
    );

    if (batch.length >= BATCH_SIZE) {
      await db.run(sql.raw(`
        INSERT OR IGNORE INTO analyst_ratings
          (id, symbol, analyst_name, firm, rating, target_price, published_at, source, created_at)
        VALUES ${batch.join(',\n')}
      `));
      imported += batch.length;
      batch.length = 0;

      if (imported % 10000 === 0) {
        process.stdout.write(`\r  Imported: ${imported.toLocaleString()} ratings...`);
      }
    }
  }

  // Flush remaining
  if (batch.length > 0) {
    await db.run(sql.raw(`
      INSERT OR IGNORE INTO analyst_ratings
        (id, symbol, analyst_name, firm, rating, target_price, published_at, source, created_at)
      VALUES ${batch.join(',\n')}
    `));
    imported += batch.length;
  }

  console.log(`\n  Ratings imported: ${imported.toLocaleString()}, skipped: ${skipped.toLocaleString()}`);
  return imported;
}

async function main() {
  console.log('=== Benzinga News + Analyst Ratings Import ===\n');
  console.log(`DB: ${SQLITE_PATH}`);
  console.log(`Data dir: ${DATA_DIR}`);
  console.log(`Limit: ${LIMIT === Infinity ? 'none' : LIMIT.toLocaleString()}`);
  console.log('');

  if (!ensureKaggleData()) {
    process.exit(1);
  }

  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client);

  // Create unique indices for dedup
  await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS news_items_source_url_unique
    ON news_items (source_url, title)`).catch(() => {});

  let totalNews = 0;
  let totalRatings = 0;

  if (!ratingsOnly) {
    totalNews = await importNews(db);
  }

  if (!newsOnly) {
    totalRatings = await importRatings(db);
  }

  // ── Summary ──
  const newsCount = await db.all<{ cnt: number }>(sql`SELECT COUNT(*) as cnt FROM news_items`);
  const ratingsCount = await db.all<{ cnt: number }>(sql`SELECT COUNT(*) as cnt FROM analyst_ratings`);

  console.log('\n=== Import Summary ===');
  console.log(`  News items in table: ${newsCount[0]?.cnt?.toLocaleString() ?? '?'}`);
  console.log(`  Analyst ratings in table: ${ratingsCount[0]?.cnt?.toLocaleString() ?? '?'}`);
  if (totalNews > 0) console.log(`  News imported this run: ${totalNews.toLocaleString()}`);
  if (totalRatings > 0) console.log(`  Ratings imported this run: ${totalRatings.toLocaleString()}`);
  console.log('\n=== Done ===\n');

  client.close();
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
