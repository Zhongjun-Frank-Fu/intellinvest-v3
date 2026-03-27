import { eq, and, gte, lte, desc } from 'drizzle-orm';
import { auditEvents } from '../schema/audit.js';
import type { DatabaseClient } from '../db.js';

export class AuditRepository {
  constructor(private db: DatabaseClient) {}

  /** Record an audit event (append-only). */
  async record(data: {
    traceId: string;
    actorId: string;
    actorType: 'user' | 'system' | 'ai';
    module: string;
    action: string;
    entityType: string;
    entityId: string;
    beforeSnapshot?: Record<string, unknown> | null;
    afterSnapshot?: Record<string, unknown> | null;
    metadata?: Record<string, unknown> | null;
  }) {
    const [row] = await this.db
      .insert(auditEvents)
      .values(data)
      .returning();
    return row!;
  }

  /** Find audit events by entity. */
  async findByEntity(entityType: string, entityId: string, limit = 50) {
    return this.db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.entityType, entityType),
          eq(auditEvents.entityId, entityId),
        ),
      )
      .orderBy(desc(auditEvents.createdAt))
      .limit(limit);
  }

  /** Find audit events by actor. */
  async findByActor(actorId: string, limit = 50) {
    return this.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.actorId, actorId))
      .orderBy(desc(auditEvents.createdAt))
      .limit(limit);
  }

  /** Find audit events by trace ID (full request trail). */
  async findByTrace(traceId: string) {
    return this.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.traceId, traceId))
      .orderBy(auditEvents.createdAt);
  }

  /** Find audit events by module and time range. */
  async findByModule(module: string, from?: string, to?: string, limit = 100) {
    const conditions = [eq(auditEvents.module, module)];
    if (from) conditions.push(gte(auditEvents.createdAt, from));
    if (to) conditions.push(lte(auditEvents.createdAt, to));
    return this.db
      .select()
      .from(auditEvents)
      .where(and(...conditions))
      .orderBy(desc(auditEvents.createdAt))
      .limit(limit);
  }

  /** Find recent audit events across all modules. */
  async findRecent(limit = 50) {
    return this.db
      .select()
      .from(auditEvents)
      .orderBy(desc(auditEvents.createdAt))
      .limit(limit);
  }
}
