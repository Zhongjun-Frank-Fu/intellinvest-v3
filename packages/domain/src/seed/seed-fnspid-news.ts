/**
 * Import financial news from FNSPID dataset (HuggingFace, partial download).
 *
 * Dataset: Zihan1004/FNSPID — All_external.csv (Benzinga + others)
 * Format:  Date, Article_title, Stock_symbol, Url, Publisher, Author, Article, ...summaries
 *
 * Target table: news_items
 *   { id, title, summary, source_name, source_url, published_at, relevance_score, symbols, sentiment, created_at }
 *
 * Usage: pnpm seed:news
 */

import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { sql } from 'drizzle-orm';
import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';

const SQLITE_PATH = process.env['SQLITE_PATH'] ?? './dev.db';
const CSV_PATH = resolve(
  import.meta.dirname ?? process.cwd(),
  '../../../../data/kaggle/benzinga/fnspid_news_sample.csv',
);

const BATCH_SIZE = 1000;

/** Only import news from 2015 onward. */
const MIN_DATE = '2015-01-01';

// ── Sentiment heuristics ──
const POSITIVE_PATTERNS = /\b(surge|rally|gain|jump|beat|upgrade|bull|record.?high|soar|boom|profit|strong|outperform|buy|top.?pick|exceed|raise|positive|improve|growth|recover)\b/i;
const NEGATIVE_PATTERNS = /\b(crash|plunge|fall|drop|miss|downgrade|bear|loss|decline|slump|cut|weak|underperform|sell|warn|concern|fear|risk|recession|layoff|fraud|scandal|bankrupt|default)\b/i;

function classifySentiment(title: string): 'positive' | 'neutral' | 'negative' {
  const posMatch = title.match(POSITIVE_PATTERNS);
  const negMatch = title.match(NEGATIVE_PATTERNS);
  if (posMatch && !negMatch) return 'positive';
  if (negMatch && !posMatch) return 'negative';
  if (posMatch && negMatch) return 'neutral'; // mixed signals
  return 'neutral';
}

/** Parse CSV line handling quoted fields. */
function parseCSVLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === ',' && !inQuote) {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

async function main() {
  if (!existsSync(CSV_PATH)) {
    console.error(`File not found: ${CSV_PATH}`);
    console.error('Download first 50MB with:');
    console.error('  curl -sL "https://huggingface.co/datasets/Zihan1004/FNSPID/resolve/main/Stock_news/All_external.csv" -r 0-52428800 -o data/kaggle/benzinga/fnspid_news_sample.csv');
    process.exit(1);
  }

  const client = createClient({ url: `file:${SQLITE_PATH}` });
  const db = drizzle(client);

  console.log('=== FNSPID Financial News Import ===\n');
  console.log(`CSV: ${CSV_PATH}`);
  console.log(`DB:  ${SQLITE_PATH}`);
  console.log(`Min date: ${MIN_DATE}\n`);

  // Ensure unique constraint for dedup on (source_url)
  try {
    await db.run(sql`CREATE UNIQUE INDEX IF NOT EXISTS news_items_source_url_idx ON news_items (source_url)`);
  } catch { /* already exists */ }

  const rl = createInterface({
    input: createReadStream(CSV_PATH, { encoding: 'utf-8' }),
    crlfDelay: Infinity,
  });

  let lineNum = 0;
  const headerMap: Record<string, number> = {};
  let imported = 0;
  let skipped = 0;
  let truncated = 0;
  const batch: string[] = [];

  const sentimentDist = { positive: 0, neutral: 0, negative: 0 };
  const publisherDist = new Map<string, number>();

  for await (const line of rl) {
    lineNum++;

    if (lineNum === 1) {
      const headers = parseCSVLine(line).map(h => h.toLowerCase().trim());
      headers.forEach((h, i) => { headerMap[h] = i; });
      console.log(`  Headers: ${headers.slice(0, 7).join(', ')}...`);
      continue;
    }

    const fields = parseCSVLine(line);
    const get = (name: string) => fields[headerMap[name] ?? -1]?.trim() ?? '';

    const dateRaw = get('date');
    const title = get('article_title');
    const symbol = get('stock_symbol');
    const url = get('url');
    const publisher = get('publisher') || 'Unknown';

    // Validate required fields
    if (!title || !dateRaw || !url) {
      skipped++;
      continue;
    }

    // Parse date: "2020-06-05 06:30:54 UTC" → "2020-06-05"
    const date = dateRaw.slice(0, 10);
    if (date < MIN_DATE || date.length !== 10) {
      skipped++;
      continue;
    }

    // Get summary (prefer Lsa or Textrank)
    let summary = get('lsa_summary') || get('textrank_summary') || get('lexrank_summary') || '';
    if (summary.length > 500) summary = summary.slice(0, 497) + '...';

    const sentiment = classifySentiment(title);
    sentimentDist[sentiment]++;
    publisherDist.set(publisher, (publisherDist.get(publisher) ?? 0) + 1);

    const symbols = symbol ? JSON.stringify([symbol.toUpperCase()]) : '[]';
    const escapedTitle = title.replace(/'/g, "''").slice(0, 500);
    const escapedSummary = summary ? `'${summary.replace(/'/g, "''").slice(0, 500)}'` : 'NULL';
    const escapedPublisher = publisher.replace(/'/g, "''").slice(0, 100);
    const escapedUrl = url.replace(/'/g, "''").slice(0, 1000);

    batch.push(
      `('n_' || hex(randomblob(8)), '${escapedTitle}', ${escapedSummary}, '${escapedPublisher}', '${escapedUrl}', '${date}', '0.5', '${symbols}', '${sentiment}', datetime('now'))`,
    );

    if (batch.length >= BATCH_SIZE) {
      try {
        await db.run(sql.raw(`
          INSERT OR IGNORE INTO news_items
            (id, title, summary, source_name, source_url, published_at, relevance_score, symbols, sentiment, created_at)
          VALUES ${batch.join(',\n')}
        `));
        imported += batch.length;
      } catch (err) {
        // If batch fails, try individual inserts
        for (const row of batch) {
          try {
            await db.run(sql.raw(`
              INSERT OR IGNORE INTO news_items
                (id, title, summary, source_name, source_url, published_at, relevance_score, symbols, sentiment, created_at)
              VALUES ${row}
            `));
            imported++;
          } catch { truncated++; }
        }
      }
      batch.length = 0;

      if (imported % 20000 === 0) {
        process.stdout.write(`\r  Imported: ${imported.toLocaleString()} articles...`);
      }
    }
  }

  // Flush remaining
  if (batch.length > 0) {
    try {
      await db.run(sql.raw(`
        INSERT OR IGNORE INTO news_items
          (id, title, summary, source_name, source_url, published_at, relevance_score, symbols, sentiment, created_at)
        VALUES ${batch.join(',\n')}
      `));
      imported += batch.length;
    } catch {
      truncated += batch.length;
    }
  }

  // ── Summary ──
  const countResult = await db.all<{ cnt: number }>(sql`SELECT COUNT(*) as cnt FROM news_items`);
  const symbolCount = await db.all<{ cnt: number }>(sql`
    SELECT COUNT(DISTINCT json_each.value) as cnt
    FROM news_items, json_each(news_items.symbols)
  `);
  const dateRange = await db.all<{ min_date: string; max_date: string }>(sql`
    SELECT MIN(published_at) as min_date, MAX(published_at) as max_date FROM news_items
  `);

  console.log(`\n\n=== Import Summary ===`);
  console.log(`  Lines processed: ${lineNum.toLocaleString()}`);
  console.log(`  News imported: ${imported.toLocaleString()}`);
  console.log(`  Skipped: ${skipped.toLocaleString()}`);
  if (truncated > 0) console.log(`  Truncated/errors: ${truncated}`);
  console.log(`  Total in table: ${countResult[0]?.cnt?.toLocaleString() ?? '?'}`);
  console.log(`  Unique symbols: ${symbolCount[0]?.cnt ?? '?'}`);
  console.log(`  Date range: ${dateRange[0]?.min_date ?? '?'} ~ ${dateRange[0]?.max_date ?? '?'}`);
  console.log(`\n  Sentiment distribution:`);
  console.log(`    Positive: ${sentimentDist.positive.toLocaleString()}`);
  console.log(`    Neutral:  ${sentimentDist.neutral.toLocaleString()}`);
  console.log(`    Negative: ${sentimentDist.negative.toLocaleString()}`);

  // Top 10 publishers
  const topPublishers = [...publisherDist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log(`\n  Top publishers:`);
  for (const [pub, cnt] of topPublishers) {
    console.log(`    ${pub}: ${cnt.toLocaleString()}`);
  }

  console.log('\n=== Done ===\n');
  client.close();
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
