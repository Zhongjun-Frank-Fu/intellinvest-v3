import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { createId } from '../utils/id.js';

// ── Embeddings (Layer C — Derived, pre-structure for RAG) ──

export const embeddings = sqliteTable(
  'embeddings',
  {
    id: text('id').primaryKey().$defaultFn(createId),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    chunkIndex: integer('chunk_index').notNull().default(0),
    contentHash: text('content_hash').notNull(),
    embeddingModel: text('embedding_model').notNull(),
    dimensions: integer('dimensions').notNull(),
    vector: text('vector').notNull(), // JSON-serialized float array
    metadata: text('metadata', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: text('created_at')
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex('emb_entity_chunk_model_idx').on(
      table.entityType,
      table.entityId,
      table.chunkIndex,
      table.embeddingModel,
    ),
  ],
);
