import { eq, desc, sql } from 'drizzle-orm';
import { connectorAccounts, connectorActions } from '../schema/connectors.js';
import type { DatabaseClient } from '../db.js';

export interface CreateConnectorDTO {
  userId: string;
  connectorType: 'broker' | 'email' | 'messaging';
  providerName: string;
  credentialsRef: string;
  metadata?: Record<string, unknown>;
}

export class ConnectorRepository {
  constructor(private db: DatabaseClient) {}

  /** List all connector accounts for a user. */
  async findByUserId(userId: string) {
    return this.db
      .select()
      .from(connectorAccounts)
      .where(eq(connectorAccounts.userId, userId))
      .orderBy(desc(connectorAccounts.createdAt));
  }

  /** Find a connector account by id. */
  async findById(id: string) {
    const result = await this.db
      .select()
      .from(connectorAccounts)
      .where(eq(connectorAccounts.id, id))
      .limit(1);
    return result[0] ?? null;
  }

  /** Count connectors for a user. */
  async countByUserId(userId: string): Promise<number> {
    const result = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(connectorAccounts)
      .where(eq(connectorAccounts.userId, userId));
    return result[0]?.count ?? 0;
  }

  /** Register a new connector. */
  async create(dto: CreateConnectorDTO) {
    const [row] = await this.db
      .insert(connectorAccounts)
      .values({
        userId: dto.userId,
        connectorType: dto.connectorType,
        providerName: dto.providerName,
        credentialsRef: dto.credentialsRef,
        metadata: dto.metadata ?? null,
        status: 'disconnected',
      })
      .returning();
    return row!;
  }

  /** Update connector status. */
  async updateStatus(id: string, status: 'connected' | 'disconnected' | 'error') {
    const [row] = await this.db
      .update(connectorAccounts)
      .set({ status, updatedAt: new Date().toISOString() })
      .where(eq(connectorAccounts.id, id))
      .returning();
    return row ?? null;
  }

  /** Delete a connector account. */
  async delete(id: string) {
    await this.db.delete(connectorAccounts).where(eq(connectorAccounts.id, id));
  }
}
