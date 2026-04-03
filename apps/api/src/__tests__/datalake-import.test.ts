/**
 * DatalakeImporter Unit Tests — P04-S14-T02
 *
 * Tests the DatalakeImporter class with mocked S3 and OLAP dependencies.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatalakeImporter } from '../jobs/datalake-import.js';

function createMockS3() {
  return {
    listObjects: vi.fn(async () => []),
    getObject: vi.fn(async () => Buffer.from('')),
  };
}

function createMockDb() {
  return {
    execute: vi.fn(async () => ({ rows: [], rowCount: 0 })),
  };
}

function createMockLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as any;
}

describe('DatalakeImporter', () => {
  let s3: ReturnType<typeof createMockS3>;
  let db: ReturnType<typeof createMockDb>;
  let logger: ReturnType<typeof createMockLogger>;
  let importer: DatalakeImporter;

  beforeEach(() => {
    s3 = createMockS3();
    db = createMockDb();
    logger = createMockLogger();
    importer = new DatalakeImporter({
      s3Bucket: 'test-bucket',
      s3Client: s3,
      olapDb: db,
      logger,
    });
  });

  it('returns results for all 5 import sources', async () => {
    const results = await importer.runImport();
    expect(results).toHaveLength(5);
    expect(results.map(r => r.table)).toEqual([
      'analytics.chat_semantic',
      'analytics.chat_state_changes',
      'analytics.chat_commands',
      'analytics.chat_cards',
      'analytics.session_quality',
    ]);
  });

  it('reports zero rows when no S3 partitions exist', async () => {
    const results = await importer.runImport();
    results.forEach(r => {
      expect(r.rows_imported).toBe(0);
      expect(r.partitions_imported).toEqual([]);
      expect(r.errors).toEqual([]);
    });
  });

  it('imports single partition with JSON lines fallback', async () => {
    // S3 lists _SUCCESS marker and a JSON file
    s3.listObjects.mockImplementation(async (_bucket: string, prefix: string) => {
      if (prefix === 'chat-semantic/') {
        return [
          { key: 'chat-semantic/dt=2026-03-27/_SUCCESS', lastModified: new Date() },
        ];
      }
      if (prefix === 'chat-semantic/dt=2026-03-27/') {
        return [
          { key: 'chat-semantic/dt=2026-03-27/part-0.parquet', lastModified: new Date() },
        ];
      }
      return [];
    });

    // Return JSON lines (fallback since DuckDB not available in test)
    const jsonLine = JSON.stringify({
      time: '2026-03-27T10:00:00Z',
      user_id: 'u1',
      conversation_id: 'c1',
      intent: 'quote',
      confidence: 0.9,
      flow_id: 'f1',
      language: 'en',
      trace_id: 't1',
    });
    s3.getObject.mockResolvedValue(Buffer.from(jsonLine));

    const results = await importer.runImport();
    const semantic = results.find(r => r.table === 'analytics.chat_semantic');

    expect(semantic).toBeDefined();
    expect(semantic!.partitions_imported).toContain('2026-03-27');
    expect(semantic!.rows_imported).toBe(1);
    expect(semantic!.errors).toEqual([]);
  });

  it('skips already-imported partitions based on watermark', async () => {
    // Watermark query returns existing date
    db.execute.mockImplementation(async (query: string) => {
      if (query.includes('SELECT')) {
        return { rows: [{ last_partition: '2026-03-27' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    s3.listObjects.mockImplementation(async (_bucket: string, prefix: string) => {
      if (prefix.endsWith('/') && !prefix.includes('dt=')) {
        return [
          { key: `${prefix}dt=2026-03-27/_SUCCESS`, lastModified: new Date() },
        ];
      }
      return [];
    });

    const results = await importer.runImport();
    // All partitions should be skipped (watermark is already at 2026-03-27)
    results.forEach(r => {
      expect(r.rows_imported).toBe(0);
    });
  });

  it('handles S3 listObjects errors gracefully', async () => {
    s3.listObjects.mockRejectedValue(new Error('S3 access denied'));

    const results = await importer.runImport();
    // All sources should report errors
    results.forEach(r => {
      expect(r.errors.length).toBeGreaterThan(0);
      expect(r.errors[0]).toContain('S3 access denied');
    });
  });

  it('handles S3 getObject errors per file', async () => {
    s3.listObjects.mockImplementation(async (_bucket: string, prefix: string) => {
      if (prefix === 'chat-semantic/') {
        return [{ key: 'chat-semantic/dt=2026-03-28/_SUCCESS', lastModified: new Date() }];
      }
      if (prefix === 'chat-semantic/dt=2026-03-28/') {
        return [{ key: 'chat-semantic/dt=2026-03-28/part-0.parquet', lastModified: new Date() }];
      }
      return [];
    });
    s3.getObject.mockRejectedValue(new Error('File corrupted'));

    const results = await importer.runImport();
    const semantic = results.find(r => r.table === 'analytics.chat_semantic');
    expect(semantic!.errors.length).toBeGreaterThan(0);
  });

  it('handles empty partition (0 rows)', async () => {
    s3.listObjects.mockImplementation(async (_bucket: string, prefix: string) => {
      if (prefix === 'chat-semantic/') {
        return [{ key: 'chat-semantic/dt=2026-03-28/_SUCCESS', lastModified: new Date() }];
      }
      if (prefix === 'chat-semantic/dt=2026-03-28/') {
        return [{ key: 'chat-semantic/dt=2026-03-28/part-0.parquet', lastModified: new Date() }];
      }
      return [];
    });
    // Empty JSON lines
    s3.getObject.mockResolvedValue(Buffer.from(''));

    const results = await importer.runImport();
    const semantic = results.find(r => r.table === 'analytics.chat_semantic');
    expect(semantic!.rows_imported).toBe(0);
    // Watermark should still be updated (empty partition is valid)
    expect(semantic!.partitions_imported).toContain('2026-03-28');
  });

  it('batch inserts in chunks of 500', async () => {
    // Create 1200 JSON lines
    const lines = Array.from({ length: 1200 }, (_, i) =>
      JSON.stringify({
        time: `2026-03-28T${String(i).padStart(2, '0')}:00:00Z`,
        user_id: `u${i}`, conversation_id: `c${i}`, intent: 'quote',
        confidence: 0.9, flow_id: 'f1', language: 'en', trace_id: `t${i}`,
      })
    ).join('\n');

    s3.listObjects.mockImplementation(async (_bucket: string, prefix: string) => {
      if (prefix === 'chat-semantic/') {
        return [{ key: 'chat-semantic/dt=2026-03-28/_SUCCESS', lastModified: new Date() }];
      }
      if (prefix === 'chat-semantic/dt=2026-03-28/') {
        return [{ key: 'chat-semantic/dt=2026-03-28/part-0.parquet', lastModified: new Date() }];
      }
      return [];
    });
    s3.getObject.mockResolvedValue(Buffer.from(lines));

    const results = await importer.runImport();
    const semantic = results.find(r => r.table === 'analytics.chat_semantic');
    expect(semantic!.rows_imported).toBe(1200);

    // Should have made 3 INSERT calls (500 + 500 + 200) + watermark queries
    const insertCalls = db.execute.mock.calls.filter(
      (args: any[]) => String(args[0]).includes('INSERT INTO analytics.chat_semantic')
    );
    expect(insertCalls.length).toBeGreaterThanOrEqual(3);
  });

  it('imports multiple partitions in order', async () => {
    s3.listObjects.mockImplementation(async (_bucket: string, prefix: string) => {
      if (prefix === 'chat-semantic/') {
        return [
          { key: 'chat-semantic/dt=2026-03-27/_SUCCESS', lastModified: new Date() },
          { key: 'chat-semantic/dt=2026-03-28/_SUCCESS', lastModified: new Date() },
        ];
      }
      if (prefix.includes('dt=') && prefix.includes('chat-semantic')) {
        return [
          { key: `${prefix}part-0.parquet`, lastModified: new Date() },
        ];
      }
      return [];
    });

    const jsonLine = JSON.stringify({
      time: '2026-03-27T10:00:00Z', user_id: 'u1', conversation_id: 'c1',
      intent: 'quote', confidence: 0.9, flow_id: 'f1', language: 'en', trace_id: 't1',
    });
    s3.getObject.mockResolvedValue(Buffer.from(jsonLine));

    const results = await importer.runImport();
    const semantic = results.find(r => r.table === 'analytics.chat_semantic');
    expect(semantic!.partitions_imported).toEqual(['2026-03-27', '2026-03-28']);
  });

  it('all 5 IMPORT_SOURCES have correct table names', async () => {
    const results = await importer.runImport();
    const tables = results.map(r => r.table);
    expect(tables).toContain('analytics.chat_semantic');
    expect(tables).toContain('analytics.chat_state_changes');
    expect(tables).toContain('analytics.chat_commands');
    expect(tables).toContain('analytics.chat_cards');
    expect(tables).toContain('analytics.session_quality');
  });

  it('creates watermark table on first run', async () => {
    await importer.runImport();

    // The first execute call should be CREATE TABLE for watermarks
    const createCalls = db.execute.mock.calls.filter(
      (args: any[]) => String(args[0]).includes('CREATE TABLE')
    );
    expect(createCalls.length).toBeGreaterThan(0);
  });
});
