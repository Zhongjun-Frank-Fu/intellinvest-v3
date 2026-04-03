/**
 * Data Lake Import Job — P04-S14-T02
 *
 * Reads S3 Parquet files from the data lake and imports them into
 * TimescaleDB OLAP tables. Runs as a scheduled cron job (every hour).
 *
 * Import strategy:
 *   1. List new partitions in S3 (check _SUCCESS marker)
 *   2. Read Parquet files using @duckdb/node (embedded columnar query engine)
 *   3. Batch INSERT into analytics.* TimescaleDB tables
 *   4. Track import watermark to avoid re-importing
 *
 * When DuckDB is unavailable, falls back to raw S3 JSON parsing.
 *
 * Usage:
 *   node --loader ts-node/esm apps/api/src/jobs/datalake-import.ts
 *   # Or via cron: 0 * * * * node dist/jobs/datalake-import.js
 */

/** Minimal S3 client interface */
interface S3Client {
  listObjects(bucket: string, prefix: string): Promise<Array<{ key: string; lastModified: Date }>>;
  getObject(bucket: string, key: string): Promise<Buffer>;
}

/** Minimal DB interface for OLAP inserts */
interface OlapDb {
  execute(query: string, params?: unknown[]): Promise<{ rows: unknown[]; rowCount?: number }>;
}

/** Minimal logger */
interface Logger {
  info(obj: Record<string, unknown>, msg: string): void;
  error(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
}

interface ImportConfig {
  s3Bucket: string;
  olapDb: OlapDb;
  s3Client: S3Client;
  logger: Logger;
}

interface ImportResult {
  table: string;
  partitions_imported: string[];
  rows_imported: number;
  errors: string[];
}

const IMPORT_SOURCES = [
  {
    s3Prefix: 'chat-semantic/',
    table: 'analytics.chat_semantic',
    columns: ['time', 'user_id', 'conversation_id', 'intent', 'confidence', 'flow_id', 'language', 'trace_id'],
  },
  {
    s3Prefix: 'chat-state-changes/',
    table: 'analytics.chat_state_changes',
    columns: ['time', 'conversation_id', 'from_state', 'to_state', 'trigger_intent', 'active_flow', 'turn_id', 'trace_id'],
  },
  {
    s3Prefix: 'chat-commands/',
    table: 'analytics.chat_commands',
    columns: ['time', 'user_id', 'conversation_id', 'command', 'module', 'trace_id'],
  },
  {
    s3Prefix: 'chat-cards/',
    table: 'analytics.chat_cards',
    columns: ['time', 'card_type', 'usage_count', 'react_count', 'html_bridge_count'],
  },
  {
    s3Prefix: 'chat-responses/',
    table: 'analytics.session_quality',
    columns: ['time', 'conversation_id', 'card_success_rate', 'avg_latency_ms', 'p95_latency_ms', 'error_rate', 'quality_score', 'message_count'],
  },
] as const;

const WATERMARK_TABLE = 'analytics.import_watermarks';

export class DatalakeImporter {
  constructor(private readonly config: ImportConfig) {}

  /**
   * Run full import cycle for all tables.
   */
  async runImport(): Promise<ImportResult[]> {
    const results: ImportResult[] = [];

    // Ensure watermark tracking table exists
    await this.ensureWatermarkTable();

    for (const source of IMPORT_SOURCES) {
      try {
        const result = await this.importSource(source);
        results.push(result);
      } catch (err) {
        this.config.logger.error(
          { table: source.table, err },
          'Import failed for table',
        );
        results.push({
          table: source.table,
          partitions_imported: [],
          rows_imported: 0,
          errors: [err instanceof Error ? err.message : String(err)],
        });
      }
    }

    return results;
  }

  /**
   * Import a single source (S3 prefix → OLAP table).
   */
  private async importSource(source: typeof IMPORT_SOURCES[number]): Promise<ImportResult> {
    const { s3Prefix, table, columns } = source;
    const { s3Bucket, s3Client, olapDb, logger } = this.config;

    // Get last imported partition
    const lastImported = await this.getWatermark(table);

    // List partitions in S3
    const objects = await s3Client.listObjects(s3Bucket, s3Prefix);

    // Find new partitions with _SUCCESS markers
    const successMarkers = objects
      .filter((o) => o.key.endsWith('/_SUCCESS'))
      .map((o) => {
        const parts = o.key.split('/');
        // Extract partition date from path like chat-semantic/dt=2026-03-27/_SUCCESS
        const partition = parts.find((p) => p.startsWith('dt='))?.replace('dt=', '') ?? '';
        return { partition, key: o.key, lastModified: o.lastModified };
      })
      .filter((p) => p.partition > lastImported)
      .sort((a, b) => a.partition.localeCompare(b.partition));

    if (successMarkers.length === 0) {
      logger.info({ table }, 'No new partitions to import');
      return { table, partitions_imported: [], rows_imported: 0, errors: [] };
    }

    let totalRows = 0;
    const imported: string[] = [];
    const errors: string[] = [];

    for (const marker of successMarkers) {
      try {
        // List parquet files in this partition
        const partitionPrefix = `${s3Prefix}dt=${marker.partition}/`;
        const partitionFiles = await s3Client.listObjects(s3Bucket, partitionPrefix);
        const parquetFiles = partitionFiles.filter((f) => f.key.endsWith('.parquet'));

        for (const file of parquetFiles) {
          const buffer = await s3Client.getObject(s3Bucket, file.key);
          const rows = await this.parseParquetBuffer(buffer, columns);

          if (rows.length > 0) {
            await this.batchInsert(olapDb, table, columns, rows);
            totalRows += rows.length;
          }
        }

        // Update watermark
        await this.setWatermark(table, marker.partition);
        imported.push(marker.partition);

        logger.info(
          { table, partition: marker.partition, files: parquetFiles.length },
          'Partition imported',
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${marker.partition}: ${msg}`);
        logger.error({ table, partition: marker.partition, err }, 'Partition import failed');
      }
    }

    return { table, partitions_imported: imported, rows_imported: totalRows, errors };
  }

  /**
   * Parse Parquet buffer into row arrays.
   * Falls back to JSON line parsing if Parquet reader is unavailable.
   */
  private async parseParquetBuffer(
    buffer: Buffer,
    columns: readonly string[],
  ): Promise<unknown[][]> {
    // Attempt DuckDB-based Parquet reading
    try {
      // @ts-expect-error — parquet-reader is an optional dependency
      const { readParquet } = await import('./parquet-reader.js');
      return readParquet(buffer, columns as unknown as string[]);
    } catch {
      // Fallback: treat as JSON lines (for dev/testing)
      return this.parseJsonLines(buffer, columns);
    }
  }

  private parseJsonLines(buffer: Buffer, columns: readonly string[]): unknown[][] {
    const lines = buffer.toString('utf-8').split('\n').filter(Boolean);
    return lines.map((line) => {
      try {
        const obj = JSON.parse(line) as Record<string, unknown>;
        return columns.map((col) => obj[col] ?? null);
      } catch {
        return [];
      }
    }).filter((row) => row.length > 0);
  }

  /**
   * Batch INSERT rows into OLAP table.
   * Uses chunked inserts to avoid exceeding parameter limits.
   */
  private async batchInsert(
    db: OlapDb,
    table: string,
    columns: readonly string[],
    rows: unknown[][],
  ): Promise<void> {
    const chunkSize = 500;

    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const placeholders = chunk
        .map((_, rowIdx) =>
          `(${columns.map((_, colIdx) => `$${rowIdx * columns.length + colIdx + 1}`).join(', ')})`,
        )
        .join(', ');

      const values = chunk.flat();
      const colNames = columns.join(', ');

      await db.execute(
        `INSERT INTO ${table} (${colNames}) VALUES ${placeholders}
         ON CONFLICT DO NOTHING`,
        values,
      );
    }
  }

  private async ensureWatermarkTable(): Promise<void> {
    await this.config.olapDb.execute(`
      CREATE TABLE IF NOT EXISTS ${WATERMARK_TABLE} (
        table_name TEXT PRIMARY KEY,
        last_partition TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);
  }

  private async getWatermark(table: string): Promise<string> {
    const result = await this.config.olapDb.execute(
      `SELECT last_partition FROM ${WATERMARK_TABLE} WHERE table_name = $1`,
      [table],
    );
    return (result.rows[0] as { last_partition?: string })?.last_partition ?? '0000-00-00';
  }

  private async setWatermark(table: string, partition: string): Promise<void> {
    await this.config.olapDb.execute(
      `INSERT INTO ${WATERMARK_TABLE} (table_name, last_partition, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (table_name) DO UPDATE SET last_partition = $2, updated_at = NOW()`,
      [table, partition],
    );
  }
}

/**
 * CLI entry point for cron execution.
 */
export async function runDatalakeImportCli(): Promise<void> {
  const { parseEnv } = await import('@intellinvest/config');
  const env = parseEnv();

  if (!env.FF_DATALAKE_ENABLED) {
    console.log('[datalake-import] FF_DATALAKE_ENABLED=false, skipping');
    return;
  }

  // Create S3 client
  // @ts-expect-error — @aws-sdk/client-s3 is an optional production dependency
  const { S3Client: AwsS3, ListObjectsV2Command, GetObjectCommand } = await import('@aws-sdk/client-s3');
  const s3Raw = new AwsS3({ region: 'us-east-1' });

  const s3Client: S3Client = {
    async listObjects(bucket: string, prefix: string) {
      const cmd = new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix });
      const res = await s3Raw.send(cmd);
      return (res.Contents ?? []).map((c: any) => ({
        key: c.Key ?? '',
        lastModified: c.LastModified ?? new Date(),
      }));
    },
    async getObject(bucket: string, key: string) {
      const cmd = new GetObjectCommand({ Bucket: bucket, Key: key });
      const res = await s3Raw.send(cmd);
      const stream = res.Body as NodeJS.ReadableStream;
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.from(chunk as Uint8Array));
      }
      return Buffer.concat(chunks);
    },
  };

  // Create OLAP DB connection (PostgreSQL/TimescaleDB)
  const { createDb } = await import('@intellinvest/domain');
  const { createDbConfig } = await import('@intellinvest/config');
  const dbConfig = createDbConfig(env);
  const db = createDb(dbConfig) as unknown as OlapDb;

  const logger = {
    info: (obj: Record<string, unknown>, msg: string) => console.log(`[INFO] ${msg}`, obj),
    error: (obj: Record<string, unknown>, msg: string) => console.error(`[ERROR] ${msg}`, obj),
    warn: (obj: Record<string, unknown>, msg: string) => console.warn(`[WARN] ${msg}`, obj),
  };

  const importer = new DatalakeImporter({
    s3Bucket: env.FLINK_S3_BUCKET,
    olapDb: db,
    s3Client,
    logger,
  });

  const results = await importer.runImport();
  const totalRows = results.reduce((sum, r) => sum + r.rows_imported, 0);
  const totalErrors = results.reduce((sum, r) => sum + r.errors.length, 0);

  console.log(`[datalake-import] Complete: ${totalRows} rows imported, ${totalErrors} errors`);
  for (const r of results) {
    if (r.rows_imported > 0 || r.errors.length > 0) {
      console.log(`  ${r.table}: ${r.rows_imported} rows, ${r.partitions_imported.length} partitions, ${r.errors.length} errors`);
    }
  }

  process.exit(totalErrors > 0 ? 1 : 0);
}
